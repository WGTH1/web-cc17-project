"""Daily Quest, Swap, Streak, Bonus, Achievement & Mission Submission Service."""
from __future__ import annotations

import json
import random
from datetime import datetime, timedelta, timezone
from typing import Optional

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.anti_cheat import award_xp, remaining_discovery_xp
from backend.calculator import calculate_reduction_by_hours, get_energy_constants
from backend.config import (
    DAILY_GOAL_BONUS_XP,
    DAILY_GOAL_TARGET,
    DAILY_MISSION_POOL_SIZE,
    MAX_DAILY_DISCOVERY_XP,
    MAX_DAILY_SWAPS,
    now_bangkok,
    today_bangkok_str,
)
from backend.models import (
    Achievement,
    DailyGoal,
    DailyMission,
    EnergyRecord,
    ImpactRecord,
    Mission,
    MissionSubmission,
    ProductCollection,
    QuizAttempt,
    QuizQuestion,
    User,
    UserAchievement,
    UserAppliance, RoomState,
    UserStreak,
)


def _user_appliance_names(db: Session, user_id: int) -> set[str]:
    rows = db.query(UserAppliance.appliance_th).filter(UserAppliance.user_id == user_id).all()
    names = {r[0] for r in rows}
    state = db.get(RoomState, user_id)
    if state:
        from backend.room import inventory
        names.update(item.kind for item in inventory(state))
    return names


def _mission_matches_user(m: Mission, user_appliances: set[str]) -> bool:
    """Strictly hide appliance-specific missions if the user does not own that appliance.

    If user hasn't picked ANY appliances yet (skipped onboarding), allow general
    non-AC missions or all non-restricted missions; if user explicitly selected appliances
    without 'เครื่องปรับอากาศ', AC missions MUST NOT be recommended.
    """
    if not m.target_appliance:
        return True
    if not user_appliances:
        # User skipped appliance selection: allow general household staples, avoid assuming AC ownership
        return m.target_appliance != "เครื่องปรับอากาศ"
    if m.target_appliance in user_appliances:
        return True
    # Soft match for synonyms (e.g. 'ตู้เย็น' vs 'ตู้เย็น (2 ประตู)', 'หลอด LED' vs 'หลอดไฟ')
    for ua in user_appliances:
        if m.target_appliance in ua or ua in m.target_appliance:
            return True
        if ("หลอด" in m.target_appliance and "หลอด" in ua) or ("ตู้เย็น" in m.target_appliance and "ตู้เย็น" in ua):
            return True
    return False


def get_or_create_daily_goal(db: Session, user_id: int, goal_date: Optional[str] = None) -> DailyGoal:
    gdate = goal_date or today_bangkok_str()
    goal = (
        db.query(DailyGoal)
        .filter(DailyGoal.user_id == user_id, DailyGoal.goal_date == gdate)
        .first()
    )
    if goal:
        return goal
    goal = DailyGoal(
        user_id=user_id,
        goal_date=gdate,
        target_count=DAILY_GOAL_TARGET,
        completed_count=0,
        action_completed_count=0,
        discovery_xp_earned=0,
        swap_count=0,
        bonus_claimed=False,
    )
    try:
        db.add(goal)
        db.commit()
        db.refresh(goal)
        return goal
    except IntegrityError:
        db.rollback()
        return (
            db.query(DailyGoal)
            .filter(DailyGoal.user_id == user_id, DailyGoal.goal_date == gdate)
            .first()
        )


def get_or_create_streak(db: Session, user_id: int) -> UserStreak:
    st = db.query(UserStreak).filter(UserStreak.user_id == user_id).first()
    if st:
        return st
    st = UserStreak(user_id=user_id, current_streak=0, longest_streak=0, last_active_date=None)
    try:
        db.add(st)
        db.commit()
        db.refresh(st)
        return st
    except IntegrityError:
        db.rollback()
        return db.query(UserStreak).filter(UserStreak.user_id == user_id).first()


