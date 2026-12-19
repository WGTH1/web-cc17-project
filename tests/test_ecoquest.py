"""Comprehensive QA Test Suite for EcoQuest (Click Camp 17)."""
from __future__ import annotations

import io
import os
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

# Use isolated test SQLite database so dev DB stays pristine
TEST_DB = ROOT / f"test_ecoquest_{os.getpid()}.db"
if TEST_DB.exists():
    TEST_DB.unlink()
os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB.as_posix()}"
os.environ["AI_PROVIDER"] = "local"

from backend.calculator import (  # noqa: E402
    calculate_bill_comparison,
    calculate_recycling_co2,
    calculate_reduction_by_hours,
    calculate_usage_and_impact,
    get_energy_constants,
)
from backend.csv_importer import import_all_csvs  # noqa: E402
from backend.database import SessionLocal, init_schema, engine  # noqa: E402
from backend.demo_impact import analyze_sample_households  # noqa: E402
from backend.main import app  # noqa: E402
from backend.models import (  # noqa: E402
    EgatAppliance,
    EgatCarbonFactor,
    EgatHousehold,
    EgatKnowledge,
    Mission,
    QuizQuestion,
)


@pytest.fixture(scope="module")
def client():
    init_schema()
    with SessionLocal() as db:
        import_all_csvs(db)
    with TestClient(app) as c:
        yield c
    engine.dispose()
    if TEST_DB.exists():
        try:
            TEST_DB.unlink()
        except PermissionError:
            pass


def _make_test_image_bytes(color=(30, 160, 100), size=(64, 64)) -> bytes:
    im = Image.new("RGB", size, color)
    # Add diagonal stripe so dHash distinguishes different images cleanly
    for x in range(size[0]):
        im.putpixel((x, x % size[1]), (255 - color[0], 255 - color[1], 255 - color[2]))
    buf = io.BytesIO()
    im.save(buf, format="JPEG")
    return buf.getvalue()


def _create_user(client: TestClient, name="Tester", appliances=None):
    r = client.post("/api/auth/session", json={"display_name": name})
    assert r.status_code == 200
    data = r.json()
    headers = {"X-EcoQuest-Token": data["token"]}
    if appliances is not None:
        pr = client.put(
            "/api/profile",
            headers=headers,
            json={
                "home_type": "หอพัก",
                "goals": ["ลดค่าไฟ"],
                "appliances": [{"appliance_th": a, "quantity": 1} for a in appliances],
                "onboarding_completed": True,
            },
        )
        assert pr.status_code == 200
    return headers, data["user"]


# ------------------------------------------------------------------
# 1. CSV Import Counts & Idempotency
# ------------------------------------------------------------------

def test_csv_import_counts_and_idempotency(client):
    with SessionLocal() as db:
        assert db.query(EgatKnowledge).filter(EgatKnowledge.source_file == "idea1-energy-saving-assistant.csv").count() == 1038
        assert db.query(EgatKnowledge).filter(EgatKnowledge.source_file == "idea4-kids-clean-energy-chatbot.csv").count() == 234
        assert db.query(EgatHousehold).count() == 30
        assert db.query(EgatAppliance).count() == 390
        assert db.query(EgatCarbonFactor).count() == 158
        assert db.query(Mission).count() >= 20
        assert db.query(QuizQuestion).count() >= 10

        # Re-importing must insert 0 duplicates
        res = import_all_csvs(db)
        assert res["csv1_knowledge"]["inserted"] == 0
        assert res["csv2_households"]["households_inserted"] == 0
        assert res["csv2_households"]["appliances_inserted"] == 0
        assert res["csv3_carbon"]["inserted"] == 0
        assert res["csv4_kids_knowledge"]["inserted"] == 0
        assert res["products"]["inserted_products"] == 0
        assert res["missions_and_quizzes"]["missions_inserted"] == 0


# ------------------------------------------------------------------
# 2. Deterministic Calculator QA Examples (Section 18)
# ------------------------------------------------------------------

