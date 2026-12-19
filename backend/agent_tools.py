"""All 11 Required AI Agent Tools backed strictly by SQLite + Deterministic Calculator."""
from __future__ import annotations

import json
import math
import threading
from collections import Counter
import re
from typing import Any, Optional

from sqlalchemy import func
from sqlalchemy.orm import Session

from backend.calculator import (
    calculate_bill_comparison,
    calculate_reduction_by_hours,
    calculate_usage_and_impact,
    get_energy_constants,
)
from backend.mission_service import ensure_daily_missions, get_or_create_daily_goal, serialize_daily_mission
from backend.models import (
    EgatAppliance,
    EgatCarbonFactor,
    EgatKnowledge,
    EgatProduct,
    EnergyRecord,
    ImpactRecord,
    QuizQuestion,
    UserAppliance,
)


KNOWLEDGE_TERMS = [
        "เครื่องปรับอากาศ",
        "แอร์",
        "หลอด LED",
        "หลอดไฟ",
        "LED",
        "CFL",
        "พัดลม",
        "ตู้เย็น",
        "โทรทัศน์",
        "ทีวี",
        "หม้อหุงข้าว",
        "เครื่องซักผ้า",
        "เครื่องทำน้ำอุ่น",
        "เบอร์ 5",
        "ฉลาก",
        "ค่าไฟ",
        "คาร์บอน",
        "ประหยัดไฟ",
        "แสงธรรมชาติ",
        "V2G",
        "EV",
        "โซลาร์",
        "พลังงานสะอาด",
        "รีไซเคิล",
        "นิวเคลียร์",
        "มิเตอร์",
        "Inverter",
        "BTU",
    ]

KNOWLEDGE_TERMS += ["พลังงานลม","แสงอาทิตย์","หลอดตะเกียบ","พลังงานน้ำ","ก๊าซเรือนกระจก",
                    "ชีวมวล","โซลาร์เซลล์","แบตเตอรี่","พลังงานหมุนเวียน","ลดค่าไฟ","เตารีด",
                    "ประหยัดพลังงาน","เครื่องฟอกอากาศ","กาต้มน้ำ","ไฟฟ้าพลังน้ำ","หม้อแปลง"]


def _tokenize_thai_simple(query: str) -> list[str]:
    q = (query or "").strip()
    found = [t for t in KNOWLEDGE_TERMS if t.lower() in q.lower()]
    # Map common Thai slang to DB words
    if "แอร์" in found and "เครื่องปรับอากาศ" not in found:
        found.append("เครื่องปรับอากาศ")
    if "ทีวี" in found and "โทรทัศน์" not in found:
        found.append("โทรทัศน์")
    if not found:
        parts = [p for p in re.split(r"[\s,?!./]+", q) if len(p) >= 2]
        found = parts[:4]
    return list(dict.fromkeys(found))


_BASE_VOCAB = frozenset(t.casefold() for t in KNOWLEDGE_TERMS)
_knowledge_cache_lock = threading.Lock()
_knowledge_cache: dict[str, Any] = {"key": None, "entry": None}


def _get_knowledge_index(db: Session) -> dict[str, Any]:
    bind = db.get_bind()
    db_url = str(bind.url) if bind is not None else ""
    count, max_id = db.query(func.count(EgatKnowledge.id), func.max(EgatKnowledge.id)).one()
    cache_key = (db_url, int(count or 0), int(max_id or 0))
    with _knowledge_cache_lock:
        if _knowledge_cache["key"] == cache_key and _knowledge_cache["entry"] is not None:
            return _knowledge_cache["entry"]

    rows = db.query(EgatKnowledge).all()
    base_freq: Counter[str] = Counter()
    docs: list[tuple[str, str, str, str, Optional[str], Optional[str], Optional[str], dict[str, int]]] = []
    postings: dict[str, list[int]] = {}
    for idx, row in enumerate(rows):
        title_raw = row.title or ""
        text_raw = row.text or ""
        title_cf = title_raw.casefold()
        text_cf = text_raw.casefold()
        base_counts = {
            t: 4 * title_cf.count(t) + text_cf.count(t)
            for t in _BASE_VOCAB
            if t in title_cf or t in text_cf
        }
        base_freq.update(base_counts.keys())
        for t in base_counts:
            postings.setdefault(t, []).append(idx)
        docs.append((title_raw, text_raw, title_cf, text_cf, row.url, row.topic, row.source_file, base_counts))

    total_docs = len(rows)
    base_idf = {t: 1 + math.log((total_docs + 1) / (1 + base_freq[t])) for t in _BASE_VOCAB}
    base_doc_norms = [
        math.sqrt(sum(((1 + math.log(n)) * base_idf[t]) ** 2 for t, n in d[7].items()))
        for d in docs
    ]
    entry = {
        "total_docs": total_docs,
        "docs": docs,
        "base_freq": base_freq,
        "base_idf": base_idf,
        "base_doc_norms": base_doc_norms,
        "postings": postings,
    }
    with _knowledge_cache_lock:
        _knowledge_cache["key"] = cache_key
        _knowledge_cache["entry"] = entry
    return entry


