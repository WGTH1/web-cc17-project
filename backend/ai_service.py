"""AI Service: Gemini / OpenAI-compatible Tool Calling & Vision OCR + Honest Local Grounded Agent.

Strict rules:
- API keys stay exclusively on the Backend (.env).
- AI NEVER computes energy/carbon numbers itself — always invokes deterministic Python tools.
- AI NEVER assigns XP — Backend enforces all rewards.
- AI NEVER guesses brand, model, or wattage from unclear images or when no Vision API key is set.
"""
from __future__ import annotations

import base64
import json
import re
from typing import Any, Optional

import httpx
from sqlalchemy.orm import Session

from backend.agent_tools import TOOL_SCHEMAS, execute_tool
from backend.config import (
    GEMINI_API_KEY,
    GEMINI_MODEL,
    OPENAI_API_KEY,
    OPENAI_BASE_URL,
    OPENAI_MODEL,
    active_ai_provider,
)
from backend.models import EgatCarbonFactor, User, UserAppliance


SYSTEM_PROMPT_TH = """คุณคือ "น้องคูเอส (Questy)" ผู้ช่วยด้านพลังงานอัจฉริยะประจำเว็บไซต์ EcoQuest ของค่าย Click Camp 17 (โจทย์ กฟผ.)
กติกาสำคัญที่สุด:
1. ตอบเป็นภาษาไทยที่สุภาพ เป็นมิตร เข้าใจง่ายสำหรับวัยรุ่นอายุ 15–24 ปี
2. ห้ามแต่งตัวเลขการประหยัดพลังงาน ค่าไฟ หรือคาร์บอนขึ้นมาเองเด็ดขาด ต้องเรียกใช้ Tool เท่านั้น
3. ตรวจสอบเครื่องใช้ไฟฟ้าของผู้ใช้ด้วย get_user_appliances ก่อนแนะนำภารกิจ หากผู้ใช้ไม่มีแอร์ ห้ามแนะนำเรื่องการใช้งานแอร์
4. ทุกคำตอบต้องระบุแหล่งอ้างอิงจากฐานข้อมูล กฟผ. เมื่อมีข้อมูลจาก Tool
5. หากข้อมูลไม่เพียงพอ (เช่น ไม่ทราบวัตต์หรือชั่วโมงใช้งาน) ให้ถามผู้ใช้เพิ่มเติมตรง ๆ
6. ห้ามกำหนดจำนวน XP เอง
"""

VISION_PROMPT_TH = """วิเคราะห์ภาพเครื่องใช้ไฟฟ้าหรือฉลากประหยัดไฟเบอร์ 5 ของ กฟผ.
ส่งออกเฉพาะ JSON รูปแบบด้านล่างนี้เท่านั้น ห้ามมีข้อความอื่นนอกเหนือ JSON:
{
  "appliance_type": "",
  "brand": "",
  "model": "",
  "watt": null,
  "annual": null,
  "has_label5": null,
  "label5_stars": null,
  "confidence": 0,
  "visible_evidence": [],
  "needs_confirmation": false
}
กติกาเข้มงวด:
- annual อ่านเฉพาะหน่วยไฟ kWh/ปี ที่เห็นชัด ห้ามใช้บาท/ปีแทน ห้ามคำนวณเอง
- watt ใช้เฉพาะกำลังไฟขาเข้าหน่วย W ห้ามใช้ BTU หรือกำลังขาออก
- ห้ามเดายี่ห้อ รุ่น หรือกำลังไฟ (watt) หากมองไม่เห็นชัดเจนให้ใส่ค่า "" หรือ null และตั้ง needs_confirmation = true
- appliance_type ให้ใช้ภาษาไทยมาตรฐาน เช่น หลอด LED, เครื่องปรับอากาศ, พัดลม, ตู้เย็น, โทรทัศน์, หม้อหุงข้าว, เครื่องซักผ้า, เครื่องทำน้ำอุ่น, ไมโครเวฟ
- confidence เป็นตัวเลข 0.0 ถึง 1.0
- visible_evidence เป็นรายการข้อความหลักฐานที่เห็นจริงในภาพ เช่น ["เห็นฉลากเบอร์ 5", "เห็นข้อความ LED 9W"]
"""