def update_streak_on_activity(db: Session, user_id: int, activity_date: Optional[str] = None) -> UserStreak:
    """Increment streak on consecutive days; never deduct XP when days are missed."""
    today_s = activity_date or today_bangkok_str()
    st = get_or_create_streak(db, user_id)
    if st.last_active_date == today_s:
        return st
    today_d = datetime.strptime(today_s, "%Y-%m-%d").date()
    if st.last_active_date:
        last_d = datetime.strptime(st.last_active_date, "%Y-%m-%d").date()
        delta = (today_d - last_d).days
        if delta == 1:
            st.current_streak += 1
        elif delta > 1:
            st.current_streak = 1
    else:
        st.current_streak = 1
    st.longest_streak = max(st.longest_streak, st.current_streak)
    st.last_active_date = today_s
    db.flush()
    return st


def _pick_daily_pool(eligible: list[Mission], seed_key: str) -> list[Mission]:
    """Select 6 balanced quests: 2 Discovery + 2 Knowledge + 2 Action (or fallback from pool)."""
    rng = random.Random(seed_key)
    by_type = {"DISCOVERY": [], "KNOWLEDGE": [], "ACTION": []}
    for m in eligible:
        by_type.setdefault(m.mission_type, []).append(m)
    for lst in by_type.values():
        rng.shuffle(lst)

    chosen: list[Mission] = []
    chosen_ids: set[int] = set()

    for mtype, quota in (("DISCOVERY", 2), ("KNOWLEDGE", 2), ("ACTION", 2)):
        for m in by_type.get(mtype, [])[:quota]:
            if m.id not in chosen_ids:
                chosen.append(m)
                chosen_ids.add(m.id)

    # Fill up to 6 if any category had fewer than quota
    remaining = [m for m in eligible if m.id not in chosen_ids]
    rng.shuffle(remaining)
    for m in remaining:
        if len(chosen) >= DAILY_MISSION_POOL_SIZE:
            break
        chosen.append(m)
        chosen_ids.add(m.id)
    return chosen


def ensure_daily_missions(db: Session, user_id: int, mission_date: Optional[str] = None) -> list[DailyMission]:
    """Generate or fetch the user's 6 daily missions for Asia/Bangkok date."""
    mdate = mission_date or today_bangkok_str()
    get_or_create_daily_goal(db, user_id, mdate)

    existing = (
        db.query(DailyMission)
        .filter(
            DailyMission.user_id == user_id,
            DailyMission.mission_date == mdate,
            DailyMission.status != "SWAPPED_OUT",
        )
        .order_by(DailyMission.slot_index)
        .all()
    )
    if len(existing) >= DAILY_MISSION_POOL_SIZE:
        return existing

    user_apps = _user_appliance_names(db, user_id)
    all_missions = db.query(Mission).filter(Mission.is_active.is_(True)).all()
    eligible = [m for m in all_missions if _mission_matches_user(m, user_apps)]
    if len(eligible) < DAILY_MISSION_POOL_SIZE:
        # Ensure we still fill with non-AC general fallback only if eligible < 6
        for m in all_missions:
            if m not in eligible and m.target_appliance != "เครื่องปรับอากาศ":
                eligible.append(m)

    if not existing:
        pool = _pick_daily_pool(eligible, seed_key=f"{user_id}:{mdate}")
        try:
            for idx, m in enumerate(pool):
                db.add(
                    DailyMission(
                        user_id=user_id,
                        mission_date=mdate,
                        mission_id=m.id,
                        slot_index=idx,
                        status="AVAILABLE",
                    )
                )
            db.commit()
        except IntegrityError:
            db.rollback()
    else:
        # Top up partial pools (e.g., if a mission was deactivated or partially created)
        all_rows = (
            db.query(DailyMission)
            .filter(DailyMission.user_id == user_id, DailyMission.mission_date == mdate)
            .all()
        )
        used_ids = {r.mission_id for r in all_rows}
        used_slots = {r.slot_index for r in existing}
        free_slots = [s for s in range(DAILY_MISSION_POOL_SIZE) if s not in used_slots]
        missing = DAILY_MISSION_POOL_SIZE - len(existing)
        fill_candidates = [m for m in eligible if m.id not in used_ids]
        if missing > 0 and fill_candidates:
            rng = random.Random(f"{user_id}:{mdate}:fill:{len(existing)}")
            rng.shuffle(fill_candidates)
            try:
                for i, m in enumerate(fill_candidates[:missing]):
                    slot = free_slots[i] if i < len(free_slots) else (max(used_slots, default=-1) + 1 + i)
                    db.add(
                        DailyMission(
                            user_id=user_id,
                            mission_date=mdate,
                            mission_id=m.id,
                            slot_index=slot,
                            status="AVAILABLE",
                        )
                    )
                db.commit()
            except IntegrityError:
                db.rollback()

    return (
        db.query(DailyMission)
        .filter(
            DailyMission.user_id == user_id,
            DailyMission.mission_date == mdate,
            DailyMission.status != "SWAPPED_OUT",
        )
        .order_by(DailyMission.slot_index)
        .all()
    )