def test_calculator_qa_example_1_1000w_1h(client):
    with SessionLocal() as db:
        consts = get_energy_constants(db)
        assert consts.emission_factor == 0.475
        assert consts.reference_price == 5.0
        res = calculate_reduction_by_hours(db, watt=1000, hours_reduced=1, quantity=1, days=1)
        assert res["saved_kwh"] == 1.0
        assert res["saved_carbon_kg"] == 0.475
        assert res["saved_baht"] == 5.0


def test_calculator_qa_example_2_bill_comparison(client):
    with SessionLocal() as db:
        res = calculate_bill_comparison(db, previous_kwh=300, previous_days=30, current_kwh=250, current_days=30)
        assert res["saved_kwh"] == 50.0
        assert res["reduction_percent"] == 16.67
        assert res["saved_carbon_kg"] == 23.75
        assert res["saved_baht"] == 250.0
        assert res["increased"] is False

        # Electricity increase must be reported honestly (negative saving)
        inc = calculate_bill_comparison(db, previous_kwh=200, previous_days=30, current_kwh=250, current_days=30)
        assert inc["increased"] is True
        assert inc["saved_kwh"] < 0
        assert inc["reduction_percent"] < 0


def test_calculator_recycling_and_validation(client):
    with SessionLocal() as db:
        rec = calculate_recycling_co2(db, "รีไซเคิลอะลูมิเนียม", 1.0)
        assert rec["saved_carbon_kg"] == 9.127
        with pytest.raises(ValueError):
            calculate_bill_comparison(db, 100, 0, 90, 30)
        with pytest.raises(ValueError):
            calculate_usage_and_impact(db, -50, 2)


# ------------------------------------------------------------------
# 3. Demo Impact (30 Households, ZERO Double Count)
# ------------------------------------------------------------------

def test_demo_impact_analysis(client):
    r = client.get("/api/demo-impact")
    assert r.status_code == 200
    d = r.json()
    assert d["summary"]["total_households"] == 30
    assert d["summary"]["total_appliances"] == 390
    assert d["summary"]["items_with_alternative"] == 77
    assert d["summary"]["total_kwh_year_saving_potential"] == 41223.0
    assert d["summary"]["total_baht_year_saving_potential"] == 206120.0
    assert d["summary"]["total_co2_kg_year_saving_potential"] == 19580.9
    assert d["impact_group"] == "POTENTIAL"
    assert "ไม่ใช่ผลประหยัดที่เกิดขึ้นจริง" in d["disclaimer_th"]


# ------------------------------------------------------------------
# 4. Daily Quests: No-AC rule, 2 swaps limit, Replay guard, Daily Bonus
# ------------------------------------------------------------------

def test_no_ac_user_gets_no_ac_missions(client):
    headers, _ = _create_user(client, "NoACUser", appliances=["หลอดไฟ", "พัดลม", "ตู้เย็น (2 ประตู)"])
    r = client.get("/api/missions/today", headers=headers)
    assert r.status_code == 200
    missions = r.json()["missions"]
    assert len(missions) == 6
    for m in missions:
        assert m["target_appliance"] != "เครื่องปรับอากาศ"


def test_swap_limit_and_completed_cannot_swap(client):
    headers, _ = _create_user(client, "SwapUser", appliances=["หลอดไฟ", "พัดลม", "ตู้เย็น (2 ประตู)", "โทรทัศน์"])
    data = client.get("/api/missions/today", headers=headers).json()
    first_id = data["missions"][0]["daily_mission_id"]

    # Swap 1 OK
    s1 = client.post(f"/api/missions/{first_id}/swap", headers=headers)
    assert s1.status_code == 200
    assert s1.json()["swaps_remaining"] == 1

    # Swap 2 OK
    second_id = s1.json()["missions"][1]["daily_mission_id"]
    s2 = client.post(f"/api/missions/{second_id}/swap", headers=headers)
    assert s2.status_code == 200
    assert s2.json()["swaps_remaining"] == 0

    # Swap 3 MUST FAIL
    third_id = s2.json()["missions"][2]["daily_mission_id"]
    s3 = client.post(f"/api/missions/{third_id}/swap", headers=headers)
    assert s3.status_code == 400


