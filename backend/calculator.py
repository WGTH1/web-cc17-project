"""Deterministic Eco Impact Calculator (Python ONLY — never LLM math).

Reads grid emission factor and electricity reference price dynamically from
SQLite `egat_carbon_factors` imported from `idea3-carbon-footprint.csv`.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Optional

from sqlalchemy.orm import Session

from backend.models import EgatCarbonFactor


@dataclass(frozen=True)
class EnergyConstants:
    emission_factor: float  # kgCO2eq/kWh
    emission_unit: str
    emission_source: str
    reference_price: float  # baht/kWh
    price_unit: str
    price_source: str
    source_file: str


def get_energy_constants(db: Session) -> EnergyConstants:
    """Read grid emission factor and electricity price straight from DB (CSV 3)."""
    grid_row = (
        db.query(EgatCarbonFactor)
        .filter(EgatCarbonFactor.factor_type == "grid")
        .first()
    )
    price_row = (
        db.query(EgatCarbonFactor)
        .filter(EgatCarbonFactor.factor_type == "price")
        .first()
    )
    if not grid_row or grid_row.factor_value is None or grid_row.factor_value <= 0:
        raise RuntimeError(
            "ไม่พบค่า Grid Emission Factor ในตาราง egat_carbon_factors — กรุณารันสคริปต์นำเข้า CSV ก่อน"
        )
    if not price_row or price_row.factor_value is None or price_row.factor_value <= 0:
        raise RuntimeError(
            "ไม่พบค่า Electricity Reference Price ในตาราง egat_carbon_factors — กรุณารันสคริปต์นำเข้า CSV ก่อน"
        )
    return EnergyConstants(
        emission_factor=float(grid_row.factor_value),
        emission_unit=grid_row.factor_unit or "kgCO2eq/kWh",
        emission_source=f"{grid_row.item_th} ({grid_row.option})",
        reference_price=float(price_row.factor_value),
        price_unit=price_row.factor_unit or "บาท/kWh",
        price_source=f"{price_row.item_th} ({price_row.option})",
        source_file=grid_row.source_file or "idea3-carbon-footprint.csv",
    )


def calculate_energy_kwh(watt: float, hours: float, quantity: float = 1.0) -> float:
    """energy_kwh = watt * hours * quantity / 1000"""
    if watt < 0 or hours < 0 or quantity < 0:
        raise ValueError("ค่ากำลังไฟ (W), ชั่วโมงใช้งาน และจำนวนเครื่องต้องไม่ติดลบ")
    return round((float(watt) * float(hours) * float(quantity)) / 1000.0, 6)


def calculate_usage_and_impact(
    db: Session,
    watt: float,
    hours: float,
    quantity: float = 1.0,
    baseline_watt: Optional[float] = None,
    baseline_hours: Optional[float] = None,
    days: int = 1,
) -> dict:
    """Compute electricity usage, cost, and carbon impact deterministically.

    If `baseline_watt` or `baseline_hours` is provided, also computes saved_kwh,
    saved_baht, and saved_co2_kg relative to baseline.
    """
    if days <= 0:
        raise ValueError("จำนวนวันต้องมากกว่า 0")
    consts = get_energy_constants(db)
    current_kwh = calculate_energy_kwh(watt, hours * days, quantity)
    carbon_kg = current_kwh * consts.emission_factor
    cost_baht = current_kwh * consts.reference_price

    result = {
        "watt": float(watt),
        "hours_per_day": float(hours),
        "quantity": float(quantity),
        "days": int(days),
        "energy_kwh": round(current_kwh, 4),
        "cost_baht": round(cost_baht, 2),
        "carbon_kg": round(carbon_kg, 4),
        "emission_factor": consts.emission_factor,
        "emission_unit": consts.emission_unit,
        "reference_price": consts.reference_price,
        "price_unit": consts.price_unit,
        "formula": "วัตต์ × ชั่วโมง × จำนวนเครื่อง ÷ 1000 = หน่วย (kWh)",
        "source_file": consts.source_file,
        "source_detail": f"{consts.emission_source} = {consts.emission_factor} {consts.emission_unit}, {consts.price_source} = {consts.reference_price} {consts.price_unit}",
    }

    if baseline_watt is not None or baseline_hours is not None:
        bw = float(baseline_watt if baseline_watt is not None else watt)
        bh = float(baseline_hours if baseline_hours is not None else hours)
        baseline_kwh = calculate_energy_kwh(bw, bh * days, quantity)
        saved_kwh = baseline_kwh - current_kwh
        saved_co2 = saved_kwh * consts.emission_factor
        saved_baht = saved_kwh * consts.reference_price
        result.update(
            {
                "baseline_kwh": round(baseline_kwh, 4),
                "current_kwh": round(current_kwh, 4),
                "saved_kwh": round(saved_kwh, 4),
                "saved_carbon_kg": round(saved_co2, 4),
                "saved_baht": round(saved_baht, 2),
                "reduction_percent": round((saved_kwh / baseline_kwh) * 100.0, 2) if baseline_kwh > 0 else 0.0,
            }
        )
    return result


def calculate_reduction_by_hours(
    db: Session,
    watt: float,
    hours_reduced: float,
    quantity: float = 1.0,
    days: int = 1,
) -> dict:
    """Shortcut for 'reduce appliance usage by X hours' (exact QA example 1)."""
    if watt < 0 or hours_reduced < 0 or quantity < 0 or days <= 0:
        raise ValueError("ค่าอินพุตไม่ถูกต้อง ต้องไม่ติดลบและจำนวนวัน > 0")
    consts = get_energy_constants(db)
    saved_kwh = calculate_energy_kwh(watt, hours_reduced * days, quantity)
    saved_co2 = saved_kwh * consts.emission_factor
    saved_baht = saved_kwh * consts.reference_price
    return {
        "watt": float(watt),
        "hours_reduced_per_day": float(hours_reduced),
        "quantity": float(quantity),
        "days": int(days),
        "saved_kwh": round(saved_kwh, 4),
        "saved_carbon_kg": round(saved_co2, 4),
        "saved_baht": round(saved_baht, 2),
        "emission_factor": consts.emission_factor,
        "emission_unit": consts.emission_unit,
        "reference_price": consts.reference_price,
        "price_unit": consts.price_unit,
        "source_file": consts.source_file,
    }


def calculate_bill_comparison(
    db: Session,
    previous_kwh: float,
    previous_days: int,
    current_kwh: float,
    current_days: int,
) -> dict:
    """Compare two billing periods normalized by average kWh per day.

    Exact QA test: prev 300 kWh / 30d vs curr 250 kWh / 30d
    -> saved_kwh=50.0, reduction_percent=16.67, saved_carbon_kg=23.75, saved_baht=250.0
    """
    if previous_kwh < 0 or current_kwh < 0:
        raise ValueError("จำนวนหน่วยไฟฟ้า (kWh) ต้องไม่ติดลบ")
    if previous_days <= 0 or current_days <= 0:
        raise ValueError("จำนวนวันในรอบบิลต้องมากกว่า 0")

    consts = get_energy_constants(db)
    previous_daily = float(previous_kwh) / float(previous_days)
    current_daily = float(current_kwh) / float(current_days)
    saved_kwh = (previous_daily - current_daily) * float(current_days)
    if previous_daily == 0:
        reduction_percent = 0.0
    else:
        reduction_percent = ((previous_daily - current_daily) / previous_daily) * 100.0
    saved_carbon_kg = saved_kwh * consts.emission_factor
    saved_baht = saved_kwh * consts.reference_price

    return {
        "previous_kwh": round(float(previous_kwh), 4),
        "previous_days": int(previous_days),
        "previous_daily": round(previous_daily, 4),
        "current_kwh": round(float(current_kwh), 4),
        "current_days": int(current_days),
        "current_daily": round(current_daily, 4),
        "saved_kwh": round(saved_kwh, 4),
        "reduction_percent": round(reduction_percent, 2),
        "saved_carbon_kg": round(saved_carbon_kg, 4),
        "saved_baht": round(saved_baht, 2),
        "increased": saved_kwh < 0,
        "emission_factor": consts.emission_factor,
        "emission_unit": consts.emission_unit,
        "reference_price": consts.reference_price,
        "price_unit": consts.price_unit,
        "source_file": consts.source_file,
    }


def calculate_recycling_co2(db: Session, item_th: str, kg_amount: float) -> dict:
    """Calculate CO2 reduction from recycling using real factors from CSV 3."""
    if kg_amount < 0:
        raise ValueError("น้ำหนัก (กก.) ต้องไม่ติดลบ")
    row = (
        db.query(EgatCarbonFactor)
        .filter(
            EgatCarbonFactor.factor_type == "recycling",
            EgatCarbonFactor.item_th == item_th,
        )
        .first()
    )
    if not row or row.factor_value is None:
        raise ValueError(f"ไม่พบค่าสัมประสิทธิ์รีไซเคิลสำหรับ '{item_th}' ในฐานข้อมูล CSV 3")
    saved_co2 = float(kg_amount) * float(row.factor_value)
    return {
        "item_th": row.item_th,
        "kg_amount": round(float(kg_amount), 3),
        "factor_value": float(row.factor_value),
        "factor_unit": row.factor_unit,
        "saved_carbon_kg": round(saved_co2, 4),
        "source_file": row.source_file,
    }
