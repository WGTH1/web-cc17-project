"""SQLAlchemy ORM Models for all EcoQuest tables."""
from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from backend.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


# ============================================================
# 1. Users, Profiles, Appliances
# ============================================================

class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    user_uuid = Column(String(64), unique=True, nullable=False, index=True)
    auth_token_hash = Column(String(128), unique=True, nullable=False, index=True)
    display_name = Column(String(80), nullable=False, default="นักสำรวจพลังงาน")
    total_xp = Column(Integer, nullable=False, default=0)
    is_demo = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime, default=utcnow, nullable=False)
    updated_at = Column(DateTime, default=utcnow, onupdate=utcnow, nullable=False)

    profile = relationship("UserProfile", back_populates="user", uselist=False, cascade="all, delete-orphan")
    appliances = relationship("UserAppliance", back_populates="user", cascade="all, delete-orphan")
    streak = relationship("UserStreak", back_populates="user", uselist=False, cascade="all, delete-orphan")


class UserProfile(Base):
    __tablename__ = "user_profiles"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    home_type = Column(String(64), nullable=False, default="บ้านเดี่ยว")
    residents = Column(Integer, nullable=True, default=1)
    goals_json = Column(Text, nullable=False, default="[]")  # JSON list of goals
    onboarding_completed = Column(Boolean, nullable=False, default=False)
    avatar_style = Column(String(40), nullable=False, default="eco-bird")
    updated_at = Column(DateTime, default=utcnow, onupdate=utcnow, nullable=False)

    user = relationship("User", back_populates="profile")


class UserAppliance(Base):
    __tablename__ = "user_appliances"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    appliance_th = Column(String(100), nullable=False)
    quantity = Column(Integer, nullable=False, default=1)
    estimated_watt = Column(Float, nullable=True)
    hours_per_day = Column(Float, nullable=True)
    has_label5 = Column(Boolean, nullable=True)
    label5_stars = Column(Integer, nullable=True)
    source = Column(String(40), nullable=False, default="onboarding")
    created_at = Column(DateTime, default=utcnow, nullable=False)

    __table_args__ = (
        UniqueConstraint("user_id", "appliance_th", name="uq_user_appliance"),
    )

    user = relationship("User", back_populates="appliances")


# ============================================================
# 2. EGAT Grounded Data Tables (Imported from CSVs)
# ============================================================

class EgatKnowledge(Base):
    __tablename__ = "egat_knowledge"

    id = Column(Integer, primary_key=True)
    content_hash = Column(String(64), unique=True, nullable=False, index=True)
    source_file = Column(String(80), nullable=False, index=True)  # idea1 / idea4
    title = Column(Text, nullable=False)
    text = Column(Text, nullable=False)
    url = Column(Text, nullable=False)
    topic = Column(String(255), nullable=False, default="general", index=True)
    chunk_index = Column(Integer, nullable=False, default=0)
    imported_at = Column(DateTime, default=utcnow, nullable=False)


class EgatHousehold(Base):
    __tablename__ = "egat_households"

    id = Column(Integer, primary_key=True)
    household_id = Column(String(20), unique=True, nullable=False, index=True)
    home_type = Column(String(80), nullable=False)
    residents = Column(Integer, nullable=False)
    region = Column(String(80), nullable=False)
    household_kwh_month_avg = Column(Float, nullable=False)
    household_kwh_month_max = Column(Float, nullable=False)
    source_file = Column(String(80), nullable=False, default="idea2-electricity-usage-agent.csv")

    appliances = relationship("EgatAppliance", back_populates="household", cascade="all, delete-orphan")


class EgatAppliance(Base):
    __tablename__ = "egat_appliances"

    id = Column(Integer, primary_key=True)
    row_hash = Column(String(64), unique=True, nullable=False, index=True)
    household_id = Column(String(20), ForeignKey("egat_households.household_id", ondelete="CASCADE"), nullable=False, index=True)
    appliance_th = Column(String(120), nullable=False, index=True)
    option = Column(Text, nullable=False)
    quantity = Column(Integer, nullable=False)
    watt_each = Column(Float, nullable=False)
    hours_per_day = Column(Float, nullable=False)
    has_label5 = Column(Boolean, nullable=True)
    label5_stars = Column(Float, nullable=True)
    age_years = Column(Float, nullable=True)
    kwh_per_month_est = Column(Float, nullable=False)
    note = Column(Text, nullable=True)
    label5_alternative = Column(Text, nullable=True)
    kwh_per_year_now = Column(Float, nullable=False)
    kwh_per_year_saving = Column(Float, nullable=True)
    baht_per_year_saving = Column(Float, nullable=True)
    co2_kg_per_year_saving = Column(Float, nullable=True)
    source_file = Column(String(80), nullable=False, default="idea2-electricity-usage-agent.csv")

    household = relationship("EgatHousehold", back_populates="appliances")


