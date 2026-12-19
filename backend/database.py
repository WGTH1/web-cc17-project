"""SQLite & Supabase PostgreSQL (SQLAlchemy) setup."""
from __future__ import annotations

from sqlalchemy import create_engine, event
from sqlalchemy.orm import declarative_base, sessionmaker
from sqlalchemy.pool import NullPool

from backend.config import DATABASE_URL


def _normalize_db_url(raw_url: str) -> str:
    url = (raw_url or "").strip()
    if url.startswith("postgres://"):
        return "postgresql+psycopg://" + url[len("postgres://"):]
    if url.startswith("postgresql://"):
        return "postgresql+psycopg://" + url[len("postgresql://"):]
    return url


RESOLVED_DATABASE_URL = _normalize_db_url(DATABASE_URL)
IS_SQLITE = RESOLVED_DATABASE_URL.startswith("sqlite")
IS_POSTGRES = RESOLVED_DATABASE_URL.startswith("postgresql")

engine_kwargs: dict = {"future": True}
if IS_SQLITE:
    engine_kwargs["connect_args"] = {"check_same_thread": False}
elif IS_POSTGRES:
    # Supabase pooler-friendly configuration (works with both Session Pooler 5432 & Transaction Pooler 6543)
    engine_kwargs["pool_pre_ping"] = True
    engine_kwargs["pool_recycle"] = 300
    if ":6543/" in RESOLVED_DATABASE_URL or "pgbouncer=true" in RESOLVED_DATABASE_URL:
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
    from backend import models  # noqa: F401
    Base.metadata.create_all(bind=engine)