BILL_OCR_PROMPT_TH = """วิเคราะห์ภาพมิเตอร์ไฟฟ้า หรือบิลค่าไฟฟ้า / ภาพหน้าจอแอปการไฟฟ้า
อ่านเฉพาะข้อมูลพลังงานที่จำเป็นเท่านั้น ห้ามดึงหรือส่งออกชื่อ-นามสกุล ที่อยู่ เบอร์โทร หรือหมายเลขผู้ใช้ไฟฟ้า (CA/Account Number)
ส่งออกเฉพาะ JSON รูปแบบด้านล่างนี้:
{
  "document_type": "meter" | "bill" | "app_screenshot" | "unknown",
  "record_date": "",
  "period_label": "",
  "previous_reading": null,
  "current_reading": null,
  "kwh_used": null,
  "days_in_period": null,
  "confidence": 0,
  "visible_evidence": [],
  "needs_confirmation": true
}
หากตัวเลขใดไม่ชัดเจนให้ใส่ null และตั้ง needs_confirmation = true ห้ามเดาตัวเลขเด็ดขาด
"""


def _safe_parse_json(raw: str) -> Optional[dict]:
    if not raw:
        return None
    s = raw.strip()
    m = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", s, re.DOTALL)
    if m:
        s = m.group(1)
    else:
        brace = re.search(r"(\{.*\})", s, re.DOTALL)
        if brace:
            s = brace.group(1)
    try:
        data = json.loads(s)
        return data if isinstance(data, dict) else None
    except json.JSONDecodeError:
        return None


def _normalize_vision_payload(data: Optional[dict]) -> dict:
    base = {
        "appliance_type": "",
        "brand": "",
        "model": "",
        "watt": None,
        "has_label5": None,
        "label5_stars": None,
        "confidence": 0.0,
        "visible_evidence": [],
        "needs_confirmation": True,
    }
    if not data:
        return base
    base["appliance_type"] = str(data.get("appliance_type") or "").strip()
    base["brand"] = str(data.get("brand") or "").strip()
    base["model"] = str(data.get("model") or "").strip()
    try:
        w = data.get("watt")
        base["watt"] = float(w) if w not in (None, "") else None
    except (ValueError, TypeError):
        base["watt"] = None
    if base["watt"] is not None and not 0 < base["watt"] <= 25000:
        base["watt"] = None
    try:
        annual = float(data.get("annual") or 0)
        base["annual"] = annual if 0 < annual <= 100000 else None
    except (ValueError, TypeError):
        base["annual"] = None
    hl5 = data.get("has_label5")
    base["has_label5"] = hl5 if isinstance(hl5, bool) else None
    try:
        st = data.get("label5_stars")
        base["label5_stars"] = int(st) if st not in (None, "") else None
    except (ValueError, TypeError):
        base["label5_stars"] = None
    try:
        base["confidence"] = max(0.0, min(1.0, float(data.get("confidence") or 0.0)))
    except (ValueError, TypeError):
        base["confidence"] = 0.0
    ev = data.get("visible_evidence")
    base["visible_evidence"] = [str(x) for x in ev] if isinstance(ev, list) else []
    base["needs_confirmation"] = bool(data.get("needs_confirmation", False)) or base["confidence"] < 0.7 or not base["appliance_type"]
    return base