class EgatCarbonFactor(Base):
    __tablename__ = "egat_carbon_factors"

    id = Column(Integer, primary_key=True)
    row_hash = Column(String(64), unique=True, nullable=False, index=True)
    factor_type = Column(String(40), nullable=False, index=True)  # grid | price | electricity | recycling
    item_th = Column(String(160), nullable=False, index=True)
    option = Column(Text, nullable=False)
    factor_value = Column(Float, nullable=True)
    factor_unit = Column(String(80), nullable=True)
    watt = Column(Float, nullable=True)
    hours_per_day = Column(Float, nullable=True)
    kwh_per_year = Column(Float, nullable=True)
    co2_kg_per_year = Column(Float, nullable=True)
    source_file = Column(String(80), nullable=False, default="idea3-carbon-footprint.csv")


class EgatProduct(Base):
    """EcoDex registry: 27 EGAT Label No. 5 categories + verified models extracted from CSV 2."""
    __tablename__ = "egat_products"

    id = Column(Integer, primary_key=True)
    slug = Column(String(100), unique=True, nullable=False, index=True)
    category_th = Column(String(120), nullable=False, index=True)
    category_en = Column(String(120), nullable=False, default="")
    brand = Column(String(120), nullable=True)
    model = Column(String(180), nullable=True)
    watt_reference = Column(Float, nullable=True)
    kwh_per_year_ref = Column(Float, nullable=True)
    baht_per_year_ref = Column(Float, nullable=True)
    label5_stars = Column(Integer, nullable=True)
    has_detailed_data = Column(Boolean, nullable=False, default=False)
    is_core_category = Column(Boolean, nullable=False, default=False)
    data_status = Column(String(40), nullable=False, default="catalog_placeholder")  # verified_model | csv_reference | coming_soon
    description_th = Column(Text, nullable=False, default="")
    source_url = Column(Text, nullable=False, default="https://labelno5.egat.co.th/home/")
    source_note = Column(Text, nullable=False, default="")
    icon_name = Column(String(40), nullable=False, default="zap")

    __table_args__ = (
        Index("ix_egat_products_brand_model", "brand", "model"),
    )


# ============================================================
# 3. Missions, Quizzes, Daily Goals, Streaks
# ============================================================

class Mission(Base):
    __tablename__ = "missions"

    id = Column(Integer, primary_key=True)
    code = Column(String(80), unique=True, nullable=False, index=True)
    title = Column(String(180), nullable=False)
    description = Column(Text, nullable=False)
    mission_type = Column(String(30), nullable=False, index=True)  # DISCOVERY | KNOWLEDGE | ACTION
    how_to = Column(Text, nullable=False)
    verification_method = Column(String(60), nullable=False)  # scan | quiz | self_report_action
    xp_reward = Column(Integer, nullable=False)
    target_appliance = Column(String(100), nullable=True, index=True)
    source_title = Column(Text, nullable=False)
    source_url = Column(Text, nullable=False)
    source_file = Column(String(80), nullable=False)
    # Deterministic impact parameters (only when grounded data exists)
    est_watt = Column(Float, nullable=True)
    est_hours_saved = Column(Float, nullable=True)
    est_quantity = Column(Integer, nullable=True, default=1)
    est_kwh_saved = Column(Float, nullable=True)
    est_baht_saved = Column(Float, nullable=True)
    est_co2_saved = Column(Float, nullable=True)
    impact_note = Column(Text, nullable=True)
    quiz_question_id = Column(Integer, ForeignKey("quiz_questions.id", ondelete="SET NULL"), nullable=True)
    is_active = Column(Boolean, nullable=False, default=True)


class QuizQuestion(Base):
    __tablename__ = "quiz_questions"

    id = Column(Integer, primary_key=True)
    code = Column(String(80), unique=True, nullable=False, index=True)
    topic = Column(String(80), nullable=False, index=True)
    question_th = Column(Text, nullable=False)
    options_json = Column(Text, nullable=False)  # JSON array of 4 Thai choices
    correct_index = Column(Integer, nullable=False)
    explanation_th = Column(Text, nullable=False)
    source_title = Column(Text, nullable=False)
    source_url = Column(Text, nullable=False)
    source_file = Column(String(80), nullable=False)


class DailyMission(Base):
    __tablename__ = "daily_missions"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    mission_date = Column(String(10), nullable=False, index=True)  # YYYY-MM-DD Asia/Bangkok
    mission_id = Column(Integer, ForeignKey("missions.id", ondelete="CASCADE"), nullable=False)
    slot_index = Column(Integer, nullable=False)  # 0..5 active slots
    status = Column(String(30), nullable=False, default="AVAILABLE")  # AVAILABLE | COMPLETED | SWAPPED_OUT
    completed_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=utcnow, nullable=False)

    mission = relationship("Mission")

    __table_args__ = (
        UniqueConstraint("user_id", "mission_date", "mission_id", name="uq_user_date_mission"),
    )