def test_mission_xp_no_duplicate_and_daily_bonus_rule(client):
    headers, _ = _create_user(client, "BonusUser", appliances=["หลอดไฟ", "พัดลม", "เครื่องปรับอากาศ"])
    missions = client.get("/api/missions/today", headers=headers).json()["missions"]

    disc = next(m for m in missions if m["mission_type"] == "DISCOVERY")
    know = next(m for m in missions if m["mission_type"] == "KNOWLEDGE")
    act = next(m for m in missions if m["mission_type"] == "ACTION")

    # 1. Complete Action Quest -> +20 XP (and Estimated impact recorded)
    c1 = client.post(
        f"/api/missions/{act['daily_mission_id']}/complete",
        headers=headers,
        json={"idempotency_key": "idem_act_1", "evidence_level": "SELF_REPORTED"},
    )
    assert c1.status_code == 200
    assert c1.json()["xp_awarded"] == 20
    assert c1.json()["bonus_xp_awarded"] == 0

    # Replay same mission -> MUST NOT award duplicate XP
    c1_dup = client.post(
        f"/api/missions/{act['daily_mission_id']}/complete",
        headers=headers,
        json={"idempotency_key": "idem_act_2", "evidence_level": "SELF_REPORTED"},
    )
    assert c1_dup.status_code == 200
    assert c1_dup.json()["already_submitted"] is True
    assert c1_dup.json()["xp_awarded"] == 0

    # Cannot swap completed mission
    sw_done = client.post(f"/api/missions/{act['daily_mission_id']}/swap", headers=headers)
    assert sw_done.status_code == 400

    # 2. Complete Discovery via confirm scan -> +10 XP (max 10/day!)
    img_bytes = _make_test_image_bytes((10, 120, 200))
    scan = client.post("/api/scanner/analyze", headers=headers, files={"file": ("led.jpg", img_bytes, "image/jpeg")})
    assert scan.status_code == 200
    sc_data = scan.json()
    assert sc_data["provider"] == "no_api_key"
    assert sc_data["vision_result"]["brand"] == ""  # Must NEVER guess brand!

    conf = client.post(
        "/api/scanner/confirm",
        headers=headers,
        json={
            "idempotency_key": "scan_conf_1",
            "appliance_type": "หลอด LED",
            "brand": "",
            "model": "",
            "image_sha256": sc_data["anti_cheat"]["image_sha256"],
            "image_phash": sc_data["anti_cheat"]["image_phash"],
            "is_duplicate_image": False,
            "daily_mission_id": disc["daily_mission_id"],
        },
    )
    assert conf.status_code == 200
    # EcoDex grants 10 XP; linked discovery mission sees daily cap reached -> 0 extra discovery XP!
    assert conf.json()["xp_awarded"] == 10
    assert conf.json()["mission_result"]["xp_awarded"] == 0

    # Second scan of exact same image -> anti-cheat flags duplicate!
    scan_dup = client.post("/api/scanner/analyze", headers=headers, files={"file": ("led.jpg", img_bytes, "image/jpeg")})
    assert scan_dup.status_code == 200
    assert scan_dup.json()["anti_cheat"]["is_duplicate_image"] is True

    # 3. Complete Knowledge Quest via quiz -> find correct option by checking DB
    with SessionLocal() as db:
        qrow = db.query(QuizQuestion).filter(QuizQuestion.id == know["quiz"]["id"]).first()
        correct_idx = qrow.correct_index

    qz = client.post(
        f"/api/missions/{know['daily_mission_id']}/quiz",
        headers=headers,
        json={"selected_index": correct_idx, "idempotency_key": "quiz_idem_1"},
    )
    assert qz.status_code == 200
    assert qz.json()["is_correct"] is True
    assert qz.json()["xp_awarded"] == 10
    # Now 3/3 completed AND has >=1 Action -> +30 XP Daily Bonus!
    assert qz.json()["bonus_xp_awarded"] == 30

    # Verify total XP ledger matches (20 + 10 + 10 + 30 + any unlocked achievement bonuses)
    xp_hist = client.get("/api/xp/history", headers=headers).json()
    tx_sum = sum(t["amount"] for t in xp_hist["transactions"])
    assert xp_hist["total_xp"] == tx_sum
    assert xp_hist["total_xp"] >= 70