def regenerate_uncompleted_missions_for_profile_change(db: Session, user_id: int) -> None:
    """When user updates appliances (e.g., removes air conditioner), replace incompatible AVAILABLE quests."""
    mdate = today_bangkok_str()
    user_apps = _user_appliance_names(db, user_id)
    active = (
        db.query(DailyMission)
        .filter(
            DailyMission.user_id == user_id,
            DailyMission.mission_date == mdate,
            DailyMission.status == "AVAILABLE",
        )
        .all()
    )
    if not active:
        return
    all_today = (
        db.query(DailyMission)
        .filter(DailyMission.user_id == user_id, DailyMission.mission_date == mdate)
        .all()
    )
    used_ids = {dm.mission_id for dm in all_today}
    swapped_out_rows = [dm for dm in all_today if dm.status == "SWAPPED_OUT"]
    all_missions = db.query(Mission).filter(Mission.is_active.is_(True)).all()
    changed = False

    def _rank_candidates(cands: list[Mission]) -> list[Mission]:
        # Prefer missions tailored to an appliance the user owns over generic fallbacks
        return sorted(cands, key=lambda c: (0 if c.target_appliance else 1, c.id))

    for dm in active:
        m = dm.mission
        if not _mission_matches_user(m, user_apps):
            same_type_cands = _rank_candidates(
                [
                    cand
                    for cand in all_missions
                    if cand.id not in used_ids
                    and cand.mission_type == m.mission_type
                    and _mission_matches_user(cand, user_apps)
                ]
            )
            any_type_cands = _rank_candidates(
                [
                    cand
                    for cand in all_missions
                    if cand.id not in used_ids and _mission_matches_user(cand, user_apps)
                ]
            )
            candidates = same_type_cands or any_type_cands
            has_quiz_attempts = (
                db.query(QuizAttempt.id)
                .filter(QuizAttempt.daily_mission_id == dm.id)
                .first()
                is not None
            )
            if candidates:
                chosen = candidates[0]
                if has_quiz_attempts:
                    # Preserve QuizAttempt audit integrity by retiring old row and creating a fresh row
                    slot = dm.slot_index
                    dm.status = "SWAPPED_OUT"
                    db.add(
                        DailyMission(
                            user_id=user_id,
                            mission_date=mdate,
                            mission_id=chosen.id,
                            slot_index=slot,
                            status="AVAILABLE",
                        )
                    )
                else:
                    dm.mission_id = chosen.id
                used_ids.add(chosen.id)
                changed = True
            else:
                # Fallback: reactivate a compatible SWAPPED_OUT mission so incompatible quests (e.g. AC) never remain active
                compat_swapped = [
                    sw for sw in swapped_out_rows if sw.status == "SWAPPED_OUT" and _mission_matches_user(sw.mission, user_apps)
                ]
                same_type_swapped = [sw for sw in compat_swapped if sw.mission.mission_type == m.mission_type]
                pick_sw = (same_type_swapped or compat_swapped)[0] if compat_swapped else None
                if pick_sw:
                    slot = dm.slot_index
                    dm.status = "SWAPPED_OUT"
                    pick_sw.status = "AVAILABLE"
                    pick_sw.slot_index = slot
                    changed = True

    if changed:
        try:
            db.commit()
        except IntegrityError:
            db.rollback()