class MissionSubmission(Base):
    __tablename__ = "mission_submissions"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    daily_mission_id = Column(Integer, ForeignKey("daily_missions.id", ondelete="CASCADE"), nullable=False, index=True)
    mission_id = Column(Integer, ForeignKey("missions.id", ondelete="CASCADE"), nullable=False)
    mission_date = Column(String(10), nullable=False, index=True)
    idempotency_key = Column(String(120), unique=True, nullable=False, index=True)
    evidence_level = Column(String(30), nullable=False)  # DISCOVERED | SELF_REPORTED | PHOTO_SUPPORTED | BILL_RECORDED
    note = Column(Text, nullable=True)
    image_sha256 = Column(String(64), nullable=True, index=True)
    image_phash = Column(String(32), nullable=True, index=True)
    hours_reduced = Column(Float, nullable=True)
    xp_awarded = Column(Integer, nullable=False, default=0)
    status = Column(String(30), nullable=False, default="ACCEPTED")  # ACCEPTED | REJECTED
    created_at = Column(DateTime, default=utcnow, nullable=False)

    __table_args__ = (
        UniqueConstraint("user_id", "daily_mission_id", name="uq_one_submission_per_daily_mission"),
    )


class QuizAttempt(Base):
    __tablename__ = "quiz_attempts"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    question_id = Column(Integer, ForeignKey("quiz_questions.id", ondelete="CASCADE"), nullable=False)
    daily_mission_id = Column(Integer, ForeignKey("daily_missions.id", ondelete="SET NULL"), nullable=True)
    selected_index = Column(Integer, nullable=False)
    is_correct = Column(Boolean, nullable=False)
    created_at = Column(DateTime, default=utcnow, nullable=False)


class DailyGoal(Base):
    __tablename__ = "daily_goals"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    goal_date = Column(String(10), nullable=False, index=True)
    target_count = Column(Integer, nullable=False, default=3)
    completed_count = Column(Integer, nullable=False, default=0)
    action_completed_count = Column(Integer, nullable=False, default=0)
    discovery_xp_earned = Column(Integer, nullable=False, default=0)
    swap_count = Column(Integer, nullable=False, default=0)
    bonus_claimed = Column(Boolean, nullable=False, default=False)
    bonus_claimed_at = Column(DateTime, nullable=True)

    __table_args__ = (
        UniqueConstraint("user_id", "goal_date", name="uq_user_daily_goal"),
    )


class UserStreak(Base):
    __tablename__ = "user_streaks"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    current_streak = Column(Integer, nullable=False, default=0)
    longest_streak = Column(Integer, nullable=False, default=0)
    last_active_date = Column(String(10), nullable=True)
    updated_at = Column(DateTime, default=utcnow, onupdate=utcnow, nullable=False)

    user = relationship("User", back_populates="streak")


# ============================================================
# 4. EcoDex, Anti-Cheat Scan Events, XP Ledger
# ============================================================

class ProductCollection(Base):
    __tablename__ = "product_collections"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    product_id = Column(Integer, ForeignKey("egat_products.id", ondelete="CASCADE"), nullable=False)
    category_th = Column(String(120), nullable=False)
    detected_brand = Column(String(120), nullable=True)
    detected_model = Column(String(180), nullable=True)
    detected_watt = Column(Float, nullable=True)
    has_label5 = Column(Boolean, nullable=True)
    label5_stars = Column(Integer, nullable=True)
    verification_status = Column(String(40), nullable=False, default="category_only")  # exact_model | category_only | unverified
    evidence_level = Column(String(30), nullable=False, default="DISCOVERED")
    xp_awarded = Column(Integer, nullable=False, default=0)
    image_sha256 = Column(String(64), nullable=True)
    discovered_at = Column(DateTime, default=utcnow, nullable=False)

    product = relationship("EgatProduct")

    __table_args__ = (
        UniqueConstraint("user_id", "product_id", name="uq_user_product_discovery"),
    )


class ScanEvent(Base):
    __tablename__ = "scan_events"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    image_sha256 = Column(String(64), nullable=False, index=True)
    image_phash = Column(String(32), nullable=False, index=True)
    scan_purpose = Column(String(30), nullable=False, default="appliance")  # appliance | bill | meter
    is_duplicate = Column(Boolean, nullable=False, default=False)
    result_summary = Column(Text, nullable=True)
    created_at = Column(DateTime, default=utcnow, nullable=False, index=True)


