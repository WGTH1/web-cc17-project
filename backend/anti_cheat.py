"""Anti-Cheat Engine for EcoQuest.

Protects XP economy against:
- Duplicate image uploads (SHA-256 + perceptual dHash Hamming distance <= 5)
- Rate flooding (max SCAN_RATE_LIMIT_PER_MIN per minute)
- Exceeding daily Discovery XP cap (10 XP/day)
- Replay / double-click submissions (unique idempotency_key + DB transaction guards)
- First-discovery XP farming on same product
"""
from __future__ import annotations

import hashlib
import io
import threading
import time
from collections import deque
from datetime import datetime, timedelta, timezone
from typing import Optional

from PIL import Image
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.config import (
    CHAT_RATE_LIMIT_PER_MIN,
    MAX_DAILY_DISCOVERY_XP,
    SCAN_RATE_LIMIT_PER_MIN,
)
from backend.models import ChatMessage, DailyGoal, ScanEvent, User, XpTransaction


def compute_sha256(image_bytes: bytes) -> str:
    return hashlib.sha256(image_bytes).hexdigest()


def compute_dhash(image_bytes: bytes, hash_size: int = 8) -> str:
    """Compute perceptual difference hash (dHash) as hex string."""
    try:
        with Image.open(io.BytesIO(image_bytes)) as img:
            gray = img.convert("L").resize((hash_size + 1, hash_size), Image.Resampling.LANCZOS)
            pixels = list(gray.get_flattened_data() if hasattr(gray, "get_flattened_data") else gray.getdata())
            diff = 0
            for row in range(hash_size):
                row_start = row * (hash_size + 1)
                for col in range(hash_size):
                    diff = (diff << 1) | (1 if pixels[row_start + col] > pixels[row_start + col + 1] else 0)
            return f"{diff:0{hash_size * hash_size // 4}x}"
    except Exception:
        # Non-image payload fallback still gets deterministic hash prefix
        return hashlib.md5(image_bytes).hexdigest()[:16]


def hamming_distance(hex_a: str, hex_b: str) -> int:
    try:
        val = int(hex_a, 16) ^ int(hex_b, 16)
        return val.bit_count()
    except ValueError:
        return 64


def check_scan_rate_limit(db: Session, user_id: int) -> tuple[bool, int]:
    """Return (allowed, count_last_minute)."""
    cutoff = datetime.now(timezone.utc) - timedelta(seconds=60)
    # SQLite stores naive UTC datetimes in some configurations; compare safely
    recent = db.query(ScanEvent).filter(ScanEvent.user_id == user_id).order_by(ScanEvent.created_at.desc()).limit(30).all()
    count = 0
    for ev in recent:
        ts = ev.created_at
        if ts.tzinfo is None:
            ts = ts.replace(tzinfo=timezone.utc)
        if ts >= cutoff:
            count += 1
    return (count < SCAN_RATE_LIMIT_PER_MIN), count


def check_chat_rate_limit(db: Session, user_id: int) -> tuple[bool, int]:
    """Return (allowed, count_last_minute) for AI chat messages per user."""
    cutoff = datetime.now(timezone.utc) - timedelta(seconds=60)
    limit_rows = max(CHAT_RATE_LIMIT_PER_MIN + 5, 40)
    recent = (
        db.query(ChatMessage.created_at)
        .filter(ChatMessage.user_id == user_id, ChatMessage.role == "user")
        .order_by(ChatMessage.created_at.desc())
        .limit(limit_rows)
        .all()
    )
    count = 0
    for (ts,) in recent:
        if ts is None:
            continue
        if ts.tzinfo is None:
            ts = ts.replace(tzinfo=timezone.utc)
        if ts >= cutoff:
            count += 1
    return (count < CHAT_RATE_LIMIT_PER_MIN), count


_ip_rate_lock = threading.Lock()
_ip_rate_buckets: dict[tuple[str, str], deque[float]] = {}


def check_ip_rate_limit(bucket: str, ip: str, limit: int, window_secs: int = 60) -> tuple[bool, int]:
    """Thread-safe sliding-window per-IP rate limit."""
    now = time.monotonic()
    cutoff = now - window_secs
    key = (bucket, ip)
    with _ip_rate_lock:
        if len(_ip_rate_buckets) > 2000:
            stale = [k for k, q in _ip_rate_buckets.items() if not q or q[-1] < cutoff]
            for k in stale:
                _ip_rate_buckets.pop(k, None)
        q = _ip_rate_buckets.setdefault(key, deque())
        while q and q[0] < cutoff:
            q.popleft()
        count = len(q)
        if count >= limit:
            return False, count
        q.append(now)
        return True, count + 1


def check_duplicate_image(db: Session, user_id: int, sha256: str, phash: str, purpose: str = "appliance") -> dict:
    """Check whether this user already submitted the exact or near-identical image."""
    exact = (
        db.query(ScanEvent)
        .filter(
            ScanEvent.user_id == user_id,
            ScanEvent.image_sha256 == sha256,
            ScanEvent.scan_purpose == purpose,
        )
        .first()
    )
    if exact:
        return {"is_duplicate": True, "reason": "exact_sha256", "distance": 0}

    prior_events = (
        db.query(ScanEvent)
        .filter(ScanEvent.user_id == user_id, ScanEvent.scan_purpose == purpose)
        .order_by(ScanEvent.created_at.desc())
        .limit(100)
        .all()
    )
    for ev in prior_events:
        dist = hamming_distance(phash, ev.image_phash)
        if dist <= 5:
            return {"is_duplicate": True, "reason": "perceptual_hash", "distance": dist}
    return {"is_duplicate": False, "reason": None, "distance": None}


def award_xp(
    db: Session,
    user: User,
    amount: int,
    source_type: str,
    description: str,
    idempotency_key: str,
    source_id: Optional[str] = None,
    evidence_level: Optional[str] = None,
) -> tuple[bool, int]:
    """Atomically append XP transaction and update User.total_xp.

    Returns (awarded_bool, actual_amount_awarded).
    Never allows duplicate grants for the same idempotency_key!
    """
    if amount <= 0:
        return False, 0

    existing = db.query(XpTransaction).filter(XpTransaction.idempotency_key == idempotency_key).first()
    if existing:
        return False, 0

    tx = XpTransaction(
        user_id=user.id,
        idempotency_key=idempotency_key,
        amount=int(amount),
        source_type=source_type,
        source_id=str(source_id) if source_id is not None else None,
        description=description,
        evidence_level=evidence_level,
    )
    try:
        with db.begin_nested():
            db.add(tx)
            db.flush()
        # Increment in SQL so that two requests at once cannot overwrite each other's XP.
        db.query(User).filter(User.id == user.id).update(
            {User.total_xp: User.total_xp + int(amount)}, synchronize_session=False
        )
        db.refresh(user, attribute_names=["total_xp"])
        return True, int(amount)
    except IntegrityError:
        return False, 0


def remaining_discovery_xp(goal: DailyGoal) -> int:
    return max(0, MAX_DAILY_DISCOVERY_XP - int(goal.discovery_xp_earned or 0))