def serialize_daily_mission(db: Session, dm: DailyMission, goal: DailyGoal) -> dict:
    m = dm.mission
    quiz = None
    if m.quiz_question_id:
        q = db.query(QuizQuestion).filter(QuizQuestion.id == m.quiz_question_id).first()
        if q:
            quiz = {
                "id": q.id,
                "topic": q.topic,
                "question_th": q.question_th,
                "options": json.loads(q.options_json),
                # NOTE: Never leak correct_index to client before answer submission!
                "source_title": q.source_title,
                "source_url": q.source_url,
                "source_file": q.source_file,
            }

    disc_cap_reached = m.mission_type == "DISCOVERY" and remaining_discovery_xp(goal) <= 0
    return {
        "daily_mission_id": dm.id,
        "mission_id": m.id,
        "code": m.code,
        "slot_index": dm.slot_index,
        "status": dm.status,
        "completed_at": dm.completed_at.isoformat() if dm.completed_at else None,
        "title": m.title,
        "description": m.description,
        "mission_type": m.mission_type,
        "how_to": m.how_to,
        "verification_method": m.verification_method,
        "xp_reward": m.xp_reward,
        "effective_xp_reward": 0 if (disc_cap_reached and dm.status == "AVAILABLE") else m.xp_reward,
        "discovery_cap_reached": disc_cap_reached,
        "target_appliance": m.target_appliance,
        "source_title": m.source_title,
        "source_url": m.source_url,
        "source_file": m.source_file,
        "impact": (
            {
                "est_watt": m.est_watt,
                "est_hours_saved": m.est_hours_saved,
                "est_quantity": m.est_quantity,
                "est_kwh_saved": m.est_kwh_saved,
                "est_baht_saved": m.est_baht_saved,
                "est_co2_saved": m.est_co2_saved,
                "impact_note": m.impact_note,
                "impact_group": "ESTIMATED",
            }
            if m.est_kwh_saved is not None
            else None
        ),
        "quiz": quiz,
    }


def swap_daily_mission(db: Session, user: User, daily_mission_id: int) -> dict:
    """Allow max 2 free swaps/day; never swap completed; replacement must be non-duplicate and match appliances."""
    mdate = today_bangkok_str()
    goal = get_or_create_daily_goal(db, user.id, mdate)
    if goal.swap_count >= MAX_DAILY_SWAPS:
        raise ValueError(f"คุณใช้สิทธิ์เปลี่ยนภารกิจฟรีครบ {MAX_DAILY_SWAPS} ครั้งสำหรับวันนี้แล้ว")

    dm = (
        db.query(DailyMission)
        .filter(
            DailyMission.id == daily_mission_id,
            DailyMission.user_id == user.id,
            DailyMission.mission_date == mdate,
        )
        .first()
    )
    if not dm:
        raise LookupError("ไม่พบภารกิจที่ต้องการเปลี่ยน")
    if dm.status == "COMPLETED":
        raise ValueError("ไม่สามารถเปลี่ยนภารกิจที่ทำสำเร็จแล้วได้")
    if dm.status == "SWAPPED_OUT":
        raise ValueError("ภารกิจนี้ถูกเปลี่ยนไปแล้ว")

    # Exclude all mission_ids ever shown today (active + swapped_out)
    seen_ids = {
        r[0]
        for r in db.query(DailyMission.mission_id)
        .filter(DailyMission.user_id == user.id, DailyMission.mission_date == mdate)
        .all()
    }
    user_apps = _user_appliance_names(db, user.id)
    all_missions = db.query(Mission).filter(Mission.is_active.is_(True)).all()

    same_type = [
        cand
        for cand in all_missions
        if cand.id not in seen_ids
        and cand.mission_type == dm.mission.mission_type
        and _mission_matches_user(cand, user_apps)
    ]
    any_type = [
        cand for cand in all_missions if cand.id not in seen_ids and _mission_matches_user(cand, user_apps)
    ]
    candidates = same_type or any_type
    if not candidates:
        raise ValueError("ไม่มีภารกิจอื่นที่ไม่ซ้ำให้เปลี่ยนแล้วในวันนี้")

    new_mission = random.choice(candidates)
    slot = dm.slot_index
    goal_id = goal.id
    dm_id = dm.id
    new_dm = DailyMission(
        user_id=user.id,
        mission_date=mdate,
        mission_id=new_mission.id,
        slot_index=slot,
        status="AVAILABLE",
    )
    try:
        updated_goal_rows = (
            db.query(DailyGoal)
            .filter(DailyGoal.id == goal_id, DailyGoal.swap_count < MAX_DAILY_SWAPS)
            .update({DailyGoal.swap_count: DailyGoal.swap_count + 1}, synchronize_session=False)
        )
        if updated_goal_rows == 0:
            db.rollback()
            raise ValueError(f"คุณใช้สิทธิ์เปลี่ยนภารกิจฟรีครบ {MAX_DAILY_SWAPS} ครั้งสำหรับวันนี้แล้ว")

        updated_dm_rows = (
            db.query(DailyMission)
            .filter(DailyMission.id == dm_id, DailyMission.status == "AVAILABLE")
            .update({DailyMission.status: "SWAPPED_OUT"}, synchronize_session=False)
        )
        if updated_dm_rows == 0:
            db.rollback()
            raise ValueError("ภารกิจนี้ถูกเปลี่ยนหรือทำสำเร็จไปแล้ว")

        db.add(new_dm)
        db.commit()
    except IntegrityError:
        db.rollback()
        raise ValueError("ไม่สามารถเปลี่ยนภารกิจได้ในขณะนี้ กรุณารีเฟรชและลองใหม่อีกครั้ง")

    db.refresh(new_dm)
    db.refresh(goal)
    return {
        "swapped_mission": serialize_daily_mission(db, new_dm, goal),
        "swaps_used": goal.swap_count,
        "swaps_remaining": max(0, MAX_DAILY_SWAPS - goal.swap_count),
    }