class XpTransaction(Base):
    __tablename__ = "xp_transactions"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    idempotency_key = Column(String(140), unique=True, nullable=False, index=True)
    amount = Column(Integer, nullable=False)
    source_type = Column(String(50), nullable=False, index=True)  # mission | daily_bonus | ecodex_discovery | monthly_reward | achievement
    source_id = Column(String(80), nullable=True)
    description = Column(Text, nullable=False)
    evidence_level = Column(String(30), nullable=True)
    created_at = Column(DateTime, default=utcnow, nullable=False, index=True)


# ============================================================
# 5. Monthly Energy Challenge & Segregated Impact Records
# ============================================================

class EnergyRecord(Base):
    """NO PII stored (no full name, no address, no CA/meter account number)."""
    __tablename__ = "energy_records"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    period_label = Column(String(7), nullable=False, index=True)  # YYYY-MM
    record_date = Column(String(10), nullable=False)  # YYYY-MM-DD
    input_method = Column(String(20), nullable=False)  # manual | meter_photo | bill_upload
    evidence_level = Column(String(30), nullable=False)  # SELF_REPORTED | PHOTO_SUPPORTED | BILL_RECORDED
    previous_reading = Column(Float, nullable=True)
    current_reading = Column(Float, nullable=True)
    kwh_used = Column(Float, nullable=False)
    days_in_period = Column(Integer, nullable=False, default=30)
    daily_kwh = Column(Float, nullable=False)
    emission_factor_used = Column(Float, nullable=False)
    reference_price_used = Column(Float, nullable=False)
    estimated_bill_baht = Column(Float, nullable=False)
    carbon_kg = Column(Float, nullable=False)
    reduction_percent = Column(Float, nullable=True)
    saved_kwh_vs_prev = Column(Float, nullable=True)
    saved_baht_vs_prev = Column(Float, nullable=True)
    saved_co2_vs_prev = Column(Float, nullable=True)
    confirmed_by_user = Column(Boolean, nullable=False, default=True)
    reward_tier_percent = Column(Integer, nullable=True)
    reward_xp_awarded = Column(Integer, nullable=False, default=0)
    image_sha256 = Column(String(64), nullable=True)
    created_at = Column(DateTime, default=utcnow, nullable=False)

    __table_args__ = (
        UniqueConstraint("user_id", "period_label", name="uq_user_energy_period"),
    )


class ImpactRecord(Base):
    """Strictly separates POTENTIAL, ESTIMATED, and METER_BILL impacts."""
    __tablename__ = "impact_records"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    impact_group = Column(String(20), nullable=False, index=True)  # POTENTIAL | ESTIMATED | METER_BILL
    evidence_level = Column(String(30), nullable=False)
    source_type = Column(String(50), nullable=False)
    source_id = Column(String(80), nullable=True)
    title = Column(String(180), nullable=False)
    kwh_saved = Column(Float, nullable=False, default=0.0)
    baht_saved = Column(Float, nullable=False, default=0.0)
    co2_kg_saved = Column(Float, nullable=False, default=0.0)
    emission_factor_used = Column(Float, nullable=False)
    reference_price_used = Column(Float, nullable=False)
    source_note = Column(Text, nullable=True)
    record_date = Column(String(10), nullable=False, index=True)
    created_at = Column(DateTime, default=utcnow, nullable=False)


# ============================================================
# 6. Achievements & AI Chat History
# ============================================================

class Achievement(Base):
    __tablename__ = "achievements"

    id = Column(Integer, primary_key=True)
    code = Column(String(60), unique=True, nullable=False, index=True)
    title = Column(String(120), nullable=False)
    description = Column(Text, nullable=False)
    icon_name = Column(String(40), nullable=False, default="award")
    criteria_type = Column(String(40), nullable=False)
    criteria_value = Column(Integer, nullable=False)
    xp_bonus = Column(Integer, nullable=False, default=0)


class UserAchievement(Base):
    __tablename__ = "user_achievements"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    achievement_id = Column(Integer, ForeignKey("achievements.id", ondelete="CASCADE"), nullable=False)
    unlocked_at = Column(DateTime, default=utcnow, nullable=False)

    achievement = relationship("Achievement")

    __table_args__ = (
        UniqueConstraint("user_id", "achievement_id", name="uq_user_achievement"),
    )


class ChatMessage(Base):
    __tablename__ = "chat_messages"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    role = Column(String(20), nullable=False)  # user | assistant
    content = Column(Text, nullable=False)
    tools_used_json = Column(Text, nullable=True)
    citations_json = Column(Text, nullable=True)
    provider = Column(String(40), nullable=True)
    created_at = Column(DateTime, default=utcnow, nullable=False)


class RoomState(Base):
    __tablename__ = "room_states"
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    data = Column(Text, nullable=False, default="[]")
    plan = Column(Text, nullable=True)
    team = Column(String(16), index=True)
    outfit = Column(String(16), default="classic")
    version = Column(Integer, nullable=False, default=1)
    __mapper_args__ = {"version_id_col": version}