def search_egat_knowledge(db: Session, query: str, limit: int = 4) -> dict:
    """Tool 1: Retrieve grounded EGAT articles from CSV 1 & CSV 4."""
    terms = _tokenize_thai_simple(query)
    if not terms:
        return {"query": query, "results": [], "note": "กรุณาระบุคำค้นหาเพิ่มเติม"}

    # TF-IDF cosine on energy vocabulary, with title matches weighted higher.
    wanted = {t.casefold() for t in terms if len(t) >= 2}
    if not wanted:
        return {"query": query, "results": [], "count": 0}

    index = _get_knowledge_index(db)
    total_docs = index["total_docs"]
    if total_docs == 0:
        return {"query": query, "terms_matched": terms, "count": 0, "results": []}

    docs = index["docs"]
    extra = {t.casefold() for t in terms} - _BASE_VOCAB
    scored = []

    if not extra:
        idf = index["base_idf"]
        qnorm = math.sqrt(sum(idf[t] ** 2 for t in wanted))
        cand_indices: set[int] = set()
        for t in wanted:
            cand_indices.update(index["postings"].get(t, ()))
        for idx in cand_indices:
            d = docs[idx]
            norm = index["base_doc_norms"][idx]
            if not norm or not qnorm:
                continue
            counts = d[7]
            dot = sum((1 + math.log(counts[t])) * idf[t] * idf[t] for t in wanted if t in counts)
            similarity = dot / (norm * qnorm)
            if similarity >= 0.24:
                scored.append((similarity, d))
    else:
        extra_freq: Counter[str] = Counter()
        matched_docs = []
        for d in docs:
            title_cf, text_cf, base_counts = d[2], d[3], d[7]
            extra_counts = {
                t: 4 * title_cf.count(t) + text_cf.count(t)
                for t in extra
                if t in title_cf or t in text_cf
            }
            if extra_counts:
                extra_freq.update(extra_counts.keys())
            if wanted.intersection(base_counts) or wanted.intersection(extra_counts):
                merged = {**base_counts, **extra_counts} if extra_counts else base_counts
                matched_docs.append((d, merged))
        idf = {
            **index["base_idf"],
            **{t: 1 + math.log((total_docs + 1) / (1 + extra_freq[t])) for t in extra},
        }
        qnorm = math.sqrt(sum(idf[t] ** 2 for t in wanted))
        for d, counts in matched_docs:
            v = {t: (1 + math.log(n)) * idf[t] for t, n in counts.items()}
            norm = math.sqrt(sum(x * x for x in v.values()))
            if not norm or not qnorm:
                continue
            similarity = sum(v.get(t, 0.0) * idf[t] for t in wanted) / (norm * qnorm)
            if similarity >= 0.24:
                scored.append((similarity, d))

    scored.sort(key=lambda x: x[0], reverse=True)
    results = []
    seen_urls = set()
    for _score, d in scored:
        title, text_raw, _tcf, _xcf, url, topic, source_file, _bc = d
        if url in seen_urls and len(results) < limit:
            continue
        seen_urls.add(url)
        snippet = re.sub(r"\s+", " ", text_raw).strip()
        if len(snippet) > 300:
            folded = snippet.casefold()
            start = max(0, min((folded.index(t) for t in wanted if t in folded), default=0) - 70)
            snippet = ("…" if start else "") + snippet[start:start + 300] + ("…" if start + 300 < len(snippet) else "")
        results.append(
            {
                "title": title,
                "snippet": snippet,
                "similarity": round(_score, 3),
                "url": url,
                "topic": topic,
                "source_file": source_file,
            }
        )
        if len(results) >= limit:
            break
    return {"query": query, "terms_matched": terms, "count": len(results), "results": results}