def _maybe_claim_daily_bonus(db: Session, user: User, goal: DailyGoal) -> int:
    """Award +30 XP once per day if completed_count >= 3 AND action_completed_count >= 1."""
    if goal.bonus_claimed:
        return 0
    if goal.completed_count >= DAILY_GOAL_TARGET and goal.action_completed_count >= 1:
        awarded, amt = award_xp(
            db=db,
            user=user,
            amount=DAILY_GOAL_BONUS_XP,
            source_type="daily_bonus",
            source_id=goal.goal_date,
            description=f"โบนัสภารกิจประจำวันครบ {DAILY_GOAL_TARGET}/{DAILY_GOAL_TARGET} (มีภารกิจลงมือทำอย่างน้อย 1)",
            idempotency_key=f"daily_bonus:{user.id}:{goal.goal_date}",
            evidence_level=None,
        )
        if awarded:
            goal.bonus_claimed = True
            goal.bonus_claimed_at = datetime.now(timezone.utc)
            return amt
    return 0


def check_and_unlock_achievements(db: Session, user: User) -> list[dict]:
    """Evaluate achievement milestones and grant bonus XP idempotently."""
    unlocked_ids = {
        ua.achievement_id for ua in db.query(UserAchievement).filter(UserAchievement.user_id == user.id).all()
    }
    missions_done = (
        db.query(MissionSubmission)
        .filter(MissionSubmission.user_id == user.id, MissionSubmission.status == "ACCEPTED")
        .count()
    )
    bonuses = db.query(DailyGoal).filter(DailyGoal.user_id == user.id, DailyGoal.bonus_claimed.is_(True)).count()
    ecodex_cnt = db.query(ProductCollection).filter(ProductCollection.user_id == user.id).count()
    streak = get_or_create_streak(db, user.id)
    actions_done = (
        db.query(DailyMission)
        .join(Mission, Mission.id == DailyMission.mission_id)
        .filter(
            DailyMission.user_id == user.id,
            DailyMission.status == "COMPLETED",
            Mission.mission_type == "ACTION",
        )
        .count()
    )
    energy_cnt = db.query(EnergyRecord).filter(EnergyRecord.user_id == user.id).count()

    metrics = {
        "missions_completed": missions_done,
        "daily_bonuses": bonuses,
        "ecodex_count": ecodex_cnt,
        "streak_days": streak.longest_streak,
        "actions_completed": actions_done,
        "energy_records": energy_cnt,
    }
    newly_unlocked = []
    for ach in db.query(Achievement).all():
        if ach.id in unlocked_ids:
            continue
        if metrics.get(ach.criteria_type, 0) >= ach.criteria_value:
            try:
                with db.begin_nested():
                    db.add(UserAchievement(user_id=user.id, achievement_id=ach.id))
                    db.flush()
            except IntegrityError:
                continue
            xp_got = 0
            if ach.xp_bonus > 0:
                ok, xp_got = award_xp(
                    db=db,
                    user=user,
                    amount=ach.xp_bonus,
                    source_type="achievement",
                    source_id=ach.code,
                    description=f"ปลดล็อกรางวัลความสำเร็จ: {ach.title}",
                    idempotency_key=f"ach:{user.id}:{ach.code}",
                )
                if not ok:
                    xp_got = 0
            newly_unlocked.append(
                {"code": ach.code, "title": ach.title, "description": ach.description, "xp_bonus": xp_got}
            )
    return newly_unlocked


