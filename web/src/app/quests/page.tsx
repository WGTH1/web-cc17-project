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
  Leaf,
  Lightbulb,
  Refrigerator,
  Repeat2,
  ScanLine,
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
  const { setTotalXp, showReward, toast } = useApp();
  const [data, setData] = useState<MissionsTodayResponse | null>(null);
  const [detail, setDetail] = useState<DailyMission | null>(null);
  const [actionMission, setActionMission] = useState<DailyMission | null>(null);
  const [quizMission, setQuizMission] = useState<DailyMission | null>(null);
  const [swapPickerOpen, setSwapPickerOpen] = useState(false);
  const [hoursInput, setHoursInput] = useState("1");
  const [noteInput, setNoteInput] = useState("");
  const [selectedQuizIdx, setSelectedQuizIdx] = useState<number | null>(null);
  const [quizFeedback, setQuizFeedback] = useState<{
    isCorrect: boolean;
    correctIndex: number;
    explanation: string;
    sourceTitle: string;
    sourceUrl: string;
    xpAwarded: number;
    bonusXp: number;
    achievements?: Array<{ code: string; title: string; xp_bonus: number }>;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await ecoApi.getMissionsToday();
      setData(res);
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!data) {
    return (
      <div className="flex flex-col items-center justify-center py-16 gap-3 text-[#4d6b5b] font-semibold">
        <img src="/assets/mascot-bird.png" alt="กำลังโหลด" className="w-24 animate-float" />
        <p>กำลังโหลดภารกิจประจำวัน...</p>
      </div>
    );
  }

  const { daily_goal: goal, missions, rules } = data;
  const groups = [
    {
      key: "DISCOVERY" as const,
      label: "สำรวจ",
      icon: Binoculars,
      hint: `โควตา ${goal.discovery_xp_earned}/${goal.discovery_xp_cap} XP`,
      boxCls: "bg-[#eaf8ec] border-[#c8ebd0]",
      iconBg: "bg-[#dcfce7] text-[#08783e]",
    },
    {
      key: "KNOWLEDGE" as const,
      label: "เรียนรู้",
      icon: BookOpen,
      hint: "+10 XP/ข้อ",
      boxCls: "bg-[#e9f6ff] border-[#c4e6fb]",
      iconBg: "bg-[#e0f2fe] text-[#0284c7]",
    },
    {
      key: "ACTION" as const,
      label: "ลงมือทำ",
      icon: Sprout,
      hint: "+20 XP/ข้อ",
      boxCls: "bg-[#f2fce6] border-[#d4f0ae]",
      iconBg: "bg-[#ecfccb] text-[#3f6212]",
    },
  ];
  const featuredId = missions.find((m) => m.mission_type === "ACTION" && m.status === "AVAILABLE")?.daily_mission_id;

  async function handleSwap(id: number) {
    setBusy(true);
    try {
      const updated = await ecoApi.swapMission(id);
      setData(updated);
      setDetail(null);
      setSwapPickerOpen(false);
      toast("เปลี่ยนภารกิจเรียบร้อยแล้ว!");
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleActionSubmit() {
    if (!actionMission) return;
    setBusy(true);
    try {
      const res = await ecoApi.completeMission(actionMission.daily_mission_id, {
        idempotency_key: makeIdempotencyKey(`act_${actionMission.daily_mission_id}`),
        note: noteInput || null,
        hours_reduced: actionMission.impact ? Number(hoursInput || 1) : null,
        evidence_level: "SELF_REPORTED",
      });
      if (res.total_xp != null) setTotalXp(res.total_xp);
      setActionMission(null);
      showReward({
        title: "ภารกิจสำเร็จ!",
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
    } finally {
      setBusy(false);
    }
  }

  async function handleQuizSubmit() {
    if (!quizMission || selectedQuizIdx === null) return;
    setBusy(true);
    try {
      const res = await ecoApi.submitQuiz(quizMission.daily_mission_id, {
        selected_index: selectedQuizIdx,
        idempotency_key: makeIdempotencyKey(`quiz_${quizMission.daily_mission_id}`),
      });
      if (res.total_xp != null) setTotalXp(res.total_xp);
      setQuizFeedback({
        isCorrect: res.is_correct,
        correctIndex: res.correct_index,
        explanation: res.explanation_th,
        sourceTitle: res.source_title,
        sourceUrl: res.source_url,
        xpAwarded: res.xp_awarded,
        bonusXp: res.bonus_xp_awarded,
        achievements: res.new_achievements,
      });
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="text-center">
        <h2 className="flex items-center justify-center gap-2 text-2xl font-extrabold text-[#073d25]">
          <Leaf className="w-5 h-5 text-[#a3e635]" />
          ภารกิจวันนี้
          <Leaf className="w-5 h-5 text-[#a3e635] -scale-x-100" />
        </h2>
        <div className="flex flex-wrap justify-center gap-2 my-2">
          <span className="px-3.5 py-1 rounded-full bg-[#ddf5e6] text-[#08783e] text-xs font-extrabold">
            เลือก {goal.target_count} จาก {missions.length}
          </span>
          <span className="inline-flex items-center gap-1 px-3.5 py-1 rounded-full bg-gradient-to-br from-[#ffe27a] to-[#ffc83d] text-[#073d25] text-xs font-extrabold">
            <Gift className="w-3.5 h-3.5" /> +{goal.bonus_xp} XP
          </span>
        </div>
        <p className="text-xs font-bold text-[#4d6b5b]">
          ลงมือทำอย่างน้อย 1 ข้อ · สำเร็จแล้ว {goal.display_completed}/{goal.target_count} · รีเซ็ต 00:00 น.
        </p>
        {goal.needs_action_for_bonus ? (
          <div className="mt-2 p-3 rounded-2xl bg-[#fff8df] border border-[#ffd970] text-xs font-bold text-[#6b4800]">
            ต้องทำ Action Quest อย่างน้อย 1 ข้อเพื่อปลดล็อกโบนัส +{goal.bonus_xp} XP!
          </div>
        ) : null}
      </div>

      <div className="flex flex-col gap-3">
        {groups.map((g) => {
          const GroupIcon = g.icon;
          const list = missions.filter((m) => m.mission_type === g.key);
          if (!list.length) return null;
          return (
            <section key={g.key} className={`rounded-[22px] p-3 border-[1.5px] flex flex-col gap-2 ${g.boxCls}`}>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/90 text-xs font-extrabold text-[#073d25]">
                  <GroupIcon className="w-3.5 h-3.5" /> {g.label}
                </span>
                <span className="text-[11px] font-bold text-[#4d6b5b]">{g.hint}</span>
              </div>
              {list.map((m) => {
                const done = m.status === "COMPLETED";
                const featured = m.daily_mission_id === featuredId;
                return (
                  <button
                    key={m.daily_mission_id}
                    type="button"
                    onClick={() => setDetail(m)}
                    className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-[17px] bg-white text-left shadow-xs border-2 transition active:scale-[0.985] ${
                      featured
                        ? "border-[#a3e635] ring-2 ring-[#a3e635]/30"
                        : done
                        ? "border-[#b7e4c4] bg-[#f7fcf8]"
                        : "border-transparent"
                    }`}
                  >
                    <span className={`w-10 h-10 rounded-xl grid place-items-center shrink-0 ${g.iconBg}`}>
                      <QuestRowIcon mission={m} />
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-bold text-[#073d25] leading-snug">{m.title}</span>
                      <span className="block text-[11px] text-[#4d6b5b] mt-0.5">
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
                        <span className="px-2.5 py-1 rounded-full bg-gradient-to-br from-[#ffe58f] to-[#ffc83d] text-[#073d25] text-[11px] font-extrabold">
                          +{m.effective_xp_reward} XP
                        </span>
                        <ChevronRight className="w-4 h-4 text-[#718f7e]" />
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
        disabled={goal.swaps_remaining <= 0}
        onClick={() => setSwapPickerOpen(true)}
        className="w-full min-h-[52px] rounded-[18px] bg-white border-[1.5px] border-[#08783e] text-[#073d25] font-extrabold text-sm flex items-center justify-center gap-2 disabled:opacity-50"
      >
        <Repeat2 className="w-5 h-5" /> เปลี่ยนภารกิจ {goal.swaps_remaining}/{rules.max_daily_swaps}
      </button>

      {/* Mission Detail Modal */}
      {detail ? (
        <div
          className="fixed inset-0 z-[90] bg-[#073d25]/45 flex items-center justify-center p-4"
          onClick={(e) => e.target === e.currentTarget && setDetail(null)}
        >
          <div className="w-full max-w-[430px] bg-white rounded-[26px] p-5 shadow-2xl animate-pop">
            <div className="flex items-center justify-between mb-2">
              <span className="px-3 py-1 rounded-full bg-[#edf6ec] text-[#08783e] text-xs font-bold">
                {detail.mission_type === "DISCOVERY" ? "สำรวจ" : detail.mission_type === "KNOWLEDGE" ? "เรียนรู้" : "ลงมือทำ"}
              </span>
              <button type="button" onClick={() => setDetail(null)} className="w-9 h-9 rounded-full bg-[#edf6ec] grid place-items-center">
                <X className="w-4 h-4" />
              </button>
            </div>
            <h3 className="text-lg font-extrabold text-[#073d25]">{detail.title}</h3>
            <p className="text-sm text-[#4d6b5b] mt-1">{detail.description}</p>
            <div className="bg-[#edf6ec] rounded-2xl p-3 mt-3 text-xs text-[#073d25] space-y-1">
              <div>
                <strong>วิธีทำ:</strong> {detail.how_to}
              </div>
              <div>
                <strong>ตรวจสอบ:</strong>{" "}
                {detail.verification_method === "scan"
                  ? "AI Scanner"
                  : detail.verification_method === "quiz"
                  ? "ควิซ 4 ตัวเลือก"
                  : "Self Reported"}
              </div>
            </div>
            {detail.impact ? (
              <div className="flex flex-wrap gap-3 p-2.5 rounded-2xl bg-[#f2fce6] text-xs font-bold text-[#073d25] mt-2">
                <span>~{fmt(detail.impact.est_kwh_saved, 3)} kWh</span>
                <span>~{fmt(detail.impact.est_baht_saved, 2)} บาท</span>
                <span>~{fmt(detail.impact.est_co2_saved, 3)} kgCO2eq</span>
              </div>
            ) : null}
            <a
              href={detail.source_url}
              target="_blank"
              rel="noopener noreferrer"
              className="block text-[11px] text-[#08783e] underline mt-2 mb-4"
            >
              อ้างอิง: {detail.source_title} ({detail.source_file})
            </a>
            {detail.status === "COMPLETED" ? (
              <button
                type="button"
                disabled
                className="w-full py-3 rounded-2xl bg-[#edf6ec] text-[#08783e] font-bold text-sm flex items-center justify-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4" /> ทำภารกิจนี้สำเร็จแล้ว
              </button>
            ) : (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const m = detail;
                    setDetail(null);
                    if (m.mission_type === "DISCOVERY") {
                      router.push(`/scan?mission=${m.daily_mission_id}`);
                    } else if (m.mission_type === "KNOWLEDGE") {
                      setSelectedQuizIdx(null);
                      setQuizFeedback(null);
                      setQuizMission(m);
                    } else {
                      setHoursInput(String(m.impact?.est_hours_saved || 1));
                      setNoteInput("");
                      setActionMission(m);
                    }
                  }}
                  className="flex-1 py-3 rounded-2xl btn-3d-green text-white font-bold text-sm"
                >
                  {detail.mission_type === "DISCOVERY"
                    ? "เปิดกล้องสแกน"
                    : detail.mission_type === "KNOWLEDGE"
                    ? "เริ่มทำควิซ"
                    : "รายงานผลภารกิจ"}{" "}
                  (+{detail.effective_xp_reward} XP)
                </button>
                <button
                  type="button"
                  disabled={goal.swaps_remaining <= 0 || busy}
                  onClick={() => void handleSwap(detail.daily_mission_id)}
                  className="px-4 py-3 rounded-2xl bg-[#edf6ec] text-[#073d25] border border-[#d9eadb] disabled:opacity-50"
                  title="เปลี่ยนภารกิจฟรี"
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
        <div className="fixed inset-0 z-[95] bg-[#073d25]/45 flex items-center justify-center p-4">
          <div className="w-full max-w-[430px] bg-white rounded-[26px] p-5 shadow-2xl animate-pop">
            <div className="flex items-center justify-between mb-2">
              <h3 className="flex items-center gap-1.5 text-base font-extrabold text-[#073d25]">
                <Zap className="w-5 h-5 text-[#08783e]" /> รายงานผลการลงมือทำ
              </h3>
              <button type="button" onClick={() => setActionMission(null)} className="w-9 h-9 rounded-full bg-[#edf6ec] grid place-items-center">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="font-bold text-sm text-[#073d25]">{actionMission.title}</p>
            <div className="p-2.5 rounded-2xl bg-[#e6f8ff] text-xs text-[#0b4f6c] my-3">
              บันทึกสถานะ <strong>Self Reported</strong> — ผลประหยัดจะแยกอยู่ในกลุ่ม <strong>Estimated Impact</strong>
            </div>
            {actionMission.impact ? (
              <div className="mb-3">
                <label className="block text-xs font-bold text-[#073d25] mb-1">จำนวนชั่วโมงที่ลดลงจริง (ชม.)</label>
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  max="24"
                  value={hoursInput}
                  onChange={(e) => setHoursInput(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-2xl border border-[#d9eadb] text-sm"
                />
                <span className="text-[11px] text-[#718f7e]">{actionMission.impact.impact_note}</span>
              </div>
            ) : null}
            <div className="mb-4">
              <label className="block text-xs font-bold text-[#073d25] mb-1">บันทึกเพิ่มเติม (ไม่บังคับ)</label>
              <input
                type="text"
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="เช่น ปิดไฟห้องนอนตั้งแต่ 10 โมง"
                className="w-full min-h-[44px] px-3 rounded-2xl border border-[#d9eadb] text-sm"
              />
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleActionSubmit()}
              className="w-full py-3 rounded-2xl btn-3d-green text-white font-bold text-sm disabled:opacity-60"
            >
              {busy ? "กำลังบันทึก..." : `ยืนยันทำภารกิจสำเร็จ (+${actionMission.xp_reward} XP)`}
            </button>
          </div>
        </div>
      ) : null}

      {/* Quiz Modal */}
      {quizMission && quizMission.quiz ? (
        <div className="fixed inset-0 z-[95] bg-[#073d25]/45 flex items-center justify-center p-4">
          <div className="w-full max-w-[430px] max-h-[90vh] overflow-y-auto bg-white rounded-[26px] p-5 shadow-2xl animate-pop">
            <div className="flex items-center justify-between mb-2">
              <span className="px-3 py-1 rounded-full bg-[#f2edff] text-[#5432a8] text-xs font-bold">ควิซความรู้พลังงาน</span>
              <button type="button" onClick={() => setQuizMission(null)} className="w-9 h-9 rounded-full bg-[#edf6ec] grid place-items-center">
                <X className="w-4 h-4" />
              </button>
            </div>
            <h3 className="text-base font-extrabold text-[#073d25] mb-3">{quizMission.quiz.question_th}</h3>
            <div className="space-y-2">
              {quizMission.quiz.options.map((opt, idx) => {
                let cls = "border-[#d9eadb] bg-white";
                if (quizFeedback) {
                  if (idx === quizFeedback.correctIndex) cls = "border-[#08783e] bg-[#d5f5e0] text-[#073d25]";
                  else if (idx === selectedQuizIdx && !quizFeedback.isCorrect) cls = "border-[#dc4c4c] bg-[#ffecec] text-[#8f1d1d]";
                } else if (idx === selectedQuizIdx) {
                  cls = "border-[#08783e] bg-[#e2f5ea]";
                }
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={!!quizFeedback}
                    onClick={() => setSelectedQuizIdx(idx)}
                    className={`w-full text-left px-3.5 py-3 rounded-2xl border-[1.5px] text-sm font-semibold flex items-center gap-2.5 ${cls}`}
                  >
                    <span className="px-2 py-0.5 rounded-full bg-[#eff3f0] text-[#4d6b5b] text-xs font-bold">
                      {String.fromCharCode(65 + idx)}
                    </span>
                    <span>{opt}</span>
                  </button>
                );
              })}
            </div>
            {quizFeedback ? (
              <div
                className={`mt-3 p-3 rounded-2xl text-xs border ${
                  quizFeedback.isCorrect
                    ? "bg-[#e3f9eb] border-[#9be0b5] text-[#073d25]"
                    : "bg-[#ffecec] border-[#f5c2c2] text-[#7f1d1d]"
                }`}
              >
                <strong>{quizFeedback.isCorrect ? "ถูกต้อง!" : "ยังไม่ถูกนะ"}</strong>
                <p className="mt-1">{quizFeedback.explanation}</p>
                <a href={quizFeedback.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline mt-1 block">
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
                    showReward({
                      title: "ตอบถูกสุดยอด!",
                      subtitle: m.title,
                      xpAwarded: fb.xpAwarded,
                      bonusXp: fb.bonusXp,
                      achievements: fb.achievements || [],
                    });
                    void load();
                  } else {
                    setSelectedQuizIdx(null);
                    setQuizFeedback(null);
                  }
                } else {
                  void handleQuizSubmit();
                }
              }}
              className="w-full py-3 rounded-2xl btn-3d-green text-white font-bold text-sm mt-3 disabled:opacity-50"
            >
              {quizFeedback
                ? quizFeedback.isCorrect
                  ? "ปิดและรับรางวัล"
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
          className="fixed inset-0 z-[95] bg-[#073d25]/45 flex items-center justify-center p-4"
          onClick={(e) => e.target === e.currentTarget && setSwapPickerOpen(false)}
        >
          <div className="w-full max-w-[430px] bg-white rounded-[26px] p-5 shadow-2xl animate-pop">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-base font-extrabold text-[#073d25]">เลือกภารกิจที่ต้องการเปลี่ยน</h3>
              <button type="button" onClick={() => setSwapPickerOpen(false)} className="w-9 h-9 rounded-full bg-[#edf6ec] grid place-items-center">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#4d6b5b] mb-3">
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
                    className="flex items-center justify-between p-3 rounded-2xl border border-[#d9eadb] hover:border-[#08783e] text-left"
                  >
                    <span className="text-sm font-bold text-[#073d25]">{m.title}</span>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#edf6ec] text-xs font-bold text-[#08783e]">เปลี่ยน</span>
                  </button>
                ))}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
