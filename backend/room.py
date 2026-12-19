"""User-owned inventory, deterministic planning and seven daily check-ins."""
import copy
import json
import logging
import math
import secrets
import threading
from datetime import date, timedelta

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm.exc import StaleDataError

logger = logging.getLogger("ecoquest.room")
_catalog_cache: dict[tuple[str, int, int], dict] = {}
_catalog_cache_lock = threading.Lock()

from backend.agent_tools import search_egat_knowledge
from backend.anti_cheat import award_xp
from backend.calculator import get_energy_constants
from backend.config import compute_level, today_bangkok_str
from backend.csv_importer import ECODEX_CATEGORIES
from backend.models import RoomState, User, UserAppliance, ImpactRecord, EgatCarbonFactor, EgatAppliance

CATEGORIES = {row[1]: row[-1] for row in ECODEX_CATEGORIES if row[0] != "energy-window"}
CONTINUOUS = {"ตู้เย็น", "ตู้แช่เย็นแสดงสินค้า"}
OUTFITS = {"classic": 1, "mint": 2, "sun": 5, "galaxy": 10}


class Device(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    id: str = Field(max_length=80, min_length=1)
    kind: str = Field(max_length=80)
    name: str = Field(max_length=100)
    peer: str = Field(default="", max_length=240)
    source: str = Field(max_length=160)
    mode: str = Field(pattern="^(hours|annual|cycle)$")
    power: float = Field(gt=0, le=100000)
    use: float = Field(gt=0, le=100)
    qty: int = Field(ge=1, le=100)
    rate: float = Field(gt=0, le=100)
    warm: float = Field(default=0, ge=0, le=25000)
    warmHours: float = Field(default=0, ge=0, le=24)

    def monthly(self):
        if self.kind not in CATEGORIES:
            raise HTTPException(422, "ไม่พบหมวดเครื่องใช้")
        if self.mode == "annual":
            return self.power * self.qty / 12
        if self.mode == "cycle":
            return self.power * self.qty * self.use
        if self.use + self.warmHours > 24 or self.power > 25000:
            raise HTTPException(422, "ตรวจสอบกำลังไฟและเวลารวมต่อวัน")
        return (self.power*self.use + self.warm*self.warmHours)*self.qty*30/1000


class Action(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    action: str
    version: int
    device: Device | None = None
    id: str = Field(default="", max_length=80)
    target: float = Field(default=300, gt=0, le=1000000)
    reduction: float | None = Field(default=None, gt=0, le=24)
    code: str = Field(default="", max_length=16)


def catalog(db):
    bind = db.get_bind()
    key = (
        str(bind.url) if bind is not None else "",
        db.query(EgatCarbonFactor.id).count(),
        db.query(EgatAppliance.id).count(),
    )
    with _catalog_cache_lock:
        cached = _catalog_cache.get(key)
        if cached is not None:
            return copy.deepcopy(cached)
    constants = get_energy_constants(db)
    refs = {k: [] for k in CATEGORIES}
    alternatives = {k: [] for k in CATEGORIES}
    for r in db.query(EgatCarbonFactor).filter_by(factor_type="electricity").all():
        for kind, cat_key in CATEGORIES.items():
            if r.item_th == cat_key and r.watt and "ไม่ระบุชนิด" not in r.option:
                refs[kind].append(dict(label=r.option, watt=r.watt, annual=r.kwh_per_year))
    for a in db.query(EgatAppliance).filter(EgatAppliance.label5_alternative.isnot(None)).all():
        for kind, cat_key in CATEGORIES.items():
            if cat_key == a.appliance_th and a.label5_alternative and a.kwh_per_year_saving:
                alternatives[kind].append(dict(model=a.label5_alternative, option=a.option,
                    now=a.kwh_per_year_now, saving=a.kwh_per_year_saving, qty=a.quantity))
    out = dict(refs=refs, alternatives=alternatives, rate=constants.reference_price, factor=constants.emission_factor)
    with _catalog_cache_lock:
        _catalog_cache.clear()
        _catalog_cache[key] = out
    return copy.deepcopy(out)


def _parse_plan(raw) -> dict | None:
    if not raw:
        return None
    try:
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, dict) and isinstance(parsed.get("days"), list) else None
    except (ValueError, TypeError):
        logger.warning("Corrupted room plan JSON detected; ignoring")
        return None


def inventory(row) -> list[Device]:
    if not row or not row.data:
        return []
    try:
        raw_items = json.loads(row.data)
    except (ValueError, TypeError):
        logger.warning("Corrupted room inventory JSON for user_id=%s", getattr(row, "user_id", None))
        return []
    if not isinstance(raw_items, list):
        return []
    devices: list[Device] = []
    for item in raw_items:
        if not isinstance(item, dict):
            continue
        try:
            devices.append(Device(**item))
        except ValidationError:
            logger.warning("Skipping invalid room device item for user_id=%s", getattr(row, "user_id", None))
    return devices


def propose(db, items, target, selected="", reduction=None):
    steps = []
    remaining = target
    for d in sorted(items, key=lambda x: -x.monthly()*x.rate):
        if selected and d.id != selected:
            continue
        if d.mode != "hours" or d.kind in CONTINUOUS:
            continue
        per_hour = d.power*d.qty*30/1000
        if selected and reduction is not None:
            cut = min(d.use, reduction)
        else:
            # Whole minutes, at most a quarter of current use and two hours per day.
            cut = min(math.floor(min(d.use/4, 2)*60), math.ceil(remaining*60/(per_hour*d.rate)))/60
        if cut <= 0:
            continue
        saving = cut*per_hour*d.rate
        steps.append(dict(name=d.name or d.kind, kind=d.kind, cut=cut, use=d.use,
                          kwh=cut*per_hour, rate=d.rate, saving=saving))
        remaining -= saving
        if remaining <= 0.000001:
            break
    if not steps:
        raise HTTPException(422, "เพิ่มเครื่องใช้ที่ปรับเวลาได้ เช่น พัดลม หรือไฟ ก่อนวางแผน")
    docs = search_egat_knowledge(db, steps[0]["kind"], limit=2)["results"]
    return dict(steps=steps, target=target, saving=target-remaining, days=[], docs=docs,
                factor=get_energy_constants(db).emission_factor)


def state(db, user, row):
    team = []
    if row and row.team:
        for member, u in db.query(RoomState, User).join(User, User.id == RoomState.user_id).filter(RoomState.team == row.team):
            member_plan = _parse_plan(member.plan)
            days = len(member_plan["days"]) if member_plan else 0
            team.append(dict(name=u.display_name, xp=u.total_xp, days=days))
    items = inventory(row)
    have = {d.kind for d in items}
    owned = {a for a, in db.query(UserAppliance.appliance_th).filter_by(user_id=user.id)}
    todo = [kind for kind, key in CATEGORIES.items() if kind not in have and (kind in owned or key in owned)]
    return dict(items=[d.model_dump() for d in items], todo=todo, plan=_parse_plan(row.plan) if row else None,
                today=today_bangkok_str(), version=row.version if row else 0, xp=user.total_xp,
                code=row.team if row else None, members=sorted(team, key=lambda m: -m["xp"]),
                outfit=row.outfit if row else "classic", level=compute_level(user.total_xp)["level"], outfits=OUTFITS)


def change(db, user, req):
    row = db.get(RoomState, user.id)
    if req.version != (row.version if row else 0):
        raise HTTPException(409, "มีข้อมูลใหม่ กรุณาโหลดหน้าอีกครั้ง")
    items = inventory(row)
    # Preview is read-only; never attach an uncommitted RoomState row to the DB session.
    if req.action == "preview":
        return propose(db, items, req.target, req.id, req.reduction)
    today = today_bangkok_str()
    if not row:
        row = RoomState(user_id=user.id, data="[]")
        db.add(row)
    if req.action in ("save", "remove"):
        if req.action == "save" and not req.device:
            raise HTTPException(422, "กรุณาเลือกอุปกรณ์")
        key = req.device.id if req.action == "save" else req.id
        items = [d for d in items if d.id != key]
        if req.action == "save":
            req.device.monthly()
            items.append(req.device)
        if len(items) > 100:
            raise HTTPException(422, "รองรับสูงสุด 100 รายการ")
        row.data = json.dumps([d.model_dump() for d in items], ensure_ascii=False)
    elif req.action == "start":
        plan = propose(db, items, req.target, req.id, req.reduction)
        existing_plan = _parse_plan(row.plan)
        if existing_plan and len(existing_plan["days"]) < 7:
            raise HTTPException(409, "มีแผนที่กำลังทำอยู่ กรุณาจบหรือยกเลิกก่อน")
        plan["start"] = today
        row.plan = json.dumps(plan, ensure_ascii=False)
    elif req.action == "cancel":
        row.plan = None
    elif req.action == "check" and _parse_plan(row.plan):
        plan = _parse_plan(row.plan)
        # Commits when it creates a row, so it has to run before any other change here.
        from backend.mission_service import get_or_create_streak, update_streak_on_activity
        get_or_create_streak(db, user.id)
        days = plan["days"]
        if today in days or len(days) >= 7:
            raise HTTPException(409, "บันทึกวันนี้แล้ว")
        ok, _ = award_xp(db, user, 20, "ROOM", "ภารกิจประหยัดไฟส่วนตัว", f"room-{user.id}-{today}", evidence_level="SELF_REPORTED")
        if not ok:
            raise HTTPException(409, "บันทึกวันนี้แล้ว")
        days.append(today)
        update_streak_on_activity(db, user.id)
        try:
            first_day = min(date.fromisoformat(d) for d in days)
        except ValueError:
            first_day = None
        if len(days) == 7 and first_day is not None and date.fromisoformat(today) - first_day == timedelta(days=6):
            award_xp(db, user, 100, "ROOM", "ต่อเนื่อง 7 วัน", f"room-week-{user.id}-{today}")
        for i, step in enumerate(plan["steps"]):
            kwh = step["kwh"]/30
            db.add(ImpactRecord(user_id=user.id, impact_group="ESTIMATED", evidence_level="SELF_REPORTED",
                source_type="ROOM", source_id=f"{today}-{i}", title=step["name"], kwh_saved=kwh,
                baht_saved=kwh*step["rate"], co2_kg_saved=kwh*plan["factor"], emission_factor_used=plan["factor"],
                reference_price_used=step["rate"], record_date=today, source_note="ผู้ใช้ยืนยันว่าทำตามแผนรายวัน"))
        row.plan = json.dumps(plan, ensure_ascii=False)
    elif req.action == "createTeam":
        row.team = secrets.token_hex(6).upper()
    elif req.action == "join":
        team_code = (req.code or "").strip().upper()
        if not team_code or not db.query(RoomState).filter_by(team=team_code).first():
            raise HTTPException(422, "ไม่พบรหัสทีมนี้ กรุณาตรวจสอบรหัสอีกครั้ง")
        row.team = team_code
    elif req.action == "leave":
        row.team = None
    elif req.action == "outfit" and OUTFITS.get(req.code, 999999) <= compute_level(user.total_xp)["level"]:
        row.outfit = req.code
    else:
        raise HTTPException(422, "ตรวจสอบรหัสหรือสถานะภารกิจอีกครั้ง")
    try:
        db.commit()
    except (StaleDataError, IntegrityError):
        db.rollback()
        raise HTTPException(409, "ข้อมูลเปลี่ยนแล้ว กรุณาโหลดใหม่")
    return state(db, user, row)