def complete_daily_mission(
    db: Session,
    user: User,
    daily_mission_id: int,
    idempotency_key: str,
    evidence_level: str,
    note: Optional[str] = None,
    hours_reduced: Optional[float] = None,
    image_sha256: Optional[str] = None,
    image_phash: Optional[str] = None,
    allow_discovery_zero_xp: bool = False,
    block_discovery_xp: bool = False,
) -> dict:
    """Complete a mission transactionally with strict anti-cheat & XP ledger."""
    # Check replay idempotency
    prev_sub = db.query(MissionSubmission).filter(MissionSubmission.idempotency_key == idempotency_key).first()
    if prev_sub:
        goal = get_or_create_daily_goal(db, user.id, prev_sub.mission_date)
        return {
            "already_submitted": True,
            "xp_awarded": 0,
            "bonus_xp_awarded": 0,
            "daily_goal": _goal_dict(goal),
            "message": "ภารกิจนี้ถูกส่งไปแล้ว ไม่สามารถรับ XP ซ้ำได้",
        }

    dm = (
        db.query(DailyMission)
        .filter(DailyMission.id == daily_mission_id, DailyMission.user_id == user.id)
        .first()
    )
    if not dm:
        raise LookupError("ไม่พบภารกิจประจำวันนี้")
    if dm.status == "COMPLETED":
        goal = get_or_create_daily_goal(db, user.id, dm.mission_date)
        return {
            "already_submitted": True,
            "xp_awarded": 0,
            "bonus_xp_awarded": 0,
            "daily_goal": _goal_dict(goal),
            "message": "คุณทำภารกิจนี้สำเร็จไปแล้ว",
        }
    if dm.status == "SWAPPED_OUT":
        raise ValueError("ภารกิจนี้ถูกเปลี่ยนออกไปแล้ว กรุณาเลือกภารกิจใหม่")

    mission = dm.mission
    goal = get_or_create_daily_goal(db, user.id, dm.mission_date)

    # Calculate XP server-side (never trusted from frontend or AI)
    if mission.mission_type == "DISCOVERY":
        rem = remaining_discovery_xp(goal)
        xp_to_award = 0 if block_discovery_xp else min(mission.xp_reward, rem)
        if xp_to_award == 0 and not allow_discovery_zero_xp:
            xp_to_award = 0
    else:
        xp_to_award = mission.xp_reward

    # Only one request can move the mission out of AVAILABLE; the others stop here.
    claimed = (
        db.query(DailyMission)
        .filter(DailyMission.id == dm.id, DailyMission.status == "AVAILABLE")
        .update(
            {DailyMission.status: "COMPLETED", DailyMission.completed_at: datetime.now(timezone.utc)},
            synchronize_session=False,
        )
    )
    if not claimed:
        db.rollback()
        return {
            "already_submitted": True,
            "xp_awarded": 0,
            "bonus_xp_awarded": 0,
            "daily_goal": _goal_dict(get_or_create_daily_goal(db, user.id)),
            "message": "คุณทำภารกิจนี้สำเร็จไปแล้ว",
        }

    sub = MissionSubmission(
        user_id=user.id,
        daily_mission_id=dm.id,
        mission_id=mission.id,
        mission_date=dm.mission_date,
        idempotency_key=idempotency_key,
        evidence_level=evidence_level,
        note=note,
        image_sha256=image_sha256,
        image_phash=image_phash,
        hours_reduced=hours_reduced,
        xp_awarded=xp_to_award,
        status="ACCEPTED",
    )
    try:
        db.add(sub)
        db.query(DailyGoal).filter(DailyGoal.id == goal.id).update(
            {
                DailyGoal.completed_count: DailyGoal.completed_count + 1,
                DailyGoal.action_completed_count: DailyGoal.action_completed_count + int(mission.mission_type == "ACTION"),
                DailyGoal.discovery_xp_earned: DailyGoal.discovery_xp_earned
                + (xp_to_award if mission.mission_type == "DISCOVERY" else 0),
            },
            synchronize_session=False,
        )
        db.refresh(goal)
        db.refresh(dm)

        actual_xp = 0
        if xp_to_award > 0:
            ok, actual_xp = award_xp(
                db=db,
                user=user,
                amount=xp_to_award,
                source_type="mission",
                source_id=str(dm.id),
                description=f"สำเร็จภารกิจ ({mission.mission_type}): {mission.title}",
                idempotency_key=f"mission:{user.id}:{dm.id}",
                evidence_level=evidence_level,
            )
            sub.xp_awarded = actual_xp

        # Record ESTIMATED impact ONLY for ACTION quests with grounded wattage/hours (never for DISCOVERY scans!)
        impact_saved = None
        if mission.mission_type == "ACTION" and mission.est_watt:
            consts = get_energy_constants(db)
            hrs = float(hours_reduced if (hours_reduced is not None and hours_reduced > 0) else (mission.est_hours_saved or 1.0))
            hrs = min(hrs, 24.0)
            qty = int(mission.est_quantity or 1)
            calc = calculate_reduction_by_hours(db, mission.est_watt, hrs, qty, days=1)
            imp = ImpactRecord(
                user_id=user.id,
                impact_group="ESTIMATED",
                evidence_level=evidence_level,
                source_type="mission_action",
                source_id=str(dm.id),
                title=mission.title,
                kwh_saved=calc["saved_kwh"],
                baht_saved=calc["saved_baht"],
                co2_kg_saved=calc["saved_carbon_kg"],
                emission_factor_used=consts.emission_factor,
                reference_price_used=consts.reference_price,
                source_note=f"{mission.impact_note or mission.source_file} (สถานะ: {evidence_level})",
                record_date=dm.mission_date,
            )
            db.add(imp)
            impact_saved = {
                "impact_group": "ESTIMATED",
                "evidence_level": evidence_level,
                "saved_kwh": calc["saved_kwh"],
                "saved_baht": calc["saved_baht"],
                "saved_co2_kg": calc["saved_carbon_kg"],
                "hours_used": hrs,
            }

        update_streak_on_activity(db, user.id, dm.mission_date)
        bonus_xp = _maybe_claim_daily_bonus(db, user, goal)
        new_achs = check_and_unlock_achievements(db, user)
        db.commit()
        db.refresh(goal)
        db.refresh(user)
    except IntegrityError:
        db.rollback()
        return {
            "already_submitted": True,
            "xp_awarded": 0,
            "bonus_xp_awarded": 0,
            "daily_goal": _goal_dict(get_or_create_daily_goal(db, user.id)),
            "message": "ตรวจพบการส่งภารกิจซ้ำ ระบบป้องกันการรับ XP ซ้ำแล้ว",
        }

    return {
        "already_submitted": False,
        "xp_awarded": actual_xp,
        "bonus_xp_awarded": bonus_xp,
        "discovery_cap_applied": mission.mission_type == "DISCOVERY" and actual_xp < mission.xp_reward,
        "evidence_level": evidence_level,
        "impact_saved": impact_saved,
        "new_achievements": new_achs,
        "daily_goal": _goal_dict(goal),
        "total_xp": user.total_xp,
        "message": (
            f"ทำภารกิจสำเร็จ! รับ +{actual_xp} XP"
            + (f" และโบนัสประจำวัน +{bonus_xp} XP!" if bonus_xp > 0 else "")
            if actual_xp > 0
            else (
                "บันทึกการสำรวจแล้ว ไม่เพิ่ม XP เพราะไม่มีภาพใหม่จากการสแกน"
                if block_discovery_xp and mission.mission_type == "DISCOVERY"
                else "บันทึกการสำรวจสำเร็จ (วันนี้รับ XP จากการสำรวจครบ 10 แล้ว)"
            )
        ),
    }


