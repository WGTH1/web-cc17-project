"""Configuration loaded from environment (.env) — Backend only."""
from __future__ import annotations

import os
import secrets
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

IS_VERCEL = bool(os.getenv("VERCEL") or os.getenv("VERCEL_ENV"))

DATA_DIR = BASE_DIR / "data"
_default_upload = "/tmp/ecoquest_uploads" if IS_VERCEL else str(BASE_DIR / "uploads")
UPLOAD_DIR = Path(os.getenv("UPLOAD_DIR", _default_upload))
if not UPLOAD_DIR.is_absolute():
    UPLOAD_DIR = (BASE_DIR / UPLOAD_DIR).resolve()
try:
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
except OSError:
    UPLOAD_DIR = Path("/tmp/ecoquest_uploads")
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

_default_db = "sqlite:////tmp/ecoquest.db" if IS_VERCEL else f"sqlite:///{(BASE_DIR / 'ecoquest.db').as_posix()}"
DATABASE_URL = (
    os.getenv("DATABASE_URL")
    or os.getenv("POSTGRES_URL")
    or os.getenv("POSTGRES_URL_NON_POOLING")
    or _default_db
).strip()

# Optional Supabase metadata (publishable key is safe for public read-only catalog; NEVER expose service_role/secret key!)
SUPABASE_URL = os.getenv("SUPABASE_URL", "").strip()
SUPABASE_PUBLISHABLE_KEY = os.getenv("SUPABASE_PUBLISHABLE_KEY", "").strip()

AI_PROVIDER = os.getenv("AI_PROVIDER", "auto").strip().lower()
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip()
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite").strip()
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "").strip()
OPENAI_BASE_URL = os.getenv("OPENAI_BASE_URL", "https://api.openai.com/v1").strip().rstrip("/")
OPENAI_MODEL = os.getenv("OPENAI_MODEL", "gpt-4o-mini").strip()

MAX_UPLOAD_MB = int(os.getenv("MAX_UPLOAD_MB", "8"))
MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024

SESSION_SECRET = os.getenv("SESSION_SECRET", "").strip() or secrets.token_hex(32)
CORS_ORIGINS = [
    origin.strip()
    for origin in os.getenv("CORS_ORIGINS", "*").split(",")
    if origin.strip()
] or ["*"]

APP_TZ_NAME = os.getenv("APP_TIMEZONE", "Asia/Bangkok")
try:
    APP_TZ = ZoneInfo(APP_TZ_NAME)
except ZoneInfoNotFoundError:
    # Thailand observes ICT (UTC+7) year-round with no DST
    APP_TZ = timezone(timedelta(hours=7), name="Asia/Bangkok")

# Game rules (authoritative — enforced strictly on Backend, never by AI)
DAILY_MISSION_POOL_SIZE = 6
DAILY_GOAL_TARGET = 3
DAILY_GOAL_BONUS_XP = 30
MAX_DAILY_DISCOVERY_XP = 10
MAX_DAILY_SWAPS = 2
DISCOVERY_XP = 10
KNOWLEDGE_XP = 10
ACTION_XP = 20
SCAN_RATE_LIMIT_PER_MIN = int(os.getenv("SCAN_RATE_LIMIT_PER_MIN", "8"))
CHAT_RATE_LIMIT_PER_MIN = int(os.getenv("CHAT_RATE_LIMIT_PER_MIN", "30"))
SESSION_RATE_LIMIT_PER_MIN = int(os.getenv("SESSION_RATE_LIMIT_PER_MIN", "20"))
MONTHLY_REWARD_TIERS = (
    (15.0, 300),
    (10.0, 200),
    (5.0, 100),
)

# Level curve helper
def xp_for_level(level: int) -> int:
    """Cumulative XP needed to reach a given level."""
    if level <= 1:
        return 0
    return 100 * (level - 1) + 50 * (level - 2) * (level - 1) // 2


def compute_level(total_xp: int) -> dict:
    """Compute current level and progress bar metrics from total XP."""
    xp = max(0, int(total_xp))
    level = 1
    while xp >= xp_for_level(level + 1):
        level += 1
    curr_floor = xp_for_level(level)
    next_floor = xp_for_level(level + 1)
    span = max(1, next_floor - curr_floor)
    return {
        "level": level,
        "total_xp": xp,
        "level_xp": xp - curr_floor,
        "level_span": span,
        "next_level_xp": next_floor,
        "progress_pct": round(min(100.0, ((xp - curr_floor) / span) * 100), 1),
    }


def now_bangkok() -> datetime:
    return datetime.now(APP_TZ)


def today_bangkok_str() -> str:
    return now_bangkok().strftime("%Y-%m-%d")


def active_ai_provider(task: str = "chat") -> str:
    """Return resolved AI provider name: gemini | openai | local."""
    if AI_PROVIDER == "split":
        # Never forward images or chat to the other service when a key is absent.
        if task == "vision":
            return "gemini" if GEMINI_API_KEY else "local"
        return "openai" if OPENAI_API_KEY else "local"
    if AI_PROVIDER == "local":
        return "local"
    if AI_PROVIDER == "gemini":
        return "gemini" if GEMINI_API_KEY else "local"
    if AI_PROVIDER == "openai":
        return "openai" if OPENAI_API_KEY else "local"
    # auto
    if GEMINI_API_KEY:
        return "gemini"
    if OPENAI_API_KEY:
        return "openai"
    return "local"