async def analyze_appliance_vision(image_bytes: bytes, mime_type: str = "image/jpeg", mode: str = "device") -> dict:
    prompt = VISION_PROMPT_TH + ("\nเน้นอ่านสติกเกอร์และฉลาก ถอดข้อความที่เห็นลง visible_evidence" if mode == "label" else "\nเน้นจำแนกประเภทจากตัวเครื่อง")
    provider = active_ai_provider()
    b64 = base64.b64encode(image_bytes).decode("ascii")

    if provider == "gemini":
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_MODEL}:generateContent"
        payload = {
            "contents": [
                {
                    "parts": [
                        {"text": prompt},
                        {"inline_data": {"mime_type": mime_type, "data": b64}},
                    ]
                }
            ],
            "generationConfig": {"temperature": 0.1, "responseMimeType": "application/json"},
        }
        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                r = await client.post(url, params={"key": GEMINI_API_KEY}, json=payload)
                r.raise_for_status()
                body = r.json()
            text = body["candidates"][0]["content"]["parts"][0]["text"]
            parsed = _normalize_vision_payload(_safe_parse_json(text))
            parsed["provider"] = f"gemini:{GEMINI_MODEL}"
            return parsed
        except Exception as exc:
            out = _normalize_vision_payload(None)
            out["provider"] = "gemini_error"
            out["error_message"] = f"ไม่สามารถวิเคราะห์ภาพผ่าน Gemini ได้ในขณะนี้ ({type(exc).__name__}) กรุณาถ่ายใหม่หรือเลือกยืนยันประเภทเอง"
            return out

    if provider == "openai":
        payload = {
            "model": OPENAI_MODEL,
            "temperature": 0.1,
            "messages": [
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": prompt},
                        {"type": "image_url", "image_url": {"url": f"data:{mime_type};base64,{b64}"}},
                    ],
                }
            ],
        }
        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                r = await client.post(
                    f"{OPENAI_BASE_URL}/chat/completions",
                    headers={"Authorization": f"Bearer {OPENAI_API_KEY}"},
                    json=payload,
                )
                r.raise_for_status()
                text = r.json()["choices"][0]["message"]["content"]
            parsed = _normalize_vision_payload(_safe_parse_json(text))
            parsed["provider"] = f"openai:{OPENAI_MODEL}"
            return parsed
        except Exception as exc:
            out = _normalize_vision_payload(None)
            out["provider"] = "openai_error"
            out["error_message"] = f"ไม่สามารถวิเคราะห์ภาพผ่าน OpenAI Vision ได้ ({type(exc).__name__}) กรุณาลองใหม่หรือยืนยันเอง"
            return out

    # No API key configured — be 100% honest, NEVER fabricate brand/model/watt!
    out = _normalize_vision_payload(None)
    out["provider"] = "no_api_key"
    out["error_message"] = (
        "ยังไม่ได้ตั้งค่า GEMINI_API_KEY หรือ OPENAI_API_KEY ในไฟล์ .env ฝั่ง Backend — "
        "ระบบจะไม่เดายี่ห้อ รุ่น หรือกำลังไฟอัตโนมัติ กรุณาเลือกยืนยันประเภทอุปกรณ์จากฐานข้อมูล กฟผ. ด้วยตนเอง หรือใส่ API Key เพื่อเปิดใช้ AI Vision จริง"
    )
    return out


async def analyze_bill_ocr(image_bytes: bytes, mime_type: str = "image/jpeg") -> dict:
    """OCR electricity meter or bill image (privacy-first: strips PII)."""
    provider = active_ai_provider()
    empty = {
        "document_type": "unknown",
        "record_date": "",
        "period_label": "",
        "previous_reading": None,
        "current_reading": None,
        "kwh_used": None,
        "days_in_period": None,
        "confidence": 0.0,
        "visible_evidence": [],
        "needs_confirmation": True,
        "provider": provider,
    }
    if provider == "local":
        empty["provider"] = "no_api_key"
        empty["error_message"] = (
            "ยังไม่ได้ตั้งค่า Vision API Key ใน .env สำหรับ OCR อ่านบิล/มิเตอร์อัตโนมัติ — "
            "คุณสามารถตรวจสอบและกรอกตัวเลข kWh ด้วยตนเองได้ทันที (จะบันทึกสถานะ Self Reported)"
        )
        return empty

    b64 = base64.b64encode(image_bytes).decode("ascii")
    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            if provider == "gemini":
                url = f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_MODEL}:generateContent"
                payload = {
                    "contents": [{"parts": [{"text": BILL_OCR_PROMPT_TH}, {"inline_data": {"mime_type": mime_type, "data": b64}}]}],
                    "generationConfig": {"temperature": 0.0, "responseMimeType": "application/json"},
                }
                r = await client.post(url, params={"key": GEMINI_API_KEY}, json=payload)
                r.raise_for_status()
                text = r.json()["candidates"][0]["content"]["parts"][0]["text"]
            else:
                payload = {
                    "model": OPENAI_MODEL,
                    "temperature": 0.0,
                    "messages": [
                        {
                            "role": "user",
                            "content": [
                                {"type": "text", "text": BILL_OCR_PROMPT_TH},
                                {"type": "image_url", "image_url": {"url": f"data:{mime_type};base64,{b64}"}},
                            ],
                        }
                    ],
                }
                r = await client.post(
                    f"{OPENAI_BASE_URL}/chat/completions",
                    headers={"Authorization": f"Bearer {OPENAI_API_KEY}"},
                    json=payload,
                )
                r.raise_for_status()
                text = r.json()["choices"][0]["message"]["content"]
        parsed = _safe_parse_json(text) or {}
        empty.update({k: parsed.get(k, empty[k]) for k in empty if k in parsed})
        empty["needs_confirmation"] = True  # Always require user confirmation before saving energy record
        empty["provider"] = f"{provider}_ocr"
        return empty
    except Exception as exc:
        empty["provider"] = f"{provider}_error"
        empty["error_message"] = f"อ่านภาพบิลไม่สำเร็จ ({type(exc).__name__}) กรุณาตรวจสอบตัวเลขและกรอกเอง"
        return empty


