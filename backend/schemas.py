"""Pydantic request/response schemas for EcoQuest API."""
from __future__ import annotations

from typing import Optional
from pydantic import BaseModel as PydanticModel, ConfigDict, Field


class BaseModel(PydanticModel):
    """Reject infinite numbers and whitespace-only text everywhere."""
    model_config = ConfigDict(allow_inf_nan=False, str_strip_whitespace=True)


class SessionInitRequest(BaseModel):
    display_name: Optional[str] = Field(default=None, max_length=80)


class ApplianceInput(BaseModel):
    appliance_th: str = Field(..., min_length=1, max_length=100)
    quantity: int = Field(default=1, ge=1, le=50)
    estimated_watt: Optional[float] = Field(default=None, ge=0, le=20000)
    hours_per_day: Optional[float] = Field(default=None, ge=0, le=24)
    has_label5: Optional[bool] = None
    label5_stars: Optional[int] = Field(default=None, ge=0, le=5)


class ProfileUpdateRequest(BaseModel):
    display_name: Optional[str] = Field(default=None, min_length=1, max_length=80)
    home_type: Optional[str] = Field(default=None, max_length=64)
    residents: Optional[int] = Field(default=None, ge=1, le=30)
    goals: Optional[list[str]] = None
    appliances: Optional[list[ApplianceInput]] = None
    onboarding_completed: Optional[bool] = None
    avatar_style: Optional[str] = Field(default=None, max_length=40)


class MissionCompleteRequest(BaseModel):
    idempotency_key: str = Field(..., min_length=6, max_length=120)
    note: Optional[str] = Field(default=None, max_length=500)
    hours_reduced: Optional[float] = Field(default=None, gt=0, le=24)
    evidence_level: Optional[str] = Field(default="SELF_REPORTED")


class QuizSubmitRequest(BaseModel):
    selected_index: int = Field(..., ge=0, le=3)
    idempotency_key: str = Field(..., min_length=6, max_length=120)


class ScanConfirmRequest(BaseModel):
    idempotency_key: str = Field(..., min_length=6, max_length=120)
    appliance_type: str = Field(..., min_length=1, max_length=120)
    brand: Optional[str] = Field(default="", max_length=120)
    model: Optional[str] = Field(default="", max_length=180)
    watt: Optional[float] = Field(default=None, ge=0, le=25000)
    has_label5: Optional[bool] = None
    label5_stars: Optional[int] = Field(default=None, ge=0, le=5)
    image_sha256: Optional[str] = Field(default=None, max_length=64)
    image_phash: Optional[str] = Field(default=None, max_length=32)
    is_duplicate_image: bool = False
    daily_mission_id: Optional[int] = None


class CalculatorRequest(BaseModel):
    mode: str = Field(..., description="usage | reduction | bill | recycling")
    watt: Optional[float] = Field(default=None, ge=0, le=25000)
    hours: Optional[float] = Field(default=None, ge=0, le=24)
    hours_reduced: Optional[float] = Field(default=None, ge=0, le=24)
    quantity: Optional[float] = Field(default=1.0, ge=0, le=1000)
    days: Optional[int] = Field(default=1, ge=1, le=3660)
    previous_kwh: Optional[float] = Field(default=None, ge=0, le=1000000)
    previous_days: Optional[int] = Field(default=30, ge=1, le=366)
    current_kwh: Optional[float] = Field(default=None, ge=0, le=1000000)
    current_days: Optional[int] = Field(default=30, ge=1, le=366)
    recycling_item: Optional[str] = None
    kg_amount: Optional[float] = Field(default=None, ge=0, le=100000)


class EnergyRecordRequest(BaseModel):
    period_label: str = Field(..., pattern=r"^20\d{2}-(0[1-9]|1[0-2])$")
    input_method: str = Field(..., description="manual | meter_photo | bill_upload")
    previous_reading: Optional[float] = Field(default=None, ge=0, le=10000000)
    current_reading: Optional[float] = Field(default=None, ge=0, le=10000000)
    kwh_used: float = Field(..., ge=0, le=50000)
    days_in_period: int = Field(default=30, ge=1, le=62)
    confirmed_by_user: bool = True
    image_sha256: Optional[str] = Field(default=None, max_length=64)


class AgentChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=1500)
    last_scan: Optional[dict] = None