def search_appliance_database(db: Session, appliance: str, brand: Optional[str] = None, model: Optional[str] = None) -> dict:
    """Tool 2: Search EGAT appliances (CSV 2), carbon factors (CSV 3), and verified Label 5 products."""
    q_text = (appliance or "").strip()
    alias_map = {
        "แอร์": "เครื่องปรับอากาศ",
        "ทีวี": "โทรทัศน์",
        "หลอด LED": "หลอดไฟ",
        "LED": "หลอดไฟ",
        "หลอดตะเกียบ": "หลอดไฟ",
        "ตู้เย็น": "ตู้เย็น (2 ประตู)",
    }
    normalized = alias_map.get(q_text, q_text)

    # Check exact model match in egat_products first
    exact_product = None
    if model:
        pq = db.query(EgatProduct).filter(EgatProduct.model.isnot(None))
        exact_product = pq.filter(func.lower(EgatProduct.model) == model.strip().lower()).first()
        if exact_product and brand and exact_product.brand and brand.strip().lower() != exact_product.brand.lower():
            exact_product = None

    app_rows = (
        db.query(EgatAppliance)
        .filter(
            (EgatAppliance.appliance_th.contains(normalized))
            | (EgatAppliance.option.contains(q_text))
        )
        .limit(10)
        .all()
    )
    cf_rows = (
        db.query(EgatCarbonFactor)
        .filter(
            EgatCarbonFactor.factor_type == "electricity",
            (EgatCarbonFactor.item_th.contains(normalized)) | (EgatCarbonFactor.option.contains(q_text)),
            ~EgatCarbonFactor.option.contains("ไม่ระบุชนิด"),
        )
        .limit(6)
        .all()
    )
    cat_product = (
        db.query(EgatProduct)
        .filter(
            EgatProduct.model.is_(None),
            (EgatProduct.category_th.contains(q_text)) | (EgatProduct.category_th.contains(normalized)),
        )
        .first()
    )

    model_status = "exact_model_found" if exact_product else ("model_not_found_in_db" if model else "category_search")
    model_message = (
        f"พบรุ่น {exact_product.brand} {exact_product.model} ในฐานข้อมูล กฟผ."
        if exact_product
        else ("ไม่พบข้อมูลรุ่นนี้ในฐานข้อมูล" if model else None)
    )

    return {
        "query": appliance,
        "brand": brand,
        "model": model,
        "model_verification_status": model_status,
        "model_message": model_message,
        "exact_product": (
            {
                "id": exact_product.id,
                "category_th": exact_product.category_th,
                "brand": exact_product.brand,
                "model": exact_product.model,
                "kwh_per_year_ref": exact_product.kwh_per_year_ref,
                "baht_per_year_ref": exact_product.baht_per_year_ref,
                "label5_stars": exact_product.label5_stars,
                "source_note": exact_product.source_note,
                "source_url": exact_product.source_url,
            }
            if exact_product
            else None
        ),
        "category_reference": (
            {
                "id": cat_product.id,
                "category_th": cat_product.category_th,
                "watt_reference": cat_product.watt_reference,
                "kwh_per_year_ref": cat_product.kwh_per_year_ref,
                "baht_per_year_ref": cat_product.baht_per_year_ref,
                "data_status": cat_product.data_status,
                "source_note": cat_product.source_note,
                "source_url": cat_product.source_url,
            }
            if cat_product
            else None
        ),
        "csv2_samples": [
            {
                "household_id": a.household_id,
                "appliance_th": a.appliance_th,
                "option": a.option,
                "watt_each": a.watt_each,
                "hours_per_day": a.hours_per_day,
                "has_label5": a.has_label5,
                "label5_stars": a.label5_stars,
                "kwh_per_month_est": a.kwh_per_month_est,
                "label5_alternative": a.label5_alternative,
                "kwh_per_year_saving": a.kwh_per_year_saving,
                "baht_per_year_saving": a.baht_per_year_saving,
                "co2_kg_per_year_saving": a.co2_kg_per_year_saving,
            }
            for a in app_rows[:5]
        ],
        "csv3_defaults": [
            {
                "item_th": c.item_th,
                "option": c.option,
                "watt": c.watt,
                "hours_per_day": c.hours_per_day,
                "kwh_per_year": c.kwh_per_year,
                "co2_kg_per_year": c.co2_kg_per_year,
            }
            for c in cf_rows[:4]
        ],
        "source_files": ["idea2-electricity-usage-agent.csv", "idea3-carbon-footprint.csv"],
    }


