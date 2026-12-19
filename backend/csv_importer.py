"""Idempotent UTF-8 BOM CSV Importer for EcoQuest SQLite DB.

Imports all 4 EGAT Hackathon CSV files:
1. idea1-energy-saving-assistant.csv (~1,038 rows) -> egat_knowledge
2. idea2-electricity-usage-agent.csv (~390 rows / 30 households) -> egat_households, egat_appliances, egat_products
3. idea3-carbon-footprint.csv (~158 rows) -> egat_carbon_factors
4. idea4-kids-clean-energy-chatbot.csv (~234 rows) -> egat_knowledge + quiz_questions

Also seeds the 27-category EGAT Label No. 5 taxonomy in `egat_products`,
clearly distinguishing categories with verified model data vs CSV reference vs coming soon,
plus grounded `missions` and `achievements`.

Can be safely re-run multiple times without creating duplicates.
"""
from __future__ import annotations

import csv
import hashlib
import json
import re
from pathlib import Path
from typing import Optional

from sqlalchemy.orm import Session

from backend.calculator import calculate_reduction_by_hours, get_energy_constants
from backend.config import ACTION_XP, DATA_DIR, DISCOVERY_XP, KNOWLEDGE_XP
from backend.models import (
    Achievement,
    EgatAppliance,
    EgatCarbonFactor,
    EgatHousehold,
    EgatKnowledge,
    EgatProduct,
    Mission,
    QuizQuestion,
)

# 27 EGAT Label No. 5 product categories taxonomy (ref: https://labelno5.egat.co.th/home/)
# Starting with 5 core categories with detailed real CSV data, plus remaining categories present in CSV or marked coming_soon
ECODEX_CATEGORIES = [
    ("led-lamp", "หลอด LED", "LED Lamp", "lightbulb", True, "หลอดไฟ"),
    ("air-conditioner", "เครื่องปรับอากาศ", "Air Conditioner", "air-vent", True, "เครื่องปรับอากาศ"),
    ("fan", "พัดลม", "Electric Fan", "fan", True, "พัดลม"),
    ("refrigerator", "ตู้เย็น", "Refrigerator", "refrigerator", True, "ตู้เย็น (2 ประตู)"),
    ("television", "โทรทัศน์", "Television", "tv", True, "โทรทัศน์"),
    ("rice-cooker", "หม้อหุงข้าว", "Rice Cooker", "cooking-pot", False, "หม้อหุงข้าว"),
    ("washing-machine", "เครื่องซักผ้า", "Washing Machine", "washing-machine", False, "เครื่องซักผ้า"),
    ("water-heater", "เครื่องทำน้ำอุ่น", "Water Heater", "flame", False, "เครื่องทำน้ำอุ่น"),
    ("water-pump", "เครื่องปั๊มน้ำ", "Water Pump", "droplets", False, "เครื่องปั๊มน้ำ"),
    ("electric-iron", "เตารีด", "Electric Iron", "shirt", False, "เตารีด"),
    ("electric-kettle", "กาต้มน้ำไฟฟ้า", "Electric Kettle", "coffee", False, "กาต้มน้ำไฟฟ้า"),
    ("microwave", "ไมโครเวฟ", "Microwave Oven", "microwave", False, "ไมโครเวฟ"),
    ("air-purifier", "เครื่องฟอกอากาศ", "Air Purifier", "wind", False, "เครื่องฟอกอากาศ"),
    ("water-dispenser", "เครื่องทำน้ำร้อนน้ำเย็น", "Water Dispenser", "cup-soda", False, "เครื่องทำน้ำร้อนน้ำเย็น"),
    ("display-freezer", "ตู้แช่เย็นแสดงสินค้า", "Display Chiller", "snowflake", False, "ตู้แช่เย็นแสดงสินค้า"),
    ("induction-cooker", "เตาไฟฟ้าแบบเหนี่ยวนำ", "Induction Cooker", "flame-kindling", False, "เตาไฟฟ้าแบบเหนี่ยวนำ"),
    ("electric-pan", "กระทะไฟฟ้า", "Electric Pan", "utensils", False, "กระทะไฟฟ้า"),
    ("thermo-pot", "กระติกน้ำร้อนไฟฟ้า", "Electric Thermo Pot", "thermometer", False, "กระติกน้ำร้อน"),
    ("hair-dryer", "เครื่องเป่าผม", "Hair Dryer", "sparkles", False, None),
    ("vacuum-cleaner", "เครื่องดูดฝุ่น", "Vacuum Cleaner", "trash-2", False, None),
    ("fluorescent-lamp", "หลอดฟลูออเรสเซนต์", "Fluorescent Lamp", "sun", False, None),
    ("street-light", "โคมไฟฟ้าถนน LED", "LED Street Light", "lamp", False, None),
    ("ballast", "บัลลาสต์อิเล็กทรอนิกส์", "Electronic Ballast", "cpu", False, None),
    ("motor", "มอเตอร์ไฟฟ้า", "Electric Motor", "cog", False, None),
    ("inverter-pump", "เครื่องสูบน้ำแบบหอยโข่ง", "Centrifugal Pump", "waves", False, None),
    ("ev-charger", "เครื่องอัดประจุยานยนต์ไฟฟ้า", "EV Charger", "battery-charging", False, None),
    ("energy-window", "กระจกและฉนวนกันความร้อน", "Thermal Glass & Insulation", "panel-top", False, None),
]


def _sha256(s: str) -> str:
    return hashlib.sha256(s.encode("utf-8")).hexdigest()


def _to_float(val: Optional[str]) -> Optional[float]:
    if val is None:
        return None
    s = str(val).strip().replace(",", "")
    if s == "":
        return None
    try:
        return float(s)
    except ValueError:
        return None


def _to_int(val: Optional[str]) -> Optional[int]:
    f = _to_float(val)
    return int(round(f)) if f is not None else None


def _to_bool(val: Optional[str]) -> Optional[bool]:
    if val is None:
        return None
    s = str(val).strip().lower()
    if s in ("true", "1", "yes", "ใช่"):
        return True
    if s in ("false", "0", "no", "ไม่ใช่"):
        return False
    return None