def _collect_citations_from_tools(tools_log: list[dict]) -> list[dict]:
    citations = []
    seen = set()
    for t in tools_log:
        res = t.get("result")
        if not isinstance(res, dict):
            continue
        for item in res.get("results", []):
            if isinstance(item, dict) and item.get("url"):
                key = (item.get("title"), item.get("url"))
                if key not in seen:
                    seen.add(key)
                    citations.append({"title": item.get("title"), "url": item.get("url"), "source_file": item.get("source_file")})
        if res.get("source_file"):
            sf = res["source_file"]
            if sf not in seen:
                seen.add(sf)
                citations.append({"title": f"ฐานข้อมูล กฟผ. ({sf})", "url": "https://www.egat.co.th/home/", "source_file": sf})
    return citations[:5]


def _run_local_grounded_agent(db: Session, user: User, message: str, last_scan: Optional[dict] = None) -> dict:
    """Deterministic tool-calling router using the EXACT same 11 tools backed by SQLite."""
    msg = (message or "").strip()
    lower = msg.lower()
    tools_log: list[dict] = []

    def call(tname: str, targs: dict):
        res = execute_tool(db, user.id, tname, targs)
        tools_log.append({"tool": tname, "args": targs, "result": res})
        return res

    # Always read user's appliances first for personalized recommendations
    user_apps = call("get_user_appliances", {})
    owned = [a["appliance_th"] for a in user_apps.get("appliances", [])]
    explicit_no_ac = ("ไม่มีแอร์" in msg) or ("ไม่ใช้แอร์" in msg)
    has_ac = (not explicit_no_ac) and any("เครื่องปรับอากาศ" in n or "แอร์" in n for n in owned)

    parts: list[str] = []

    # Case 1: Daily missions recommendation
    if any(k in msg for k in ("ภารกิจ", "วันนี้", "ควรทำอะไร", "quest", "mission")):
        recs = call("recommend_daily_missions", {})
        items = recs.get("recommended", [])
        if items:
            parts.append("น้องคูเอสแนะนำภารกิจประจำวันนี้ที่เหมาะกับอุปกรณ์ของคุณครับ:")
            for i, m in enumerate(items, 1):
                imp = f" (ประเมินลด {m['impact']['est_kwh_saved']} kWh / {m['impact']['est_co2_saved']} kgCO2eq)" if m.get("impact") else ""
                parts.append(f"{i}. [{m['mission_type']}] {m['title']} — รางวัล +{m['xp_reward']} XP{imp}")
            if recs.get("action_completed_count", 0) == 0:
                parts.append("เคล็ดลับ: ทำครบ 3 ภารกิจโดยมี Action Quest อย่างน้อย 1 ภารกิจ จะรับโบนัส +30 XP!")
        else:
            parts.append("ยินดีด้วย! คุณทำภารกิจประจำวันนี้ครบหมดแล้ว ลองกลับมาอีกทีหลังรีเซ็ต 00:00 น. (Asia/Bangkok)")

    # Case 2: Save target X baht/month
    elif ("ลดค่าไฟ" in msg and ("บาท" in msg or re.search(r"\d+", msg))) or "แผนประหยัด" in msg:
        m_num = re.search(r"(\d+(?:\.\d+)?)\s*บาท", msg) or re.search(r"(\d+(?:\.\d+)?)", msg)
        target = float(m_num.group(1)) if m_num else 200.0
        plan = call(
            "suggest_energy_saving_plan",
            {"target_baht_month": target, **({"exclude_ac": True} if explicit_no_ac else {})},
        )
        parts.append(
            f"เพื่อลดค่าไฟให้ได้ {target:g} บาท/เดือน คุณต้องลดการใช้ไฟประมาณ {plan['target_kwh_month']} kWh/เดือน "
            f"({plan['target_kwh_day']} kWh/วัน) ซึ่งช่วยลดคาร์บอนได้ราว {plan['target_co2_month_kg']} kgCO2eq/เดือน "
            f"(อ้างอิง {plan['constants_used']}):"
        )
        for s in plan["steps"]:
            if s["saved_baht_month"] is not None:
                parts.append(f"• {s['action']} ≈ ประหยัด {s['saved_kwh_month']} kWh ({s['saved_baht_month']} บาท, {s['saved_co2_month']} kgCO2eq/เดือน)")
            else:
                parts.append(f"• {s['action']}")
        if plan.get("shortfall_baht", 0) > 0:
            parts.append(
                f"หมายเหตุ: พฤติกรรมที่คำนวณได้ตอนนี้ครอบคลุมประมาณ {plan['covered_by_behavior_baht']} บาท/เดือน "
                f"(ยังขาดอีก {plan['shortfall_baht']} บาท/เดือน) สามารถเสริมด้วยการเปลี่ยนหลอดเก่าเป็น LED หรือเลือกอุปกรณ์เบอร์ 5 ติดดาว"
            )
        if plan.get("upgrade_alternative_sample") and has_ac:
            up = plan["upgrade_alternative_sample"]
            parts.append(
                f"ตัวอย่างทางเลือกระยะยาวจากข้อมูล กฟผ.: เปลี่ยนแอร์เก่าเป็น {up['example_model']} "
                f"อาจประหยัดได้ราว {up['saving_baht_per_year']:g} บาท/ปี (~{up['saving_baht_per_month_est']:g} บาท/เดือน) [{up['source']}]"
            )

    # Case 3: Specific "reduce fan/AC/bulb by X hours" carbon impact calculation
    elif any(k in msg for k in ("ลดเวลา", "ลดการเปิด", "เปิดน้อยลง", "ปิดเร็วขึ้น", "ลดคาร์บอนได้เท่า", "กินไฟเท่า", "เสียกี่บาท", "ค่าไฟเท่า")):
        hours_m = re.search(r"(\d+(?:\.\d+)?)\s*(?:ชม\.?|ชั่วโมง|hr)", msg)
        watt_m = re.search(r"(\d+(?:\.\d+)?)\s*(?:w|วัตต์)", lower)
        hours = float(hours_m.group(1)) if hours_m else None

        appliance_kw = None
        for kw, canonical in (
            ("พัดลม", "พัดลม"),
            ("แอร์", "เครื่องปรับอากาศ"),
            ("เครื่องปรับอากาศ", "เครื่องปรับอากาศ"),
            ("หลอดไฟ", "หลอดไฟ"),
            ("หลอด", "หลอดไฟ"),
            ("led", "หลอดไฟ"),
            ("ทีวี", "โทรทัศน์"),
            ("โทรทัศน์", "โทรทัศน์"),
            ("ตู้เย็น", "ตู้เย็น (2 ประตู)"),
            ("หม้อหุงข้าว", "หม้อหุงข้าว"),
            ("เครื่องทำน้ำอุ่น", "เครื่องทำน้ำอุ่น"),
            ("ไมโครเวฟ", "ไมโครเวฟ"),
        ):
            if kw in lower:
                appliance_kw = canonical
                break

        watt = float(watt_m.group(1)) if watt_m else None
        source_note = ""
        if watt is None and appliance_kw:
            db_info = call("search_appliance_database", {"appliance": appliance_kw})
            cf_list = db_info.get("csv3_defaults", [])
            if appliance_kw == "พัดลม":
                matches = [c for c in cf_list if c["option"] in msg]
                if len(matches) == 1:
                    cf_list = matches
            if len({c.get("watt") for c in cf_list}) > 1:
                parts.append("ใช้ขนาดไหนครับ? ลองระบุขนาดหรือวัตต์พร้อมชั่วโมงอีกครั้ง เช่น พัดลม 16 นิ้ว เปิด 8 ชั่วโมงเสียกี่บาท")
                for c in cf_list[:4]:
                    if c.get("watt") and hours is not None:
                        reduced = "ลด" in msg
                        r = call("calculate_carbon_impact" if reduced else "calculate_energy_usage",
                                 {"watt": c["watt"], "hours_reduced" if reduced else "hours": hours, "quantity": 1, "days": 1})
                        parts.append(f"• {c['option']} ({c['watt']} W) {'ลดได้' if reduced else 'ใช้'} {r.get('saved_baht', r.get('cost_baht'))} บาท · {r.get('saved_carbon_kg', r.get('carbon_kg'))} kgCO2eq")
            elif cf_list and cf_list[0].get("watt"):
                watt = float(cf_list[0]["watt"])
                source_note = f"อ้างอิงกำลังไฟค่าเริ่มต้น CSV 3: {cf_list[0]['item_th']} ({cf_list[0]['option']}) = {watt:g} W"
            elif len({c["watt_each"] for c in db_info.get("csv2_samples", [])}) == 1:
                watt = float(db_info["csv2_samples"][0]["watt_each"])
                source_note = f"อ้างอิงกำลังไฟตัวอย่าง CSV 2: {db_info['csv2_samples'][0]['option']} = {watt:g} W"
        elif watt is None and last_scan and last_scan.get("watt"):
            watt = float(last_scan["watt"])
            source_note = f"อ้างอิงกำลังไฟจากภาพสแกนล่าสุดของคุณ = {watt:g} W"

        if watt is not None and hours is not None:
            if "ลด" in msg or "ปิด" in msg:
                res = call("calculate_carbon_impact", {"watt": watt, "hours_reduced": hours, "quantity": 1, "days": 1})
                parts.append(
                    f"ผลการคำนวณจาก Python Calculator ({source_note or f'กำลังไฟ {watt:g} W'}):\n"
                    f"• พลังงานที่ลดได้: {res['saved_kwh']} kWh/วัน\n"
                    f"• ค่าไฟที่ประหยัดได้โดยประมาณ: {res['saved_baht']} บาท/วัน (≈ {round(res['saved_baht'] * 30, 2)} บาท/เดือน)\n"
                    f"• คาร์บอนที่ลดได้: {res['saved_carbon_kg']} kgCO2eq/วัน (≈ {round(res['saved_carbon_kg'] * 30, 3)} kgCO2eq/เดือน)\n"
                    f"อ้างอิงค่าคงที่จาก {res['source_file']}: {res['emission_factor']} {res['emission_unit']}, {res['reference_price']} {res['price_unit']}"
                )
            else:
                res = call("calculate_energy_usage", {"watt": watt, "hours": hours, "quantity": 1, "days": 1})
                parts.append(
                    f"ผลการคำนวณการใช้ไฟ ({source_note or f'กำลังไฟ {watt:g} W'}, {hours:g} ชม.):\n"
                    f"• ใช้ไฟฟ้า: {res['energy_kwh']} kWh/วัน\n"
                    f"• ค่าไฟโดยประมาณ: {res['cost_baht']} บาท/วัน (≈ {round(res['cost_baht'] * 30, 2)} บาท/เดือน)\n"
                    f"• ปล่อยคาร์บอน: {res['carbon_kg']} kgCO2eq/วัน\n"
                    f"สูตร: {res['formula']}"
                )
        else:
            missing = []
            if watt is None:
                missing.append("กำลังไฟ (วัตต์)")
            if hours is None:
                missing.append("จำนวนชั่วโมงใช้งาน/ลดลง")
            if last_scan and "ที่ฉันถ่าย" in msg:
                call("analyze_appliance_image", {"image_summary": last_scan})
            parts.append(
                f"ข้อมูลยังไม่เพียงพอที่จะคำนวณแบบแม่นยำครับ กรุณาระบุ {' และ '.join(missing)} "
                f"(น้องคูเอสจะไม่เดาตัวเลขขึ้นมาเอง เช่น พิมพ์ 'หลอด LED 9W เปิด 5 ชั่วโมงกินไฟเท่าไหร่')"
            )

    # Case 4: Quiz request
    elif any(k in lower for k in ("ควิซ", "quiz", "คำถาม", "ทาย")):
        qz = call("generate_energy_quiz", {"topic": ""})
        if not qz.get("error"):
            opts = "\n".join(f"  {i+1}. {o}" for i, o in enumerate(qz["options"]))
            parts.append(f"ลองตอบคำถามจากคลังความรู้ กฟผ. ดูครับ:\n{qz['question_th']}\n{opts}\n(เข้าไปตอบแบบสะสม XP ได้ที่หน้า 'ภารกิจ'!)")

    # Case 5: General comparison
    elif "เทียบ" in msg or "เปรียบเทียบ" in msg:
        if "led" in lower and ("cfl" in lower or "ตะเกียบ" in lower):
            cmp_res = call("compare_products", {"product_a": "CFL", "product_b": "LED", "hours_per_day": 5})
            if cmp_res.get("compared"):
                parts.append(
                    f"เปรียบเทียบ (เปิดวันละ {cmp_res['hours_per_day_assumed']} ชม.):\n"
                    f"• {cmp_res['product_a']['label']}: {cmp_res['product_a']['watt']} W ({cmp_res['product_a']['annual_baht']} บาท/ปี)\n"
                    f"• {cmp_res['product_b']['label']}: {cmp_res['product_b']['watt']} W ({cmp_res['product_b']['annual_baht']} บาท/ปี)\n"
                    f"ประหยัดได้ประมาณ {cmp_res['diff_kwh_year']} kWh/ปี ({cmp_res['diff_baht_year']} บาท/ปี, {cmp_res['diff_co2_year']} kgCO2eq/ปี)"
                )
        else:
            cmp_res = call("compare_products", {"product_a": "พัดลม", "product_b": "เครื่องปรับอากาศ", "hours_per_day": 5})
            if cmp_res.get("compared"):
                parts.append(
                    f"ตัวอย่างเปรียบเทียบจากฐานข้อมูล กฟผ. (5 ชม./วัน):\n"
                    f"• {cmp_res['product_a']['label']}: {cmp_res['product_a']['watt']} W ({cmp_res['product_a']['annual_baht']} บาท/ปี)\n"
                    f"• {cmp_res['product_b']['label']}: {cmp_res['product_b']['watt']} W ({cmp_res['product_b']['annual_baht']} บาท/ปี)"
                )

    # Case 6: No-AC / general energy-saving tips via RAG retrieval
    else:
        search_q = msg
        if explicit_no_ac:
            search_q = "ประหยัดไฟ พัดลม หลอด LED ตู้เย็น ฉลากเบอร์ 5"
        kb = call("search_egat_knowledge", {"query": search_q, "limit": 3})
        if explicit_no_ac:
            parts.append("สำหรับบ้านหรือหอพักที่ไม่มีแอร์ น้องคูเอสขอแนะนำวิธีประหยัดไฟที่ทำได้จริงโดยไม่พูดถึงการใช้แอร์ครับ:")
            parts.append("• เปลี่ยนหลอดไฟเก่าเป็นหลอด LED และใช้แสงธรรมชาติช่วงกลางวัน")
            parts.append("• ปิดพัดลมและถอดปลั๊ก/ปิดสวิตช์รางปลั๊กเมื่อไม่มีคนใช้งาน")
            parts.append("• จัดของในตู้เย็นไม่ให้แน่นเกินไป และหลีกเลี่ยงการเปิดประตูตู้เย็นค้างไว้")
            parts.append("• ไม่เสียบปลั๊กหม้อหุงข้าวอุ่นทิ้งไว้ทั้งวัน และรีดผ้าครั้งละจำนวนมาก")
        if kb.get("results"):
            parts.append("ข้อมูลเพิ่มเติมจากคลังความรู้ กฟผ.:" if parts else "ข้อมูลที่ค้นพบจากคลังความรู้ กฟผ.:")
            for r in kb["results"][:3]:
                parts.append(f"• {r['title']}: {r['snippet']}")
        else:
            parts.append("ยังไม่พบข้อมูลตรงคำถามในฐานข้อมูล กฟผ. ลองถามเกี่ยวกับ ฉลากเบอร์ 5, หลอด LED, พัดลม, ตู้เย็น, การลดค่าไฟ หรือภารกิจวันนี้ครับ")

    citations = _collect_citations_from_tools(tools_log)
    return {
        "reply": "\n".join(parts),
        "provider": "local_grounded_agent",
        "tools_used": [{"tool": t["tool"], "args": t["args"]} for t in tools_log],
        "citations": citations,
        "suggested_actions": [
            {"label": "ดูภารกิจวันนี้", "route": "quests"},
            {"label": "สแกนฉลากเบอร์ 5", "route": "scanner"},
            {"label": "เปิดเครื่องคำนวณผลกระทบ", "route": "impact"},
        ],
    }


