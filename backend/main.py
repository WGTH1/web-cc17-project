"""EcoQuest FastAPI Backend — Main Application."""
from __future__ import annotations

import asyncio
import re
from backend import room, local_analysis
import hashlib
import io
import json
import logging
import secrets
import threading
import time
from contextlib import asynccontextmanager
from typing import Optional

from fastapi import Form, Body, Depends, FastAPI, File, Header, HTTPException, Query, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from PIL import Image
from sqlalchemy import func, text
from sqlalchemy.exc import IntegrityError, OperationalError
from sqlalchemy.orm import Session

from backend.agent_tools import search_appliance_database, search_egat_knowledge
from backend.ai_service import analyze_appliance_vision, analyze_bill_ocr, close_http_client, run_ai_agent
from backend.anti_cheat import (
    award_xp,
    check_chat_rate_limit,
    check_duplicate_image,
    check_ip_rate_limit,
    check_scan_rate_limit,
    compute_dhash,
    compute_sha256,
    remaining_discovery_xp,
)
from backend.calculator import (
    calculate_bill_comparison,
    calculate_recycling_co2,
    calculate_reduction_by_hours,
    calculate_usage_and_impact,
    get_energy_constants,
)
from backend.config import (
    CORS_ORIGINS,
    DAILY_GOAL_BONUS_XP,
    DAILY_GOAL_TARGET,
    DAILY_MISSION_POOL_SIZE,
    IS_VERCEL,
    MAX_DAILY_DISCOVERY_XP,
    MAX_DAILY_SWAPS,
    MAX_UPLOAD_BYTES,
    MONTHLY_REWARD_TIERS,
    SESSION_RATE_LIMIT_PER_MIN,
    active_ai_provider,
    compute_level,
    today_bangkok_str,
)
from backend.csv_importer import import_all_csvs
from backend.database import IS_POSTGRES, IS_SQLITE, SessionLocal, get_db, init_schema
from backend.demo_impact import analyze_sample_households
from backend.mission_service import (
    _mission_matches_user,
    _user_appliance_names,
    _goal_dict,
    check_and_unlock_achievements,
    complete_daily_mission,
    ensure_daily_missions,
    get_or_create_daily_goal,
    get_or_create_streak,
    regenerate_uncompleted_missions_for_profile_change,
    serialize_daily_mission,
    submit_quiz_answer,
    swap_daily_mission,
    update_streak_on_activity,
)
from backend.models import (
    Achievement,
    ChatMessage,
    DailyGoal,
    DailyMission,
    EgatAppliance,
    EgatCarbonFactor,
    EgatHousehold,
    EgatKnowledge,
    EgatProduct,
    EnergyRecord,
    ImpactRecord,
    Mission,
    ProductCollection,
    ScanEvent,
    User,
    UserAchievement,
    UserAppliance,
    UserProfile,
    XpTransaction,
)
from backend.schemas import (
    AgentChatRequest,
    CalculatorRequest,
    EnergyRecordRequest,
    MissionCompleteRequest,
    ProfileUpdateRequest,
    QuizSubmitRequest,
    ScanConfirmRequest,
    SessionInitRequest,
)


def _hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


_db_ready = False
_db_ready_lock = threading.Lock()


def _ensure_db_ready() -> None:
    global _db_ready
    if _db_ready:
        return
    with _db_ready_lock:
        if _db_ready:
            return
        init_schema()
        if IS_VERCEL and IS_SQLITE:
            logger.error(
                "Running on Vercel with ephemeral SQLite (/tmp/ecoquest.db). "
                "Set DATABASE_URL to PostgreSQL (Supabase) so user sessions persist across instances."
            )
        with SessionLocal() as db:
            # Auto-import CSVs idempotently if DB is empty
            needs_seed = (
                db.query(EgatCarbonFactor).count() == 0
                or db.query(EgatKnowledge).count() == 0
                or db.query(EgatAppliance).count() == 0
                or db.query(Mission).count() == 0
            )
            if needs_seed:
                try:
                    import_all_csvs(db)
                except IntegrityError:
                    # Another serverless instance seeded concurrently
                    db.rollback()
        _db_ready = True


logger = logging.getLogger("ecoquest.api")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    _ensure_db_ready()
    try:
        yield
    finally:
        await close_http_client()


app = FastAPI(
    title="EcoQuest — Play Today, Save Tomorrow",
    description="API สำหรับเว็บไซต์ EcoQuest (Click Camp 17: Sustainable Energy for the Future — กฟผ.)",
    version="1.0.0",
    lifespan=lifespan,
)


@app.middleware("http")
async def _lazy_db_init(request, call_next):
    if not _db_ready and request.url.path.startswith("/api/"):
        _ensure_db_ready()
    return await call_next(request)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(OperationalError)
async def _database_busy(request, exc: OperationalError):
    logger.warning("Database OperationalError on %s %s: %s", request.method, request.url.path, exc)
    return JSONResponse({"detail": "ระบบกำลังบันทึกข้อมูลอื่นอยู่ กรุณาลองอีกครั้ง"}, status_code=503)


def _format_bound(value) -> Optional[str]:
    if isinstance(value, (int, float)):
        return f"{value:g}"
    return str(value) if value is not None else None


@app.exception_handler(RequestValidationError)
async def _invalid_input(_request, exc: RequestValidationError):
    """Thai messages, and never echo the input: JSON cannot carry an infinite number back."""
    errors = []
    for e in exc.errors():
        ctx, kind = e.get("ctx") or {}, e["type"]
        if kind in ("less_than_equal", "less_than"):
            bound = _format_bound(ctx.get("le", ctx.get("lt")))
            msg = f"ต้องไม่เกิน {bound}" if bound is not None else "ค่าสูงเกินที่กำหนด"
        elif kind in ("greater_than_equal", "greater_than"):
            bound = _format_bound(ctx.get("ge", ctx.get("gt")))
            prefix = "มากกว่า" if kind == "greater_than" else "ไม่น้อยกว่า"
            msg = f"ต้อง{prefix} {bound}" if bound is not None else "ค่าต่ำเกินที่กำหนด"
        elif kind in ("missing", "string_too_short"):
            msg = "กรุณากรอกข้อมูล"
        elif kind == "string_too_long":
            max_len = ctx.get("max_length")
            msg = f"ยาวเกิน {max_len} ตัวอักษร" if max_len is not None else "ข้อความยาวเกินกำหนด"
        else:
            msg = "รูปแบบไม่ถูกต้อง"
        errors.append({"type": kind, "loc": list(e["loc"]), "msg": msg})
    return JSONResponse({"detail": errors}, status_code=422)


def _extract_token(
    authorization: Optional[str] = Header(default=None),
    x_ecoquest_token: Optional[str] = Header(default=None),
) -> Optional[str]:
    if x_ecoquest_token and x_ecoquest_token.strip():
        return x_ecoquest_token.strip()
    if authorization and authorization.lower().startswith("bearer "):
        tok = authorization[7:].strip()
        if tok:
            return tok
    return None


def _mission_rules() -> dict:
    return {
        "pick_target": DAILY_GOAL_TARGET,
        "pool_size": DAILY_MISSION_POOL_SIZE,
        "bonus_xp": DAILY_GOAL_BONUS_XP,
        "requires_action_for_bonus": True,
        "max_daily_discovery_xp": MAX_DAILY_DISCOVERY_XP,
        "max_daily_swaps": MAX_DAILY_SWAPS,
        "reset_time": "00:00 Asia/Bangkok",
    }


def _validate_image_bytes(image_bytes: bytes) -> None:
    try:
        with Image.open(io.BytesIO(image_bytes)) as img:
            img.verify()
        with Image.open(io.BytesIO(image_bytes)) as img:
            img.load()  # verify() accepts truncated files
    except Exception:  # PIL raises many types here, SyntaxError and DecompressionBombError included
        raise HTTPException(status_code=400, detail="ไฟล์รูปภาพไม่ถูกต้องหรือเสียหาย กรุณาอัปโหลด JPG, PNG หรือ WEBP")


def get_current_user(
    db: Session = Depends(get_db),
    token: Optional[str] = Depends(_extract_token),
) -> User:
    if not token:
        raise HTTPException(status_code=401, detail="กรุณาเริ่มต้นเซสชันผู้เล่นก่อนใช้งาน")
    th = _hash_token(token)
    user = db.query(User).filter(User.auth_token_hash == th).first()
    if not user:
        raise HTTPException(status_code=401, detail="โทเค็นเซสชันไม่ถูกต้องหรือหมดอายุ")
    return user