# ------------------------------------------------------------------
# 5. Model Verification Honesty + EcoDex + Monthly Energy Challenge
# ------------------------------------------------------------------

def test_unknown_model_reported_honestly(client):
    headers, _ = _create_user(client, "ModelUser", appliances=["เครื่องปรับอากาศ"])
    conf = client.post(
        "/api/scanner/confirm",
        headers=headers,
        json={
            "idempotency_key": "unk_model_1",
            "appliance_type": "เครื่องปรับอากาศ",
            "brand": "FAKEBRAND",
            "model": "XYZ-99999",
            "is_duplicate_image": False,
        },
    )
    assert conf.status_code == 200
    assert conf.json()["verification_status"] == "model_not_found_category_matched"
    assert "ไม่พบข้อมูลรุ่นนี้ในฐานข้อมูล" in conf.json()["verification_message"]

    # Verified real CSV 2 model should match exact_model
    conf_real = client.post(
        "/api/scanner/confirm",
        headers=headers,
        json={
            "idempotency_key": "real_model_1",
            "appliance_type": "เครื่องปรับอากาศ",
            "brand": "SAIJO DENKI",
            "model": "SJ-W25L-D-DTGP1/SJ-C25L-D-DTGP1",
            "is_duplicate_image": False,
        },
    )
    assert conf_real.status_code == 200
    assert conf_real.json()["verification_status"] == "exact_model"


def test_monthly_energy_challenge_and_self_reported_guard(client):
    headers, _ = _create_user(client, "BillUser", appliances=["หลอดไฟ", "พัดลม"])
    # Month 1 (manual): 300 kWh / 30d
    r1 = client.post(
        "/api/energy/records",
        headers=headers,
        json={"period_label": "2026-10", "input_method": "manual", "kwh_used": 300, "days_in_period": 30, "confirmed_by_user": True},
    )
    assert r1.status_code == 200
    assert r1.json()["record"]["evidence_level"] == "SELF_REPORTED"

    # Month 2 (manual): 250 kWh / 30d -> 16.67% reduction, but SELF_REPORTED MUST NOT get unconditional 300 XP!
    r2 = client.post(
        "/api/energy/records",
        headers=headers,
        json={"period_label": "2026-11", "input_method": "manual", "kwh_used": 250, "days_in_period": 30, "confirmed_by_user": True},
    )
    assert r2.status_code == 200
    rec2 = r2.json()["record"]
    assert rec2["reduction_percent"] == 16.67
    assert rec2["saved_kwh_vs_prev"] == 50.0
    assert rec2["saved_co2_vs_prev"] == 23.75
    assert rec2["saved_baht_vs_prev"] == 250.0
    assert rec2["reward_xp_awarded"] == 0

    # Month 3 (bill_upload with image hash): 210 kWh / 30d -> 16% drop from 250 -> gets +300 XP highest tier ONLY!
    r3 = client.post(
        "/api/energy/records",
        headers=headers,
        json={
            "period_label": "2026-12",
            "input_method": "bill_upload",
            "kwh_used": 210,
            "days_in_period": 30,
            "confirmed_by_user": True,
            "image_sha256": "abc123verifiedhash",
        },
    )
    assert r3.status_code == 200
    assert r3.json()["record"]["evidence_level"] == "BILL_RECORDED"
    assert r3.json()["record"]["reward_xp_awarded"] == 300

    # Duplicate period blocked
    r3_dup = client.post(
        "/api/energy/records",
        headers=headers,
        json={"period_label": "2026-12", "input_method": "manual", "kwh_used": 100, "days_in_period": 30, "confirmed_by_user": True},
    )
    assert r3_dup.status_code == 409


# ------------------------------------------------------------------
# 6. AI Agent Grounded Tool Calling Queries (Section 14)
# ------------------------------------------------------------------