def submit_quiz_answer(
    db: Session,
    user: User,
    daily_mission_id: int,
    selected_index: int,
    idempotency_key: str,
) -> dict:
    dm = (
        db.query(DailyMission)
        .filter(DailyMission.id == daily_mission_id, DailyMission.user_id == user.id)
        .first()
    )
    if not dm or not dm.mission.quiz_question_id:
        raise LookupError("ไม่พบคำถามควิซสำหรับภารกิจนี้")
    if dm.status == "SWAPPED_OUT":
        raise ValueError("ภารกิจนี้ถูกเปลี่ยนออกไปแล้ว กรุณาเลือกภารกิจใหม่")
    q = db.query(QuizQuestion).filter(QuizQuestion.id == dm.mission.quiz_question_id).first()
    if not q:
        raise LookupError("ไม่พบคำถามควิซในฐานข้อมูล")
    if dm.status == "COMPLETED":
        goal = get_or_create_daily_goal(db, user.id, dm.mission_date)
        return {
            "already_submitted": True,
            "is_correct": True,
            "correct_index": q.correct_index,
            "explanation_th": q.explanation_th,
            "source_title": q.source_title,
            "source_url": q.source_url,
            "xp_awarded": 0,
            "bonus_xp_awarded": 0,
            "daily_goal": _goal_dict(goal),
            "message": "คุณทำภารกิจควิซนี้สำเร็จไปแล้ว ไม่สามารถรับ XP ซ้ำได้",
        }

    is_correct = int(selected_index) == int(q.correct_index)
    db.add(
        QuizAttempt(
            user_id=user.id,
            question_id=q.id,
            daily_mission_id=dm.id,
            selected_index=int(selected_index),
            is_correct=is_correct,
        )
    )
    db.commit()

    if not is_correct:
        return {
            "is_correct": False,
            # Keep the answer until the player gets it, otherwise a retry is free XP.
            "correct_index": None,
            "explanation_th": "",
            "source_title": q.source_title,
            "source_url": q.source_url,
            "xp_awarded": 0,
            "bonus_xp_awarded": 0,
            "message": "ยังไม่ถูก ลองเปิดแหล่งอ้างอิงด้านล่างแล้วตอบใหม่อีกครั้ง",
        }

    res = complete_daily_mission(
        db=db,
        user=user,
        daily_mission_id=dm.id,
        idempotency_key=idempotency_key,
        evidence_level="SELF_REPORTED",
        note=f"ตอบควิซถูกต้อง: {q.code}",
    )
    res.update(
        {
            "is_correct": True,
            "correct_index": q.correct_index,
            "explanation_th": q.explanation_th,
            "source_title": q.source_title,
            "source_url": q.source_url,
        }
    )
    return res


def _goal_dict(goal: DailyGoal) -> dict:
    return {
        "goal_date": goal.goal_date,
        "target_count": goal.target_count,
        "completed_count": goal.completed_count,
        "display_completed": min(goal.completed_count, goal.target_count),
        "action_completed_count": goal.action_completed_count,
        "discovery_xp_earned": goal.discovery_xp_earned,
        "discovery_xp_cap": MAX_DAILY_DISCOVERY_XP,
        "swaps_used": goal.swap_count,
        "swaps_remaining": max(0, MAX_DAILY_SWAPS - goal.swap_count),
        "bonus_xp": DAILY_GOAL_BONUS_XP,
        "bonus_claimed": goal.bonus_claimed,
        "bonus_eligible": goal.completed_count >= goal.target_count and goal.action_completed_count >= 1,
        "needs_action_for_bonus": goal.completed_count >= goal.target_count and goal.action_completed_count < 1,
        "progress_pct": round(min(100.0, (goal.completed_count / max(1, goal.target_count)) * 100.0), 1),
        "reset_note": "รีเซ็ตทุกวันเวลา 00:00 น. (Asia/Bangkok)",
    }
