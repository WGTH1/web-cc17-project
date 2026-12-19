"""Local evidence from the browser and EcoQuest data. Never grant XP from OCR hints."""
from __future__ import annotations

from datetime import date, timedelta
from statistics import median
import threading

from pydantic import BaseModel, Field, ValidationError
from sqlalchemy import func

from backend.models import DailyGoal, EgatAppliance, EgatProduct, EnergyRecord, ImpactRecord
from backend.config import today_bangkok_str
from backend.room import CATEGORIES, CONTINUOUS, Device

_hours_cache: dict[tuple[str, int], dict[str, float]] = {}
_hours_cache_lock = threading.Lock()


def _median_appliance_hours(db) -> dict[str, float]:
    bind = db.get_bind()
    key = (str(bind.url) if bind is not None else "", db.query(EgatAppliance.id).count())
    with _hours_cache_lock:
        cached = _hours_cache.get(key)
        if cached is not None:
            return cached
    samples: dict[str, list[float]] = {}
    for app_key, hours in db.query(EgatAppliance.appliance_th, EgatAppliance.hours_per_day):
        if hours and 0 < hours <= 24:
            samples.setdefault(app_key, []).append(hours)
    result = {k: median(v) for k, v in samples.items() if len(v) >= 3}
    with _hours_cache_lock:
        _hours_cache.clear()
        _hours_cache[key] = result
    return result


class Label(BaseModel):
    kind: str = Field(default="", max_length=100)
    model: str = Field(default="", max_length=100)
    watt: float | None = Field(default=None, gt=0, le=25000)
    annual: float | None = Field(default=None, gt=0, le=100000)


def parse_label(raw):
    try:
        return Label.model_validate_json(raw or "{}")
    except ValidationError:
        return Label()


async def identify(db, image, mime, mode, raw, remote):
    hint = parse_label(raw)
    kind = hint.kind if hint.kind in CATEGORIES else ""
    product = None
    if hint.model:
        q = db.query(EgatProduct).filter(
            EgatProduct.model.isnot(None),
            func.lower(EgatProduct.model) == hint.model.casefold(),
        )
        if kind:
            q = q.filter(EgatProduct.category_th == kind)
        matches = q.limit(2).all()
        if len(matches) == 1:
            product = matches[0]
            kind = product.category_th
    evidence = []
    if hint.watt:
        evidence.append(f"{hint.watt:g} W")
    if hint.annual:
        evidence.append(f"{hint.annual:g} kWh/ปี")
    local = dict(appliance_type=kind, brand=product.brand if product else "", model=hint.model,
                 watt=hint.watt, annual=hint.annual, has_label5=None, label5_stars=None,
                 visible_evidence=evidence, confidence=0, needs_confirmation=True, provider="OCR")
    if kind and evidence:
        return local
    result = await remote(image, mime_type=mime, mode=mode)
    if not evidence and not kind and not hint.model:
        return result
    if result.get("error_message") or (not result.get("appliance_type") and not (result.get("watt") or result.get("annual"))):
        local["error_message"] = result.get("error_message") or "ข้อมูลบางส่วนยังไม่ชัด กรุณาตรวจสอบหรือกรอกเพิ่ม"
        return local
    if kind and result.get("appliance_type") and kind != result["appliance_type"]:
        local["error_message"] = "ประเภทจากภาพไม่ตรงกับข้อมูลเดิม กรุณาเลือกประเภทอีกครั้ง"
        return local
    result["appliance_type"] = kind or result.get("appliance_type", "")
    for key in ("watt", "annual", "model", "brand"):
        if local[key]:
            result[key] = local[key]
    remote_provider = result.get("provider") or "unknown"
    result["provider"] = f"OCR + {remote_provider}"
    result["visible_evidence"] = evidence + (result.get("visible_evidence") or [])
    result["needs_confirmation"] = True
    return result