def _to_gemini_tools() -> list[dict]:
    decls = []
    for t in TOOL_SCHEMAS:
        decls.append({"name": t["name"], "description": t["description"], "parameters": t["parameters"]})
    return [{"functionDeclarations": decls}]


def _to_openai_tools() -> list[dict]:
    return [{"type": "function", "function": t} for t in TOOL_SCHEMAS]


async def run_ai_agent(db: Session, user: User, message: str, last_scan: Optional[dict] = None) -> dict:
    """Execute Tool-Calling AI Agent via Gemini, OpenAI-compatible API, or Local Grounded Agent."""
    provider = active_ai_provider()
    if provider == "local":
        return _run_local_grounded_agent(db, user, message, last_scan=last_scan)

    tools_log: list[dict] = []
    context_note = f"ผู้ใช้งานชื่อ '{user.display_name}' (user_id={user.id})"
    if last_scan:
        context_note += f"\nข้อมูลภาพสแกนล่าสุดของผู้ใช้: {json.dumps(last_scan, ensure_ascii=False)}"

    try:
        async with httpx.AsyncClient(timeout=35.0) as client:
            if provider == "gemini":
                url = f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_MODEL}:generateContent"
                contents: list[dict] = [
                    {"role": "user", "parts": [{"text": f"{context_note}\n\nคำถามผู้ใช้: {message}"}]}
                ]
                for _step in range(4):
                    payload = {
                        "systemInstruction": {"parts": [{"text": SYSTEM_PROMPT_TH}]},
                        "contents": contents,
                        "tools": _to_gemini_tools(),
                        "generationConfig": {"temperature": 0.2},
                    }
                    r = await client.post(url, params={"key": GEMINI_API_KEY}, json=payload)
                    r.raise_for_status()
                    cand = r.json()["candidates"][0]["content"]
                    parts = cand.get("parts", [])
                    fn_calls = [p["functionCall"] for p in parts if "functionCall" in p]
                    if not fn_calls:
                        reply_text = "".join(p.get("text", "") for p in parts).strip()
                        return {
                            "reply": reply_text or "ไม่สามารถสร้างคำตอบได้ในขณะนี้",
                            "provider": f"gemini:{GEMINI_MODEL}",
                            "tools_used": [{"tool": t["tool"], "args": t["args"]} for t in tools_log],
                            "citations": _collect_citations_from_tools(tools_log),
                            "suggested_actions": [
                                {"label": "ดูภารกิจวันนี้", "route": "quests"},
                                {"label": "สแกนฉลากเบอร์ 5", "route": "scanner"},
                            ],
                        }
                    contents.append(cand)
                    resp_parts = []
                    for fc in fn_calls:
                        name = fc["name"]
                        args = fc.get("args") or {}
                        res = execute_tool(db, user.id, name, args)
                        tools_log.append({"tool": name, "args": args, "result": res})
                        resp_parts.append({"functionResponse": {"name": name, "response": {"content": res}}})
                    contents.append({"role": "user", "parts": resp_parts})

            elif provider == "openai":
                messages: list[dict] = [
                    {"role": "system", "content": SYSTEM_PROMPT_TH + "\n" + context_note},
                    {"role": "user", "content": message},
                ]
                for _step in range(4):
                    payload = {
                        "model": OPENAI_MODEL,
                        "temperature": 0.2,
                        "messages": messages,
                        "tools": _to_openai_tools(),
                    }
                    r = await client.post(
                        f"{OPENAI_BASE_URL}/chat/completions",
                        headers={"Authorization": f"Bearer {OPENAI_API_KEY}"},
                        json=payload,
                    )
                    r.raise_for_status()
                    msg_obj = r.json()["choices"][0]["message"]
                    tcalls = msg_obj.get("tool_calls") or []
                    if not tcalls:
                        return {
                            "reply": (msg_obj.get("content") or "").strip(),
                            "provider": f"openai:{OPENAI_MODEL}",
                            "tools_used": [{"tool": t["tool"], "args": t["args"]} for t in tools_log],
                            "citations": _collect_citations_from_tools(tools_log),
                            "suggested_actions": [
                                {"label": "ดูภารกิจวันนี้", "route": "quests"},
                                {"label": "สแกนฉลากเบอร์ 5", "route": "scanner"},
                            ],
                        }
                    messages.append(msg_obj)
                    for tc in tcalls:
                        name = tc["function"]["name"]
                        args = json.loads(tc["function"].get("arguments") or "{}")
                        res = execute_tool(db, user.id, name, args)
                        tools_log.append({"tool": name, "args": args, "result": res})
                        messages.append(
                            {
                                "role": "tool",
                                "tool_call_id": tc["id"],
                                "content": json.dumps(res, ensure_ascii=False),
                            }
                        )
    except Exception:
        # Graceful transparent fallback to local grounded agent using SQLite tools
        fallback = _run_local_grounded_agent(db, user, message, last_scan=last_scan)
        fallback["provider"] = "local_grounded_fallback"
        return fallback

    return _run_local_grounded_agent(db, user, message, last_scan=last_scan)