def test_ai_agent_sample_queries(client):
    headers, _ = _create_user(client, "AgentUser", appliances=["หลอดไฟ", "พัดลม", "ตู้เย็น (2 ประตู)"])

    q1 = client.post("/api/agent/chat", headers=headers, json={"message": "วันนี้ฉันควรทำภารกิจอะไรดี"})
    assert q1.status_code == 200
    assert any(t["tool"] == "recommend_daily_missions" for t in q1.json()["tools_used"])

    q2 = client.post("/api/agent/chat", headers=headers, json={"message": "ฉันไม่มีแอร์ มีวิธีประหยัดไฟอะไรบ้าง"})
    assert q2.status_code == 200
    assert any(t["tool"] == "search_egat_knowledge" for t in q2.json()["tools_used"])
    assert "หลอด LED" in q2.json()["reply"]

    q3 = client.post("/api/agent/chat", headers=headers, json={"message": "เดือนนี้อยากลดค่าไฟ 200 บาทต้องทำอย่างไร"})
    assert q3.status_code == 200
    assert any(t["tool"] == "suggest_energy_saving_plan" for t in q3.json()["tools_used"])
    assert "40" in q3.json()["reply"]  # 200 / 5 = 40 kWh

    q4 = client.post("/api/agent/chat", headers=headers, json={"message": "ฉันลดเวลาเปิดพัดลม 2 ชั่วโมงช่วยลดคาร์บอนได้เท่าไหร่"})
    assert q4.status_code == 200
    assert any(t["tool"] == "calculate_carbon_impact" for t in q4.json()["tools_used"])
    assert "kgCO2eq" in q4.json()["reply"]

    # Chat history persists
    hist = client.get("/api/agent/chat", headers=headers)
    assert hist.status_code == 200
    assert len(hist.json()["messages"]) == 8


def test_user_data_isolation_and_routes(client):
    h1, _ = _create_user(client, "Alice")
    h2, _ = _create_user(client, "Bob")
    client.post(
        "/api/energy/records",
        headers=h1,
        json={"period_label": "2026-11", "input_method": "manual", "kwh_used": 150, "days_in_period": 30, "confirmed_by_user": True},
    )
    bob_dash = client.get("/api/impact/dashboard", headers=h2).json()
    assert len(bob_dash["energy_records"]) == 0

    # API-only root & demo-impact routes (Frontend lives in web/ Next.js)
    root_resp = client.get("/")
    assert root_resp.status_code == 200
    assert root_resp.json()["service"] == "EcoQuest API"
    assert client.get("/api/demo-impact").status_code == 200


# ------------------------------------------------------------------
# 7. Regression Tests for Login, Quest Swap, Anti-Cheat & Validation
# ------------------------------------------------------------------

def test_swap_returns_full_contract_and_quiz_scan_guards(client):
    headers, _ = _create_user(client, "ContractUser", appliances=["หลอดไฟ", "พัดลม", "ตู้เย็น (2 ประตู)", "โทรทัศน์"])
    today = client.get("/api/missions/today", headers=headers).json()
    know = next(m for m in today["missions"] if m["mission_type"] == "KNOWLEDGE")
    disc = next(m for m in today["missions"] if m["mission_type"] == "DISCOVERY")

    # Complete endpoint must block bypassing quiz/scan verification
    assert client.post(
        f"/api/missions/{know['daily_mission_id']}/complete",
        headers=headers,
        json={"idempotency_key": "bypass_quiz_1"},
    ).status_code == 400
    assert client.post(
        f"/api/missions/{disc['daily_mission_id']}/complete",
        headers=headers,
        json={"idempotency_key": "bypass_scan_1"},
    ).status_code == 400

    # Swap response must include goal_date & rules so /quests never crashes
    sw = client.post(f"/api/missions/{know['daily_mission_id']}/swap", headers=headers)
    assert sw.status_code == 200
    body = sw.json()
    assert body["goal_date"] == today["goal_date"]
    assert body["rules"]["max_daily_swaps"] == 2
    assert len(body["missions"]) == 6

    # Submitting quiz for a swapped-out mission must be rejected
    assert client.post(
        f"/api/missions/{know['daily_mission_id']}/quiz",
        headers=headers,
        json={"selected_index": 0, "idempotency_key": "swapped_quiz_1"},
    ).status_code == 400