def analyze_appliance_image_tool(db: Session, image_summary: Optional[dict] = None) -> dict:
    """Tool 3: Wrapper exposing the last/current vision scan verification status to the AI Agent."""
    if not image_summary:
        return {
            "status": "no_image_provided",
            "message": "ยังไม่มีภาพถ่ายอุปกรณ์ กรุณาใช้ปุ่มสแกนด้านล่างเพื่อถ่ายรูปหรืออัปโหลดภาพฉลากเบอร์ 5",
        }
    return image_summary


def get_user_appliances(db: Session, user_id: int) -> dict:
    """Tool 4: Return the user's configured household appliances."""
    rows = db.query(UserAppliance).filter(UserAppliance.user_id == user_id).all()
    return {
        "user_id": user_id,
        "count": len(rows),
        "appliances": [
            {
                "appliance_th": r.appliance_th,
                "quantity": r.quantity,
                "estimated_watt": r.estimated_watt,
                "hours_per_day": r.hours_per_day,
                "has_label5": r.has_label5,
                "label5_stars": r.label5_stars,
            }
            for r in rows
        ],
    }


def get_user_energy_history(db: Session, user_id: int) -> dict:
    """Tool 5: Return user's bill/meter records and segregated impact totals."""
    recs = (
        db.query(EnergyRecord)
        .filter(EnergyRecord.user_id == user_id)
        .order_by(EnergyRecord.period_label.desc())
        .limit(6)
        .all()
    )
    impacts = db.query(ImpactRecord).filter(ImpactRecord.user_id == user_id).all()
    grouped = {
        "POTENTIAL": {"kwh": 0.0, "baht": 0.0, "co2": 0.0},
        "ESTIMATED": {"kwh": 0.0, "baht": 0.0, "co2": 0.0},
        "METER_BILL": {"kwh": 0.0, "baht": 0.0, "co2": 0.0},
    }
    for i in impacts:
        if i.impact_group in grouped:
            grouped[i.impact_group]["kwh"] += i.kwh_saved
            grouped[i.impact_group]["baht"] += i.baht_saved
            grouped[i.impact_group]["co2"] += i.co2_kg_saved
    for g in grouped.values():
        g["kwh"] = round(g["kwh"], 3)
        g["baht"] = round(g["baht"], 2)
        g["co2"] = round(g["co2"], 3)

    return {
        "billing_records": [
            {
                "period_label": r.period_label,
                "kwh_used": r.kwh_used,
                "days_in_period": r.days_in_period,
                "daily_kwh": r.daily_kwh,
                "reduction_percent": r.reduction_percent,
                "evidence_level": r.evidence_level,
            }
            for r in recs
        ],
        "segregated_impacts": grouped,
        "note": "ผลกระทบทั้ง 3 กลุ่มแยกจากกันอย่างชัดเจน ไม่นำมารวมกันเพื่อป้องกันการนับซ้ำ",
    }


def recommend_daily_missions(db: Session, user_id: int) -> dict:
    """Tool 6: Return today's available missions tailored to the user's appliances."""
    goal = get_or_create_daily_goal(db, user_id)
    dms = ensure_daily_missions(db, user_id)
    available = [serialize_daily_mission(db, dm, goal) for dm in dms if dm.status == "AVAILABLE"]
    return {
        "goal_date": goal.goal_date,
        "completed_count": goal.completed_count,
        "target_count": goal.target_count,
        "action_completed_count": goal.action_completed_count,
        "recommended": available[:3],
        "all_available_count": len(available),
    }


def generate_energy_quiz(db: Session, topic: Optional[str] = None) -> dict:
    """Tool 7: Pull a verified 4-choice energy quiz grounded in CSV 1/3/4."""
    q = db.query(QuizQuestion)
    if topic:
        filtered = q.filter(QuizQuestion.topic.contains(topic)).first()
        if filtered:
            row = filtered
        else:
            row = q.first()
    else:
        row = q.first()
    if not row:
        return {"error": "ไม่พบคำถามควิซในฐานข้อมูล"}
    return {
        "id": row.id,
        "code": row.code,
        "topic": row.topic,
        "question_th": row.question_th,
        "options": json.loads(row.options_json),
        "explanation_th": row.explanation_th,
        "source_title": row.source_title,
        "source_url": row.source_url,
        "source_file": row.source_file,
    }


