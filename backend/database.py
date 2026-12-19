"""SQLite & Supabase PostgreSQL (SQLAlchemy) setup."""
from __future__ import annotations

from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from sqlalchemy import create_engine, event
from sqlalchemy.orm import declarative_base, sessionmaker
from sqlalchemy.pool import NullPool

from backend.config import DATABASE_URL


def _normalize_db_url(raw_url: str) -> str:
    url = (raw_url or "").strip()
    if url.startswith("postgres://"):
        url = "postgresql+psycopg://" + url[len("postgres://"):]
    elif url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://"):]
    if url.startswith("postgresql+psycopg://"):
        # Strip Vercel/Supabase non-libpq query params (e.g., supa=base-pooler.x, pgbouncer=true)
        parts = urlsplit(url)
        allowed_params = [(k, v) for k, v in parse_qsl(parts.query) if k not in {"supa", "pgbouncer"}]
        url = urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(allowed_params), parts.fragment))
    return url


RESOLVED_DATABASE_URL = _normalize_db_url(DATABASE_URL)
_RAW_URL_LOWER = (DATABASE_URL or "").strip().lower()
IS_SQLITE = RESOLVED_DATABASE_URL.startswith("sqlite")
IS_POSTGRES = RESOLVED_DATABASE_URL.startswith("postgresql")

engine_kwargs: dict = {"future": True}
if IS_SQLITE:
    engine_kwargs["connect_args"] = {"check_same_thread": False}
elif IS_POSTGRES:
    # Supabase pooler-friendly configuration (works with both Session Pooler 5432 & Transaction Pooler 6543)
    engine_kwargs["pool_pre_ping"] = True
    engine_kwargs["pool_recycle"] = 300
    if ":6543/" in _RAW_URL_LOWER or "pgbouncer=true" in _RAW_URL_LOWER or "pooler.supabase.com" in _RAW_URL_LOWER:
        engine_kwargs["poolclass"] = NullPool
        engine_kwargs["connect_args"] = {"prepare_threshold": None}

engine = create_engine(RESOLVED_DATABASE_URL, **engine_kwargs)

if IS_SQLITE:
    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON;")
        cursor.execute("PRAGMA journal_mode=WAL;")
        cursor.execute("PRAGMA busy_timeout=5000;")
        cursor.close()

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)
Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_schema():
    from backend import models, room  # noqa: F401
    Base.metadata.create_all(bind=engine)
