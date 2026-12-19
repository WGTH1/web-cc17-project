"use client";

import {
  AirVent,
  BookOpenCheck,
  Check,
  CheckCircle2,
  ChevronRight,
  CookingPot,
  Fan,
  Lightbulb,
  Refrigerator,
  Repeat2,
  ScanLine,
  Sun,
  Tv,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/AppContext";
import { Modal } from "@/components/Modal";
import { ecoApi, makeIdempotencyKey } from "@/lib/api";
import { fmt, shortSourceLabel } from "@/lib/format";
import type { DailyMission, MissionsTodayResponse } from "@/lib/types";

function QuestRowIcon({ mission }: { mission: DailyMission }) {
  const t = mission.target_appliance || mission.title;
  if (t.includes("หลอด") || t.includes("แสง")) return <Lightbulb className="w-5 h-5" />;
  if (t.includes("แอร์") || t.includes("ปรับอากาศ")) return <AirVent className="w-5 h-5" />;
  if (t.includes("พัดลม")) return <Fan className="w-5 h-5" />;
  if (t.includes("ตู้เย็น")) return <Refrigerator className="w-5 h-5" />;
  if (t.includes("ทีวี") || t.includes("โทรทัศน์")) return <Tv className="w-5 h-5" />;
  if (t.includes("หม้อหุงข้าว")) return <CookingPot className="w-5 h-5" />;
  if (mission.mission_type === "DISCOVERY") return <ScanLine className="w-5 h-5" />;
  if (mission.mission_type === "KNOWLEDGE") return <BookOpenCheck className="w-5 h-5" />;
  return <Sun className="w-5 h-5" />;
}

export default function QuestsPage() {
  const router = useRouter();
  const { setTotalXp, showReward, toast, sessionVersion } = useApp();
  const [data, setData] = useState<MissionsTodayResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [detail, setDetail] = useState<DailyMission | null>(null);
  const [actionMission, setActionMission] = useState<DailyMission | null>(null);
  const [quizMission, setQuizMission] = useState<DailyMission | null>(null);
  const [swapPickerOpen, setSwapPickerOpen] = useState(false);
  const [hoursInput, setHoursInput] = useState("1");
  const [noteInput, setNoteInput] = useState("");
  const [selectedQuizIdx, setSelectedQuizIdx] = useState<number | null>(null);
  const [quizFeedback, setQuizFeedback] = useState<{
    isCorrect: boolean;
    alreadySubmitted?: boolean;
    correctIndex: number | null;
    explanation: string;
    sourceTitle: string;
    sourceUrl: string;
    xpAwarded: number;
    bonusXp: number;
    message?: string;
    achievements?: Array<{ code: string; title: string; xp_bonus: number }>;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setLoadError(null);
      const res = await ecoApi.getMissionsToday();
      setData(res);
    } catch (e) {
      const msg = (e as Error).message;
      setLoadError(msg);
      toast(msg, "error");
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load, sessionVersion]);

  // The home page links straight to one mission with #m<id>.
  useEffect(() => {
    const id = /^#m(\d+)$/.exec(window.location.hash)?.[1];
    if (!data || !id) return;
    window.history.replaceState(null, "", window.location.pathname);
    const wanted = data.missions.find((m) => m.daily_mission_id === Number(id));
    if (wanted) setDetail(wanted);
  }, [data]);

  if (!data) {
    return loadError ? (
      <div role="alert" className="surface rounded-2xl p-6 flex flex-col items-center gap-3 text-center">
        <p>{loadError}</p>
        <button type="button" onClick={() => void load()} className="btn-gold">
          ลองใหม่
        </button>
      </div>
    ) : (
      <p role="status" className="py-20 text-center text-mist">
        กำลังโหลดภารกิจวันนี้…
      </p>
    );
  }

  const { daily_goal: goal, missions, rules } = data;
  const hasAvailable = missions.some((m) => m.status === "AVAILABLE");
  const groups = [
    { key: "ACTION" as const, label: "ลงมือทำ", hint: "ข้อละ 20 XP" },
    { key: "DISCOVERY" as const, label: "สำรวจ", hint: `วันนี้ได้แล้ว ${goal.discovery_xp_earned} จาก ${goal.discovery_xp_cap} XP` },
    { key: "KNOWLEDGE" as const, label: "เรียนรู้", hint: "ข้อละ 10 XP" },
  ];
  const open = missions.filter((m) => m.mission_type === "ACTION" && m.status === "AVAILABLE");
  const featuredId = (open.find((m) => m.target_appliance) ?? open[0])?.daily_mission_id;

  async function handleSwap(id: number) {
    if (busy) return;
    setBusy(true);
    try {
      const updated = await ecoApi.swapMission(id);
      setData((prev) => ({
        goal_date: updated.goal_date || prev?.goal_date || "",
        daily_goal: updated.daily_goal,
        missions: updated.missions,
        rules: updated.rules || prev?.rules || {
          pick_target: 3,
          pool_size: 6,
          bonus_xp: 30,
          requires_action_for_bonus: true,
          max_daily_discovery_xp: 10,
          max_daily_swaps: 2,
          reset_time: "00:00 Asia/Bangkok",
        },
      }));
      setDetail(null);
      setSwapPickerOpen(false);
      toast("เปลี่ยนภารกิจแล้ว");
    } catch (e) {
      toast((e as Error).message, "error");
      const status = (e as { status?: number }).status;
      if (status === 404 || status === 400) {
        setDetail(null);
        setSwapPickerOpen(false);
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleActionSubmit() {
    if (!actionMission || busy) return;
    let hrs: number | null = null;
    if (actionMission.impact) {
      const parsed = Number(hoursInput);
      if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 24) {
        toast("กรุณาระบุจำนวนชั่วโมงระหว่าง 0.5 ถึง 24 ชั่วโมง", "error");
        return;
      }
      hrs = parsed;
    }
    setBusy(true);
    try {
      const res = await ecoApi.completeMission(actionMission.daily_mission_id, {
        idempotency_key: makeIdempotencyKey(`act_${actionMission.daily_mission_id}`),
        note: noteInput.trim() || null,
        hours_reduced: hrs,
        evidence_level: "SELF_REPORTED",
      });
      if (res.total_xp != null) setTotalXp(res.total_xp);
      setActionMission(null);
      showReward({
        title: res.already_submitted ? "บันทึกภารกิจไปแล้ว" : "บันทึกภารกิจแล้ว",
        subtitle: actionMission.title,
        xpAwarded: res.xp_awarded,
        bonusXp: res.bonus_xp_awarded,
        impact: res.impact_saved || null,
        achievements: res.new_achievements || [],
        extraNote: res.message,
      });
      await load();
    } catch (e) {
      toast((e as Error).message, "error");
      const status = (e as { status?: number }).status;
      if (status === 404 || status === 400) {
        setActionMission(null);
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleQuizSubmit() {
    if (!quizMission || selectedQuizIdx === null || busy) return;
    setBusy(true);
    try {
      const res = await ecoApi.submitQuiz(quizMission.daily_mission_id, {
        selected_index: selectedQuizIdx,
        idempotency_key: makeIdempotencyKey(`quiz_${quizMission.daily_mission_id}`),
      });
      if (res.total_xp != null) setTotalXp(res.total_xp);
      setQuizFeedback({
        isCorrect: res.is_correct,
        alreadySubmitted: res.already_submitted,
        correctIndex: res.correct_index,
        explanation: res.explanation_th,
        sourceTitle: res.source_title,
        sourceUrl: res.source_url,
        xpAwarded: res.xp_awarded,
        bonusXp: res.bonus_xp_awarded,
        message: res.message,
        achievements: res.new_achievements,
      });
      if (res.is_correct) {
        await load();
      }
    } catch (e) {
      toast((e as Error).message, "error");
      const status = (e as { status?: number }).status;
      if (status === 404 || status === 400) {
        setQuizMission(null);
        setQuizFeedback(null);
        setSelectedQuizIdx(null);
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div>
        <h1 className="text-2xl font-bold">ภารกิจวันนี้</h1>
        <p className="text-mist mt-1">
          เลือกทำ {goal.target_count} ข้อจาก {missions.length} ข้อ มีข้อลงมือทำอย่างน้อยหนึ่งข้อ รับโบนัส {goal.bonus_xp} XP
        </p>
        <p className="font-bold mt-2 tnum">
          ทำแล้ว {goal.display_completed} จาก {goal.target_count} ข้อ
          {goal.needs_action_for_bonus ? <span className="text-gold"> เหลือข้อลงมือทำเพื่อรับโบนัส</span> : null}
        </p>
      </div>

      <Link className="room-line" href="/room">
        <span>แผนส่วนตัว 7 วันจากของในห้องคุณ</span>
        <span className="go">
          เปิดแผน <ChevronRight className="w-4 h-4" />
        </span>
      </Link>

      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-x-5 gap-y-6 items-start">
        {groups.map((g) => {
          const list = missions.filter((m) => m.mission_type === g.key);
          if (!list.length) return null;
          return (
            <section key={g.key}>
              <div className="flex items-baseline justify-between gap-3 mb-2">
                <h2 className="text-lg font-bold">{g.label}</h2>
                <span className="text-sm text-mist">{g.hint}</span>
              </div>
              <ul className="paper rounded-2xl divide-y divide-paper-line overflow-hidden">
                {list.map((m) => {
                  const done = m.status === "COMPLETED";
                  return (
                    <li key={m.daily_mission_id}>
                      <button
                        type="button"
                        onClick={() => setDetail(m)}
                        className="w-full min-h-[64px] flex items-center gap-3 px-4 py-3 text-left hover:bg-paper-2 transition-colors"
                      >
                        <span className="text-brand shrink-0">
                          <QuestRowIcon mission={m} />
                        </span>
                        <span className="flex-1 min-w-0">
                          <span className="block font-semibold leading-snug">{m.title}</span>
                          <span className="block text-sm text-ink-soft">
                            {m.daily_mission_id === featuredId ? "แนะนำให้เริ่มข้อนี้ " : ""}
                            {m.impact ? `ลดได้ราว ${fmt(m.impact.est_kwh_saved, 3)} หน่วย` : shortSourceLabel(m.source_file)}
                          </span>
                        </span>
                        {done ? (
                          <span className="flex items-center gap-1 text-sm font-bold text-brand shrink-0">
                            <Check className="w-4 h-4" /> เสร็จแล้ว
                          </span>
                        ) : (
                          <span className="flex items-center gap-1 text-sm font-bold shrink-0 tnum">
                            {m.effective_xp_reward} XP
                            <ChevronRight className="w-4 h-4" />
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>

      <button
        type="button"
        disabled={goal.swaps_remaining <= 0 || busy || !hasAvailable}
        onClick={() => setSwapPickerOpen(true)}
        className="btn-line self-start"
      >
        <Repeat2 className="w-5 h-5" /> เปลี่ยนภารกิจ (เหลือ {goal.swaps_remaining} จาก {rules.max_daily_swaps} ครั้ง)
      </button>

      {detail ? (
        <Modal title={detail.title} onClose={() => setDetail(null)}>
          <p className="text-ink-soft">{detail.description}</p>
          <h3 className="font-bold mt-4">วิธีทำ</h3>
          <p>{detail.how_to}</p>
          <p className="text-sm text-ink-soft mt-1">
            {detail.verification_method === "scan"
              ? "ยืนยันด้วยการสแกนเครื่องใช้"
              : detail.verification_method === "quiz"
                ? "ยืนยันด้วยคำถาม 4 ตัวเลือก"
                : "คุณเป็นคนบอกเองว่าทำแล้ว"}
          </p>
          {detail.impact ? (
            <p className="mt-3 tnum">
              ลดได้ราว <strong className="text-brand">{fmt(detail.impact.est_kwh_saved, 3)} หน่วย</strong> คิดเป็น{" "}
              {fmt(detail.impact.est_baht_saved, 2)} บาท และ {fmt(detail.impact.est_co2_saved, 3)} kgCO₂e
            </p>
          ) : null}
          <a
            href={detail.source_url}
            target="_blank"
            rel="noopener noreferrer"
            className="block text-sm text-brand font-semibold underline underline-offset-4 my-4"
          >
            ที่มา: {detail.source_title} ({detail.source_file})
          </a>
          {detail.status === "COMPLETED" ? (
            <p className="flex items-center gap-2 font-bold text-brand">
              <CheckCircle2 className="w-5 h-5" /> ทำข้อนี้แล้ว
            </p>
          ) : (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  const m = detail;
                  setDetail(null);
                  if (m.mission_type === "DISCOVERY") router.push(`/scan?mission=${m.daily_mission_id}`);
                  else if (m.mission_type === "KNOWLEDGE") {
                    setSelectedQuizIdx(null);
                    setQuizFeedback(null);
                    setQuizMission(m);
                  } else {
                    setHoursInput(String(m.impact?.est_hours_saved || 1));
                    setNoteInput("");
                    setActionMission(m);
                  }
                }}
                className="btn-gold flex-1"
              >
                {detail.mission_type === "DISCOVERY" ? "ไปสแกน" : detail.mission_type === "KNOWLEDGE" ? "เริ่มตอบคำถาม" : "ทำแล้ว บันทึกผล"}
              </button>
              <button
                type="button"
                disabled={goal.swaps_remaining <= 0 || busy}
                onClick={() => void handleSwap(detail.daily_mission_id)}
                className="btn-soft"
              >
                เปลี่ยนข้อ
              </button>
            </div>
          )}
        </Modal>
      ) : null}

      {actionMission ? (
        <Modal title="บันทึกผลภารกิจ" onClose={() => setActionMission(null)}>
          <form
            noValidate
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void handleActionSubmit();
            }}
          >
            <p>{actionMission.title}</p>
            {actionMission.impact ? (
              <label className="field-label">
                ลดไปจริงกี่ชั่วโมง
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.5"
                  min="0.5"
                  max="24"
                  value={hoursInput}
                  onChange={(e) => setHoursInput(e.target.value)}
                  className="control"
                />
                <span className="text-sm font-normal text-ink-soft">{actionMission.impact.impact_note}</span>
              </label>
            ) : null}
            <label className="field-label">
              บันทึกเพิ่มเติม (ไม่บังคับ)
              <input
                type="text"
                maxLength={300}
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="เช่น ปิดไฟห้องนอนตั้งแต่ 10 โมง"
                className="control"
              />
            </label>
            <p className="text-sm text-ink-soft">ผลข้อนี้มาจากที่คุณบอกเอง จึงเก็บเป็นค่าประมาณ ไม่รวมกับผลจากบิล</p>
            <button type="submit" disabled={busy} className="btn-gold w-full">
              {busy ? "กำลังบันทึก…" : `บันทึก รับ ${actionMission.xp_reward} XP`}
            </button>
          </form>
        </Modal>
      ) : null}

      {quizMission && quizMission.quiz ? (
        <Modal
          title={quizMission.quiz.question_th}
          onClose={() => {
            setQuizMission(null);
            setQuizFeedback(null);
            setSelectedQuizIdx(null);
          }}
        >
          <div className="space-y-2 mt-3">
            {quizMission.quiz.options.map((opt, idx) => {
              const picked = idx === selectedQuizIdx;
              const right = quizFeedback?.isCorrect && idx === quizFeedback.correctIndex;
              const wrong = quizFeedback && !quizFeedback.isCorrect && picked;
              return (
                <button
                  key={idx}
                  type="button"
                  disabled={!!quizFeedback}
                  aria-pressed={picked}
                  onClick={() => setSelectedQuizIdx(idx)}
                  className={`w-full min-h-12 text-left px-4 py-3 rounded-xl border-2 font-semibold disabled:opacity-100 ${
                    right
                      ? "border-brand bg-paper-2"
                      : wrong
                        ? "border-bad-strong bg-bad-soft text-bad-ink"
                        : picked
                          ? "border-brand bg-paper-2"
                          : "border-paper-line bg-white"
                  }`}
                >
                  {opt.replace(/\s*\([\d.,]+ kgCO2eq\/kg\)$/, "")}
                </button>
              );
            })}
          </div>
          <div aria-live="polite">
            {quizFeedback ? (
              <div className="mt-4">
                <strong className={quizFeedback.isCorrect ? "text-brand" : "text-bad-ink"}>
                  {quizFeedback.isCorrect ? "ถูกต้อง" : "ยังไม่ถูก"}
                </strong>
                <p>{quizFeedback.explanation || "ลองอ่านจากที่มาด้านล่าง แล้วเลือกคำตอบใหม่"}</p>
                <a
                  href={quizFeedback.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block mt-1 text-sm text-brand font-semibold underline underline-offset-4"
                >
                  ที่มา: {quizFeedback.sourceTitle}
                </a>
              </div>
            ) : null}
          </div>
          <button
            type="button"
            disabled={busy || (!quizFeedback && selectedQuizIdx === null)}
            onClick={() => {
              if (!quizFeedback) {
                void handleQuizSubmit();
                return;
              }
              const m = quizMission;
              const fb = quizFeedback;
              setQuizFeedback(null);
              setSelectedQuizIdx(null);
              if (!fb.isCorrect) return;
              setQuizMission(null);
              if (!fb.alreadySubmitted)
                showReward({
                  title: "ตอบถูก",
                  subtitle: m.title,
                  xpAwarded: fb.xpAwarded,
                  bonusXp: fb.bonusXp,
                  achievements: fb.achievements || [],
                  extraNote: fb.xpAwarded === 0 ? fb.message : undefined,
                });
            }}
            className="btn-gold w-full mt-4"
          >
            {quizFeedback
              ? quizFeedback.isCorrect
                ? quizFeedback.alreadySubmitted
                  ? "ปิด"
                  : "รับ XP"
                : "เลือกคำตอบใหม่"
              : busy
                ? "กำลังตรวจคำตอบ…"
                : "ส่งคำตอบ"}
          </button>
        </Modal>
      ) : null}

      {swapPickerOpen ? (
        <Modal title="เปลี่ยนภารกิจข้อไหน" onClose={() => setSwapPickerOpen(false)}>
          <p className="text-sm text-ink-soft mb-2">วันนี้เปลี่ยนได้อีก {goal.swaps_remaining} ครั้ง ข้อที่ทำแล้วเปลี่ยนไม่ได้</p>
          <ul className="divide-y divide-paper-line">
            {missions
              .filter((m) => m.status === "AVAILABLE")
              .map((m) => (
                <li key={m.daily_mission_id}>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleSwap(m.daily_mission_id)}
                    className="w-full min-h-12 flex items-center justify-between gap-3 py-3 text-left font-semibold hover:text-brand"
                  >
                    {m.title}
                    <Repeat2 className="w-4 h-4 shrink-0" />
                  </button>
                </li>
              ))}
          </ul>
        </Modal>
      ) : null}
    </>
  );
}