def calculate_energy_usage_tool(db: Session, data: dict) -> dict:
    """Tool 8: Deterministic electricity usage calculator."""
    watt = float(data.get("watt", 0))
    hours = float(data.get("hours", 1))
    quantity = float(data.get("quantity", 1))
    days = int(data.get("days", 1))
    return calculate_usage_and_impact(db, watt=watt, hours=hours, quantity=quantity, days=days)


def calculate_carbon_impact_tool(db: Session, data: dict) -> dict:
    """Tool 9: Deterministic carbon & cost reduction calculator."""
    if "previous_kwh" in data and "current_kwh" in data:
        return calculate_bill_comparison(
            db,
            previous_kwh=float(data["previous_kwh"]),
            previous_days=int(data.get("previous_days", 30)),
            current_kwh=float(data["current_kwh"]),
            current_days=int(data.get("current_days", 30)),
        )
    watt = float(data.get("watt", 0))
    hours_reduced = float(data.get("hours_reduced", data.get("hours", 1)))
    quantity = float(data.get("quantity", 1))
    days = int(data.get("days", 1))
    return calculate_reduction_by_hours(db, watt=watt, hours_reduced=hours_reduced, quantity=quantity, days=days)


def suggest_energy_saving_plan(
    db: Session,
    user_id: int,
    target_baht_month: float = 200.0,
    exclude_ac: bool = False,
) -> dict:
    """Tool 10: Build a grounded monthly saving plan using user's appliances + CSV 2/3 constants."""
    consts = get_energy_constants(db)
    target_baht = max(1.0, float(target_baht_month))
    target_kwh_month = target_baht / consts.reference_price
    target_kwh_day = target_kwh_month / 30.0
    target_co2_month = target_kwh_month * consts.emission_factor

    user_apps = db.query(UserAppliance).filter(UserAppliance.user_id == user_id).all()
    owned_names = {a.appliance_th for a in user_apps}
    has_ac = (not exclude_ac) and (any("เครื่องปรับอากาศ" in n or "แอร์" in n for n in owned_names) or (not owned_names))

    # Pull realistic wattage benchmarks directly from CSV 3 (avoid 'ไม่ระบุชนิด' thermal W row for AC)
    def _w(name: str, default_fallback: float) -> float:
        q = db.query(EgatCarbonFactor).filter(EgatCarbonFactor.factor_type == "electricity", EgatCarbonFactor.item_th == name)
        if name == "เครื่องปรับอากาศ":
            r = q.filter(EgatCarbonFactor.option.contains("12000 BTU Fixed Speed เบอร์ 5 1 ดาว")).first()
            if r and r.watt:
                return float(r.watt)
        r = q.filter(~EgatCarbonFactor.option.contains("ไม่ระบุชนิด")).first() or q.first()
        return float(r.watt) if r and r.watt else default_fallback

    steps = []
    covered_kwh = 0.0
    if has_ac and (not owned_names or "เครื่องปรับอากาศ" in owned_names):
        ac_w = _w("เครื่องปรับอากาศ", 875.0)
        res = calculate_reduction_by_hours(db, ac_w, 1.5, 1, days=30)
        steps.append(
            {
                "action": "ลดเวลาเปิดเครื่องปรับอากาศลงวันละ 1.5 ชม. (เช่น ตั้งเวลาปิดก่อนตื่นนอน)",
                "watt_ref": ac_w,
                "saved_kwh_month": round(res["saved_kwh"], 2),
                "saved_baht_month": round(res["saved_baht"], 2),
                "saved_co2_month": round(res["saved_carbon_kg"], 2),
                "source_file": "idea3-carbon-footprint.csv",
            }
        )
        covered_kwh += res["saved_kwh"]

    if not owned_names or any("พัดลม" in n for n in owned_names):
        fan_w = _w("พัดลม", 50.0)
        res = calculate_reduction_by_hours(db, fan_w, 2.0, 1, days=30)
        steps.append(
            {
                "action": "ปิดพัดลมเมื่อไม่มีคนอยู่ห้องวันละ 2 ชม.",
                "watt_ref": fan_w,
                "saved_kwh_month": round(res["saved_kwh"], 2),
                "saved_baht_month": round(res["saved_baht"], 2),
                "saved_co2_month": round(res["saved_carbon_kg"], 2),
                "source_file": "idea3-carbon-footprint.csv",
            }
        )
        covered_kwh += res["saved_kwh"]

    if not owned_names or any("หลอด" in n for n in owned_names):
        led_w = _w("หลอดไฟ", 7.0)
        res = calculate_reduction_by_hours(db, led_w, 4.0, 2, days=30)
        steps.append(
            {
                "action": "ใช้แสงธรรมชาติแทนหลอด LED 2 หลอด วันละ 4 ชม.",
                "watt_ref": led_w,
                "saved_kwh_month": round(res["saved_kwh"], 2),
                "saved_baht_month": round(res["saved_baht"], 2),
                "saved_co2_month": round(res["saved_carbon_kg"], 2),
                "source_file": "idea3-carbon-footprint.csv",
            }
        )
        covered_kwh += res["saved_kwh"]

    if not owned_names or any("โทรทัศน์" in n for n in owned_names):
        tv_w = _w("โทรทัศน์", 100.0)
        res = calculate_reduction_by_hours(db, tv_w, 2.0, 1, days=30)
        steps.append(
            {
                "action": "ลดเวลาเปิดโทรทัศน์ทิ้งไว้วันละ 2 ชม.",
                "watt_ref": tv_w,
                "saved_kwh_month": round(res["saved_kwh"], 2),
                "saved_baht_month": round(res["saved_baht"], 2),
                "saved_co2_month": round(res["saved_carbon_kg"], 2),
                "source_file": "idea3-carbon-footprint.csv",
            }
        )
        covered_kwh += res["saved_kwh"]

    if not owned_names or any("หม้อหุงข้าว" in n for n in owned_names):
        rice_w = _w("หม้อหุงข้าว", 490.0)
        steps.append(
            {
                "action": f"ไม่เสียบปลั๊กหม้อหุงข้าวอุ่นทิ้งไว้ทั้งวัน (กำลังไฟช่วงหุงอ้างอิง {rice_w:g} W — ผลประหยัดจริงขึ้นกับกำลังไฟโหมดอุ่น)",
                "watt_ref": rice_w,
                "saved_kwh_month": None,
                "saved_baht_month": None,
                "saved_co2_month": None,
                "source_file": "idea2-electricity-usage-agent.csv",
            }
        )

    # Check gap if non-AC user wants 200 baht/month saving
    covered_baht = round(covered_kwh * consts.reference_price, 2)
    shortfall_baht = max(0.0, round(target_baht - covered_baht, 2))

    # Also suggest Label No. 5 upgrade option from CSV 2 if exists
    upgrade_tip = None
    if has_ac:
        alt = (
            db.query(EgatAppliance)
            .filter(EgatAppliance.appliance_th == "เครื่องปรับอากาศ", EgatAppliance.kwh_per_year_saving.isnot(None))
            .order_by(EgatAppliance.kwh_per_year_saving.desc())
            .first()
        )
        if alt:
            upgrade_tip = {
                "appliance": alt.appliance_th,
                "example_model": alt.label5_alternative,
                "saving_baht_per_year": round(alt.baht_per_year_saving or 0.0, 0),
                "saving_baht_per_month_est": round((alt.baht_per_year_saving or 0.0) / 12.0, 0),
                "source": f"idea2-electricity-usage-agent.csv ({alt.household_id})",
            }

    return {
        "target_baht_month": target_baht,
        "target_kwh_month": round(target_kwh_month, 2),
        "target_kwh_day": round(target_kwh_day, 2),
        "target_co2_month_kg": round(target_co2_month, 2),
        "covered_by_behavior_kwh": round(covered_kwh, 2),
        "covered_by_behavior_baht": covered_baht,
        "shortfall_baht": shortfall_baht,
        "has_ac": has_ac,
        "steps": steps,
        "upgrade_alternative_sample": upgrade_tip,
        "impact_group": "POTENTIAL",
        "constants_used": f"{consts.reference_price:g} {consts.price_unit}, {consts.emission_factor} {consts.emission_unit}",
    }