def test_duplicate_image_cannot_bypass_discovery_mission_xp(client):
    headers, _ = _create_user(client, "DupMissionUser", appliances=["หลอดไฟ", "พัดลม", "ตู้เย็น (2 ประตู)"])
    missions = client.get("/api/missions/today", headers=headers).json()["missions"]
    disc = next(m for m in missions if m["mission_type"] == "DISCOVERY")

    img = _make_test_image_bytes((40, 200, 140))
    # First scan + confirm (without mission) -> records ProductCollection & awards 10 XP?
    # Use a fresh user date simulation on scan_events? Even simpler:
    # Scan img once, then scan img again (flagged duplicate), confirm WITH forged is_duplicate_image=False
    s1 = client.post("/api/scanner/analyze", headers=headers, files={"file": ("a.jpg", img, "image/jpeg")})
    assert s1.status_code == 200
    s2 = client.post("/api/scanner/analyze", headers=headers, files={"file": ("a.jpg", img, "image/jpeg")})
    assert s2.status_code == 200
    assert s2.json()["anti_cheat"]["is_duplicate_image"] is True

    conf = client.post(
        "/api/scanner/confirm",
        headers=headers,
        json={
            "idempotency_key": "dup_bypass_conf",
            "appliance_type": "หลอด LED",
            "image_sha256": s2.json()["anti_cheat"]["image_sha256"],
            "image_phash": s2.json()["anti_cheat"]["image_phash"],
            "is_duplicate_image": False,  # client attempts to lie
            "daily_mission_id": disc["daily_mission_id"],
        },
    )
    assert conf.status_code == 200
    assert conf.json()["xp_awarded"] == 0
    assert conf.json()["mission_result"]["xp_awarded"] == 0
    assert conf.json()["duplicate_image_blocked_xp"] is True


def test_session_empty_body_and_bearer_fallback(client):
    r = client.post("/api/auth/session")
    assert r.status_code == 200
    tok = r.json()["token"]

    # Blank X-EcoQuest-Token must fall back to Authorization Bearer
    prof = client.get(
        "/api/profile",
        headers={"X-EcoQuest-Token": "   ", "Authorization": f"Bearer {tok}"},
    )
    assert prof.status_code == 200


def test_short_model_no_false_exact_and_bill_photo_reuse_blocked(client):
    headers, _ = _create_user(client, "EdgeUser", appliances=["เครื่องปรับอากาศ", "หลอดไฟ"])

    # Invalid image bytes masquerading as image/jpeg must return 400
    bad_img = client.post(
        "/api/scanner/analyze",
        headers=headers,
        files={"file": ("fake.jpg", b"not-a-real-image", "image/jpeg")},
    )
    assert bad_img.status_code == 400

    # 1-char model '-' must NOT falsely match exact_model
    short_m = client.post(
        "/api/scanner/confirm",
        headers=headers,
        json={"idempotency_key": "short_model_1", "appliance_type": "เครื่องปรับอากาศ", "model": "-"},
    )
    assert short_m.status_code == 200
    assert short_m.json()["verification_status"] == "model_not_found_category_matched"

    # Fluorescent lamp must match its own category instead of LED
    fl = client.post(
        "/api/scanner/confirm",
        headers=headers,
        json={"idempotency_key": "fl_cat_1", "appliance_type": "หลอดฟลูออเรสเซนต์"},
    )
    assert fl.status_code == 200
    assert fl.json()["product"]["category_th"] == "หลอดฟลูออเรสเซนต์"

    # Reusing the same bill image_sha256 in a later month must NOT grant reward XP twice
    assert client.post(
        "/api/energy/records",
        headers=headers,
        json={
            "period_label": "2026-09",
            "input_method": "bill_upload",
            "kwh_used": 300,
            "days_in_period": 30,
            "confirmed_by_user": True,
            "image_sha256": "reused_bill_hash_001",
        },
    ).status_code == 200
    reused = client.post(
        "/api/energy/records",
        headers=headers,
        json={
            "period_label": "2026-10",
            "input_method": "bill_upload",
            "kwh_used": 240,
            "days_in_period": 30,
            "confirmed_by_user": True,
            "image_sha256": "reused_bill_hash_001",
        },
    )
    assert reused.status_code == 200
    assert reused.json()["record"]["evidence_level"] == "SELF_REPORTED"
    assert reused.json()["record"]["reward_xp_awarded"] == 0