def _serialize_user_profile(db: Session, user: User) -> dict:
    prof = user.profile
    if not prof:
        prof = UserProfile(user_id=user.id)
        db.add(prof)
        db.commit()
        db.refresh(prof)
    streak = get_or_create_streak(db, user.id)
    apps = db.query(UserAppliance).filter(UserAppliance.user_id == user.id).all()
    lvl = compute_level(user.total_xp)
    return {
        "user_uuid": user.user_uuid,
        "display_name": user.display_name,
        "level": lvl,
        "streak": {
            "current_streak": streak.current_streak,
            "longest_streak": streak.longest_streak,
            "last_active_date": streak.last_active_date,
        },
        "profile": {
            "home_type": prof.home_type,
            "residents": prof.residents,
            "goals": json.loads(prof.goals_json or "[]"),
            "onboarding_completed": prof.onboarding_completed,
            "avatar_style": prof.avatar_style,
        },
        "appliances": [
            {
                "appliance_th": a.appliance_th,
                "quantity": a.quantity,
                "estimated_watt": a.estimated_watt,
                "hours_per_day": a.hours_per_day,
                "has_label5": a.has_label5,
                "label5_stars": a.label5_stars,
            }
            for a in apps
        ],
    }


def _match_ecodex_product(db: Session, appliance_type: str, brand: str = "", model: str = "") -> tuple[Optional[EgatProduct], str]:
    """Match scanned info strictly against egat_products.

    NEVER claims exact model verification if only category matches!
    Returns (product_or_category_row, verification_status).
    """
    b = (brand or "").strip()
    m = (model or "").strip()
    if m:
        pq = db.query(EgatProduct).filter(EgatProduct.model.isnot(None))
        if b:
            pq_brand = pq.filter(func.lower(EgatProduct.brand) == b.lower())
        else:
            pq_brand = pq
        exact = pq_brand.filter(func.lower(EgatProduct.model) == m.lower()).first()
        if exact and (not appliance_type or appliance_type == exact.category_th):
            return exact, "exact_model"

    # Fallback category match (clearly tagged category_only, NOT exact model verified)
    t = (appliance_type or "").strip()
    cats = db.query(EgatProduct).filter(EgatProduct.model.is_(None)).all()
    # 1. Exact category match first (prevents e.g. 'หลอดฟลูออเรสเซนต์' matching 'หลอด LED' via 'หลอด')
    if t:
        for c in cats:
            if t == c.category_th or t.lower() == (c.category_en or "").lower():
                return c, ("model_not_found_category_matched" if m else "category_only")
    alias_pairs = [
        ("ฟลูออเรสเซนต์", "หลอดฟลูออเรสเซนต์"),
        ("led", "หลอด LED"),
        ("หลอด", "หลอด LED"),
        ("แอร์", "เครื่องปรับอากาศ"),
        ("ปรับอากาศ", "เครื่องปรับอากาศ"),
        ("air", "เครื่องปรับอากาศ"),
        ("พัดลม", "พัดลม"),
        ("fan", "พัดลม"),
        ("ตู้เย็น", "ตู้เย็น"),
        ("fridge", "ตู้เย็น"),
        ("refrigerator", "ตู้เย็น"),
        ("ทีวี", "โทรทัศน์"),
        ("โทรทัศน์", "โทรทัศน์"),
        ("tv", "โทรทัศน์"),
        ("หม้อหุงข้าว", "หม้อหุงข้าว"),
        ("ซักผ้า", "เครื่องซักผ้า"),
        ("น้ำอุ่น", "เครื่องทำน้ำอุ่น"),
        ("ไมโครเวฟ", "ไมโครเวฟ"),
        ("เตารีด", "เตารีด"),
        ("กาต้มน้ำ", "กาต้มน้ำไฟฟ้า"),
        ("ปั๊มน้ำ", "เครื่องปั๊มน้ำ"),
        ("ฟอกอากาศ", "เครื่องฟอกอากาศ"),
    ]
    tl = t.lower()
    target_cat = None
    for kw, cat in alias_pairs:
        if kw in tl:
            target_cat = cat
            break
    if target_cat:
        for c in cats:
            if c.category_th == target_cat:
                return c, ("model_not_found_category_matched" if m else "category_only")
    for c in cats:
        if t and (t in c.category_th or c.category_th in t):
            return c, ("model_not_found_category_matched" if m else "category_only")
    return None, "unverified"


# ============================================================
# Health & Metadata
# ============================================================

_meta_counts_lock = threading.Lock()
_meta_counts_cache: dict[str, tuple[float, dict[str, int]]] = {}
_META_COUNTS_TTL_SECS = 300.0


def _get_meta_database_counts(db: Session) -> dict[str, int]:
    bind = db.get_bind()
    cache_key = str(bind.url) if bind is not None else ""
    now = time.monotonic()
    with _meta_counts_lock:
        cached = _meta_counts_cache.get(cache_key)
        if cached and (now - cached[0]) < _META_COUNTS_TTL_SECS:
            return dict(cached[1])
    counts = {
        "egat_knowledge_total": db.query(EgatKnowledge).count(),
        "egat_knowledge_idea1": db.query(EgatKnowledge).filter(EgatKnowledge.source_file == "idea1-energy-saving-assistant.csv").count(),
        "egat_knowledge_idea4": db.query(EgatKnowledge).filter(EgatKnowledge.source_file == "idea4-kids-clean-energy-chatbot.csv").count(),
        "egat_households": db.query(EgatHousehold).count(),
        "egat_appliances": db.query(EgatAppliance).count(),
        "egat_carbon_factors": db.query(EgatCarbonFactor).count(),
        "egat_products_total": db.query(EgatProduct).count(),
        "ecodex_categories": db.query(EgatProduct).filter(EgatProduct.model.is_(None)).count(),
        "missions": db.query(Mission).count(),
    }
    with _meta_counts_lock:
        _meta_counts_cache[cache_key] = (now, counts)
    return dict(counts)


def _client_ip_for_rate_limit(request: Request) -> Optional[str]:
    forwarded = (request.headers.get("x-forwarded-for") or "").split(",")[0].strip()
    real_ip = (request.headers.get("x-real-ip") or "").strip()
    if forwarded:
        return forwarded
    if real_ip:
        return real_ip
    host = request.client.host if request.client else ""
    if not host or host == "testclient":
        return None
    return host


@app.get("/api/meta/status")
def api_meta_status(db: Session = Depends(get_db)):
    consts = get_energy_constants(db)
    return {
        "status": "ok",
        "app": "EcoQuest — Play Today, Save Tomorrow",
        "event": "Click Camp 17 Mini Hackathon (กฟผ.)",
        "today_bangkok": today_bangkok_str(),
        "database_backend": "postgres" if IS_POSTGRES else "sqlite",
        "ai_provider_mode": active_ai_provider(),
        "vision_provider_mode": active_ai_provider("vision"),
        "vision_api_ready": active_ai_provider("vision") in ("gemini", "openai"),
        "database_counts": _get_meta_database_counts(db),
        "constants": {
            "emission_factor": consts.emission_factor,
            "emission_unit": consts.emission_unit,
            "reference_price": consts.reference_price,
            "price_unit": consts.price_unit,
            "source_file": consts.source_file,
        },
    }


@app.get("/api/meta/appliances")
def api_meta_appliances(db: Session = Depends(get_db)):
    """Return available standard appliances grounded in CSV 2/3 for Onboarding & Manual Scanner."""
    rows = db.query(EgatAppliance.appliance_th).distinct().all()
    names = sorted({r[0] for r in rows})
    core_order = ["หลอดไฟ", "เครื่องปรับอากาศ", "พัดลม", "ตู้เย็น (2 ประตู)", "โทรทัศน์", "หม้อหุงข้าว", "เครื่องซักผ้า", "เครื่องทำน้ำอุ่น", "เตารีด", "ไมโครเวฟ", "กาต้มน้ำไฟฟ้า", "เครื่องฟอกอากาศ"]
    ordered = [n for n in core_order if n in names] + [n for n in names if n not in core_order]
    recycling = [
        {"item_th": r.item_th, "factor_value": r.factor_value, "factor_unit": r.factor_unit}
        for r in db.query(EgatCarbonFactor).filter(EgatCarbonFactor.factor_type == "recycling").all()
    ]
    return {"appliances": ordered, "recycling_items": recycling}


# ============================================================
# Session / Auth / Profile / Onboarding
# ============================================================