def compare_products(db: Session, product_a: str, product_b: str, hours_per_day: float = 5.0) -> dict:
    """Tool 11: Compare two appliances or Label 5 options using grounded CSV 2/3 records."""
    def _lookup(term: str) -> Optional[dict]:
        clean = (term or "").strip()
        if not clean:
            return None
        p = db.query(EgatProduct).filter(
            (EgatProduct.model.ilike(f"%{clean}%")) | (EgatProduct.category_th.contains(clean))
        ).first()
        cf = db.query(EgatCarbonFactor).filter(
            EgatCarbonFactor.factor_type == "electricity",
            (EgatCarbonFactor.item_th.contains(clean)) | (EgatCarbonFactor.option.contains(clean)),
            ~EgatCarbonFactor.option.contains("ไม่ระบุชนิด"),
        ).first()
        app = db.query(EgatAppliance).filter(
            (EgatAppliance.option.contains(clean)) | (EgatAppliance.appliance_th.contains(clean))
        ).first()

        if app:
            return {
                "label": f"{app.appliance_th} — {app.option}",
                "watt": app.watt_each,
                "kwh_year": app.kwh_per_year_now,
                "source": f"idea2-electricity-usage-agent.csv ({app.household_id})",
            }
        if cf and cf.watt:
            return {
                "label": f"{cf.item_th} ({cf.option})",
                "watt": cf.watt,
                "kwh_year": cf.kwh_per_year,
                "source": "idea3-carbon-footprint.csv",
            }
        if p and p.watt_reference:
            return {
                "label": f"{p.category_th}" + (f" {p.brand} {p.model}" if p.model else ""),
                "watt": p.watt_reference,
                "kwh_year": p.kwh_per_year_ref,
                "source": p.source_note,
            }
        return None

    a = _lookup(product_a)
    b = _lookup(product_b)
    if not a or not b:
        return {
            "compared": False,
            "product_a": a,
            "product_b": b,
            "message": "ไม่พบข้อมูลครบทั้ง 2 รายการในฐานข้อมูล กฟผ. กรุณาระบุชื่อประเภทหรือรุ่นที่มีอยู่ในระบบ",
        }

    consts = get_energy_constants(db)
    a_calc = calculate_usage_and_impact(db, a["watt"], hours_per_day, 1, days=365)
    b_calc = calculate_usage_and_impact(db, b["watt"], hours_per_day, 1, days=365)
    diff_kwh = a_calc["energy_kwh"] - b_calc["energy_kwh"]
    return {
        "compared": True,
        "hours_per_day_assumed": hours_per_day,
        "product_a": {**a, "annual_kwh": a_calc["energy_kwh"], "annual_baht": a_calc["cost_baht"], "annual_co2": a_calc["carbon_kg"]},
        "product_b": {**b, "annual_kwh": b_calc["energy_kwh"], "annual_baht": b_calc["cost_baht"], "annual_co2": b_calc["carbon_kg"]},
        "diff_kwh_year": round(diff_kwh, 2),
        "diff_baht_year": round(diff_kwh * consts.reference_price, 2),
        "diff_co2_year": round(diff_kwh * consts.emission_factor, 2),
        "more_efficient": b["label"] if diff_kwh > 0 else (a["label"] if diff_kwh < 0 else "เท่ากัน"),
        "source_files": [a["source"], b["source"], "idea3-carbon-footprint.csv"],
    }