def test_ac_thermal_rows_excluded_and_shop_home_type_mapped(client):
    from backend.agent_tools import search_appliance_database

    with SessionLocal() as db:
        res = search_appliance_database(db, "เครื่องปรับอากาศ")
        for row in res["csv3_defaults"]:
            assert "ไม่ระบุชนิด" not in row["option"]
            assert row["watt"] < 2000  # electrical input W, not 2639+ thermal BTU/h W

    headers, _ = _create_user(client, "ShopUser", appliances=["หลอดไฟ", "พัดลม"])
    pr = client.put("/api/profile", headers=headers, json={"home_type": "อาคารพาณิชย์/ร้านค้า"})
    assert pr.status_code == 200
    dash = client.get("/api/impact/dashboard", headers=headers).json()
    assert dash["segregated_impacts"]["POTENTIAL"]["count"] > 0
    assert "ร้านค้าห้องแถว" in dash["segregated_impacts"]["POTENTIAL"]["label"]


def test_room_and_agent(client):
    h, _ = _create_user(client, "Room")
    other, _ = _create_user(client, "Other")
    def post(version, action, **kw):
        return client.post("/api/room", headers=h, json=dict(version=version, action=action, **kw))
    cat = client.get("/api/room/catalog").json()
    assert {r["watt"] for r in cat["refs"]["พัดลม"]} == {40, 50, 78}
    fan = dict(id="f", kind="พัดลม", name="พัดลม", source="manual", mode="hours", power=50, qty=1, use=8, rate=5)
    assert post(0, "save", device={**fan, "use":25}).status_code == 422
    saved = post(0, "save", device=fan).json()
    assert saved["items"][0]["power"] == 50
    assert client.get("/api/room", headers=other).json()["items"] == []
    assert post(0,"remove",id="f").status_code == 409
    p = post(1,"preview",target=300).json()
    assert p["saving"] == 15 and p["steps"][0]["kwh"] == 3
    chat = client.post("/api/agent/chat", headers=h, json={"message":"ลดค่าไฟ 300 บาท"}).json()
    assert "15.00" in chat["reply"]
    assert post(1,"start",target=300).status_code == 200
    assert post(2,"check").json()["xp"] == saved["xp"]+20
    assert post(3,"check").status_code == 409
    code = post(3,"createTeam").json()["code"]
    team = client.post("/api/room",headers=other,json=dict(version=0,action="join",code=code)).json()
    assert len(team["members"]) == 2 and not team["items"]


def test_room_units_and_vision():
    from backend.room import Device
    from backend.ai_service import _normalize_vision_payload
    base = dict(id="1",kind="พัดลม",name="",source="",mode="hours",power=50,use=8,qty=1,rate=5)
    assert Device(**base).monthly() == 12
    assert Device(**{**base,"mode":"annual","power":360}).monthly() == 30
    assert Device(**{**base,"mode":"cycle","power":0.5}).monthly() == 4
    assert _normalize_vision_payload({"annual":"360","watt":-1})["annual"] == 360


def test_scan_with_recognized_category(client, monkeypatch):
    import backend.main as api
    h, _ = _create_user(client, "Label")
    async def vision(image_bytes, mime_type, mode):
        assert mode == "label"
        return {"appliance_type": "พัดลม", "watt": 50, "provider": "test", "confidence": 0.98}
    monkeypatch.setattr(api, "analyze_appliance_vision", vision)
    result = client.post("/api/scanner/analyze?mode=label", headers=h,
                         files={"file": ("fan.png", (ROOT/"tests"/"fan-label.png").read_bytes(), "image/png")})
    assert result.status_code == 200
    assert result.json()["verification"]["matched_product"]["baht_per_year_ref"] is None
    r=client.post("/api/scanner/confirm",headers=h,json={
        "appliance_type":"พัดลม","watt":50,"idempotency_key":"fan-verified-001"})
    assert r.json()["product"]["baht_per_year_ref"] is None
