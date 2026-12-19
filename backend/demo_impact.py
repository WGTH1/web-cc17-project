"""Deterministic Hackathon Data Analysis for CSV 2 (30 Sample Households).

Strictly prevents double-counting household-level metrics across appliance rows.
Clearly tags outputs as SAMPLE POTENTIAL ANALYSIS (not actual EcoQuest user savings).
"""
from __future__ import annotations

import collections
from sqlalchemy.orm import Session

from backend.calculator import get_energy_constants
from backend.models import EgatAppliance, EgatHousehold


def analyze_sample_households(db: Session) -> dict:
    consts = get_energy_constants(db)
    households = db.query(EgatHousehold).order_by(EgatHousehold.household_id).all()
    appliances = db.query(EgatAppliance).all()

    total_households = len(households)
    total_appliances = len(appliances)

    # Deduplicated household-level sums (from egat_households, NOT summing repeated CSV rows!)
    total_hh_monthly_avg_kwh = sum(h.household_kwh_month_avg for h in households)
    total_hh_monthly_max_kwh = sum(h.household_kwh_month_max for h in households)
    total_residents = sum(h.residents for h in households)

    # Regional & home type breakdown (household level — zero double count)
    by_region = collections.Counter(h.region for h in households)
    by_home_type = collections.Counter(h.home_type for h in households)
    region_kwh = collections.defaultdict(list)
    for h in households:
        region_kwh[h.region].append(h.household_kwh_month_avg)

    # Appliance-level savings potential (from unique rows in egat_appliances)
    with_alt = [
        a for a in appliances if (a.label5_alternative and a.label5_alternative.strip()) or (a.kwh_per_year_saving and a.kwh_per_year_saving > 0)
    ]
    total_kwh_saving_yr = sum(a.kwh_per_year_saving or 0.0 for a in with_alt)
    total_baht_saving_yr = sum(a.baht_per_year_saving or 0.0 for a in with_alt)
    total_co2_saving_yr = sum(a.co2_kg_per_year_saving or 0.0 for a in with_alt)
    total_kwh_now_yr = sum(a.kwh_per_year_now or 0.0 for a in appliances)

    # Label No. 5 distribution
    label5_true = sum(1 for a in appliances if a.has_label5 is True)
    label5_false = sum(1 for a in appliances if a.has_label5 is False)
    label5_unknown = sum(1 for a in appliances if a.has_label5 is None)

    # Ranking by appliance category
    cat_stats = collections.defaultdict(
        lambda: {"count": 0, "with_alternative": 0, "kwh_now_yr": 0.0, "kwh_saving_yr": 0.0, "baht_saving_yr": 0.0, "co2_saving_yr": 0.0}
    )
    for a in appliances:
        cs = cat_stats[a.appliance_th]
        cs["count"] += 1
        cs["kwh_now_yr"] += a.kwh_per_year_now or 0.0
        if a.kwh_per_year_saving and a.kwh_per_year_saving > 0:
            cs["with_alternative"] += 1
            cs["kwh_saving_yr"] += a.kwh_per_year_saving
            cs["baht_saving_yr"] += a.baht_per_year_saving or 0.0
            cs["co2_saving_yr"] += a.co2_kg_per_year_saving or 0.0

    appliance_ranking = sorted(
        [
            {
                "appliance_th": k,
                "count": v["count"],
                "with_alternative": v["with_alternative"],
                "kwh_now_yr": round(v["kwh_now_yr"], 1),
                "kwh_saving_yr": round(v["kwh_saving_yr"], 1),
                "baht_saving_yr": round(v["baht_saving_yr"], 0),
                "co2_saving_yr": round(v["co2_saving_yr"], 1),
            }
            for k, v in cat_stats.items()
        ],
        key=lambda x: (x["kwh_saving_yr"], x["kwh_now_yr"]),
        reverse=True,
    )

    # Household saving potential breakdown (top 10 + full summary)
    hh_saving_map = collections.defaultdict(lambda: {"kwh_saving": 0.0, "baht_saving": 0.0, "co2_saving": 0.0, "alt_count": 0})
    for a in with_alt:
        hs = hh_saving_map[a.household_id]
        hs["kwh_saving"] += a.kwh_per_year_saving or 0.0
        hs["baht_saving"] += a.baht_per_year_saving or 0.0
        hs["co2_saving"] += a.co2_kg_per_year_saving or 0.0
        hs["alt_count"] += 1

    household_list = []
    for h in households:
        hs = hh_saving_map[h.household_id]
        household_list.append(
            {
                "household_id": h.household_id,
                "home_type": h.home_type,
                "residents": h.residents,
                "region": h.region,
                "kwh_month_avg": round(h.household_kwh_month_avg, 1),
                "kwh_month_max": round(h.household_kwh_month_max, 1),
                "alt_count": hs["alt_count"],
                "kwh_saving_yr": round(hs["kwh_saving"], 1),
                "baht_saving_yr": round(hs["baht_saving"], 0),
                "co2_saving_yr": round(hs["co2_saving"], 1),
            }
        )
    top_households = sorted(household_list, key=lambda x: x["kwh_saving_yr"], reverse=True)[:10]

    # Top individual replacement opportunities
    top_replacements = [
        {
            "household_id": a.household_id,
            "appliance_th": a.appliance_th,
            "current_option": a.option,
            "alternative_model": a.label5_alternative,
            "kwh_saving_yr": round(a.kwh_per_year_saving or 0.0, 1),
            "baht_saving_yr": round(a.baht_per_year_saving or 0.0, 0),
            "co2_saving_yr": round(a.co2_kg_per_year_saving or 0.0, 1),
        }
        for a in sorted(with_alt, key=lambda x: x.kwh_per_year_saving or 0.0, reverse=True)[:8]
    ]

    return {
        "disclaimer_th": (
            "ข้อมูลนี้เป็นการวิเคราะห์ศักยภาพการประหยัดพลังงานจากชุดข้อมูลครัวเรือนตัวอย่างของ กฟผ. (30 ครัวเรือน) "
            "ไม่ใช่ผลประหยัดที่เกิดขึ้นจริงจากผู้ใช้งานเว็บไซต์ EcoQuest"
        ),
        "impact_group": "POTENTIAL",
        "source_files": ["idea2-electricity-usage-agent.csv", "idea3-carbon-footprint.csv"],
        "constants": {
            "emission_factor": consts.emission_factor,
            "emission_unit": consts.emission_unit,
            "reference_price": consts.reference_price,
            "price_unit": consts.price_unit,
        },
        "summary": {
            "total_households": total_households,
            "total_residents": total_residents,
            "total_appliances": total_appliances,
            "items_with_alternative": len(with_alt),
            "total_household_kwh_month_avg": round(total_hh_monthly_avg_kwh, 1),
            "avg_kwh_per_household_month": round(total_hh_monthly_avg_kwh / total_households, 1) if total_households else 0,
            "total_household_kwh_month_max": round(total_hh_monthly_max_kwh, 1),
            "total_appliance_kwh_year_now": round(total_kwh_now_yr, 1),
            "total_kwh_year_saving_potential": round(total_kwh_saving_yr, 1),
            "total_baht_year_saving_potential": round(total_baht_saving_yr, 0),
            "total_co2_kg_year_saving_potential": round(total_co2_saving_yr, 1),
            "saving_share_pct": round((total_kwh_saving_yr / total_kwh_now_yr) * 100.0, 1) if total_kwh_now_yr else 0,
        },
        "label5_distribution": {
            "has_label5": label5_true,
            "no_label5": label5_false,
            "unknown": label5_unknown,
        },
        "by_region": [
            {
                "region": r,
                "households": cnt,
                "avg_kwh_month": round(sum(region_kwh[r]) / len(region_kwh[r]), 1),
            }
            for r, cnt in by_region.most_common()
        ],
        "by_home_type": [{"home_type": ht, "households": cnt} for ht, cnt in by_home_type.most_common()],
        "appliance_ranking": appliance_ranking,
        "top_households": top_households,
        "top_replacements": top_replacements,
    }