# OpenAI-compatible JSON Schema tool declarations (also convertible to Gemini functionDeclarations)
TOOL_SCHEMAS = [
    {
        "name": "search_egat_knowledge",
        "description": "ค้นหาบทความและความรู้ด้านการประหยัดพลังงานและฉลากเบอร์ 5 จากฐานข้อมูล กฟผ. (CSV 1 และ CSV 4)",
        "parameters": {
            "type": "object",
            "properties": {"query": {"type": "string", "description": "คำค้นหาภาษาไทยหรืออังกฤษ"}},
            "required": ["query"],
        },
    },
    {
        "name": "search_appliance_database",
        "description": "ค้นหาข้อมูลเครื่องใช้ไฟฟ้า กำลังไฟ และรุ่นผลิตภัณฑ์เบอร์ 5 จาก CSV 2, CSV 3 และ EcoDex",
        "parameters": {
            "type": "object",
            "properties": {
                "appliance": {"type": "string", "description": "ประเภทเครื่องใช้ไฟฟ้า เช่น เครื่องปรับอากาศ หลอดไฟ พัดลม ตู้เย็น"},
                "brand": {"type": "string"},
                "model": {"type": "string"},
            },
            "required": ["appliance"],
        },
    },
    {
        "name": "get_user_appliances",
        "description": "ดึงรายการเครื่องใช้ไฟฟ้าที่ผู้ใช้ระบุว่ามีอยู่จริงในบ้านหรือหอพัก",
        "parameters": {"type": "object", "properties": {}},
    },
    {
        "name": "get_user_energy_history",
        "description": "ดึงประวัติบิลค่าไฟและผลกระทบด้านพลังงานที่แยกตามกลุ่ม POTENTIAL/ESTIMATED/METER_BILL",
        "parameters": {"type": "object", "properties": {}},
    },
    {
        "name": "recommend_daily_missions",
        "description": "แนะนำภารกิจประจำวันนี้ที่เหมาะกับเครื่องใช้ไฟฟ้าของผู้ใช้",
        "parameters": {"type": "object", "properties": {}},
    },
    {
        "name": "generate_energy_quiz",
        "description": "สุ่มคำถามควิซ 4 ตัวเลือกพร้อมคำอธิบายและแหล่งอ้างอิง กฟผ.",
        "parameters": {"type": "object", "properties": {"topic": {"type": "string"}}},
    },
    {
        "name": "calculate_energy_usage",
        "description": "คำนวณหน่วยไฟฟ้า ค่าไฟ และคาร์บอนด้วยสูตร Python Deterministic",
        "parameters": {
            "type": "object",
            "properties": {
                "watt": {"type": "number"},
                "hours": {"type": "number"},
                "quantity": {"type": "number"},
                "days": {"type": "integer"},
            },
            "required": ["watt", "hours"],
        },
    },
    {
        "name": "calculate_carbon_impact",
        "description": "คำนวณหน่วยไฟที่ลดได้ ค่าไฟที่ประหยัด และ CO2eq ด้วย Python Deterministic",
        "parameters": {
            "type": "object",
            "properties": {
                "watt": {"type": "number"},
                "hours_reduced": {"type": "number"},
                "quantity": {"type": "number"},
                "days": {"type": "integer"},
                "previous_kwh": {"type": "number"},
                "previous_days": {"type": "integer"},
                "current_kwh": {"type": "number"},
                "current_days": {"type": "integer"},
            },
        },
    },
    {
        "name": "suggest_energy_saving_plan",
        "description": "วางแผนประหยัดค่าไฟรายเดือนให้ถึงเป้าหมายโดยอ้างอิงอุปกรณ์ของผู้ใช้",
        "parameters": {
            "type": "object",
            "properties": {"target_baht_month": {"type": "number"}},
            "required": ["target_baht_month"],
        },
    },
    {
        "name": "compare_products",
        "description": "เปรียบเทียบการใช้พลังงานและค่าไฟระหว่างอุปกรณ์ 2 ชนิด",
        "parameters": {
            "type": "object",
            "properties": {
                "product_a": {"type": "string"},
                "product_b": {"type": "string"},
                "hours_per_day": {"type": "number"},
            },
            "required": ["product_a", "product_b"],
        },
    },
]


