"""User-owned inventory, deterministic planning and seven daily check-ins."""
import json
import math
import secrets
from datetime import date, timedelta

from fastapi import HTTPException
from pydantic import BaseModel, Field, ConfigDict
from sqlalchemy.orm.exc import StaleDataError

from backend.agent_tools import search_egat_knowledge
from backend.anti_cheat import award_xp
from backend.calculator import get_energy_constants
from backend.config import compute_level, today_bangkok_str
from backend.csv_importer import ECODEX_CATEGORIES
from backend.models import RoomState, User, ImpactRecord, EgatCarbonFactor, EgatAppliance

CATEGORIES = {row[1]: row[-1] for row in ECODEX_CATEGORIES if row[0] != "energy-window"}
CONTINUOUS = {"ตู้เย็น", "ตู้แช่เย็นแสดงสินค้า"}
OUTFITS = {"classic": 1, "mint": 2, "sun": 5, "galaxy": 10}


class Device(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    id: str = Field(max_length=80, min_length=1)
    kind: str = Field(max_length=80)
    name: str = Field(max_length=100)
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
    constants = get_energy_constants(db)
    refs = {k: [] for k in CATEGORIES}
    alternatives = {k: [] for k in CATEGORIES}
    for r in db.query(EgatCarbonFactor).filter_by(factor_type="electricity").all():
        for kind, key in CATEGORIES.items():
            if r.item_th == key and r.watt:
                refs[kind].append(dict(label=r.option, watt=r.watt, annual=r.kwh_per_year))
    for a in db.query(EgatAppliance).filter(EgatAppliance.label5_alternative.isnot(None)).all():
        for kind, key in CATEGORIES.items():
            if key == a.appliance_th and a.label5_alternative and a.kwh_per_year_saving:
                alternatives[kind].append(dict(model=a.label5_alternative, option=a.option,
                    now=a.kwh_per_year_now, saving=a.kwh_per_year_saving, qty=a.quantity))
    return dict(refs=refs, alternatives=alternatives, rate=constants.reference_price, factor=constants.emission_factor)


def inventory(row):
    return [Device(**item) for item in json.loads(row.data)] if row else []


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
            days = len(json.loads(member.plan)["days"]) if member.plan else 0
            team.append(dict(name=u.display_name, xp=u.total_xp, days=days))
    return dict(items=[d.model_dump() for d in inventory(row)], plan=json.loads(row.plan) if row and row.plan else None,
                today=today_bangkok_str(), version=row.version if row else 0, xp=user.total_xp,
                code=row.team if row else None, members=sorted(team, key=lambda m: -m["xp"]),
                outfit=row.outfit if row else "classic", level=compute_level(user.total_xp)["level"], outfits=OUTFITS)


def change(db, user, req):
    row = db.get(RoomState, user.id)
    if req.version != (row.version if row else 0):
        raise HTTPException(409, "มีข้อมูลใหม่ กรุณาโหลดหน้าอีกครั้ง")
    items = inventory(row)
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
    elif req.action in ("preview", "start"):
        plan = propose(db, items, req.target, req.id, req.reduction)
        if req.action == "preview":
            return plan
        if row.plan and len(json.loads(row.plan)["days"]) < 7:
            raise HTTPException(409, "มีแผนที่กำลังทำอยู่ กรุณาจบหรือยกเลิกก่อน")
        plan["start"] = today
        row.plan = json.dumps(plan, ensure_ascii=False)
    elif req.action == "cancel":
        row.plan = None
    elif req.action == "check" and row.plan:
        plan = json.loads(row.plan)
        days = plan["days"]
        if today in days or len(days) >= 7:
            raise HTTPException(409, "บันทึกวันนี้แล้ว")
        ok, _ = award_xp(db, user, 20, "ROOM", "ภารกิจประหยัดไฟส่วนตัว", f"room-{user.id}-{today}", evidence_level="SELF_REPORTED")
        if not ok:
            raise HTTPException(409, "บันทึกวันนี้แล้ว")
        days.append(today)
        if len(days) == 7 and date.fromisoformat(today)-date.fromisoformat(days[0]) == timedelta(days=6):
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
    elif req.action == "join" and req.code and db.query(RoomState).filter_by(team=req.code).first():
        row.team = req.code
    elif req.action == "leave":
        row.team = None
    elif req.action == "outfit" and OUTFITS.get(req.code, 999999) <= compute_level(user.total_xp)["level"]:
        row.outfit = req.code
    else:
        raise HTTPException(422, "ตรวจสอบรหัสหรือสถานะภารกิจอีกครั้ง")
    try:
        db.commit()
    except StaleDataError:
        db.rollback()
        raise HTTPException(409, "ข้อมูลเปลี่ยนแล้ว กรุณาโหลดใหม่")
    return state(db, user, row)