def _read_csv_rows(path: Path) -> list[dict]:
    if not path.exists():
        raise FileNotFoundError(f"ไม่พบไฟล์ข้อมูล CSV: {path}")
    with open(path, "r", encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        return [row for row in reader]


def import_idea1_knowledge(db: Session, path: Path) -> dict:
    rows = _read_csv_rows(path)
    existing = {h for (h,) in db.query(EgatKnowledge.content_hash).filter(EgatKnowledge.source_file == path.name).all()}
    inserted = 0
    for idx, r in enumerate(rows):
        title = (r.get("title") or "").strip()
        text = (r.get("text") or "").strip()
        url = (r.get("url") or "").strip()
        topic = (r.get("topic") or "general").strip() or "general"
        if not title and not text:
            continue
        h = _sha256(f"{path.name}|{title}|{url}|{text}")
        if h in existing:
            continue
        existing.add(h)
        db.add(
            EgatKnowledge(
                content_hash=h,
                source_file=path.name,
                title=title,
                text=text,
                url=url,
                topic=topic,
                chunk_index=idx,
            )
        )
        inserted += 1
    db.commit()
    return {"file": path.name, "csv_rows": len(rows), "inserted": inserted, "skipped_dups": len(rows) - inserted}


def import_idea4_knowledge(db: Session, path: Path) -> dict:
    rows = _read_csv_rows(path)
    existing = {h for (h,) in db.query(EgatKnowledge.content_hash).filter(EgatKnowledge.source_file == path.name).all()}
    inserted = 0
    for idx, r in enumerate(rows):
        title = (r.get("title") or "").strip()
        text = (r.get("text") or "").strip()
        url = (r.get("url") or "").strip()
        if not title and not text:
            continue
        h = _sha256(f"{path.name}|{title}|{url}|{text}")
        if h in existing:
            continue
        existing.add(h)
        db.add(
            EgatKnowledge(
                content_hash=h,
                source_file=path.name,
                title=title,
                text=text,
                url=url,
                topic="clean_energy_education",
                chunk_index=idx,
            )
        )
        inserted += 1
    db.commit()
    return {"file": path.name, "csv_rows": len(rows), "inserted": inserted, "skipped_dups": len(rows) - inserted}


def import_idea2_households_appliances(db: Session, path: Path) -> dict:
    rows = _read_csv_rows(path)
    existing_hh = {h for (h,) in db.query(EgatHousehold.household_id).all()}
    existing_app = {h for (h,) in db.query(EgatAppliance.row_hash).all()}
    hh_inserted = 0
    app_inserted = 0

    for idx, r in enumerate(rows):
        hid = (r.get("household_id") or "").strip()
        if not hid:
            continue
        if hid not in existing_hh:
            db.add(
                EgatHousehold(
                    household_id=hid,
                    home_type=(r.get("home_type") or "").strip(),
                    residents=_to_int(r.get("residents")) or 1,
                    region=(r.get("region") or "").strip(),
                    household_kwh_month_avg=_to_float(r.get("household_kwh_month_avg")) or 0.0,
                    household_kwh_month_max=_to_float(r.get("household_kwh_month_max")) or 0.0,
                    source_file=path.name,
                )
            )
            existing_hh.add(hid)
            hh_inserted += 1

        row_sig = json.dumps(r, sort_keys=True, ensure_ascii=False)
        rh = _sha256(f"{path.name}|{idx}|{row_sig}")
        # Use content signature without idx so re-importing the same CSV never duplicates
        content_sig = _sha256(
            "|".join(
                str(r.get(k) or "").strip()
                for k in (
                    "household_id",
                    "appliance_th",
                    "option",
                    "quantity",
                    "watt_each",
                    "hours_per_day",
                    "has_label5",
                    "label5_stars",
                    "age_years",
                    "kwh_per_month_est",
                    "note",
                    "label5_alternative",
                    "kwh_per_year_now",
                    "kwh_per_year_saving",
                )
            )
        )
        # Keep index-disambiguated hash only when identical rows exist inside same CSV? Wait: CSV 2 has 0 exact dups!
        if content_sig in existing_app:
            continue
        existing_app.add(content_sig)
        db.add(
            EgatAppliance(
                row_hash=content_sig,
                household_id=hid,
                appliance_th=(r.get("appliance_th") or "").strip(),
                option=(r.get("option") or "").strip(),
                quantity=_to_int(r.get("quantity")) or 1,
                watt_each=_to_float(r.get("watt_each")) or 0.0,
                hours_per_day=_to_float(r.get("hours_per_day")) or 0.0,
                has_label5=_to_bool(r.get("has_label5")),
                label5_stars=_to_float(r.get("label5_stars")),
                age_years=_to_float(r.get("age_years")),
                kwh_per_month_est=_to_float(r.get("kwh_per_month_est")) or 0.0,
                note=(r.get("note") or "").strip() or None,
                label5_alternative=(r.get("label5_alternative") or "").strip() or None,
                kwh_per_year_now=_to_float(r.get("kwh_per_year_now")) or 0.0,
                kwh_per_year_saving=_to_float(r.get("kwh_per_year_saving")),
                baht_per_year_saving=_to_float(r.get("baht_per_year_saving")),
                co2_kg_per_year_saving=_to_float(r.get("co2_kg_per_year_saving")),
                source_file=path.name,
            )
        )
        app_inserted += 1

    db.commit()
    return {
        "file": path.name,
        "csv_rows": len(rows),
        "households_inserted": hh_inserted,
        "appliances_inserted": app_inserted,
    }


def import_idea3_carbon_factors(db: Session, path: Path) -> dict:
    rows = _read_csv_rows(path)
    existing = {h for (h,) in db.query(EgatCarbonFactor.row_hash).all()}
    inserted = 0
    for r in rows:
        rh = _sha256(
            "|".join(
                str(r.get(k) or "").strip()
                for k in (
                    "type",
                    "item_th",
                    "option",
                    "factor_value",
                    "factor_unit",
                    "watt",
                    "hours_per_day",
                    "kwh_per_year",
                    "co2_kg_per_year",
                )
            )
        )
        if rh in existing:
            continue
        existing.add(rh)
        db.add(
            EgatCarbonFactor(
                row_hash=rh,
                factor_type=(r.get("type") or "").strip(),
                item_th=(r.get("item_th") or "").strip(),
                option=(r.get("option") or "").strip(),
                factor_value=_to_float(r.get("factor_value")),
                factor_unit=(r.get("factor_unit") or "").strip() or None,
                watt=_to_float(r.get("watt")),
                hours_per_day=_to_float(r.get("hours_per_day")),
                kwh_per_year=_to_float(r.get("kwh_per_year")),
                co2_kg_per_year=_to_float(r.get("co2_kg_per_year")),
                source_file=path.name,
            )
        )
        inserted += 1
    db.commit()
    return {"file": path.name, "csv_rows": len(rows), "inserted": inserted, "skipped_dups": len(rows) - inserted}


def _parse_brand_model(raw: str) -> tuple[str, str]:
    """Extract brand and model from real CSV 2 `label5_alternative` strings."""
    s = raw.strip()
    known_brands = [
        "MITSUBISHI ELECTRIC",
        "MITSUBISHI HEAVY",
        "SAIJO DENKI",
        "HAIER",
        "DAIKIN",
        "LG",
        "SAMSUNG",
        "PANASONIC",
        "TOSHIBA",
        "SHARP",
        "HITACHI",
    ]
    upper = s.upper()
    for b in known_brands:
        if upper.startswith(b + " "):
            return b, s[len(b):].strip()
    parts = s.split(" ", 1)
    if len(parts) == 2:
        return parts[0], parts[1]
    return "", s


def seed_egat_products_ecodex(db: Session) -> dict:
    """Populate 27 EGAT Label No. 5 categories + verified models extracted from CSV 2."""
    consts = get_energy_constants(db)
    existing_slugs = {s for (s,) in db.query(EgatProduct.slug).all()}
    inserted = 0

    for slug, cat_th, cat_en, icon_name, is_core, csv_item in ECODEX_CATEGORIES:
        if slug in existing_slugs:
            continue

        watt_ref = None
        kwh_yr_ref = None
        baht_yr_ref = None
        data_status = "coming_soon"
        has_detailed = False
        desc = "หมวดผลิตภัณฑ์ประหยัดไฟเบอร์ 5 (รอเชื่อมฐานข้อมูลรุ่นย่อยเพิ่มเติมจาก กฟผ.)"
        source_note = "อ้างอิงหมวดหมู่ผลิตภัณฑ์เบอร์ 5 จาก กฟผ."
        source_url = "https://labelno5.egat.co.th/home/%E0%B8%9C%E0%B8%A5%E0%B8%B4%E0%B8%95%E0%B8%A0%E0%B8%B1%E0%B8%93%E0%B8%91%E0%B9%8C%E0%B9%80%E0%B8%9A%E0%B8%AD%E0%B8%A3%E0%B9%8C5/"

        if csv_item:
            # Check CSV 2 median/average reference
            apps = db.query(EgatAppliance).filter(EgatAppliance.appliance_th == csv_item).all()
            cf = (
                db.query(EgatCarbonFactor)
                .filter(EgatCarbonFactor.factor_type == "electricity", EgatCarbonFactor.item_th == csv_item)
                .first()
            )
            if apps:
                watts = sorted(a.watt_each for a in apps if a.watt_each and a.watt_each > 0)
                kwhs = sorted(a.kwh_per_year_now for a in apps if a.kwh_per_year_now and a.kwh_per_year_now > 0)
                if watts:
                    watt_ref = round(watts[len(watts) // 2], 2)
                if kwhs:
                    kwh_yr_ref = round(kwhs[len(kwhs) // 2], 1)
                    baht_yr_ref = round(kwh_yr_ref * consts.reference_price, 0)
                data_status = "csv_reference"
                has_detailed = is_core or len(apps) >= 15
                desc = f"มีข้อมูลอ้างอิงจากชุดข้อมูลครัวเรือน กฟผ. จำนวน {len(apps)} รายการ (ค่ามัธยฐานกำลังไฟ {watt_ref or '-'} W)"
                source_note = f"idea2-electricity-usage-agent.csv ({len(apps)} รายการ)"
            elif cf:
                watt_ref = cf.watt
                kwh_yr_ref = cf.kwh_per_year
                baht_yr_ref = round(cf.kwh_per_year * consts.reference_price, 0) if cf.kwh_per_year else None
                data_status = "csv_reference"
                has_detailed = False
                desc = f"มีค่าเริ่มต้นอ้างอิง GLS ({cf.watt or '-'} W, {cf.kwh_per_year or '-'} kWh/ปี)"
                source_note = "idea3-carbon-footprint.csv"

        db.add(
            EgatProduct(
                slug=slug,
                category_th=cat_th,
                category_en=cat_en,
                brand=None,
                model=None,
                watt_reference=watt_ref,
                kwh_per_year_ref=kwh_yr_ref,
                baht_per_year_ref=baht_yr_ref,
                label5_stars=None,
                has_detailed_data=has_detailed,
                is_core_category=is_core,
                data_status=data_status,
                description_th=desc,
                source_url=source_url,
                source_note=source_note,
                icon_name=icon_name,
            )
        )
        existing_slugs.add(slug)
        inserted += 1

    # Also register specific verified replacement models from CSV 2 `label5_alternative`
    # NOTE: Do NOT attach the OLD appliance's `label5_stars=0.0` to the NEW alternative model!
    alt_rows = (
        db.query(EgatAppliance)
        .filter(EgatAppliance.label5_alternative.isnot(None), EgatAppliance.label5_alternative != "")
        .all()
    )
    seen_models = set()
    for a in alt_rows:
        alt = a.label5_alternative.strip()
        if alt in seen_models or alt.startswith("หลอด LED"):
            continue
        seen_models.add(alt)
        brand, model = _parse_brand_model(alt)
        if not brand or not model:
            continue
        slug = "model-" + re.sub(r"[^a-z0-9]+", "-", alt.lower()).strip("-")[:70]
        if slug in existing_slugs:
            continue
        cat_label = "ตู้เย็น" if "ตู้เย็น" in a.appliance_th else a.appliance_th
        kwh_after = round(max(0.0, a.kwh_per_year_now - (a.kwh_per_year_saving or 0.0)), 1)
        baht_after = round(kwh_after * consts.reference_price, 0)
        db.add(
            EgatProduct(
                slug=slug,
                category_th=cat_label,
                category_en="Verified CSV Model",
                brand=brand,
                model=model,
                watt_reference=None,
                kwh_per_year_ref=kwh_after if kwh_after > 0 else None,
                baht_per_year_ref=baht_after if baht_after > 0 else None,
                label5_stars=None,  # Star count not explicitly stored for the replacement model in CSV 2
                has_detailed_data=True,
                is_core_category=True,
                data_status="verified_model",
                description_th=(
                    f"รุ่นทางเลือกประหยัดไฟเบอร์ 5 จากชุดข้อมูลครัวเรือน กฟผ. ({a.household_id}: "
                    f"ลดไฟได้ประมาณ {a.kwh_per_year_saving or 0:.1f} kWh/ปี)"
                ),
                source_url="https://labelno5.egat.co.th/home/%E0%B8%9C%E0%B8%A5%E0%B8%B4%E0%B8%95%E0%B8%A0%E0%B8%B1%E0%B8%93%E0%B8%91%E0%B9%8C%E0%B9%80%E0%B8%9A%E0%B8%AD%E0%B8%A3%E0%B9%8C5/",
                source_note=f"idea2-electricity-usage-agent.csv ({a.household_id})",
                icon_name="refrigerator" if "ตู้เย็น" in a.appliance_th else "air-vent",
            )
        )
        existing_slugs.add(slug)
        inserted += 1

    db.commit()
    return {"inserted_products": inserted}


def _extract_snippet(text: str, max_len: int = 220) -> str:
    cleaned = re.sub(r"\s+", " ", text or "").strip()
    if len(cleaned) <= max_len:
        return cleaned
    cut = cleaned[:max_len]
    sp = cut.rfind(" ")
    if sp > 80:
        cut = cut[:sp]
    return cut + "..."


def seed_quizzes_and_missions(db: Session) -> dict:
    """Create grounded Quiz questions (from real CSV 4 & CSV 1) and Mission catalog."""
    consts = get_energy_constants(db)

    def _find_knowledge(keyword: str, source_pref: Optional[str] = None) -> Optional[EgatKnowledge]:
        q = db.query(EgatKnowledge).filter(
            (EgatKnowledge.title.contains(keyword)) | (EgatKnowledge.text.contains(keyword))
        )
        if source_pref:
            row = q.filter(EgatKnowledge.source_file == source_pref).first()
            if row:
                return row
        return q.first()

    # Representative watts directly read from CSV 3 / CSV 2
    def _ref_watt(item_th: str, option_like: Optional[str] = None) -> Optional[float]:
        q = db.query(EgatCarbonFactor).filter(
            EgatCarbonFactor.factor_type == "electricity",
            EgatCarbonFactor.item_th == item_th,
        )
        if option_like:
            r = q.filter(EgatCarbonFactor.option.contains(option_like)).first()
            if r and r.watt:
                return float(r.watt)
        r = q.first()
        if r and r.watt:
            return float(r.watt)
        a = db.query(EgatAppliance).filter(EgatAppliance.appliance_th == item_th).first()
        return float(a.watt_each) if a and a.watt_each else None

    k_led = _find_knowledge("LED", "idea1-energy-saving-assistant.csv")
    k_ac = _find_knowledge("เครื่องปรับอากาศ", "idea1-energy-saving-assistant.csv")
    k_fan = _find_knowledge("พัดลม", "idea1-energy-saving-assistant.csv")
    k_fridge = _find_knowledge("ตู้เย็น", "idea1-energy-saving-assistant.csv")
    k_tv = _find_knowledge("โทรทัศน์", "idea1-energy-saving-assistant.csv")
    k_label5 = _find_knowledge("เบอร์ 5", "idea1-energy-saving-assistant.csv")
    k_ev = _find_knowledge("EV", "idea4-kids-clean-energy-chatbot.csv")
    k_grid = _find_knowledge("ระบบส่งไฟฟ้า", "idea4-kids-clean-energy-chatbot.csv")
    k_clean = _find_knowledge("พลังงานสะอาด", "idea4-kids-clean-energy-chatbot.csv")
    k_nuclear = _find_knowledge("นิวเคลียร์", "idea4-kids-clean-energy-chatbot.csv")
    k_elec = _find_knowledge("พลังงานไฟฟ้า", "idea4-kids-clean-energy-chatbot.csv")

    fallback_url = "https://www.egat.co.th/home/"
    fallback_title = "คลังความรู้ กฟผ."

    def _src(row: Optional[EgatKnowledge]):
        if row:
            return row.title[:140], row.url, row.source_file
        return fallback_title, fallback_url, "idea1-energy-saving-assistant.csv"

    # Quiz definitions — strictly grounded in CSV 3 constants, CSV 2 appliance comparisons, and CSV 1/4 articles
    quiz_specs = [
        {
            "code": "q-grid-ef",
            "topic": "carbon_footprint",
            "question_th": f"ตามข้อมูลอ้างอิงในชุดข้อมูล กฟผ. (GLS) ไฟฟ้า 1 หน่วย (kWh) เทียบเท่าการปล่อยก๊าซเรือนกระจกเท่าไร?",
            "options": [
                f"{consts.emission_factor} {consts.emission_unit}",
                "0.125 kgCO2eq/kWh",
                "1.500 kgCO2eq/kWh",
                "2.400 kgCO2eq/kWh",
            ],
            "correct_index": 0,
            "explanation_th": f"ชุดข้อมูล idea3-carbon-footprint.csv ระบุค่า Grid Emission Factor เฉลี่ยประเทศเท่ากับ {consts.emission_factor} {consts.emission_unit} เพื่อนำไปคูณกับหน่วยไฟฟ้าที่ประหยัดได้",
            "src": ("ไฟฟ้า 1 หน่วย (ค่าเฉลี่ยประเทศ GLS)", "https://gls.egat.co.th/", "idea3-carbon-footprint.csv"),
        },
        {
            "code": "q-price-ref",
            "topic": "electricity_bill",
            "question_th": "อัตราค่าไฟอ้างอิงที่ใช้บนฉลากประหยัดไฟเบอร์ 5 ในชุดข้อมูล กฟผ. คือเท่าไร?",
            "options": [
                f"{consts.reference_price:g} {consts.price_unit}",
                "2 บาท/kWh",
                "8 บาท/kWh",
                "12 บาท/kWh",
            ],
            "correct_index": 0,
            "explanation_th": f"ฉลากประหยัดไฟเบอร์ 5 ในฐานข้อมูล idea3-carbon-footprint.csv ใช้อัตราค่าไฟอ้างอิง {consts.reference_price:g} {consts.price_unit} ในการประเมินค่าไฟต่อปี",
            "src": ("ค่าไฟ 1 หน่วย (อัตราคงที่ฉลากเบอร์ 5)", "https://labelno5.egat.co.th/home/", "idea3-carbon-footprint.csv"),
        },
        {
            "code": "q-calc-1kwh",
            "topic": "energy_saving",
            "question_th": "หากลดเวลาเปิดเครื่องใช้ไฟฟ้าขนาด 1,000 วัตต์ ลงได้ 1 ชั่วโมง จะประหยัดไฟฟ้าได้กี่หน่วย (kWh)?",
            "options": [
                "0.1 kWh",
                "1 kWh",
                "10 kWh",
                "100 kWh",
            ],
            "correct_index": 1,
            "explanation_th": f"จากสูตร energy_kwh = watt × hours × quantity / 1000 จะได้ 1,000 × 1 × 1 / 1000 = 1 kWh ประมาณ {consts.reference_price:g} บาท และลดคาร์บอนได้ {consts.emission_factor} kgCO2eq",
            "src": ("สูตรคำนวณพลังงานไฟฟ้าและ Carbon Footprint", "https://gls.egat.co.th/", "idea3-carbon-footprint.csv"),
        },
        {
            "code": "q-label5-stars",
            "topic": "label_no5",
            "question_th": "ฉลากประหยัดไฟเบอร์ 5 ติดดาว ยิ่งมีจำนวนดาวมากหมายความว่าอย่างไร?",
            "options": [
                "กินไฟมากขึ้นตามจำนวนดาว",
                "ประหยัดพลังงานและมีประสิทธิภาพสูงขึ้น",
                "ใช้ได้เฉพาะในอาคารสำนักงานเท่านั้น",
                "ต้องเปิดทิ้งไว้ 24 ชั่วโมง",
            ],
            "correct_index": 1,
            "explanation_th": "ฉลากประหยัดไฟเบอร์ 5 ติดดาว (1–5 ดาว) แสดงระดับประสิทธิภาพพลังงาน ยิ่งดาวมากยิ่งประหยัดไฟและช่วยลดค่าไฟในระยะยาว (อ้างอิงชุดข้อมูล กฟผ. เช่น แอร์ 12,000 BTU Fixed Speed ไม่มีดาว 911.16 W เทียบกับ 5 ดาว 757.10 W)",
            "src": _src(k_label5),
        },
        {
            "code": "q-led-vs-cfl",
            "topic": "lighting",
            "question_th": "ในชุดข้อมูลตัวอย่าง กฟผ. การเปลี่ยนหลอดตะเกียบ (CFL 13W) เป็นหลอด LED 7W ให้ประโยชน์หลักอย่างไร?",
            "options": [
                "กินไฟมากขึ้นเกือบเท่าตัว",
                "ลดกำลังไฟลงเหลือ 7W ช่วยประหยัดไฟและลดการปล่อย CO2",
                "ไม่สามารถให้แสงสว่างในห้องได้",
                "ไม่มีความแตกต่างด้านการใช้พลังงาน",
            ],
            "correct_index": 1,
            "explanation_th": "ข้อมูลจาก idea2-electricity-usage-agent.csv แนะนำให้เปลี่ยนหลอดคอมแพคฟลูออเรสเซนต์ (13W) เป็นหลอด LED (7W) ซึ่งลดกำลังไฟลง 6W ต่อหลอด",
            "src": _src(k_led),
        },
        {
            "code": "q-ac-inverter",
            "topic": "air_conditioner",
            "question_th": "จากชุดข้อมูล 30 ครัวเรือนของ กฟผ. อุปกรณ์ใดมีศักยภาพในการประหยัดไฟและลด CO2 สูงที่สุดหากเปลี่ยนเป็นรุ่นเบอร์ 5 ที่มีดาว?",
            "options": [
                "กาต้มน้ำไฟฟ้า",
                "เครื่องปรับอากาศ",
                "หลอดไฟ LED",
                "พัดลมตั้งโต๊ะ",
            ],
            "correct_index": 1,
            "explanation_th": "ในข้อมูล 30 ครัวเรือนตัวอย่าง เครื่องปรับอากาศแบบ Fixed Speed เก่าที่เปลี่ยนเป็นรุ่น Inverter เบอร์ 5 ช่วยประหยัดไฟได้สูงสุดหลายร้อยถึงกว่า 1,900 kWh/ปีต่อเครื่อง",
            "src": _src(k_ac),
        },
        {
            "code": "q-v2g-ev",
            "topic": "clean_energy",
            "question_th": "เทคโนโลยี V2G (Vehicle-to-Grid) ในคลังความรู้ กฟผ. หมายถึงอะไร?",
            "options": [
                "การเปลี่ยนรถยนต์ไฟฟ้าเป็นแหล่งจ่ายไฟกลับคืนสู่ระบบไฟฟ้าได้เหมือนพาวเวอร์แบงก์",
                "การเติมน้ำมันเบนซินในสถานีชาร์จ EV",
                "การปิดระบบส่งไฟฟ้าทั้งประเทศ",
                "การใช้พัดลมช่วยระบายความร้อนสายไฟ",
            ],
            "correct_index": 0,
            "explanation_th": _extract_snippet(k_ev.text if k_ev else "V2G คือเทคโนโลยีที่ช่วยให้รถ EV สามารถจ่ายพลังงานไฟฟ้าที่เก็บไว้ในแบตเตอรี่กลับเข้าสู่ระบบไฟฟ้าได้ในช่วงที่มีความต้องการใช้ไฟสูง"),
            "src": _src(k_ev),
        },
        {
            "code": "q-transmission-grid",
            "topic": "clean_energy",
            "question_th": "ในคลังความรู้ กฟผ. ระบบส่งไฟฟ้าถูกเปรียบเทียบกับอะไรในการเดินทางของพลังงานสะอาด?",
            "options": [
                "ทางหลวงที่ส่งต่อไฟฟ้าจากแหล่งผลิตสู่ผู้ใช้งาน",
                "โกดังเก็บถ่านหิน",
                "เครื่องปรับอากาศขนาดเล็ก",
                "ถังขยะรีไซเคิล",
            ],
            "correct_index": 0,
            "explanation_th": _extract_snippet(k_grid.text if k_grid else "ระบบส่งไฟฟ้าเปรียบเสมือนทางหลวงที่เชื่อมโยงแหล่งผลิตพลังงานสะอาดไปยังบ้านเรือนและภาคธุรกิจได้อย่างมั่นคง"),
            "src": _src(k_grid),
        },
        {
            "code": "q-recycling-alu",
            "topic": "recycling",
            "question_th": "ตามข้อมูล CSV 3 ของ กฟผ. (GLS) การรีไซเคิลวัสดุใด 1 กิโลกรัม ช่วยลดก๊าซเรือนกระจกได้มากที่สุด?",
            "options": [
                "แก้ว (0.276 kgCO2eq/kg)",
                "พลาสติก (1.031 kgCO2eq/kg)",
                "อะลูมิเนียม (9.127 kgCO2eq/kg)",
                "เหล็ก (1.832 kgCO2eq/kg)",
            ],
            "correct_index": 2,
            "explanation_th": "idea3-carbon-footprint.csv ระบุค่าลดคาร์บอนจากการรีไซเคิลอะลูมิเนียมสูงถึง 9.127 kgCO2eq ต่อ 1 กิโลกรัม สูงกว่าแก้ว พลาสติก เหล็ก และกระดาษ",
            "src": ("ค่าสัมประสิทธิ์การรีไซเคิล (GLS)", "https://gls.egat.co.th/", "idea3-carbon-footprint.csv"),
        },
        {
            "code": "q-white-mist",
            "topic": "clean_energy",
            "question_th": "ในคลังความรู้ กฟผ. การผลิตไฟฟ้าที่เป็นมิตรต่อสิ่งแวดล้อมและมีเสถียรภาพต้องอาศัยแนวคิดสำคัญข้อใด?",
            "options": [
                "ไฟฟ้ามั่นคง ค่าไฟเป็นธรรม คู่โลกยั่งยืน",
                "เปิดไฟทุกดวงไว้ตลอดทั้งวัน",
                "ใช้เครื่องใช้ไฟฟ้าที่ไม่ติดฉลากเท่านั้น",
                "หลีกเลี่ยงการใช้พลังงานหมุนเวียน",
            ],
            "correct_index": 0,
            "explanation_th": "แนวคิดหลักของ กฟผ. คือ \"ไฟฟ้ามั่นคง ค่าไฟเป็นธรรม คู่โลกยั่งยืน\" โดยผสานความมั่นคงของระบบส่งไฟฟ้า ค่าไฟที่เป็นธรรม และการดูแลสิ่งแวดล้อม",
            "src": _src(k_elec or k_clean),
        },
    ]

    existing_q = {q.code: q for q in db.query(QuizQuestion).all()}
    for qs in quiz_specs:
        if qs["code"] in existing_q:
            continue
        t, u, sf = qs["src"]
        qobj = QuizQuestion(
            code=qs["code"],
            topic=qs["topic"],
            question_th=qs["question_th"],
            options_json=json.dumps(qs["options"], ensure_ascii=False),
            correct_index=qs["correct_index"],
            explanation_th=qs["explanation_th"],
            source_title=t,
            source_url=u,
            source_file=sf,
        )
        db.add(qobj)
        db.flush()
        existing_q[qs["code"]] = qobj

    db.commit()

    # Grounded Missions Catalog (Discovery = 10 XP, Knowledge = 10 XP, Action = 20 XP)
    # NOTE: Skip 'ไม่ระบุชนิด' in CSV 3 for AC because that row stores thermal cooling W (3519 W = 12,000 BTU/h),
    # whereas '12000 BTU Fixed Speed เบอร์ 5 1 ดาว' (875.27 W) is real electrical input power!
    ac_watt = _ref_watt("เครื่องปรับอากาศ", "12000 BTU Fixed Speed เบอร์ 5 1 ดาว") or _ref_watt("เครื่องปรับอากาศ", "Inverter") or 875.27
    fan_watt = _ref_watt("พัดลม") or 50.0
    led_watt = _ref_watt("หลอดไฟ", "LED") or 7.0
    tv_watt = _ref_watt("โทรทัศน์") or 100.0
    rice_watt = _ref_watt("หม้อหุงข้าว") or 490.0

    def _imp(w: float, hrs: float, qty: int = 1):
        res = calculate_reduction_by_hours(db, w, hrs, qty, days=1)
        return res["saved_kwh"], res["saved_baht"], res["saved_carbon_kg"]

    mission_specs = [
        # ---- DISCOVERY (10 XP, max 10 XP/day) ----
        {
            "code": "disc-scan-label5",
            "title": "สแกนฉลากเบอร์ 5 รอบตัว",
            "description": "ใช้กล้อง AI Scanner ถ่ายฉลากประหยัดไฟเบอร์ 5 หรือเครื่องใช้ไฟฟ้าในบ้านหรือหอพัก 1 ชิ้น",
            "mission_type": "DISCOVERY",
            "how_to": "กดปุ่มสแกนตรงกลาง เล็งกรอบให้เห็นฉลากหรือตัวเครื่องชัดเจน แล้วตรวจสอบข้อมูลที่ AI อ่านได้",
            "verification_method": "scan",
            "xp_reward": DISCOVERY_XP,
            "target_appliance": None,
            "src": _src(k_label5),
            "impact": None,
        },
        {
            "code": "disc-find-led",
            "title": "ตามหาหลอด LED ในบ้าน",
            "description": "สำรวจหลอดไฟที่ใช้ในห้องนอนหรือห้องอ่านหนังสือ ตรวจสอบว่าเป็นหลอด LED หรือหลอดตะเกียบ (CFL)",
            "mission_type": "DISCOVERY",
            "how_to": "ถ่ายรูปหลอดไฟหรือฉลากข้างกล่องหลอดไฟผ่านปุ่มสแกนเพื่อบันทึกลง EcoDex (การสแกนไม่นับเป็นการลด CO2 อัตโนมัติ)",
            "verification_method": "scan",
            "xp_reward": DISCOVERY_XP,
            "target_appliance": "หลอดไฟ",
            "src": _src(k_led),
            "impact": None,
        },
        {
            "code": "disc-check-fridge",
            "title": "สำรวจฉลากตู้เย็น",
            "description": "ค้นหาฉลากเบอร์ 5 และกำลังไฟหรือค่าไฟต่อปีบนหน้าตู้เย็น เพื่อเปรียบเทียบในสมุด EcoDex",
            "mission_type": "DISCOVERY",
            "how_to": "เปิดกล้อง AI Scanner ถ่ายบริเวณฉลากเบอร์ 5 บนประตูตู้เย็น หากไม่มีฉลากให้ถ่ายภาพรวมพร้อมยืนยันข้อมูล",
            "verification_method": "scan",
            "xp_reward": DISCOVERY_XP,
            "target_appliance": "ตู้เย็น (2 ประตู)",
            "src": _src(k_fridge),
            "impact": None,
        },
        {
            "code": "disc-check-fan",
            "title": "สำรวจพัดลมประจำโต๊ะ",
            "description": "ค้นหาสติกเกอร์กำลังไฟ (W) หรือฉลากเบอร์ 5 บนพัดลมตั้งโต๊ะหรือพัดลมตั้งพื้นของคุณ",
            "mission_type": "DISCOVERY",
            "how_to": "ใช้กล้องสแกนบริเวณฐานหรือฉลากด้านหลังมอเตอร์พัดลม แล้วกดยืนยันข้อมูล",
            "verification_method": "scan",
            "xp_reward": DISCOVERY_XP,
            "target_appliance": "พัดลม",
            "src": _src(k_fan),
            "impact": None,
        },
        {
            "code": "disc-check-ac",
            "title": "สำรวจฉลากเครื่องปรับอากาศ",
            "description": "ตรวจสอบขนาด BTU และระดับดาวบนฉลากเบอร์ 5 ของเครื่องปรับอากาศ เพื่อเช็กศักยภาพประหยัดไฟ",
            "mission_type": "DISCOVERY",
            "how_to": "ถ่ายรูปฉลากเบอร์ 5 ข้างตัวเครื่องแอร์ในห้อง หรืออัปโหลดภาพฉลากที่ชัดเจน",
            "verification_method": "scan",
            "xp_reward": DISCOVERY_XP,
            "target_appliance": "เครื่องปรับอากาศ",
            "src": _src(k_ac),
            "impact": None,
        },
        {
            "code": "disc-check-tv",
            "title": "สำรวจโทรทัศน์ประหยัดไฟ",
            "description": "สแกนฉลากเบอร์ 5 หรือตรวจสอบกำลังไฟของโทรทัศน์ที่ใช้งานประจำเพื่อเก็บเข้าสมุด EcoDex",
            "mission_type": "DISCOVERY",
            "how_to": "ใช้ปุ่มสแกนถ่ายฉลากหลังเครื่องหรือบริเวณขอบจอที่เห็นข้อมูลรุ่นและวัตต์",
            "verification_method": "scan",
            "xp_reward": DISCOVERY_XP,
            "target_appliance": "โทรทัศน์",
            "src": _src(k_tv),
            "impact": None,
        },
        # ---- KNOWLEDGE (10 XP each) ----
        {
            "code": "know-grid-ef",
            "title": "รู้จักค่าคาร์บอนไฟฟ้า 1 หน่วย",
            "description": "ตอบคำถาม 1 ข้อเกี่ยวกับ Grid Emission Factor จากฐานข้อมูล กฟผ. (GLS)",
            "mission_type": "KNOWLEDGE",
            "how_to": "กดเริ่มทำควิซ เลือกคำตอบที่ถูกต้องจาก 4 ตัวเลือก พร้อมอ่านคำอธิบายอ้างอิง",
            "verification_method": "quiz",
            "xp_reward": KNOWLEDGE_XP,
            "target_appliance": None,
            "src": ("ไฟฟ้า 1 หน่วย (GLS)", "https://gls.egat.co.th/", "idea3-carbon-footprint.csv"),
            "quiz_code": "q-grid-ef",
            "impact": None,
        },
        {
            "code": "know-label5-stars",
            "title": "ถอดรหัสฉลากเบอร์ 5 ติดดาว",
            "description": "เรียนรู้ความหมายของจำนวนดาวบนฉลากประหยัดไฟเบอร์ 5 เพื่อเลือกซื้อให้คุ้มค่า",
            "mission_type": "KNOWLEDGE",
            "how_to": "ตอบควิซสั้น 4 ตัวเลือกให้ถูกต้องเพื่อรับ 10 XP",
            "verification_method": "quiz",
            "xp_reward": KNOWLEDGE_XP,
            "target_appliance": None,
            "src": _src(k_label5),
            "quiz_code": "q-label5-stars",
            "impact": None,
        },
        {
            "code": "know-led-cfl",
            "title": "LED กับหลอดตะเกียบ ต่างกันแค่ไหน?",
            "description": "เปรียบเทียบกำลังไฟระหว่างหลอด LED กับหลอด CFL จากข้อมูลชุดตัวอย่างครัวเรือน กฟผ.",
            "mission_type": "KNOWLEDGE",
            "how_to": "อ่านโจทย์และเลือกคำตอบที่ถูกต้องเกี่ยวกับประสิทธิภาพหลอดไฟ",
            "verification_method": "quiz",
            "xp_reward": KNOWLEDGE_XP,
            "target_appliance": "หลอดไฟ",
            "src": _src(k_led),
            "quiz_code": "q-led-vs-cfl",
            "impact": None,
        },
        {
            "code": "know-price-ref",
            "title": "ค่าไฟอ้างอิงบนฉลากเบอร์ 5",
            "description": "เข้าใจวิธีประเมินค่าไฟต่อปีจากค่าอ้างอิงในชุดข้อมูล กฟผ.",
            "mission_type": "KNOWLEDGE",
            "how_to": "ตอบคำถาม 4 ตัวเลือกให้ถูกต้อง",
            "verification_method": "quiz",
            "xp_reward": KNOWLEDGE_XP,
            "target_appliance": None,
            "src": ("ค่าไฟ 1 หน่วย (อัตราคงที่ฉลากเบอร์ 5)", "https://labelno5.egat.co.th/home/", "idea3-carbon-footprint.csv"),
            "quiz_code": "q-price-ref",
            "impact": None,
        },
        {
            "code": "know-v2g",
            "title": "รถ EV เป็นพาวเวอร์แบงก์ได้จริงไหม?",
            "description": "เรียนรู้เทคโนโลยี V2G จากคลังความรู้พลังงานสะอาด กฟผ. (idea4)",
            "mission_type": "KNOWLEDGE",
            "how_to": "ตอบควิซสั้น 1 ข้อและอ่านคำอธิบายเพิ่มเติม",
            "verification_method": "quiz",
            "xp_reward": KNOWLEDGE_XP,
            "target_appliance": None,
            "src": _src(k_ev),
            "quiz_code": "q-v2g-ev",
            "impact": None,
        },
        {
            "code": "know-recycling-alu",
            "title": "รีไซเคิลอะไรลดคาร์บอนได้สูงสุด?",
            "description": "เทียบค่าสัมประสิทธิ์การรีไซเคิลจากข้อมูล CSV 3 ของ กฟผ. (GLS)",
            "mission_type": "KNOWLEDGE",
            "how_to": "ตอบควิซ 4 ตัวเลือกเพื่อปลดล็อกคำอธิบายพร้อมตัวเลขจริง",
            "verification_method": "quiz",
            "xp_reward": KNOWLEDGE_XP,
            "target_appliance": None,
            "src": ("ค่าสัมประสิทธิ์การรีไซเคิล (GLS)", "https://gls.egat.co.th/", "idea3-carbon-footprint.csv"),
            "quiz_code": "q-recycling-alu",
            "impact": None,
        },
        {
            "code": "know-calc-1kwh",
            "title": "คิดเลขไว: 1,000W นาน 1 ชั่วโมง",
            "description": "ฝึกใช้สูตรคำนวณหน่วยไฟฟ้า (kWh) แบบเดียวกับ Eco Impact Calculator",
            "mission_type": "KNOWLEDGE",
            "how_to": "ตอบคำถาม 4 ตัวเลือกให้ถูกต้อง",
            "verification_method": "quiz",
            "xp_reward": KNOWLEDGE_XP,
            "target_appliance": None,
            "src": ("สูตรคำนวณพลังงานไฟฟ้า GLS", "https://gls.egat.co.th/", "idea3-carbon-footprint.csv"),
            "quiz_code": "q-calc-1kwh",
            "impact": None,
        },
        {
            "code": "know-grid-highway",
            "title": "ทางหลวงของพลังงานสะอาด",
            "description": "ทำความรู้จักบทบาทของระบบส่งไฟฟ้าจากคลังความรู้ กฟผ.",
            "mission_type": "KNOWLEDGE",
            "how_to": "ตอบคำถาม 4 ตัวเลือกให้ถูกต้อง",
            "verification_method": "quiz",
            "xp_reward": KNOWLEDGE_XP,
            "target_appliance": None,
            "src": _src(k_grid),
            "quiz_code": "q-transmission-grid",
            "impact": None,
        },
        # ---- ACTION (20 XP each, triggers Daily Bonus requirement!) ----
        {
            "code": "act-daylight-led",
            "title": "ใช้แสงธรรมชาติแทนหลอดไฟ 4 ชั่วโมง",
            "description": "เปิดม่านรับแสงธรรมชาติช่วงกลางวันและปิดหลอด LED 2 หลอดที่ไม่ได้จำเป็น",
            "mission_type": "ACTION",
            "how_to": "ปิดไฟห้องทำงานหรือห้องนั่งเล่นช่วงที่มีแสงเพียงพอ 4 ชั่วโมง แล้วกดรายงานผล (สถานะ Self Reported)",
            "verification_method": "self_report_action",
            "xp_reward": ACTION_XP,
            "target_appliance": "หลอดไฟ",
            "src": _src(k_led),
            "impact": (led_watt, 4.0, 2, f"คำนวณจากหลอด LED {led_watt:g} W × 2 หลอด × 4 ชม."),
        },
        {
            "code": "act-ac-reduce-1h",
            "title": "ปิดแอร์ก่อนออกจากห้อง 1 ชั่วโมง",
            "description": "ลดเวลาเปิดเครื่องปรับอากาศลง 1 ชั่วโมง และใช้พัดลมช่วยระบายความเย็นแทน",
            "mission_type": "ACTION",
            "how_to": "ตั้งเวลาปิดแอร์ล่วงหน้า 1 ชั่วโมงก่อนออกจากห้องหรือก่อนตื่นนอน แล้วบันทึกรายงาน",
            "verification_method": "self_report_action",
            "xp_reward": ACTION_XP,
            "target_appliance": "เครื่องปรับอากาศ",
            "src": _src(k_ac),
            "impact": (ac_watt, 1.0, 1, f"ประมาณการจากแอร์อ้างอิง CSV 3 ({ac_watt:g} W) ลดลง 1 ชม."),
        },
        {
            "code": "act-fan-off-2h",
            "title": "ปิดพัดลมเมื่อไม่มีคนใช้งาน 2 ชั่วโมง",
            "description": "ฝึกนิสัยปิดพัดลมทุกครั้งเมื่อลุกออกจากโต๊ะหรือออกจากห้อง รวมอย่างน้อย 2 ชั่วโมงต่อวัน",
            "mission_type": "ACTION",
            "how_to": "ตรวจสอบสวิตช์พัดลมทุกครั้งที่ออกจากห้อง แล้วบันทึกจำนวนชั่วโมงที่ลดได้จริง",
            "verification_method": "self_report_action",
            "xp_reward": ACTION_XP,
            "target_appliance": "พัดลม",
            "src": _src(k_fan),
            "impact": (fan_watt, 2.0, 1, f"คำนวณจากพัดลมอ้างอิง CSV 3 ({fan_watt:g} W) ลดลง 2 ชม."),
        },
        {
            "code": "act-tv-standby-1h",
            "title": "ลดเวลาเปิดโทรทัศน์ที่ไม่จำเป็น 1 ชั่วโมง",
            "description": "ปิดทีวีและถอดปลั๊ก/ปิดสวิตช์รางปลั๊กเมื่อไม่ได้รับชมต่อเนื่องอย่างน้อย 1 ชั่วโมง",
            "mission_type": "ACTION",
            "how_to": "ปิดสวิตช์ทีวีแทนการเปิดทิ้งไว้เป็นเสียงแบ็กกราวนด์ แล้วกดบันทึกภารกิจ",
            "verification_method": "self_report_action",
            "xp_reward": ACTION_XP,
            "target_appliance": "โทรทัศน์",
            "src": _src(k_tv),
            "impact": (tv_watt, 1.0, 1, f"คำนวณจากโทรทัศน์อ้างอิง ({tv_watt:g} W) ลดลง 1 ชม."),
        },
        {
            "code": "act-rice-unplug",
            "title": "ถอดปลั๊กหม้อหุงข้าวหลังสุก 1 ชั่วโมง",
            "description": "ไม่เสียบปลั๊กอุ่นข้าวค้างไว้ทั้งวัน เมื่อข้าวสุกและตักแบ่งเรียบร้อยให้ถอดปลั๊กทันที",
            "mission_type": "ACTION",
            "how_to": "ถอดปลั๊กหม้อหุงข้าวเพื่อลดโหลดความร้อนค้างสะสม (อ้างอิงพฤติกรรมใน CSV 2) แล้วกดยืนยัน",
            "verification_method": "self_report_action",
            "xp_reward": ACTION_XP,
            "target_appliance": "หม้อหุงข้าว",
            "src": ("พฤติกรรมการใช้หม้อหุงข้าวในครัวเรือน กฟผ.", "https://www.egat.co.th/home/", "idea2-electricity-usage-agent.csv"),
            "impact": None,  # Standby warm wattage varies from cooking wattage; avoid exaggerating!
        },
        {
            "code": "act-fridge-check",
            "title": "ไม่เปิดตู้เย็นค้างและลดของแน่นตู้",
            "description": "จัดระเบียบของในตู้เย็นให้ลมเย็นไหลเวียนดี และหยิบของทีเดียวไม่เปิดประตูตู้เย็นทิ้งไว้",
            "mission_type": "ACTION",
            "how_to": "เช็กขอบยางประตูตู้เย็น ปรับอุณหภูมิเหมาะสม และไม่นำอาหารร้อนเข้าตู้เย็นโดยตรง",
            "verification_method": "self_report_action",
            "xp_reward": ACTION_XP,
            "target_appliance": "ตู้เย็น (2 ประตู)",
            "src": _src(k_fridge),
            "impact": None,  # Honest: opening behavior saving varies; no fabricated kWh
        },
        {
            "code": "act-unplug-unused",
            "title": "ปิดสวิตช์รางปลั๊กอุปกรณ์ที่ไม่ได้ใช้",
            "description": "ตรวจสอบสายชาร์จ โคมไฟ หรือคอมพิวเตอร์ที่ไม่ได้ใช้งานแล้วปิดสวิตช์หลักก่อนเข้านอน",
            "mission_type": "ACTION",
            "how_to": "เดินสำรวจโต๊ะอ่านหนังสือหรือห้องนั่งเล่น ปิดสวิตช์รางปลั๊กที่ไม่ใช้งาน",
            "verification_method": "self_report_action",
            "xp_reward": ACTION_XP,
            "target_appliance": None,
            "src": _src(k_label5),
            "impact": None,
        },
    ]

    existing_m = {m.code for m in db.query(Mission).all()}
    m_inserted = 0
    for ms in mission_specs:
        if ms["code"] in existing_m:
            continue
        t, u, sf = ms["src"]
        ew = eh = eq = ek = eb = ec = None
        note = None
        if ms.get("impact"):
            ew, eh, eq, note = ms["impact"]
            ek, eb, ec = _imp(ew, eh, eq)
        quiz_id = existing_q[ms["quiz_code"]].id if ms.get("quiz_code") in existing_q else None
        db.add(
            Mission(
                code=ms["code"],
                title=ms["title"],
                description=ms["description"],
                mission_type=ms["mission_type"],
                how_to=ms["how_to"],
                verification_method=ms["verification_method"],
                xp_reward=ms["xp_reward"],
                target_appliance=ms["target_appliance"],
                source_title=t,
                source_url=u,
                source_file=sf,
                est_watt=ew,
                est_hours_saved=eh,
                est_quantity=eq,
                est_kwh_saved=ek,
                est_baht_saved=eb,
                est_co2_saved=ec,
                impact_note=note,
                quiz_question_id=quiz_id,
                is_active=True,
            )
        )
        m_inserted += 1

    # Achievements
    ach_specs = [
        ("first-quest", "ก้าวแรกสู่โลกสีเขียว", "ทำภารกิจ EcoQuest สำเร็จครั้งแรก", "sprout", "missions_completed", 1, 15),
        ("daily-hero", "ฮีโร่ภารกิจรายวัน", "ทำภารกิจครบ 3/3 พร้อมรับโบนัสประจำวัน", "trophy", "daily_bonuses", 1, 20),
        ("scanner-rookie", "นักสำรวจเบอร์ 5", "ค้นพบอุปกรณ์ในสมุด EcoDex อย่างน้อย 3 รายการ", "scan-search", "ecodex_count", 3, 25),
        ("streak-3", "ไฟแรง 3 วันติด", "สะสม Streak การใช้งานต่อเนื่อง 3 วัน", "flame", "streak_days", 3, 30),
        ("action-5", "สายลงมือทำตัวจริง", "ทำ Action Quest สำเร็จครบ 5 ครั้ง", "zap", "actions_completed", 5, 40),
        ("bill-tracker", "ผู้พิทักษ์มิเตอร์ไฟ", "บันทึกข้อมูลมิเตอร์หรือบิลค่าไฟอย่างน้อย 1 รอบบิล", "file-check", "energy_records", 1, 25),
    ]
    existing_a = {a.code for a in db.query(Achievement).all()}
    a_inserted = 0
    for code, title, desc, icon, ctype, cval, xp_b in ach_specs:
        if code in existing_a:
            continue
        db.add(
            Achievement(
                code=code,
                title=title,
                description=desc,
                icon_name=icon,
                criteria_type=ctype,
                criteria_value=cval,
                xp_bonus=xp_b,
            )
        )
        a_inserted += 1

    db.commit()
    return {
        "quiz_questions": len(existing_q),
        "missions_inserted": m_inserted,
        "achievements_inserted": a_inserted,
    }


def import_all_csvs(db: Session, data_dir: Path = DATA_DIR) -> dict:
    """Run full idempotent CSV import + EcoDex/Mission/Quiz seeding."""
    # Import CSV 3 first so dynamic constants are immediately available in DB
    res3 = import_idea3_carbon_factors(db, data_dir / "idea3-carbon-footprint.csv")
    res2 = import_idea2_households_appliances(db, data_dir / "idea2-electricity-usage-agent.csv")
    res1 = import_idea1_knowledge(db, data_dir / "idea1-energy-saving-assistant.csv")
    res4 = import_idea4_knowledge(db, data_dir / "idea4-kids-clean-energy-chatbot.csv")
    prod_res = seed_egat_products_ecodex(db)
    mq_res = seed_quizzes_and_missions(db)
    return {
        "csv3_carbon": res3,
        "csv2_households": res2,
        "csv1_knowledge": res1,
        "csv4_kids_knowledge": res4,
        "products": prod_res,
        "missions_and_quizzes": mq_res,
    }


if __name__ == "__main__":
    from backend.database import SessionLocal, init_schema

    init_schema()
    with SessionLocal() as session:
        summary = import_all_csvs(session)
    print(json.dumps(summary, ensure_ascii=False, indent=2))
