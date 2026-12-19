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


def test_split_provider_routing(monkeypatch):
    from backend import config
    monkeypatch.setattr(config, "AI_PROVIDER", "split")
    monkeypatch.setattr(config, "GEMINI_API_KEY", "test-only")
    monkeypatch.setattr(config, "OPENAI_API_KEY", "test-only")
    assert config.active_ai_provider("vision") == "gemini"
    assert config.active_ai_provider() == "openai"
    monkeypatch.setattr(config, "GEMINI_API_KEY", "")
    assert config.active_ai_provider("vision") == "local"
    assert config.active_ai_provider() == "openai"
    monkeypatch.setattr(config, "OPENAI_API_KEY", "")
    assert config.active_ai_provider() == "local"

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


def _server_reads(monkeypatch, **reading):
    """Pretend that the server's own vision model read these numbers from the photo."""
    import backend.main as api
    async def read(image_bytes, mime_type="image/jpeg"):
        return dict(provider="gemini_ocr", **reading)
    monkeypatch.setattr(api, "analyze_bill_ocr", read)


def _bill_photo(client, headers, color, **data):
    r = client.post("/api/energy/ocr", headers=headers, data=data,
                    files={"file": ("bill.jpg", _make_test_image_bytes(color), "image/jpeg")})
    assert r.status_code == 200
    return r.json()["image_sha256"]