@app.post("/api/auth/session")
def api_create_session(
    request: Request,
    req: Optional[SessionInitRequest] = Body(default=None),
    db: Session = Depends(get_db),
):
    client_ip = _client_ip_for_rate_limit(request)
    if client_ip:
        allowed, _ = check_ip_rate_limit("session", client_ip, SESSION_RATE_LIMIT_PER_MIN)
        if not allowed:
            raise HTTPException(
                status_code=429,
                detail="มีการสร้างเซสชันถี่เกินไป กรุณารอสักครู่แล้วลองใหม่อีกครั้ง",
            )
    raw_token = secrets.token_urlsafe(32)
    user_uuid = secrets.token_hex(16)
    req_name = req.display_name if req else None
    name = (req_name or "นักสำรวจพลังงาน").strip()[:80] or "นักสำรวจพลังงาน"
    user = User(
        user_uuid=user_uuid,
        auth_token_hash=_hash_token(raw_token),
        display_name=name,
        total_xp=0,
    )
    db.add(user)
    db.flush()
    db.add(UserProfile(user_id=user.id, onboarding_completed=False))
    db.commit()
    db.refresh(user)
    ensure_daily_missions(db, user.id)
    return {"token": raw_token, "user": _serialize_user_profile(db, user)}


@app.get("/api/profile")
def api_get_profile(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return _serialize_user_profile(db, user)


@app.put("/api/profile")
def api_update_profile(
    req: ProfileUpdateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    prof = user.profile
    if not prof:
        prof = UserProfile(user_id=user.id)
        db.add(prof)
        db.flush()

    if req.display_name is not None:
        user.display_name = req.display_name.strip()[:80] or user.display_name
    if req.home_type is not None:
        prof.home_type = req.home_type.strip()[:64]
    if req.residents is not None:
        prof.residents = int(req.residents)
    if req.goals is not None:
        prof.goals_json = json.dumps(req.goals[:8], ensure_ascii=False)
    if req.avatar_style is not None:
        prof.avatar_style = req.avatar_style.strip()[:40]
    if req.onboarding_completed is not None:
        prof.onboarding_completed = bool(req.onboarding_completed)

    if req.appliances is not None:
        db.query(UserAppliance).filter(UserAppliance.user_id == user.id).delete()
        seen = set()
        for ap in req.appliances:
            name = ap.appliance_th.strip()
            if not name or name in seen:
                continue
            seen.add(name)
            db.add(
                UserAppliance(
                    user_id=user.id,
                    appliance_th=name,
                    quantity=ap.quantity,
                    estimated_watt=ap.estimated_watt,
                    hours_per_day=ap.hours_per_day,
                    has_label5=ap.has_label5,
                    label5_stars=ap.label5_stars,
                    source="onboarding",
                )
            )
    db.commit()
    db.refresh(user)

    # Ensure daily quests match newly updated appliances (never keep AC quests if user has no AC!)
    ensure_daily_missions(db, user.id)
    regenerate_uncompleted_missions_for_profile_change(db, user.id)
    return _serialize_user_profile(db, user)


# ============================================================
# Home Page
# ============================================================

@app.get("/api/home")
def api_home(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    consts = get_energy_constants(db)
    dms = ensure_daily_missions(db, user.id)
    goal = get_or_create_daily_goal(db, user.id)
    streak = get_or_create_streak(db, user.id)

    # Segregated impact preview
    impacts = db.query(ImpactRecord).filter(ImpactRecord.user_id == user.id).all()
    est_kwh = sum(i.kwh_saved for i in impacts if i.impact_group == "ESTIMATED")
    est_baht = sum(i.baht_saved for i in impacts if i.impact_group == "ESTIMATED")
    est_co2 = sum(i.co2_kg_saved for i in impacts if i.impact_group == "ESTIMATED")

    latest_bill = (
        db.query(EnergyRecord)
        .filter(EnergyRecord.user_id == user.id)
        .order_by(EnergyRecord.period_label.desc())
        .first()
    )

    # Grounded AI Recommendation card from user's available mission + EGAT KB
    owned = _user_appliance_names(db, user.id)

    def is_owned(m):
        return bool(owned and m.target_appliance and _mission_matches_user(m, owned))

    actions = [d for d in dms if d.status == "AVAILABLE" and d.mission.mission_type == "ACTION"]
    # Prefer something the player has at home, then any appliance mission, then a general one.
    next_dm = min(
        actions,
        key=lambda d: (not is_owned(d.mission), not d.mission.target_appliance),
        default=None,
    )
    if not next_dm:
        next_dm = next((d for d in dms if d.status == "AVAILABLE"), None)

    if next_dm:
        kb_hit = search_egat_knowledge(db, next_dm.mission.target_appliance or "ประหยัดไฟ เบอร์ 5", limit=1)
        tip_source = kb_hit["results"][0] if kb_hit.get("results") else None
        recommendation = {
            "daily_mission_id": next_dm.id,
            "title": next_dm.mission.title,
            "target_appliance": next_dm.mission.target_appliance if is_owned(next_dm.mission) else None,
            "mission_type": next_dm.mission.mission_type,
            "xp_reward": next_dm.mission.xp_reward,
            "message": (
                f"ลองทำภารกิจ '{next_dm.mission.title}' วันนี้ครับ — {next_dm.mission.description}"
            ),
            "source_title": tip_source["title"] if tip_source else next_dm.mission.source_title,
            "source_url": tip_source["url"] if tip_source else next_dm.mission.source_url,
            "source_file": tip_source["source_file"] if tip_source else next_dm.mission.source_file,
        }
    else:
        recommendation = {
            "daily_mission_id": None,
            "title": "ทำภารกิจวันนี้ครบแล้ว!",
            "mission_type": "DONE",
            "xp_reward": 0,
            "message": "เยี่ยมมาก! วันนี้คุณพิชิตภารกิจครบแล้ว ลองคุยกับน้องคูเอส หรืออัปโหลดบิลค่าไฟในหน้าผลลัพธ์ต่อได้ครับ",
            "source_title": "คลังความรู้ กฟผ.",
            "source_url": "https://www.egat.co.th/home/",
            "source_file": "idea1-energy-saving-assistant.csv",
        }

    ecodex_discovered = db.query(ProductCollection).filter(ProductCollection.user_id == user.id).count()
    ecodex_total = db.query(EgatProduct).filter(EgatProduct.model.is_(None)).count()

    return {
        "user": _serialize_user_profile(db, user),
        "daily_goal": _goal_dict(goal),
        "streak": {
            "current_streak": streak.current_streak,
            "longest_streak": streak.longest_streak,
        },
        "recommendation": recommendation,
        "impact_preview": {
            "estimated": {
                "kwh": round(est_kwh, 3),
                "baht": round(est_baht, 2),
                "co2_kg": round(est_co2, 3),
                "label": "ประเมินจากภารกิจที่รายงาน (Estimated)",
            },
            "meter_bill": (
                {
                    "period_label": latest_bill.period_label,
                    "saved_kwh": round(latest_bill.saved_kwh_vs_prev or 0.0, 2),
                    "saved_baht": round(latest_bill.saved_baht_vs_prev or 0.0, 2),
                    "saved_co2_kg": round(latest_bill.saved_co2_vs_prev or 0.0, 2),
                    "reduction_percent": latest_bill.reduction_percent,
                    "evidence_level": latest_bill.evidence_level,
                }
                if latest_bill and latest_bill.saved_kwh_vs_prev is not None
                else None
            ),
            "constants": {
                "emission_factor": consts.emission_factor,
                "reference_price": consts.reference_price,
                "source_file": consts.source_file,
            },
        },
        "ecodex_progress": {"discovered": ecodex_discovered, "total_categories": ecodex_total},
    }


# ============================================================
# Daily Quests
# ============================================================

@app.get("/api/missions/today")
def api_missions_today(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    dms = ensure_daily_missions(db, user.id)
    goal = get_or_create_daily_goal(db, user.id)
    return {
        "goal_date": goal.goal_date,
        "daily_goal": _goal_dict(goal),
        "missions": [serialize_daily_mission(db, dm, goal) for dm in dms],
        "rules": _mission_rules(),
    }


@app.post("/api/missions/{daily_mission_id}/swap")
def api_swap_mission(
    daily_mission_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        res = swap_daily_mission(db, user, daily_mission_id)
        goal = get_or_create_daily_goal(db, user.id)
        dms = ensure_daily_missions(db, user.id)
        return {
            **res,
            "goal_date": goal.goal_date,
            "daily_goal": _goal_dict(goal),
            "missions": [serialize_daily_mission(db, dm, goal) for dm in dms],
            "rules": _mission_rules(),
        }
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/missions/{daily_mission_id}/complete")
def api_complete_mission(
    daily_mission_id: int,
    req: MissionCompleteRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    dm_check = (
        db.query(DailyMission)
        .filter(DailyMission.id == daily_mission_id, DailyMission.user_id == user.id)
        .first()
    )
    if not dm_check:
        raise HTTPException(status_code=404, detail="ไม่พบภารกิจประจำวันนี้")
    if dm_check.mission.verification_method == "quiz":
        raise HTTPException(status_code=400, detail="ภารกิจนี้ต้องตอบควิซให้ถูกต้องก่อนรับ XP")
    if dm_check.mission.verification_method == "scan":
        raise HTTPException(status_code=400, detail="ภารกิจนี้ต้องสแกนฉลากหรืออุปกรณ์จากหน้าสแกน")

    ev = req.evidence_level if req.evidence_level in ("SELF_REPORTED", "PHOTO_SUPPORTED") else "SELF_REPORTED"
    try:
        return complete_daily_mission(
            db=db,
            user=user,
            daily_mission_id=daily_mission_id,
            idempotency_key=req.idempotency_key,
            evidence_level=ev,
            note=req.note,
            hours_reduced=req.hours_reduced,
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/missions/{daily_mission_id}/quiz")
def api_submit_quiz(
    daily_mission_id: int,
    req: QuizSubmitRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return submit_quiz_answer(
            db=db,
            user=user,
            daily_mission_id=daily_mission_id,
            selected_index=req.selected_index,
            idempotency_key=req.idempotency_key,
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


# ============================================================
# AI Vision Scanner & EcoDex
# ============================================================

@app.post("/api/scanner/analyze")
async def api_scanner_analyze(
    local_label: str = Form(default='', max_length=1024),
    mode: str = Query("device", pattern="^(label|device)$"),
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    allowed, recent_cnt = check_scan_rate_limit(db, user.id)
    if not allowed:
        raise HTTPException(
            status_code=429,
            detail=f"คุณส่งภาพเร็วเกินไป ({recent_cnt} ครั้ง/นาที) กรุณารอสักครู่แล้วลองใหม่อีกครั้ง",
        )

    image_bytes = await file.read(MAX_UPLOAD_BYTES + 1)
    if not image_bytes:
        raise HTTPException(status_code=400, detail="ไม่พบข้อมูลรูปภาพที่อัปโหลด")
    if len(image_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail=f"ขนาดไฟล์เกินกำหนด ({MAX_UPLOAD_BYTES // (1024*1024)} MB)")

    mime = file.content_type or "image/jpeg"
    if not mime.startswith("image/"):
        raise HTTPException(status_code=400, detail="กรุณาอัปโหลดไฟล์รูปภาพเท่านั้น (JPG, PNG, WEBP)")
    await asyncio.to_thread(_validate_image_bytes, image_bytes)

    goal = get_or_create_daily_goal(db, user.id)
    sha256 = compute_sha256(image_bytes)
    phash = await asyncio.to_thread(compute_dhash, image_bytes)
    dup_info = check_duplicate_image(db, user.id, sha256, phash, purpose="appliance")

    vision = await local_analysis.identify(db, image_bytes, mime, mode, local_label, analyze_appliance_vision)

    # DB lookup strictly checks exact brand/model vs category-only
    matched_prod, verify_status = _match_ecodex_product(
        db,
        appliance_type=vision.get("appliance_type", ""),
        brand=vision.get("brand", ""),
        model=vision.get("model", ""),
    )
    db_search = (
        search_appliance_database(
            db,
            vision.get("appliance_type", ""),
            brand=vision.get("brand") or None,
            model=vision.get("model") or None,
        )
        if vision.get("appliance_type")
        else None
    )

    # Log scan event for anti-cheat audit
    db.add(
        ScanEvent(
            user_id=user.id,
            image_sha256=sha256,
            image_phash=phash,
            scan_purpose="appliance",
            is_duplicate=dup_info["is_duplicate"],
            result_summary=json.dumps(
                {"appliance_type": vision.get("appliance_type"), "model": vision.get("model"), "verify_status": verify_status},
                ensure_ascii=False,
            ),
        )
    )
    db.commit()

    return {
        "vision_result": {
            "appliance_type": vision.get("appliance_type", ""),
            "brand": vision.get("brand", ""),
            "model": vision.get("model", ""),
            "watt": vision.get("watt"),
            "annual": vision.get("annual"),
            "has_label5": vision.get("has_label5"),
            "label5_stars": vision.get("label5_stars"),
            "confidence": vision.get("confidence", 0.0),
            "visible_evidence": vision.get("visible_evidence", []),
            "needs_confirmation": vision.get("needs_confirmation", True),
        },
        "provider": vision.get("provider"),
        "error_message": vision.get("error_message"),
        "anti_cheat": {
            "image_sha256": sha256,
            "image_phash": phash,
            "is_duplicate_image": dup_info["is_duplicate"],
            "duplicate_reason": dup_info["reason"],
            "discovery_cap_reached": remaining_discovery_xp(goal) <= 0,
            "note": "ตรวจพบรูปภาพซ้ำ ระบบจะยังอนุญาตให้ดูข้อมูลได้แต่จะไม่ให้แต้ม Discovery ซ้ำ" if dup_info["is_duplicate"] else "ภาพใหม่พร้อมบันทึก",
        },
        "verification": {
            "status": verify_status,
            "message": (
                f"พบข้อมูลรุ่น {matched_prod.brand} {matched_prod.model} ในฐานข้อมูล กฟผ."
                if verify_status == "exact_model" and matched_prod
                else (
                    "ไม่พบข้อมูลรุ่นนี้ในฐานข้อมูล (พบเพียงประเภทอุปกรณ์)"
                    if verify_status == "model_not_found_category_matched"
                    else (
                        "พบข้อมูลประเภทอุปกรณ์ในฐานข้อมูล กฟผ. (ไม่ได้ตรวจสอบระดับรุ่น)"
                        if verify_status == "category_only"
                        else "ไม่พบข้อมูลรุ่นนี้ในฐานข้อมูล"
                    )
                )
            ),
            "matched_product": (
                {
                    "id": matched_prod.id,
                    "category_th": matched_prod.category_th,
                    "brand": matched_prod.brand,
                    "model": matched_prod.model,
                    "watt_reference": matched_prod.watt_reference,
                    "kwh_per_year_ref": None if vision.get("watt") else matched_prod.kwh_per_year_ref,
                    "baht_per_year_ref": None if vision.get("watt") else matched_prod.baht_per_year_ref,
                    "label5_stars": matched_prod.label5_stars,
                    "source_note": matched_prod.source_note,
                    "source_url": matched_prod.source_url,
                }
                if matched_prod
                else None
            ),
            "db_search": db_search,
        },
        "carbon_note": "การสแกนหรือค้นพบอุปกรณ์จะถูกบันทึกในสถานะ DISCOVERED และไม่นับเป็นการลดคาร์บอนโดยอัตโนมัติ",
    }


@app.post("/api/scanner/confirm")
def api_scanner_confirm(
    req: ScanConfirmRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    matched_prod, verify_status = _match_ecodex_product(
        db, appliance_type=req.appliance_type, brand=req.brand or "", model=req.model or ""
    )
    if not matched_prod:
        raise HTTPException(
            status_code=404,
            detail="ไม่พบข้อมูลรุ่นนี้ในฐานข้อมูล — กรุณาเลือกประเภทอุปกรณ์มาตรฐานที่มีอยู่ในสมุด EcoDex",
        )

    goal = get_or_create_daily_goal(db, user.id)
    already_discovered = (
        db.query(ProductCollection)
        .filter(ProductCollection.user_id == user.id, ProductCollection.product_id == matched_prod.id)
        .first()
    )

    # Server-side duplicate verification (never rely blindly on client boolean)
    server_dup = False
    latest_ev = None
    if req.image_sha256:
        latest_ev = (
            db.query(ScanEvent)
            .filter(
                ScanEvent.user_id == user.id,
                ScanEvent.image_sha256 == req.image_sha256,
                ScanEvent.scan_purpose == "appliance",
            )
            .order_by(ScanEvent.id.desc())
            .first()
        )
        if latest_ev and latest_ev.is_duplicate:
            server_dup = True
        elif (
            db.query(ProductCollection.id)
            .filter(ProductCollection.user_id == user.id, ProductCollection.image_sha256 == req.image_sha256)
            .first()
            is not None
        ):
            server_dup = True
    is_dup = bool(req.is_duplicate_image or server_dup)
    # XP needs a photo that this user really scanned; the entry itself may be saved without one.
    no_xp = is_dup or latest_ev is None

    xp_awarded = 0
    is_new_discovery = False
    if not already_discovered:
        # Enforce daily discovery XP cap (10 XP/day) and duplicate image anti-cheat
        rem = remaining_discovery_xp(goal)
        grant = 0 if no_xp else min(10, rem)
        col = ProductCollection(
            user_id=user.id,
            product_id=matched_prod.id,
            category_th=matched_prod.category_th,
            detected_brand=(req.brand or "").strip() or matched_prod.brand,
            detected_model=(req.model or "").strip() or matched_prod.model,
            detected_watt=req.watt,
            has_label5=req.has_label5,
            label5_stars=req.label5_stars,
            verification_status=verify_status,
            evidence_level="DISCOVERED",
            xp_awarded=0,
            image_sha256=req.image_sha256,
        )
        try:
            with db.begin_nested():
                db.add(col)
                db.flush()
            is_new_discovery = True
        except IntegrityError:
            existing_col = (
                db.query(ProductCollection)
                .filter(ProductCollection.user_id == user.id, ProductCollection.product_id == matched_prod.id)
                .first()
            )
            if existing_col is None:
                raise
            col = existing_col
            is_new_discovery = False

        if is_new_discovery:
            if grant > 0:
                ok, xp_awarded = award_xp(
                    db=db,
                    user=user,
                    amount=grant,
                    source_type="ecodex_discovery",
                    source_id=str(matched_prod.id),
                    description=f"ค้นพบรายการใหม่ใน EcoDex: {matched_prod.category_th}",
                    idempotency_key=f"ecodex:{user.id}:{matched_prod.id}",
                    evidence_level="DISCOVERED",
                )
                col.xp_awarded = xp_awarded
                goal.discovery_xp_earned += xp_awarded

            update_streak_on_activity(db, user.id)
            db.commit()
    else:
        col = already_discovered

    # Optionally complete a linked DISCOVERY daily mission (cap 10 XP/day strictly enforced across EcoDex + Discovery!)
    mission_result = None
    if req.daily_mission_id:
        dm = (
            db.query(DailyMission)
            .filter(
                DailyMission.id == req.daily_mission_id,
                DailyMission.user_id == user.id,
                DailyMission.mission_date == today_bangkok_str(),
            )
            .first()
        )
        if dm and dm.status == "AVAILABLE" and dm.mission.mission_type == "DISCOVERY":
            mission_result = complete_daily_mission(
                db=db,
                user=user,
                daily_mission_id=dm.id,
                idempotency_key=f"scan_mission:{req.idempotency_key}",
                evidence_level="DISCOVERED",
                note=f"สแกน {matched_prod.category_th} ({verify_status})",
                image_sha256=req.image_sha256,
                image_phash=req.image_phash,
                allow_discovery_zero_xp=True,
                block_discovery_xp=no_xp,
            )

    new_achs = check_and_unlock_achievements(db, user)
    db.commit()
    db.refresh(user)
    db.refresh(goal)

    return {
        "is_new_discovery": is_new_discovery,
        "xp_awarded": xp_awarded,
        "mission_result": mission_result,
        "new_achievements": new_achs,
        "verification_status": verify_status,
        "verification_message": (
            f"ตรวจสอบรุ่น {matched_prod.brand} {matched_prod.model} สำเร็จ"
            if verify_status == "exact_model"
            else (
                "ไม่พบข้อมูลรุ่นนี้ในฐานข้อมูล (บันทึกตามประเภทอุปกรณ์เพื่อการเรียนรู้)"
                if verify_status == "model_not_found_category_matched"
                else "บันทึกประเภทอุปกรณ์ลง EcoDex เรียบร้อยแล้ว (ระดับประเภท)"
            )
        ),
        "duplicate_image_blocked_xp": bool(is_dup and (is_new_discovery or (mission_result and not mission_result.get("already_submitted")))),
        "discovery_cap_reached": remaining_discovery_xp(goal) <= 0,
        "total_xp": user.total_xp,
        "product": {
            "id": matched_prod.id,
            "slug": matched_prod.slug,
            "category_th": matched_prod.category_th,
            "category_en": matched_prod.category_en,
            "brand": col.detected_brand or matched_prod.brand,
            "model": col.detected_model or matched_prod.model,
            "watt_reference": req.watt or matched_prod.watt_reference,
            "kwh_per_year_ref": None if req.watt else matched_prod.kwh_per_year_ref,
            "baht_per_year_ref": None if req.watt else matched_prod.baht_per_year_ref,
            "label5_stars": req.label5_stars if req.label5_stars is not None else matched_prod.label5_stars,
            "description_th": matched_prod.description_th,
            "source_note": matched_prod.source_note,
            "source_url": matched_prod.source_url,
            "icon_name": matched_prod.icon_name,
            "discovered_at": col.discovered_at.isoformat(),
        },
        "carbon_note": "การค้นพบอุปกรณ์ไม่ได้นับเป็นการลดคาร์บอนโดยอัตโนมัติ",
    }


@app.get("/api/ecodex")
def api_ecodex(
    search: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    filter_status: Optional[str] = Query(default=None),  # all | discovered | undiscovered | verified_model
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    all_prods = db.query(EgatProduct).order_by(EgatProduct.model.isnot(None), EgatProduct.is_core_category.desc(), EgatProduct.id).all()
    discovered_map = {
        c.product_id: c
        for c in db.query(ProductCollection).filter(ProductCollection.user_id == user.id).all()
    }

    categories_total = sum(1 for p in all_prods if p.model is None)
    categories_found = sum(1 for p in all_prods if p.model is None and p.id in discovered_map)

    items = []
    for p in all_prods:
        col = discovered_map.get(p.id)
        is_disc = col is not None
        if filter_status == "discovered" and not is_disc:
            continue
        if filter_status == "undiscovered" and is_disc:
            continue
        if filter_status == "verified_model" and p.data_status != "verified_model":
            continue
        if category and category != "all" and p.category_th != category:
            continue
        if search:
            sl = search.strip().lower()
            hay = f"{p.category_th} {p.category_en} {p.brand or ''} {p.model or ''} {p.description_th}".lower()
            if sl not in hay:
                continue
        items.append(
            {
                "id": p.id,
                "slug": p.slug,
                "category_th": p.category_th,
                "category_en": p.category_en,
                "brand": (col.detected_brand if col and col.detected_brand else p.brand),
                "model": (col.detected_model if col and col.detected_model else p.model),
                "watt_reference": (col.detected_watt if col and col.detected_watt else p.watt_reference),
                "kwh_per_year_ref": None if col and col.detected_watt else p.kwh_per_year_ref,
                "baht_per_year_ref": None if col and col.detected_watt else p.baht_per_year_ref,
                "label5_stars": (col.label5_stars if col and col.label5_stars is not None else p.label5_stars),
                "data_status": p.data_status,
                "is_core_category": p.is_core_category,
                "description_th": p.description_th,
                "source_note": p.source_note,
                "source_url": p.source_url,
                "icon_name": p.icon_name,
                "discovered": is_disc,
                "discovered_at": col.discovered_at.isoformat() if col else None,
                "verification_status": col.verification_status if col else None,
                "xp_awarded": col.xp_awarded if col else 0,
            }
        )

    distinct_categories = sorted({p.category_th for p in all_prods})
    return {
        "progress": {
            "discovered_categories": categories_found,
            "total_categories": categories_total,
            "discovered_total_items": len(discovered_map),
            "catalog_total_items": len(all_prods),
        },
        "categories": distinct_categories,
        "items": items,
    }


# ============================================================
# Eco Impact Calculator & Dashboard & Monthly Energy Challenge
# ============================================================

@app.post("/api/impact/calculate")
def api_calculate(req: CalculatorRequest, db: Session = Depends(get_db)):
    try:
        if req.mode == "usage":
            if req.watt is None or req.hours is None:
                raise ValueError("กรุณาระบุกำลังไฟ (W) และชั่วโมงใช้งาน")
            return calculate_usage_and_impact(db, req.watt, req.hours, req.quantity or 1.0, days=req.days or 1)
        if req.mode == "reduction":
            if req.watt is None or req.hours_reduced is None:
                raise ValueError("กรุณาระบุกำลังไฟ (W) และชั่วโมงที่ลดลง")
            return calculate_reduction_by_hours(db, req.watt, req.hours_reduced, req.quantity or 1.0, days=req.days or 1)
        if req.mode == "bill":
            if req.previous_kwh is None or req.current_kwh is None:
                raise ValueError("กรุณาระบุหน่วยไฟฟ้า (kWh) ของทั้งสองรอบบิล")
            return calculate_bill_comparison(db, req.previous_kwh, req.previous_days or 30, req.current_kwh, req.current_days or 30)
        if req.mode == "recycling":
            if not req.recycling_item or req.kg_amount is None:
                raise ValueError("กรุณาเลือกประเภทวัสดุรีไซเคิลและน้ำหนัก (กก.)")
            return calculate_recycling_co2(db, req.recycling_item, req.kg_amount)
        raise ValueError("โหมดการคำนวณไม่ถูกต้อง (usage | reduction | bill | recycling)")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/energy/ocr")
async def api_energy_ocr(
    local_kwh: Optional[float] = Form(default=None, ge=0, le=1000000),
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    allowed, _ = check_scan_rate_limit(db, user.id)
    if not allowed:
        raise HTTPException(status_code=429, detail="ส่งภาพถี่เกินไป กรุณารอสักครู่")
    image_bytes = await file.read(MAX_UPLOAD_BYTES + 1)
    if not image_bytes:
        raise HTTPException(status_code=400, detail="ไม่พบข้อมูลรูปภาพที่อัปโหลด")
    if len(image_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail=f"ขนาดไฟล์เกินกำหนด ({MAX_UPLOAD_BYTES // (1024*1024)} MB)")
    mime = file.content_type or "image/jpeg"
    if not mime.startswith("image/"):
        raise HTTPException(status_code=400, detail="กรุณาอัปโหลดไฟล์รูปภาพเท่านั้น (JPG, PNG, WEBP)")
    await asyncio.to_thread(_validate_image_bytes, image_bytes)
    sha256 = compute_sha256(image_bytes)
    phash = await asyncio.to_thread(compute_dhash, image_bytes)
    if local_kwh is not None:
        ocr = dict(kwh_used=local_kwh, provider="local_ocr", needs_confirmation=True)
    else:
        ocr = await analyze_bill_ocr(image_bytes, mime_type=mime)
        for key in ("kwh_used", "previous_reading", "current_reading"):
            ocr[key] = _positive(ocr.get(key))
    db.add(
        ScanEvent(
            user_id=user.id,
            image_sha256=sha256,
            image_phash=phash,
            scan_purpose="bill",
            is_duplicate=False,
            # Numbers only. No name, address or account number is kept.
            result_summary=json.dumps(
                {"server": local_kwh is None, "kwh": ocr.get("kwh_used"), "current": ocr.get("current_reading")}
            ),
        )
    )
    db.commit()
    return {
        "ocr": ocr,
        "server_can_read": active_ai_provider("vision") != "local",
        "image_sha256": sha256,
        "privacy_note": "ระบบไม่จัดเก็บชื่อจริง ที่อยู่ หรือหมายเลขผู้ใช้ไฟฟ้าบนบิลค่าไฟ",
    }


def _server_bill_reading(db: Session, user_id: int, sha256: str) -> dict:
    """Numbers that the server read from this user's photo. Empty when it read nothing."""
    events = (
        db.query(ScanEvent.result_summary)
        .filter(ScanEvent.user_id == user_id, ScanEvent.image_sha256 == sha256, ScanEvent.scan_purpose == "bill")
        .order_by(ScanEvent.id.desc())
    )
    for (summary,) in events:
        try:
            data = json.loads(summary or "{}")
        except ValueError:  # rows written before readings were stored
            continue
        if isinstance(data, dict) and data.get("server"):
            return data
    return {}


def _positive(value) -> Optional[float]:
    try:
        number = float(str(value).replace(",", ""))
    except ValueError:
        return None
    return number if 0 < number < 10_000_000 else None


def _month_number(label: str) -> int:
    return int(label[:4]) * 12 + int(label[5:7])


def _recompare_next_record(db: Session, user_id: int, rec: EnergyRecord, consts) -> None:
    """After an older bill is filled in, compare the following bill with it. XP never changes."""
    later = (
        db.query(EnergyRecord)
        .filter(EnergyRecord.user_id == user_id, EnergyRecord.period_label > rec.period_label)
        .order_by(EnergyRecord.period_label.asc())
        .first()
    )
    if not later:
        return
    res = calculate_bill_comparison(db, rec.kwh_used, rec.days_in_period, later.kwh_used, later.days_in_period)
    later.reduction_percent = res["reduction_percent"]
    later.saved_kwh_vs_prev = res["saved_kwh"]
    later.saved_baht_vs_prev = res["saved_baht"]
    later.saved_co2_vs_prev = res["saved_carbon_kg"]
    impact = (
        db.query(ImpactRecord)
        .filter_by(user_id=user_id, source_type="energy_record", source_id=str(later.id))
        .first()
    )
    if not impact:
        impact = ImpactRecord(
            user_id=user_id, impact_group="METER_BILL", source_type="energy_record", source_id=str(later.id),
            emission_factor_used=consts.emission_factor, reference_price_used=consts.reference_price,
            record_date=later.record_date,
        )
        db.add(impact)
    impact.evidence_level = later.evidence_level
    impact.title = f"เปรียบเทียบรอบบิล {later.period_label} กับ {rec.period_label}"
    impact.kwh_saved = res["saved_kwh"]
    impact.baht_saved = res["saved_baht"]
    impact.co2_kg_saved = res["saved_carbon_kg"]
    impact.source_note = f"เฉลี่ย {rec.daily_kwh:.2f} -> {later.daily_kwh:.2f} kWh/วัน ({consts.source_file})"


@app.post("/api/energy/records")
def api_save_energy_record(
    req: EnergyRecordRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not req.confirmed_by_user:
        raise HTTPException(status_code=400, detail="กรุณาตรวจสอบและยืนยันตัวเลขก่อนบันทึก")
    if req.input_method not in ("manual", "meter_photo", "bill_upload"):
        raise HTTPException(status_code=400, detail="วิธีการบันทึกไม่ถูกต้อง")

    existing = (
        db.query(EnergyRecord)
        .filter(EnergyRecord.user_id == user.id, EnergyRecord.period_label == req.period_label)
        .first()
    )
    if existing:
        raise HTTPException(status_code=409, detail=f"คุณบันทึกข้อมูลสำหรับรอบบิล {req.period_label} ไปแล้ว")

    if req.period_label > today_bangkok_str()[:7]:
        raise HTTPException(status_code=422, detail="ยังบันทึกรอบบิลของเดือนในอนาคตไม่ได้")

    kwh_val = float(req.kwh_used)
    has_readings = req.previous_reading is not None and req.current_reading is not None
    if has_readings:
        metered = req.current_reading - req.previous_reading
        if metered < 0:
            raise HTTPException(status_code=400, detail="เลขอ่านครั้งหลังต้องไม่น้อยกว่าเลขอ่านครั้งก่อน")
        if kwh_val == 0:
            kwh_val = metered
        elif abs(kwh_val - metered) > 1:
            raise HTTPException(status_code=400, detail=f"จำนวนหน่วยไม่ตรงกับเลขมิเตอร์ (ผลต่างคือ {metered:g} หน่วย)")
        if kwh_val > 50000:
            raise HTTPException(status_code=400, detail="จำนวนหน่วยต้องไม่เกิน 50,000")

    prev = (
        db.query(EnergyRecord)
        .filter(EnergyRecord.user_id == user.id, EnergyRecord.period_label < req.period_label)
        .order_by(EnergyRecord.period_label.desc())
        .first()
    )

    # Photo evidence counts only when the server itself read matching numbers from that photo.
    # A hash or an on-device OCR number comes from the browser, so it proves nothing.
    duplicate_bill_photo = False
    evidence = "SELF_REPORTED"
    can_reward = False
    if req.image_sha256 and req.input_method in ("bill_upload", "meter_photo"):
        duplicate_bill_photo = (
            db.query(EnergyRecord.id)
            .filter(EnergyRecord.user_id == user.id, EnergyRecord.image_sha256 == req.image_sha256)
            .first()
            is not None
        )
        seen = _server_bill_reading(db, user.id, req.image_sha256)
        kwh_ok = bool(seen.get("kwh")) and abs(seen["kwh"] - kwh_val) <= 1
        meter_ok = (
            req.input_method == "meter_photo" and has_readings
            and bool(seen.get("current")) and abs(seen["current"] - req.current_reading) <= 1
        )
        if kwh_val > 0 and not duplicate_bill_photo and (kwh_ok or meter_ok):
            evidence = "BILL_RECORDED" if req.input_method == "bill_upload" else "PHOTO_SUPPORTED"
            # One meter photo shows only the end reading; the start has to be last period's end.
            can_reward = kwh_ok or bool(
                prev
                and prev.current_reading is not None
                and req.previous_reading is not None
                and abs(prev.current_reading - req.previous_reading) <= 0.5
            )

    consts = get_energy_constants(db)
    daily_kwh = kwh_val / float(req.days_in_period)
    est_bill = kwh_val * consts.reference_price
    carbon_kg = kwh_val * consts.emission_factor

    reduction_pct = saved_kwh = saved_baht = saved_co2 = None
    reward_tier = None
    reward_xp = 0
    reward_note = ""

    if prev:
        cmp_res = calculate_bill_comparison(db, prev.kwh_used, prev.days_in_period, kwh_val, req.days_in_period)
        reduction_pct = cmp_res["reduction_percent"]
        saved_kwh = cmp_res["saved_kwh"]
        saved_baht = cmp_res["saved_baht"]
        saved_co2 = cmp_res["saved_carbon_kg"]
        adjacent = _month_number(req.period_label) - _month_number(prev.period_label) == 1

        if can_reward and adjacent:
            for threshold, xp_val in MONTHLY_REWARD_TIERS:
                if reduction_pct >= threshold:
                    reward_tier = int(threshold)
                    ok, reward_xp = award_xp(
                        db=db,
                        user=user,
                        amount=xp_val,
                        source_type="monthly_reward",
                        source_id=req.period_label,
                        description=f"ลดใช้ไฟรอบ {req.period_label} ได้ {reduction_pct:.2f}% (ระดับ {reward_tier}%)",
                        idempotency_key=f"monthly_reward:{user.id}:{req.period_label}",
                        evidence_level=evidence,
                    )
                    if not ok:
                        reward_xp = 0
                    break
            if reward_xp > 0:
                reward_note = f"ใช้ไฟลดลง {reduction_pct:.2f}% รับ {reward_xp} XP"
        elif reduction_pct >= 5.0:
            if duplicate_bill_photo:
                reward_note = "ภาพนี้เคยใช้กับรอบอื่นแล้ว จึงบันทึกเป็นข้อมูลที่กรอกเองและไม่เพิ่ม XP"
            elif not adjacent:
                reward_note = f"เทียบกับรอบ {prev.period_label} ซึ่งไม่ใช่เดือนก่อนหน้าโดยตรง จึงไม่เพิ่ม XP"
            else:
                reward_note = "บันทึกแล้ว รับ XP ได้เมื่อระบบอ่านตัวเลขจากภาพบิลหรือมิเตอร์ได้ตรงกับที่บันทึก"

    rec = EnergyRecord(
        user_id=user.id,
        period_label=req.period_label,
        record_date=today_bangkok_str(),
        input_method=req.input_method,
        evidence_level=evidence,
        previous_reading=req.previous_reading,
        current_reading=req.current_reading,
        kwh_used=round(kwh_val, 2),
        days_in_period=req.days_in_period,
        daily_kwh=round(daily_kwh, 4),
        emission_factor_used=consts.emission_factor,
        reference_price_used=consts.reference_price,
        estimated_bill_baht=round(est_bill, 2),
        carbon_kg=round(carbon_kg, 4),
        reduction_percent=reduction_pct,
        saved_kwh_vs_prev=saved_kwh,
        saved_baht_vs_prev=saved_baht,
        saved_co2_vs_prev=saved_co2,
        confirmed_by_user=True,
        reward_tier_percent=reward_tier,
        reward_xp_awarded=reward_xp,
        image_sha256=req.image_sha256,
    )
    db.add(rec)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail=f"คุณบันทึกข้อมูลสำหรับรอบบิล {req.period_label} ไปแล้ว")
    _recompare_next_record(db, user.id, rec, consts)

    if saved_kwh is not None:
        db.add(
            ImpactRecord(
                user_id=user.id,
                impact_group="METER_BILL",
                evidence_level=evidence,
                source_type="energy_record",
                source_id=str(rec.id),
                title=f"เปรียบเทียบรอบบิล {req.period_label} กับ {prev.period_label}",
                kwh_saved=saved_kwh,
                baht_saved=saved_baht,
                co2_kg_saved=saved_co2,
                emission_factor_used=consts.emission_factor,
                reference_price_used=consts.reference_price,
                source_note=f"เฉลี่ย {prev.daily_kwh:.2f} -> {daily_kwh:.2f} kWh/วัน ({consts.source_file})",
                record_date=today_bangkok_str(),
            )
        )

    new_achs = check_and_unlock_achievements(db, user)
    db.commit()
    db.refresh(rec)
    db.refresh(user)

    return {
        "record": {
            "id": rec.id,
            "period_label": rec.period_label,
            "kwh_used": rec.kwh_used,
            "days_in_period": rec.days_in_period,
            "daily_kwh": rec.daily_kwh,
            "estimated_bill_baht": rec.estimated_bill_baht,
            "carbon_kg": rec.carbon_kg,
            "reduction_percent": rec.reduction_percent,
            "saved_kwh_vs_prev": rec.saved_kwh_vs_prev,
            "saved_baht_vs_prev": rec.saved_baht_vs_prev,
            "saved_co2_vs_prev": rec.saved_co2_vs_prev,
            "evidence_level": rec.evidence_level,
            "reward_tier_percent": rec.reward_tier_percent,
            "reward_xp_awarded": rec.reward_xp_awarded,
        },
        "reward_note": reward_note,
        "new_achievements": new_achs,
        "total_xp": user.total_xp,
    }


@app.get("/api/impact/dashboard")
def api_impact_dashboard(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    consts = get_energy_constants(db)
    energy_recs = (
        db.query(EnergyRecord)
        .filter(EnergyRecord.user_id == user.id)
        .order_by(EnergyRecord.period_label.asc())
        .all()
    )
    impacts = db.query(ImpactRecord).filter(ImpactRecord.user_id == user.id).all()

    # Strictly segregate the 3 groups — NEVER sum together!
    grouped = {
        "POTENTIAL": {"kwh_saved": 0.0, "baht_saved": 0.0, "co2_kg_saved": 0.0, "count": 0},
        "ESTIMATED": {"kwh_saved": 0.0, "baht_saved": 0.0, "co2_kg_saved": 0.0, "count": 0},
        "METER_BILL": {"kwh_saved": 0.0, "baht_saved": 0.0, "co2_kg_saved": 0.0, "count": 0},
    }
    for i in impacts:
        if i.impact_group in grouped:
            grouped[i.impact_group]["kwh_saved"] += i.kwh_saved
            grouped[i.impact_group]["baht_saved"] += i.baht_saved
            grouped[i.impact_group]["co2_kg_saved"] += i.co2_kg_saved
            grouped[i.impact_group]["count"] += 1
    for g in grouped.values():
        g["kwh_saved"] = round(g["kwh_saved"], 3)
        g["baht_saved"] = round(g["baht_saved"], 2)
        g["co2_kg_saved"] = round(g["co2_kg_saved"], 3)

    # Also compute mission history per day (last 7 active dates)
    done_missions = (
        db.query(DailyMission)
        .filter(DailyMission.user_id == user.id, DailyMission.status == "COMPLETED")
        .all()
    )
    by_date: dict[str, dict] = {}
    for dm in done_missions:
        entry = by_date.setdefault(dm.mission_date, {"date": dm.mission_date, "DISCOVERY": 0, "KNOWLEDGE": 0, "ACTION": 0, "total": 0})
        entry[dm.mission.mission_type] = entry.get(dm.mission.mission_type, 0) + 1
        entry["total"] += 1
    mission_history = sorted(by_date.values(), key=lambda x: x["date"])[-14:]

    # Potential saving estimate from CSV 2 households matching user's home type (clearly labeled sample Potential)
    prof = user.profile
    home_type_val = prof.home_type if prof else ""
    home_type_alias = {"อาคารพาณิชย์/ร้านค้า": "ร้านค้าห้องแถว"}
    matched_home_type = home_type_alias.get(home_type_val, home_type_val)
    sample_pot = db.query(EgatHousehold).filter(EgatHousehold.home_type == matched_home_type).all()
    if sample_pot:
        hids = [h.household_id for h in sample_pot]
        pot_rows = db.query(EgatAppliance).filter(EgatAppliance.household_id.in_(hids), EgatAppliance.kwh_per_year_saving.isnot(None)).all()
        if pot_rows:
            avg_pot_kwh = sum(r.kwh_per_year_saving for r in pot_rows) / max(1, len(hids))
            grouped["POTENTIAL"] = {
                "kwh_saved": round(avg_pot_kwh, 1),
                "baht_saved": round(avg_pot_kwh * consts.reference_price, 0),
                "co2_kg_saved": round(avg_pot_kwh * consts.emission_factor, 1),
                "count": len(pot_rows),
                "label": f"ค่าเฉลี่ยศักยภาพต่อปีจากบ้านตัวอย่างประเภท '{matched_home_type}' ({len(hids)} ครัวเรือนตัวอย่าง กฟผ.)",
            }

    return {
        "segregated_impacts": grouped,
        "do_not_combine_note": "แยกข้อมูลผลกระทบเป็น 3 กลุ่มชัดเจน (Potential / Estimated / Meter-Bill) และไม่นำมารวมกันเพื่อป้องกันการนับซ้ำ",
        "constants": {
            "emission_factor": consts.emission_factor,
            "emission_unit": consts.emission_unit,
            "reference_price": consts.reference_price,
            "price_unit": consts.price_unit,
            "source_file": consts.source_file,
        },
        "energy_records": [
            {
                "id": r.id,
                "period_label": r.period_label,
                "input_method": r.input_method,
                "evidence_level": r.evidence_level,
                "kwh_used": r.kwh_used,
                "days_in_period": r.days_in_period,
                "daily_kwh": r.daily_kwh,
                "estimated_bill_baht": r.estimated_bill_baht,
                "carbon_kg": r.carbon_kg,
                "reduction_percent": r.reduction_percent,
                "saved_kwh_vs_prev": r.saved_kwh_vs_prev,
                "saved_baht_vs_prev": r.saved_baht_vs_prev,
                "saved_co2_vs_prev": r.saved_co2_vs_prev,
                "reward_xp_awarded": r.reward_xp_awarded,
            }
            for r in energy_recs
        ],
        "mission_history": mission_history,
        "total_missions_completed": len(done_missions),
        "recent_impacts": [
            {
                "impact_group": i.impact_group,
                "evidence_level": i.evidence_level,
                "title": i.title,
                "kwh_saved": i.kwh_saved,
                "baht_saved": i.baht_saved,
                "co2_kg_saved": i.co2_kg_saved,
                "source_note": i.source_note,
                "record_date": i.record_date,
            }
            for i in sorted(impacts, key=lambda x: x.id, reverse=True)[:15]
        ],
    }


# ============================================================
# AI Agent Chat
# ============================================================

@app.get("/api/agent/chat")
def api_get_chat_history(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    msgs = (
        db.query(ChatMessage)
        .filter(ChatMessage.user_id == user.id)
        .order_by(ChatMessage.id.desc())
        .limit(50)
        .all()
    )[::-1]
    return {
        "provider_mode": active_ai_provider(),
        "messages": [
            {
                "id": m.id,
                "role": m.role,
                "content": m.content,
                "tools_used": json.loads(m.tools_used_json or "[]"),
                "citations": json.loads(m.citations_json or "[]"),
                "provider": m.provider,
                "created_at": m.created_at.isoformat(),
            }
            for m in msgs
        ],
    }


@app.post("/api/agent/chat")
async def api_post_chat(
    req: AgentChatRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    allowed, recent_cnt = check_chat_rate_limit(db, user.id)
    if not allowed:
        raise HTTPException(
            status_code=429,
            detail=f"คุณส่งข้อความถี่เกินไป ({recent_cnt} ครั้ง/นาที) กรุณารอสักครู่แล้วลองใหม่",
        )
    db.add(ChatMessage(user_id=user.id, role="user", content=req.message.strip()))
    db.commit()

    goal = re.search(r"(\d+(?:\.\d+)?)\s*บาท", req.message)
    items = room.inventory(db.get(room.RoomState, user.id))
    question = req.message.strip()
    if not items and any(k in question.lower() for k in ("eco score", "คะแนนประหยัด","ค่าไฟห้อง","ค่าไฟในห้อง","ค่าไฟทั้งห้อง","กินไฟมากที่สุด")):
        result = dict(reply="ยังไม่มีเครื่องในห้อง ลองสแกนหรือกรอกข้อมูลแล้วบันทึกเข้าห้องก่อนครับ", provider="local", tools_used=[], citations=[])
    elif items and ("eco score" in question.lower() or "คะแนนประหยัด" in question):
        ctx = local_analysis.scoring_context(db, user.id)
        refs = room.catalog(db)["refs"]
        lines = []
        for device in items:
            grade = local_analysis.score(device, ctx, refs)
            points = f"{grade['total']}/100" if grade["total"] is not None else "ยังไม่มีข้อมูลเครื่องพอ"
            lines.append(f"• {device.name} · {points} (ประเมินได้ {grade['available']} จาก 100 คะแนน)")
        result = dict(reply="Eco Score จากข้อมูลในห้องและประวัติของคุณ\n"+"\n".join(lines),
                      provider="local", tools_used=[dict(tool="eco_score", args={})], citations=[])
    elif items and any(k in question for k in ("กินไฟที่สุด", "กินไฟมากสุด", "กินไฟมากที่สุด", "ค่าไฟห้อง", "ค่าไฟทั้งห้อง", "ค่าไฟในห้อง")):
        costs = sorted([(d.monthly()*d.rate, d.name) for d in items], reverse=True)
        lines = [f"ประมาณ {sum(c for c,_ in costs):,.2f} บาท/เดือน จากเครื่องที่บันทึกในห้อง"]
        lines.extend(f"• {name} {cost:,.2f} บาท" for cost,name in costs)
        result = dict(reply="\n".join(lines), provider="local", tools_used=[dict(tool="room_cost",args={})], citations=[])
    elif items and goal and 0 < float(goal[1]) <= 1000000 and any(k in req.message for k in ("ลด", "ประหยัด")):
        target = float(goal[1])
        try:
            plan = room.propose(db, items, target)
            lines = [f"จากห้องของคุณ คาดว่าจะประหยัดได้ {plan['saving']:.2f} จากเป้า {target:g} บาท/เดือน"]
            lines += [f"• {d['name']} ลดวันละ {d['cut']*60:.0f} นาที ≈ {d['saving']:.2f} บาท/เดือน" for d in plan["steps"]]
            lines.append("เปิดห้องของฉันเพื่อตรวจแผนและเริ่มภารกิจ 7 วัน")
            result = dict(reply="\n".join(lines), tools_used=[dict(tool="plan_room", args=dict(target=target))],
                          citations=[], provider="local")
        except HTTPException as error:
            result = dict(reply=error.detail, tools_used=[], citations=[], provider="local")
    else:
        result = await run_ai_agent(db, user, req.message.strip(), last_scan=req.last_scan)

    assistant_msg = ChatMessage(
        user_id=user.id,
        role="assistant",
        content=result["reply"],
        tools_used_json=json.dumps(result.get("tools_used", []), ensure_ascii=False),
        citations_json=json.dumps(result.get("citations", []), ensure_ascii=False),
        provider=result.get("provider"),
    )
    db.add(assistant_msg)
    db.commit()
    db.refresh(assistant_msg)
    return result


# ============================================================
# XP Ledger & Achievements
# ============================================================

@app.get("/api/xp/history")
def api_xp_history(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    txs = (
        db.query(XpTransaction)
        .filter(XpTransaction.user_id == user.id)
        .order_by(XpTransaction.id.desc())
        .limit(50)
        .all()
    )
    unlocked_map = {
        ua.achievement_id: ua.unlocked_at.isoformat()
        for ua in db.query(UserAchievement).filter(UserAchievement.user_id == user.id).all()
    }
    achs = db.query(Achievement).all()
    return {
        "total_xp": user.total_xp,
        "level": compute_level(user.total_xp),
        "transactions": [
            {
                "id": t.id,
                "amount": t.amount,
                "source_type": t.source_type,
                "description": t.description,
                "evidence_level": t.evidence_level,
                "created_at": t.created_at.isoformat(),
            }
            for t in txs
        ],
        "achievements": [
            {
                "code": a.code,
                "title": a.title,
                "description": a.description,
                "icon_name": a.icon_name,
                "xp_bonus": a.xp_bonus,
                "unlocked": a.id in unlocked_map,
                "unlocked_at": unlocked_map.get(a.id),
            }
            for a in achs
        ],
    }


# ============================================================
# Demo Impact (30 Sample Households from CSV 2)
# ============================================================

@app.get("/api/demo-impact")
def api_demo_impact(db: Session = Depends(get_db)):
    return analyze_sample_households(db)


# ============================================================
# API Root Health (Frontend is served by Next.js in web/)
# ============================================================

@app.get("/api/health")
def api_health(db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
    except Exception as exc:
        logger.error("Health check DB failure: %s", exc)
        return JSONResponse({"status": "error", "detail": "database unavailable"}, status_code=503)
    return {"status": "ok", "database": "postgres" if IS_POSTGRES else "sqlite"}


@app.get("/")
def api_root():
    return {
        "status": "ok",
        "service": "EcoQuest API",
        "frontend": "Next.js 15 (web/)",
        "docs": "/docs",
        "meta": "/api/meta/status",
        "demo_impact": "/api/demo-impact",
    }


@app.get("/api/room")
def get_room(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return room.state(db, user, db.get(room.RoomState, user.id))


@app.post("/api/room")
def update_room(req: room.Action, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return room.change(db, user, req)


@app.get("/api/room/catalog")
def room_catalog(db: Session = Depends(get_db)):
    return room.catalog(db)


@app.post("/api/room/scores")
def room_scores(devices: list[room.Device] = Body(..., max_length=100),
                user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    ctx = local_analysis.scoring_context(db, user.id)
    refs = room.catalog(db)["refs"]
    return {d.id: local_analysis.score(d, ctx, refs) for d in devices}
