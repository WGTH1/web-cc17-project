"use client";

import {
  AirVent,
  Binoculars,
  BookOpen,
  BookOpenCheck,
  Check,
  CheckCircle2,
  ChevronRight,
  CookingPot,
  Fan,
  Gift,
  Lightbulb,
  Refrigerator,
  Repeat2,
  ScanLine,
  Sparkles,
  Sprout,
  Sun,
  Tv,
  X,
  Zap,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/AppContext";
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
    correctIndex: number;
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

  if (!data) {
    if (loadError) {
      return (
        <div className="cosmic-glass rounded-[24px] p-6 text-center text-sm text-[#ff9b9b] font-bold flex flex-col items-center gap-3">
          <span>{loadError}</span>
          <button type="button" onClick={() => void load()} className="px-5 py-2 rounded-2xl btn-3d-gold text-xs">
            ลองโหลดภารกิจใหม่
          </button>
        </div>
      );
    }
    return (
      <div className="flex flex-col items-center justify-center py-16 gap-3 text-[#e9d5ff] font-semibold">
        <img src="/assets/space-bird-jetpack.png" alt="กำลังโหลด" className="w-24 animate-float" />
        <p>กำลังโหลดภารกิจประจำวัน...</p>
      </div>
    );
  }

  const { daily_goal: goal, missions, rules } = data;
  const hasAvailable = missions.some((m) => m.status === "AVAILABLE");
  const groups = [
    {
      key: "DISCOVERY" as const,
      label: "สำรวจ",
      icon: Binoculars,
      hint: `โควตา ${goal.discovery_xp_earned}/${goal.discovery_xp_cap} XP`,
      badgeBg: "bg-[#22c55e] text-[#073d25]",
      iconBg: "bg-[#dcfce7] text-[#08783e]",
    },
    {
      key: "KNOWLEDGE" as const,
      label: "เรียนรู้",
      icon: BookOpen,
      hint: "+10 XP/ข้อ",
      badgeBg: "bg-[#7dd3fc] text-[#0c4a6e]",
      iconBg: "bg-[#e0f2fe] text-[#0284c7]",
    },
    {
      key: "ACTION" as const,
      label: "ลงมือทำ",
      icon: Sprout,
      hint: "+20 XP/ข้อ",
      badgeBg: "bg-[#a3e635] text-[#1a2e05]",
      iconBg: "bg-[#ecfccb] text-[#3f6212]",
    },
  ];
  const featuredId = missions.find((m) => m.mission_type === "ACTION" && m.status === "AVAILABLE")?.daily_mission_id;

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
      toast("เปลี่ยนภารกิจเรียบร้อยแล้ว!");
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
        title: res.already_submitted ? "บันทึกภารกิจไปแล้ว" : "ภารกิจสำเร็จ!",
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
      <a className="room-line" href="/room">ภารกิจส่วนตัว 7 วัน <b>ดูแผนและบันทึกวันนี้ →</b></a>
      <div className="text-center">
        <h2 className="flex items-center justify-center gap-2 text-2xl font-extrabold text-white glow-title">
          <Sparkles className="w-5 h-5 text-[#ffc83d]" />
          ภารกิจวันนี้
          <Sparkles className="w-5 h-5 text-[#ffc83d]" />
        </h2>
        <div className="flex flex-wrap justify-center gap-2 my-2">
          <span className="px-3.5 py-1 rounded-full bg-white/95 text-[#2e1065] text-xs font-extrabold shadow-sm">
            เลือก {goal.target_count} จาก {missions.length}
          </span>
          <span className="inline-flex items-center gap-1 px-3.5 py-1 rounded-full bg-gradient-to-br from-[#ffeb7a] to-[#ffc83d] text-[#1c0b3d] text-xs font-extrabold shadow-md">
            <Gift className="w-3.5 h-3.5" /> +{goal.bonus_xp} XP
          </span>
        </div>
        <p className="text-xs font-bold text-[#e9d5ff]">
          ลงมือทำอย่างน้อย 1 ข้อ · สำเร็จแล้ว {goal.display_completed}/{goal.target_count} · รีเซ็ต 00:00 น.
        </p>
        {goal.needs_action_for_bonus ? (
          <div className="mt-2 p-3 rounded-2xl bg-[#fff6d8] border border-[#ffe08a] text-xs font-bold text-[#5c3b00]">
            ต้องทำ Action Quest อย่างน้อย 1 ข้อเพื่อปลดล็อกโบนัส +{goal.bonus_xp} XP!
          </div>
        ) : null}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 lg:gap-4 items-start">
        {groups.map((g) => {
          const GroupIcon = g.icon;
          const list = missions.filter((m) => m.mission_type === g.key);
          if (!list.length) return null;
          return (
            <section key={g.key} className="cosmic-glass rounded-[22px] p-3 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold ${g.badgeBg}`}>
                  <GroupIcon className="w-3.5 h-3.5" /> {g.label}
                </span>
                <span className="text-[11px] font-bold text-[#e9d5ff]">{g.hint}</span>
              </div>
              {list.map((m) => {
                const done = m.status === "COMPLETED";
                const featured = m.daily_mission_id === featuredId;
                return (
                  <button
                    key={m.daily_mission_id}
                    type="button"
                    onClick={() => setDetail(m)}
                    className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-[17px] bg-white/97 text-left shadow-md border-2 transition active:scale-[0.985] ${
                      featured
                        ? "border-[#ffc83d] ring-2 ring-[#ffc83d]/40"
                        : done
                        ? "border-[#4ade80] bg-[#f4fef6]"
                        : "border-transparent"
                    }`}
                  >
                    <span className={`w-10 h-10 rounded-xl grid place-items-center shrink-0 ${g.iconBg}`}>
                      <QuestRowIcon mission={m} />
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-bold text-[#1f0d45] leading-snug">{m.title}</span>
                      <span className="block text-[11px] text-[#4c3775] mt-0.5">
                        {done
                          ? "บันทึกสำเร็จแล้ว"
                          : m.impact
                          ? `ประเมินลด ~${fmt(m.impact.est_kwh_saved, 3)} kWh`
                          : shortSourceLabel(m.source_file)}
                      </span>
                    </span>
                    {done ? (
                      <span className="w-8 h-8 rounded-full bg-gradient-to-br from-[#22c55e] to-[#08783e] text-white grid place-items-center shrink-0">
                        <Check className="w-4 h-4" />
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 shrink-0">
                        <span className="px-2.5 py-1 rounded-full bg-gradient-to-br from-[#ffeb7a] to-[#ffc83d] text-[#1c0b3d] text-[11px] font-extrabold">
                          +{m.effective_xp_reward} XP
                        </span>
                        <ChevronRight className="w-4 h-4 text-[#6d28d9]" />
                      </span>
                    )}
                  </button>
                );
              })}
            </section>
          );
        })}
      </div>

      <button
        type="button"
        disabled={goal.swaps_remaining <= 0 || busy || !hasAvailable}
        onClick={() => setSwapPickerOpen(true)}
        className="w-full md:max-w-[420px] md:mx-auto min-h-[54px] rounded-[20px] btn-3d-gold text-base flex items-center justify-center gap-2 disabled:opacity-50"
      >
        <Repeat2 className="w-5 h-5 stroke-[2.5]" /> เปลี่ยนภารกิจ {goal.swaps_remaining}/{rules.max_daily_swaps}
      </button>

      {/* Detail Modal */}
      {detail ? (
        <div
          className="fixed inset-0 z-[90] bg-[#0b041c]/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={(e) => e.target === e.currentTarget && setDetail(null)}
        >
          <div className="w-full max-w-[430px] max-h-[90dvh] overflow-y-auto cosmic-light-card rounded-[26px] p-4 sm:p-5 shadow-2xl animate-pop">
            <div className="flex items-center justify-between mb-2">
              <span className="px-3 py-1 rounded-full bg-[#ede9fe] text-[#5b2bb5] text-xs font-extrabold">
                {detail.mission_type === "DISCOVERY" ? "สำรวจ" : detail.mission_type === "KNOWLEDGE" ? "เรียนรู้" : "ลงมือทำ"}
              </span>
              <button type="button" onClick={() => setDetail(null)} className="w-9 h-9 rounded-full bg-[#ede9fe] text-[#1f0d45] grid place-items-center">
                <X className="w-4 h-4" />
              </button>
            </div>
            <h3 className="text-lg font-extrabold text-[#1f0d45]">{detail.title}</h3>
            <p className="text-sm text-[#4c3775] mt-1">{detail.description}</p>
            <div className="bg-[#ede9fe] rounded-2xl p-3 mt-3 text-xs text-[#1f0d45] space-y-1">
              <div>
                <strong>วิธีทำ:</strong> {detail.how_to}
              </div>
              <div>
                <strong>ตรวจสอบ:</strong>{" "}
                {detail.verification_method === "scan" ? "AI Scanner" : detail.verification_method === "quiz" ? "ควิซ 4 ตัวเลือก" : "Self Reported"}
              </div>
            </div>
            {detail.impact ? (
              <div className="flex flex-wrap gap-3 p-2.5 rounded-2xl bg-[#dcfce7] text-xs font-bold text-[#073d25] mt-2">
                <span>~{fmt(detail.impact.est_kwh_saved, 3)} kWh</span>
                <span>~{fmt(detail.impact.est_baht_saved, 2)} บาท</span>
                <span>~{fmt(detail.impact.est_co2_saved, 3)} kgCO2eq</span>
              </div>
            ) : null}
            <a href={detail.source_url} target="_blank" rel="noopener noreferrer" className="block text-[11px] text-[#5b2bb5] font-bold underline mt-2 mb-4">
              อ้างอิง: {detail.source_title} ({detail.source_file})
            </a>
            {detail.status === "COMPLETED" ? (
              <button type="button" disabled className="w-full py-3 rounded-2xl bg-[#dcfce7] text-[#08783e] font-bold text-sm flex items-center justify-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" /> ทำภารกิจนี้สำเร็จแล้ว
              </button>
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
                  className="flex-1 py-3 rounded-2xl btn-3d-gold text-sm"
                >
                  {detail.mission_type === "DISCOVERY" ? "เปิดกล้องสแกน" : detail.mission_type === "KNOWLEDGE" ? "เริ่มทำควิซ" : "รายงานผลภารกิจ"}{" "}
                  (+{detail.effective_xp_reward} XP)
                </button>
                <button
                  type="button"
                  aria-label="เปลี่ยนภารกิจนี้"
                  title="เปลี่ยนภารกิจนี้"
                  disabled={goal.swaps_remaining <= 0 || busy}
                  onClick={() => void handleSwap(detail.daily_mission_id)}
                  className="px-4 py-3 rounded-2xl bg-[#ede9fe] text-[#5b2bb5] disabled:opacity-50"
                >
                  <Repeat2 className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        </div>
      ) : null}

      {/* Action Quest Modal */}
      {actionMission ? (
        <div className="fixed inset-0 z-[95] bg-[#0b041c]/70 flex items-center justify-center p-4">
          <div className="w-full max-w-[430px] max-h-[90dvh] overflow-y-auto cosmic-light-card rounded-[26px] p-4 sm:p-5 shadow-2xl animate-pop">
            <div className="flex items-center justify-between mb-2">
              <h3 className="flex items-center gap-1.5 text-base font-extrabold text-[#1f0d45]">
                <Zap className="w-5 h-5 text-[#5b2bb5]" /> รายงานผลการลงมือทำ
              </h3>
              <button type="button" onClick={() => setActionMission(null)} className="w-9 h-9 rounded-full bg-[#ede9fe] grid place-items-center">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="font-bold text-sm text-[#1f0d45]">{actionMission.title}</p>
            <div className="p-2.5 rounded-2xl bg-[#ede9fe] text-xs text-[#3b0764] my-3">
              บันทึกสถานะ <strong>Self Reported</strong> — แยกอยู่ในกลุ่ม <strong>Estimated Impact</strong>
            </div>
            {actionMission.impact ? (
              <div className="mb-3">
                <label className="block text-xs font-bold text-[#1f0d45] mb-1">จำนวนชั่วโมงที่ลดลงจริง (ชม.)</label>
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  max="24"
                  value={hoursInput}
                  onChange={(e) => setHoursInput(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-2xl border border-[#c4b5fd] bg-white text-sm"
                />
                <span className="text-[11px] text-[#4c3775]">{actionMission.impact.impact_note}</span>
              </div>
            ) : null}
            <div className="mb-4">
              <label className="block text-xs font-bold text-[#1f0d45] mb-1">บันทึกเพิ่มเติม (ไม่บังคับ)</label>
              <input
                type="text"
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="เช่น ปิดไฟห้องนอนตั้งแต่ 10 โมง"
                className="w-full min-h-[44px] px-3 rounded-2xl border border-[#c4b5fd] bg-white text-sm"
              />
            </div>
            <button type="button" disabled={busy} onClick={() => void handleActionSubmit()} className="w-full py-3 rounded-2xl btn-3d-gold text-sm disabled:opacity-60">
              {busy ? "กำลังบันทึก..." : `ยืนยันทำภารกิจสำเร็จ (+${actionMission.xp_reward} XP)`}
            </button>
          </div>
        </div>
      ) : null}

      {/* Quiz Modal */}
      {quizMission && quizMission.quiz ? (
        <div className="fixed inset-0 z-[95] bg-[#0b041c]/70 flex items-center justify-center p-4">
          <div className="w-full max-w-[430px] max-h-[90dvh] overflow-y-auto cosmic-light-card rounded-[26px] p-4 sm:p-5 shadow-2xl animate-pop">
            <div className="flex items-center justify-between mb-2">
              <span className="px-3 py-1 rounded-full bg-[#5b2bb5] text-white text-xs font-bold">ควิซความรู้พลังงาน</span>
              <button
                type="button"
                onClick={() => {
                  setQuizMission(null);
                  setQuizFeedback(null);
                  setSelectedQuizIdx(null);
                }}
                className="w-9 h-9 rounded-full bg-[#ede9fe] grid place-items-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <h3 className="text-base font-extrabold text-[#1f0d45] mb-3">{quizMission.quiz.question_th}</h3>
            <div className="space-y-2">
              {quizMission.quiz.options.map((opt, idx) => {
                let cls = "border-[#ddd6fe] bg-white text-[#1f0d45]";
                if (quizFeedback) {
                  if (idx === quizFeedback.correctIndex) cls = "border-[#16a34a] bg-[#dcfce7] text-[#073d25]";
                  else if (idx === selectedQuizIdx && !quizFeedback.isCorrect) cls = "border-[#dc2626] bg-[#fee2e2] text-[#7f1d1d]";
                } else if (idx === selectedQuizIdx) {
                  cls = "border-[#5b2bb5] bg-[#ede9fe] text-[#3b0764]";
                }
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={!!quizFeedback}
                    onClick={() => setSelectedQuizIdx(idx)}
                    className={`w-full text-left px-3.5 py-3 rounded-2xl border-[1.5px] text-sm font-semibold flex items-center gap-2.5 ${cls}`}
                  >
                    <span className="px-2 py-0.5 rounded-full bg-[#ede9fe] text-[#5b2bb5] text-xs font-bold">{String.fromCharCode(65 + idx)}</span>
                    <span>{opt}</span>
                  </button>
                );
              })}
            </div>
            {quizFeedback ? (
              <div
                className={`mt-3 p-3 rounded-2xl text-xs border ${
                  quizFeedback.isCorrect ? "bg-[#dcfce7] border-[#86efac] text-[#073d25]" : "bg-[#fee2e2] border-[#fca5a5] text-[#7f1d1d]"
                }`}
              >
                <strong>{quizFeedback.isCorrect ? "ถูกต้อง!" : "ยังไม่ถูกนะ"}</strong>
                <p className="mt-1">{quizFeedback.explanation}</p>
                <a href={quizFeedback.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline mt-1 block font-bold">
                  อ้างอิง: {quizFeedback.sourceTitle}
                </a>
              </div>
            ) : null}
            <button
              type="button"
              disabled={busy || (!quizFeedback && selectedQuizIdx === null)}
              onClick={() => {
                if (quizFeedback) {
                  if (quizFeedback.isCorrect) {
                    const m = quizMission;
                    const fb = quizFeedback;
                    setQuizMission(null);
                    setQuizFeedback(null);
                    setSelectedQuizIdx(null);
                    if (!fb.alreadySubmitted) {
                      showReward({
                        title: "ตอบถูกสุดยอด!",
                        subtitle: m.title,
                        xpAwarded: fb.xpAwarded,
                        bonusXp: fb.bonusXp,
                        achievements: fb.achievements || [],
                        extraNote: fb.xpAwarded === 0 ? fb.message : undefined,
                      });
                    }
                  } else {
                    setSelectedQuizIdx(null);
                    setQuizFeedback(null);
                  }
                } else {
                  void handleQuizSubmit();
                }
              }}
              className="w-full py-3 rounded-2xl btn-3d-gold text-sm mt-3 disabled:opacity-50"
            >
              {quizFeedback
                ? quizFeedback.isCorrect
                  ? quizFeedback.alreadySubmitted
                    ? "ปิดหน้าต่าง"
                    : "ปิดและรับรางวัล"
                  : "ลองใหม่อีกครั้ง"
                : busy
                ? "กำลังตรวจคำตอบ..."
                : `ส่งคำตอบ (+${quizMission.xp_reward} XP)`}
            </button>
          </div>
        </div>
      ) : null}

      {/* Swap Picker Modal */}
      {swapPickerOpen ? (
        <div
          className="fixed inset-0 z-[95] bg-[#0b041c]/70 flex items-center justify-center p-4"
          onClick={(e) => e.target === e.currentTarget && setSwapPickerOpen(false)}
        >
          <div className="w-full max-w-[430px] max-h-[90dvh] overflow-y-auto cosmic-light-card rounded-[26px] p-4 sm:p-5 shadow-2xl animate-pop">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-base font-extrabold text-[#1f0d45]">เลือกภารกิจที่ต้องการเปลี่ยน</h3>
              <button type="button" onClick={() => setSwapPickerOpen(false)} className="w-9 h-9 rounded-full bg-[#ede9fe] grid place-items-center">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#4c3775] mb-3">
              เปลี่ยนฟรีเหลือ <strong>{goal.swaps_remaining}</strong> ครั้ง · ไม่สามารถเปลี่ยนภารกิจที่สำเร็จแล้ว
            </p>
            <div className="flex flex-col gap-2">
              {missions
                .filter((m) => m.status === "AVAILABLE")
                .map((m) => (
                  <button
                    key={m.daily_mission_id}
                    type="button"
                    disabled={busy}
                    onClick={() => void handleSwap(m.daily_mission_id)}
                    className="flex items-center justify-between p-3 rounded-2xl bg-white border border-[#ddd6fe] hover:border-[#5b2bb5] text-left"
                  >
                    <span className="text-sm font-bold text-[#1f0d45]">{m.title}</span>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#ede9fe] text-xs font-bold text-[#5b2bb5]">เปลี่ยน</span>
                  </button>
                ))}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