def execute_tool(db: Session, user_id: int, name: str, args: dict[str, Any]) -> Any:
    if name == "search_egat_knowledge":
        return search_egat_knowledge(db, str(args.get("query", "")))
    if name == "search_appliance_database":
        return search_appliance_database(
            db,
            str(args.get("appliance", "")),
            brand=args.get("brand"),
            model=args.get("model"),
        )
    if name == "analyze_appliance_image":
        return analyze_appliance_image_tool(db, args.get("image_summary"))
    if name == "get_user_appliances":
        return get_user_appliances(db, user_id)
    if name == "get_user_energy_history":
        return get_user_energy_history(db, user_id)
    if name == "recommend_daily_missions":
        return recommend_daily_missions(db, user_id)
    if name == "generate_energy_quiz":
        return generate_energy_quiz(db, args.get("topic"))
    if name == "calculate_energy_usage":
        return calculate_energy_usage_tool(db, args)
    if name == "calculate_carbon_impact":
        return calculate_carbon_impact_tool(db, args)
    if name == "suggest_energy_saving_plan":
        return suggest_energy_saving_plan(
            db,
            user_id,
            float(args.get("target_baht_month", 200)),
            exclude_ac=bool(args.get("exclude_ac", False)),
        )
    if name == "compare_products":
        return compare_products(db, str(args.get("product_a", "")), str(args.get("product_b", "")), float(args.get("hours_per_day", 5)))
    return {"error": f"Unknown tool: {name}"}