def scoring_context(db, user_id):
    # Two latest distinct confirmed billing periods, using daily values.
    records = db.query(EnergyRecord).filter_by(user_id=user_id, confirmed_by_user=True).order_by(
        EnergyRecord.period_label.desc(), EnergyRecord.id.desc()).all()
    periods = {}
    for rec in records:
        periods.setdefault(rec.period_label, rec.daily_kwh)
        if len(periods) == 2:
            break
    change = None
    if len(periods) == 2:
        current, previous = periods.values()
        if previous > 0:
            change = round(100 * (1 - current / previous), 2)
    today = date.fromisoformat(today_bangkok_str())
    start = (today - timedelta(days=6)).isoformat()
    days = {d for d, in db.query(DailyGoal.goal_date).filter(
        DailyGoal.user_id == user_id, DailyGoal.action_completed_count > 0,
        DailyGoal.goal_date.between(start, today.isoformat()))}
    days.update(d for d, in db.query(ImpactRecord.record_date).filter(
        ImpactRecord.user_id == user_id, ImpactRecord.source_type == "ROOM",
        ImpactRecord.record_date.between(start, today.isoformat())))
    # A new player has no mission history yet, which is different from doing nothing.
    started = days or db.query(DailyGoal.id).filter(
        DailyGoal.user_id == user_id, DailyGoal.action_completed_count > 0).first() or db.query(ImpactRecord.id).filter(
        ImpactRecord.user_id == user_id, ImpactRecord.source_type == "ROOM").first()
    return dict(change=change, days=len(days) if started else None, hours=_median_appliance_hours(db))


def _is_estimated_source(source: str) -> bool:
    return source.startswith("ประมาณจาก CSV") or source.startswith("ค่าประมาณ กฟผ.")


def score(d: Device, context, refs):
    d.monthly()
    # Compare only with an explicitly selected peer, never the first row.
    peer = next((r for r in refs.get(d.kind, []) if r["label"] == d.peer), None)
    baseline = peer.get("annual" if d.mode == "annual" else "watt") if peer else None
    unit = "kWh/ปี" if d.mode == "annual" else "W"
    hours = context["hours"].get(CATEGORIES[d.kind])
    entries = []

    def add(title, weight, ratio, note):
        value = None if ratio is None else round(weight * min(1, max(0, ratio)), 1)
        entries.append(dict(title=title, weight=weight, points=value, note=note))

    estimated = _is_estimated_source(d.source)
    if d.mode != "cycle" and baseline and not estimated:
        add("การใช้ไฟเทียบเครื่องอ้างอิง", 40, baseline/d.power,
            f"{d.power:g} เทียบกับ {baseline:g} {unit} · {d.peer} (ค่ามาตรฐาน กฟผ.)")
    else:
        reason = (
            "ยังไม่มีข้อมูลหน่วยต่อรอบที่เทียบกันได้"
            if d.mode == "cycle"
            else (
                "กำลังใช้ค่าประมาณ กฟผ. — ใส่กำลังไฟจริงจากป้าย/ฉลากเครื่องเพื่อรับคะแนน"
                if estimated
                else "เลือกขนาดเครื่องเทียบเคียงเพื่อรับคะแนน"
            )
        )
        add("การใช้ไฟเทียบเครื่องอ้างอิง", 40, None, reason)
    if d.mode == "hours" and hours and d.kind not in CONTINUOUS:
        add("เวลาที่ใช้", 30, hours/(d.use+d.warmHours),
            f"{d.use+d.warmHours:g} ชม./วัน เทียบค่ากลาง {hours:.2f} ชม. จากข้อมูลครัวเรือน กฟผ.")
    else:
        add("เวลาที่ใช้", 30, None, "ไม่มีชั่วโมงที่เปรียบเทียบได้ หรือเป็นเครื่องที่ต้องเปิดต่อเนื่อง")
    change = context["change"]
    add("ผลลดไฟทั้งบ้าน", 20, change/10 if change is not None else None,
        f"หน่วยเฉลี่ยต่อวัน{'ลดลง' if change>=0 else 'เพิ่มขึ้น'} {abs(change):g}% จากรอบก่อน เป้าหมาย 10%" if change is not None
        else "ต้องมีบันทึกยืนยัน 2 รอบบิลที่เทียบได้")
    days = context["days"]
    add("ภารกิจลงมือทำ", 10, days/7 if days is not None else None,
        f"ทำแล้ว {days} จาก 7 วันล่าสุด นับวันละหนึ่งครั้ง" if days is not None else "ยังไม่เริ่มภารกิจลงมือทำ")
    available = sum(e["weight"] for e in entries if e["points"] is not None)
    earned = round(sum(e["points"] or 0 for e in entries), 1)
    # A grade for the device needs its own power use, not only habits and account history.
    total = round(100*earned/available) if entries[0]["points"] is not None else None
    return dict(total=total, available=available, earned=earned, entries=entries)