def test_monthly_energy_challenge_and_self_reported_guard(client, monkeypatch):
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

    _server_reads(monkeypatch, kwh_used="210")
    photo = _bill_photo(client, headers, (200, 10, 10))
    # Month 3 (bill_upload, numbers read by the server): 210 kWh / 30d -> 16% drop from 250 -> gets +300 XP highest tier ONLY!
    r3 = client.post(
        "/api/energy/records",
        headers=headers,
        json={
            "period_label": "2026-12",
            "input_method": "bill_upload",
            "kwh_used": 210,
            "days_in_period": 30,
            "confirmed_by_user": True,
            "image_sha256": photo,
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


def test_short_model_no_false_exact_and_bill_photo_reuse_blocked(client, monkeypatch):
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

    _server_reads(monkeypatch, kwh_used=300)
    photo = _bill_photo(client, headers, (10, 10, 200))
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
            "image_sha256": photo,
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
            "image_sha256": photo,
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
    cost = client.post("/api/agent/chat", headers=h, json={"message":"พัดลมเปิด 8 ชั่วโมงเสียกี่บาท"}).json()
    assert "60.00 บาท/เดือน" in cost["reply"]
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


def test_local_first_ocr(client, monkeypatch):
    import json
    import backend.main as api
    h, _ = _create_user(client, "OCR")
    calls = []
    async def vision(*args, **kwargs):
        calls.append("image")
        return dict(appliance_type="พัดลม", watt=55, provider="gemini")
    monkeypatch.setattr(api, "analyze_appliance_vision", vision)
    monkeypatch.setattr(api, "analyze_bill_ocr", vision)
    files = {"file": ("fan.png", (ROOT/"tests"/"fan-label.png").read_bytes(), "image/png")}
    def scan(**hint):
        return client.post("/api/scanner/analyze?mode=label", headers=h, files=files,
                           data={"local_label": json.dumps(hint)}).json()
    assert scan(kind="พัดลม", watt=50)["provider"] == "OCR"
    bill = client.post("/api/energy/ocr", headers=h, files=files, data={"local_kwh":45})
    assert bill.json()["ocr"]["kwh_used"] == 45
    assert calls == []
    assert scan(watt=50)["provider"] == "OCR + gemini"
    assert calls == ["image"]


def test_score_coverage(client):
    from backend.local_analysis import score
    from backend.room import Device
    h, _ = _create_user(client, "Score")
    fan = dict(id="f", kind="พัดลม", name="พัดลม", source="manual", mode="hours",
               power=50, qty=1, use=8, rate=5, peer="16 นิ้ว")
    result = client.post("/api/room/scores", headers=h, json=[fan]).json()["f"]
    assert result["available"] == 70  # no mission history yet is unknown, not zero
    assert result["entries"][3]["points"] is None
    assert result["entries"][2]["points"] is None
    ctx = dict(change=10, days=7, hours={"พัดลม":8})
    refs = {"พัดลม":[dict(label="16 นิ้ว", watt=50)]}
    assert score(Device(**fan), ctx, refs)["total"] == 100
    assert score(Device(**{**fan,"power":100}), ctx, refs)["total"] == 80
    # Habits alone say nothing about the device
    assert score(Device(**{**fan,"peer":""}), ctx, refs)["total"] is None
    cold = Device(**{**fan,"kind":"ตู้เย็น","mode":"annual"})
    assert score(cold, ctx, refs)["total"] is None


def test_local_chat_before_gemini(client, monkeypatch):
    import httpx
    import backend.ai_service as ai
    h, _ = _create_user(client, "LocalChat")
    calls = []
    async def remote(*args, **kwargs):
        calls.append("chat")
        return httpx.Response(200, request=httpx.Request("POST","https://example.org"),
                              json={"candidates":[{"content":{"parts":[{"text":"fallback answer"}]}}]})
    monkeypatch.setattr(ai, "active_ai_provider", lambda *args:"gemini")
    monkeypatch.setattr(httpx.AsyncClient, "post", remote)
    def ask(message):
        return client.post("/api/agent/chat", headers=h, json={"message":message}).json()
    assert ask("พัดลม 50 W เปิด 8 ชั่วโมงเสียกี่บาท")["provider"].startswith("local")
    assert ask("ฉลากเบอร์ 5 คืออะไร")["citations"]
    assert ask("Eco Score")["provider"] == "local"
    assert calls == []
    assert ask("เทคโนโลยีเซลล์เพอรอฟสไกต์ชนิดใหม่XYZ")["provider"].startswith("gemini")
    assert calls == ["chat"]


def _save_bill(client, headers, period, kwh, **kw):
    return client.post("/api/energy/records", headers=headers, json={
        "period_label": period, "input_method": "bill_upload", "kwh_used": kwh, "days_in_period": 30, **kw})


def test_bill_reward_needs_numbers_read_by_the_server(client, monkeypatch):
    h, _ = _create_user(client, "BillProof")
    assert _save_bill(client, h, "2026-08", 300).status_code == 200
    # Invented hash, then a real photo whose number came from the browser, then one the server cannot read
    fake = _save_bill(client, h, "2026-09", 200, image_sha256="f" * 64).json()["record"]
    mine = _bill_photo(client, h, (1, 2, 3), local_kwh=100)
    local = _save_bill(client, h, "2026-10", 100, image_sha256=mine).json()["record"]
    blank = _bill_photo(client, h, (3, 2, 1))
    unread = _save_bill(client, h, "2026-11", 50, image_sha256=blank).json()["record"]
    for rec in (fake, local, unread):
        assert rec["evidence_level"] == "SELF_REPORTED" and rec["reward_xp_awarded"] == 0
    # The server read 40 but the player typed 10
    _server_reads(monkeypatch, kwh_used=40)
    photo = _bill_photo(client, h, (9, 99, 9))
    assert _save_bill(client, h, "2026-12", 10, image_sha256=photo).json()["record"]["reward_xp_awarded"] == 0


def test_bill_periods_and_meter_numbers(client, monkeypatch):
    h, _ = _create_user(client, "BillRules")
    for period in ("2026-99", "2026-00", "2099-01"):
        assert _save_bill(client, h, period, 100).status_code == 422
    assert _save_bill(client, h, "2026-10", 999, previous_reading=100, current_reading=200).status_code == 400
    assert _save_bill(client, h, "2026-05", 300).status_code == 200
    _server_reads(monkeypatch, kwh_used=100)
    photo = _bill_photo(client, h, (50, 60, 70))
    gap = _save_bill(client, h, "2026-09", 100, image_sha256=photo).json()["record"]
    assert gap["evidence_level"] == "BILL_RECORDED" and gap["reward_xp_awarded"] == 0
    # Filling in August makes September compare with August, without changing XP
    xp = client.get("/api/profile", headers=h).json()["level"]["total_xp"]
    assert _save_bill(client, h, "2026-08", 200).status_code == 200
    dash = client.get("/api/impact/dashboard", headers=h).json()
    september = dash["energy_records"][-1]
    assert september["period_label"] == "2026-09" and september["reduction_percent"] == 50
    assert dash["segregated_impacts"]["METER_BILL"]["kwh_saved"] == 200  # 300->200, 200->100
    assert client.get("/api/profile", headers=h).json()["level"]["total_xp"] == xp


def test_ecodex_xp_needs_a_scan(client):
    h, _ = _create_user(client, "NoScan")
    for n, extra in enumerate(({}, {"image_sha256": "a" * 64})):
        out = client.post("/api/scanner/confirm", headers=h, json={
            "idempotency_key": f"no-scan-{n}", "appliance_type": ("พัดลม", "โทรทัศน์")[n], **extra}).json()
        assert out["is_new_discovery"] and out["xp_awarded"] == 0


def test_broken_images_and_impossible_numbers(client):
    h, _ = _create_user(client, "Limits")
    buf = io.BytesIO()
    Image.effect_noise((300, 300), 80).convert("RGB").save(buf, "JPEG")
    cut = client.post("/api/scanner/analyze", headers=h, files={"file": ("cut.jpg", buf.getvalue()[:4000], "image/jpeg")})
    assert cut.status_code == 400
    base = dict(mode="usage", watt=50, hours=8)
    for bad in (dict(watt=1e300), dict(hours=30), dict(quantity=1e9)):
        assert client.post("/api/impact/calculate", json={**base, **bad}).status_code == 422
    inf = client.post("/api/impact/calculate", content='{"mode":"usage","watt":Infinity,"hours":1}',
                      headers={"Content-Type": "application/json"})
    assert inf.status_code == 422
    assert client.post("/api/agent/chat", headers=h, json={"message": "   "}).status_code == 422


def test_chat_usage_greeting_and_newest_history(client):
    h, _ = _create_user(client, "Chat")
    def ask(m):
        return client.post("/api/agent/chat", headers=h, json={"message": m}).json()["reply"]
    assert "ใช้ไฟฟ้า" in ask("หลอด LED 9W เปิด 5 ชั่วโมงกินไฟเท่าไหร่")
    assert "ประหยัดได้" in ask("ปิดพัดลม 50W เร็วขึ้น 2 ชั่วโมง ลดกี่บาท")
    assert "คูเอส" in ask("สวัสดีครับ")
    for i in range(26):
        ask(f"พัดลม {i + 1} W เปิด 1 ชั่วโมงกี่บาท")
    msgs = client.get("/api/agent/chat", headers=h).json()["messages"]
    assert len(msgs) == 50 and "พัดลม 26 W" in msgs[-2]["content"]
    assert msgs[0]["id"] < msgs[-1]["id"]


def test_wrong_quiz_answer_stays_hidden(client):
    h, _ = _create_user(client, "Quiz")
    m = next(x for x in client.get("/api/missions/today", headers=h).json()["missions"] if x["mission_type"] == "KNOWLEDGE")
    with SessionLocal() as db:
        q = db.get(QuizQuestion, m["quiz"]["id"])
        right, why = q.correct_index, q.explanation_th
    url = f"/api/missions/{m['daily_mission_id']}/quiz"
    wrong = client.post(url, headers=h, json={"selected_index": (right + 1) % 4, "idempotency_key": "quiz-wrong"})
    assert wrong.json()["correct_index"] is None and why not in wrong.text
    ok = client.post(url, headers=h, json={"selected_index": right, "idempotency_key": "quiz-right"}).json()
    assert ok["correct_index"] == right and ok["explanation_th"] == why


def test_room_streak_and_profile_devices(client):
    h, _ = _create_user(client, "RoomStreak", appliances=["พัดลม", "หลอดไฟ"])
    def post(version, action, **kw):
        return client.post("/api/room", headers=h, json=dict(version=version, action=action, **kw)).json()
    assert client.get("/api/room", headers=h).json()["todo"] == ["หลอด LED", "พัดลม"]
    fan = dict(id="f", kind="พัดลม", name="พัดลม", source="manual", mode="hours", power=50, qty=1, use=8, rate=5)
    assert post(0, "save", device=fan)["todo"] == ["หลอด LED"]
    post(1, "start", target=10)
    post(2, "check")
    assert client.get("/api/profile", headers=h).json()["streak"]["current_streak"] == 1


def test_parallel_requests(client):
    from concurrent.futures import ThreadPoolExecutor
    h, _ = _create_user(client, "Race", appliances=["พัดลม", "หลอดไฟ"])
    fan = dict(id="f", kind="พัดลม", name="พัดลม", source="manual", mode="hours", power=50, qty=1, use=8, rate=5)
    def many(fn):
        with ThreadPoolExecutor(8) as pool:
            return [r for r in pool.map(fn, range(8))]
    saves = many(lambda i: client.post("/api/room", headers=h, json=dict(version=0, action="save", device=fan)))
    assert sorted(r.status_code for r in saves) == [200] + [409] * 7
    m = next(x for x in client.get("/api/missions/today", headers=h).json()["missions"] if x["mission_type"] == "ACTION")
    done = many(lambda i: client.post(f"/api/missions/{m['daily_mission_id']}/complete", headers=h,
                                      json={"idempotency_key": f"race-key-{i}"}))
    assert {r.status_code for r in done} <= {200, 503}
    assert sum(r.status_code == 200 and not r.json()["already_submitted"] for r in done) == 1
    hist = client.get("/api/xp/history", headers=h).json()
    assert hist["total_xp"] == sum(t["amount"] for t in hist["transactions"])


def test_health_endpoint(client):
    res = client.get("/api/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["database"] in ("sqlite", "postgres")


def test_room_stability_preview_lowercase_join_and_corrupt_json(client):
    from backend.models import User
    from backend.room import RoomState

    h1, u1 = _create_user(client, "RoomStable1")
    h2, _ = _create_user(client, "RoomStable2")

    # Preview on empty room must return 422 and must NOT create a RoomState row
    bad_preview = client.post("/api/room", headers=h1, json={"version": 0, "action": "preview", "target": 100})
    assert bad_preview.status_code == 422
    with SessionLocal() as db:
        user_row = db.query(User).filter(User.user_uuid == u1["user_uuid"]).first()
        assert user_row is not None
        assert db.get(RoomState, user_row.id) is None

    # Team code join should normalize whitespace and lowercase
    created = client.post("/api/room", headers=h1, json={"version": 0, "action": "createTeam"})
    assert created.status_code == 200
    code = created.json()["code"]
    joined = client.post(
        "/api/room",
        headers=h2,
        json={"version": 0, "action": "join", "code": f"  {code.lower()}  "},
    )
    assert joined.status_code == 200
    assert joined.json()["code"] == code

    # Corrupted RoomState JSON must gracefully degrade instead of 500
    with SessionLocal() as db:
        user_row = db.query(User).filter(User.user_uuid == u1["user_uuid"]).first()
        state = db.get(RoomState, user_row.id)
        assert state is not None
        state.data = "{corrupted-json"
        state.plan = "{bad-plan"
        db.commit()

    room_res = client.get("/api/room", headers=h1)
    assert room_res.status_code == 200
    assert room_res.json()["items"] == []
    assert room_res.json()["plan"] is None
    missions_res = client.get("/api/missions/today", headers=h1)
    assert missions_res.status_code == 200


def test_ai_multipart_thought_retry_and_local_analysis_provider_none(client, monkeypatch):
    import asyncio
    import json as _json
    import httpx
    import backend.ai_service as ai
    from backend import local_analysis

    # Thought parts and empty/blocked responses must be parsed safely
    thought_body = {
        "candidates": [
            {
                "content": {
                    "parts": [
                        {"text": "internal reasoning", "thought": True},
                        {"text": '{"appliance_type":"พัดลม","watt":50,"confidence":0.9}'},
                    ]
                }
            }
        ]
    }
    assert "internal reasoning" not in ai._extract_gemini_text(thought_body)
    assert '"พัดลม"' in ai._extract_gemini_text(thought_body)
    assert ai._extract_gemini_text({"promptFeedback": {"blockReason": "SAFETY"}}) == ""

    # Transient 503 retries once and succeeds
    attempts = []

    async def flaky_post(self, *args, **kwargs):
        attempts.append(1)
        if len(attempts) == 1:
            return httpx.Response(503, request=httpx.Request("POST", "https://example.org"))
        return httpx.Response(200, request=httpx.Request("POST", "https://example.org"), json=thought_body)

    async def no_sleep(_secs):
        return None

    monkeypatch.setattr(ai, "active_ai_provider", lambda *args: "gemini")
    monkeypatch.setattr(httpx.AsyncClient, "post", flaky_post)
    monkeypatch.setattr(ai.asyncio, "sleep", no_sleep)
    vision = asyncio.run(ai.analyze_appliance_vision(b"fake-bytes", "image/jpeg", "device"))
    assert len(attempts) == 2
    assert vision["appliance_type"] == "พัดลม"
    assert vision["watt"] == 50.0

    # local_analysis.identify must guard provider=None without TypeError
    async def remote_none_provider(_image_bytes, mime_type="image/jpeg", mode="label"):
        return {
            "appliance_type": "พัดลม",
            "brand": "",
            "model": "",
            "watt": None,
            "annual": None,
            "has_label5": None,
            "label5_stars": None,
            "confidence": 0.8,
            "visible_evidence": [],
            "needs_confirmation": False,
            "provider": None,
        }

    with SessionLocal() as db:
        out = asyncio.run(
            local_analysis.identify(
                db,
                b"fake",
                "image/jpeg",
                "label",
                _json.dumps({"watt": 50}),
                remote_none_provider,
            )
        )
    assert out["watt"] == 50.0
    assert out["provider"] == "OCR + unknown"


def test_concurrent_scanner_confirm_no_500(client):
    from concurrent.futures import ThreadPoolExecutor

    h, _ = _create_user(client, "ScanRace")
    buf = io.BytesIO()
    Image.new("RGB", (64, 64), (12, 88, 144)).save(buf, "JPEG")
    scan = client.post("/api/scanner/analyze", headers=h, files={"file": ("fan.jpg", buf.getvalue(), "image/jpeg")})
    assert scan.status_code == 200
    sha = scan.json()["anti_cheat"]["image_sha256"]

    def confirm(i: int):
        return client.post(
            "/api/scanner/confirm",
            headers=h,
            json={
                "idempotency_key": f"scan-race-{i}",
                "appliance_type": "พัดลม",
                "image_sha256": sha,
            },
        )

    with ThreadPoolExecutor(6) as pool:
        results = list(pool.map(confirm, range(6)))

    assert {r.status_code for r in results} <= {200, 503}
    assert sum(r.status_code == 200 and r.json()["is_new_discovery"] for r in results) <= 1
    hist = client.get("/api/xp/history", headers=h).json()
    assert hist["total_xp"] == sum(t["amount"] for t in hist["transactions"])


def test_meter_continuity_tolerance(client, monkeypatch):
    h, _ = _create_user(client, "MeterTol")
    first = client.post(
        "/api/energy/records",
        headers=h,
        json={
            "period_label": "2026-08",
            "input_method": "meter_photo",
            "previous_reading": 100.0,
            "current_reading": 400.0,
            "kwh_used": 300.0,
            "days_in_period": 30,
            "confirmed_by_user": True,
        },
    )
    assert first.status_code == 200

    _server_reads(monkeypatch, current_reading=600.2)
    photo_sha = _bill_photo(client, h, (25, 75, 125))
    second = client.post(
        "/api/energy/records",
        headers=h,
        json={
            "period_label": "2026-09",
            "input_method": "meter_photo",
            "previous_reading": 400.2,
            "current_reading": 600.2,
            "kwh_used": 200.0,
            "days_in_period": 30,
            "confirmed_by_user": True,
            "image_sha256": photo_sha,
        },
    )
    assert second.status_code == 200
    rec = second.json()["record"]
    assert rec["evidence_level"] == "PHOTO_SUPPORTED"
    assert rec["reward_xp_awarded"] > 0


def test_knowledge_search_cache_consistency(client):
    from backend.agent_tools import search_egat_knowledge

    with SessionLocal() as db:
        first = search_egat_knowledge(db, "ฉลากเบอร์ 5", limit=4)
        second = search_egat_knowledge(db, "ฉลากเบอร์ 5", limit=4)
        assert first == second
        assert first["count"] > 0
        custom1 = search_egat_knowledge(db, "ฉลากเบอร์ 5 โรงไฟฟ้า", limit=4)
        custom2 = search_egat_knowledge(db, "ฉลากเบอร์ 5 โรงไฟฟ้า", limit=4)
        assert custom1 == custom2


def test_home_recommends_missions_for_owned_appliances(client):
    headers, _ = _create_user(client, "OwnFan", ["พัดลม"])
    rec = client.get("/api/home", headers=headers).json()["recommendation"]
    actions = [
        m
        for m in client.get("/api/missions/today", headers=headers).json()["missions"]
        if m["mission_type"] == "ACTION"
    ]
    assert rec["target_appliance"] in (None, "พัดลม")
    if any(m["target_appliance"] == "พัดลม" for m in actions):
        assert rec["target_appliance"] == "พัดลม"


def test_rate_limits_and_estimated_eco_score_guidance(client, monkeypatch):
    import backend.anti_cheat as ac
    import backend.main as main_mod
    from backend.local_analysis import score
    from backend.room import Device

    # Estimated EGAT source (both new and legacy) keeps total=None with clear Thai guidance
    h, _ = _create_user(client, "EcoExplain")
    refs = client.get("/api/room/catalog").json()["refs"]
    ctx = {"change": None, "days": None, "hours": {"พัดลม": 8.0}}
    for src in ("ค่าประมาณ กฟผ. · 16 นิ้ว", "ประมาณจาก CSV 3 · 16 นิ้ว"):
        est_dev = Device(
            id="e1", kind="พัดลม", name="พัดลม", source=src, peer="16 นิ้ว",
            mode="hours", power=50, qty=1, use=8, rate=5, warm=0, warmHours=0,
        )
        res = score(est_dev, ctx, refs)
        assert res["total"] is None
        assert "CSV" not in res["entries"][0]["note"]
        assert "กำลังไฟจริง" in res["entries"][0]["note"]

    # Chat rate limit returns 429 once limit is exceeded
    monkeypatch.setattr(ac, "CHAT_RATE_LIMIT_PER_MIN", 2)
    assert client.post("/api/agent/chat", headers=h, json={"message": "สวัสดีครับ"}).status_code == 200
    assert client.post("/api/agent/chat", headers=h, json={"message": "สวัสดีครับ"}).status_code == 200
    assert client.post("/api/agent/chat", headers=h, json={"message": "สวัสดีครับ"}).status_code == 429

    # Session IP rate limit returns 429 for repeated creations from the same forwarded IP
    monkeypatch.setattr(main_mod, "SESSION_RATE_LIMIT_PER_MIN", 2)
    ip_hdr = {"X-Forwarded-For": "203.0.113.77"}
    assert client.post("/api/auth/session", headers=ip_hdr, json={}).status_code == 200
    assert client.post("/api/auth/session", headers=ip_hdr, json={}).status_code == 200
    assert client.post("/api/auth/session", headers=ip_hdr, json={}).status_code == 429
