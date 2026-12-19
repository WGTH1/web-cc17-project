"use client";

import {
  CheckSquare,
  ChevronRight,
  CloudOff,
  Coins,
  ExternalLink,
  FileCheck2,
  Flame,
  Gift,
  Leaf,
  Lightbulb,
  Sparkles,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useApp } from "@/components/AppContext";
import { ecoApi } from "@/lib/api";
import { fmt, shortSourceLabel } from "@/lib/format";
import type { HomeResponse } from "@/lib/types";

export default function HomePage() {
  const { setTotalXp, openCoach, showOnboarding } = useApp();
  const [data, setData] = useState<HomeResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (showOnboarding) return;
    let active = true;
    ecoApi
      .getHome()
      .then((res) => {
        if (!active) return;
        setData(res);
        setTotalXp(res.user.level.total_xp);
      })
      .catch((e) => {
        if (active) setError((e as Error).message);
      });
    return () => {
      active = false;
    };
  }, [setTotalXp, showOnboarding]);

  if (error) {
    return (
      <div className="bg-white rounded-[24px] p-6 text-center shadow-md border border-[#d9eadb] text-sm text-[#dc4c4c] font-bold">
        {error}
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex flex-col items-center justify-center py-16 gap-3 text-[#4d6b5b] font-semibold">
        <img src="/assets/mascot-bird.png" alt="น้องคูเอส" className="w-24 animate-float" />
        <p>กำลังโหลดหน้าหลัก...</p>
      </div>
    );
  }

  const { user, daily_goal: goal, streak, recommendation: rec, impact_preview: imp, ecodex_progress: dex } = data;
  const remaining = Math.max(0, goal.target_count - goal.display_completed);

  return (
    <>
      {/* Lush Full-Bleed Eco Island Hero */}
      <section className="relative rounded-[26px] overflow-hidden min-h-[235px] lg:min-h-[268px] bg-gradient-to-b from-[#5ccdff] via-[#c4f0ff] to-[#dcf5dc] shadow-[0_14px_32px_rgba(8,120,62,0.16)]">
        <img src="/assets/eco-island.jpg" alt="เกาะพลังงานธรรมชาติ" className="absolute inset-0 w-full h-full object-cover" />
        <div className="relative z-10 flex justify-between items-center p-3.5">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/90 text-[#08783e] text-xs font-bold shadow-sm">
            <Sparkles className="w-3.5 h-3.5" /> {user.display_name}
          </span>
          <span className="inline-flex items-center gap-1 px-3 py-1 rounded-xl bg-[#fff8df] border border-[#ffe08a] text-[#b47a00] text-xs font-extrabold shadow-sm">
            <Flame className="w-3.5 h-3.5" /> {streak.current_streak} วัน
          </span>
        </div>
        <div className="relative z-10 flex items-end px-4 pb-3 min-h-[180px] lg:min-h-[205px]">
          <img
            src="/assets/mascot-bird.png"
            alt="น้องคูเอส มาสคอต"
            className="w-[148px] lg:w-[185px] max-w-[46%] ml-1 lg:ml-6 drop-shadow-[0_12px_18px_rgba(7,61,37,0.25)] animate-float"
          />
        </div>
        <div className="absolute left-3.5 bottom-3 z-20 px-4 py-1 rounded-full bg-gradient-to-b from-[#0d924d] to-[#073d25] text-white font-display font-black text-base border-[2.5px] border-white shadow-lg">
          Lv. {user.level.level}
        </div>
        <div className="absolute right-3.5 bottom-3.5 z-20 px-3 py-1 rounded-full bg-white/90 text-[#073d25] text-xs font-extrabold shadow-sm">
          {user.level.level_xp}/{user.level.level_span} XP
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_1fr] gap-3.5 lg:gap-4">
        {/* Daily Goal Card with 3-Segment Green Bar */}
        <section className="bg-white rounded-[22px] p-4.5 shadow-[0_10px_28px_rgba(7,61,37,0.08)] border border-[#d9eadb]/80">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-extrabold text-[#073d25]">เป้าหมายวันนี้</h2>
            <strong className="font-display text-xl text-[#073d25]">
              {goal.display_completed}/{goal.target_count}
            </strong>
          </div>
          <div className="grid grid-cols-3 gap-2 my-3">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className={`h-3.5 rounded-full border transition-all ${
                  i < goal.display_completed
                    ? "bg-gradient-to-r from-[#08783e] via-[#22c55e] to-[#a3e635] border-[#16a34a] shadow-sm"
                    : "bg-[#e1efe3] border-[#d1e6d4]"
                }`}
              />
            ))}
          </div>
          <Link
            href="/quests"
            className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-[18px] bg-gradient-to-r from-[#fff5d1] to-[#fffbeb] border-[1.5px] border-[#ffd666] text-[#073d25] font-extrabold text-sm active:scale-[0.98] transition"
          >
            <span className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#ffd666] to-[#f59e0b] text-white grid place-items-center shrink-0">
                <Gift className="w-4 h-4" />
              </span>
              <span>
                {goal.bonus_claimed
                  ? "รับโบนัสประจำวันแล้ว!"
                  : remaining > 0
                  ? `ทำอีก ${remaining} ภารกิจ`
                  : "ทำ Action Quest 1 ข้อ"}
              </span>
            </span>
            <span className="flex items-center gap-1 shrink-0">
              <span className="px-2.5 py-0.5 rounded-full bg-[#ffc83d] text-[#073d25] text-xs font-extrabold">
                +{goal.bonus_xp} XP
              </span>
              <ChevronRight className="w-4 h-4 text-[#b47a00]" />
            </span>
          </Link>
        </section>

        {/* Recommendation Banner + Chunky Green CTA */}
        <div className="flex flex-col gap-3">
          <section className="flex items-center gap-3 p-3.5 rounded-[22px] bg-gradient-to-br from-[#d7f5e5] via-[#eefbe8] to-[#fff3c4] border-[1.5px] border-[#c6ebd3] shadow-sm">
            <img src="/assets/mascot-bird.png" alt="น้องคูเอสแนะนำ" className="w-[70px] shrink-0 drop-shadow-md" />
            <div className="flex-1 min-w-0">
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#08783e]">
                <Lightbulb className="w-3.5 h-3.5" /> น้องคูเอสแนะนำ
              </span>
              <div className="mt-1 px-3 py-1 rounded-xl bg-white/95 text-[#073d25] font-extrabold text-sm shadow-xs leading-snug">
                {rec.title}
              </div>
              <div className="flex flex-wrap items-center gap-2 mt-2">
                <a
                  href={rec.source_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#08783e] hover:underline"
                >
                  {shortSourceLabel(rec.source_file)} <ExternalLink className="w-3 h-3" />
                </a>
                <button
                  type="button"
                  onClick={openCoach}
                  className="px-2.5 py-0.5 rounded-full bg-white border border-[#d9eadb] text-[11px] font-bold text-[#4d6b5b]"
                >
                  ถาม AI Coach
                </button>
              </div>
            </div>
          </section>

          <Link
            href="/quests"
            className="w-full min-h-[54px] rounded-[18px] btn-3d-green text-white font-extrabold text-base flex items-center justify-center gap-2"
          >
            <CheckSquare className="w-5 h-5" /> เลือกภารกิจ
          </Link>
        </div>
      </div>

      {/* Impact Preview */}
      <section className="bg-white rounded-[22px] p-4.5 shadow-[0_10px_28px_rgba(7,61,37,0.08)] border border-[#d9eadb]/80">
        <div className="flex items-center justify-between mb-3">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-[#073d25]">
            <Leaf className="w-5 h-5 text-[#08783e]" /> ภาพรวมผลกระทบ (Estimated)
          </h2>
          <Link
            href="/impact"
            className="px-3 py-1.5 rounded-xl bg-[#edf6ec] text-[#073d25] text-xs font-bold border border-[#d9eadb] whitespace-nowrap shrink-0"
          >
            ดูทั้งหมด
          </Link>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <div className="bg-[#edf6ec] rounded-2xl p-3 text-center border border-[#d9eadb]/70">
            <div className="w-7 h-7 rounded-lg bg-white text-[#08783e] grid place-items-center mx-auto mb-1">
              <Zap className="w-4 h-4" />
            </div>
            <div className="font-display font-black text-base text-[#073d25]">{fmt(imp.estimated.kwh, 2)}</div>
            <div className="text-[11px] text-[#4d6b5b]">kWh ประเมิน</div>
          </div>
          <div className="bg-[#edf6ec] rounded-2xl p-3 text-center border border-[#d9eadb]/70">
            <div className="w-7 h-7 rounded-lg bg-white text-[#b47a00] grid place-items-center mx-auto mb-1">
              <Coins className="w-4 h-4" />
            </div>
            <div className="font-display font-black text-base text-[#073d25]">{fmt(imp.estimated.baht, 2)}</div>
            <div className="text-[11px] text-[#4d6b5b]">บาทโดยประมาณ</div>
          </div>
          <div className="bg-[#edf6ec] rounded-2xl p-3 text-center border border-[#d9eadb]/70">
            <div className="w-7 h-7 rounded-lg bg-white text-[#179b9c] grid place-items-center mx-auto mb-1">
              <CloudOff className="w-4 h-4" />
            </div>
            <div className="font-display font-black text-base text-[#073d25]">{fmt(imp.estimated.co2_kg, 2)}</div>
            <div className="text-[11px] text-[#4d6b5b]">kgCO2eq ลดได้</div>
          </div>
        </div>
        {imp.meter_bill ? (
          <div className="mt-3 flex items-start gap-2 p-2.5 rounded-2xl bg-[#e6f8ff] border border-[#bee8fa] text-xs text-[#0b4f6c]">
            <FileCheck2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              รอบบิล {imp.meter_bill.period_label} ({imp.meter_bill.evidence_level}):{" "}
              {imp.meter_bill.reduction_percent >= 0 ? "ลดลง" : "เพิ่มขึ้น"} {fmt(Math.abs(imp.meter_bill.reduction_percent), 2)}% (
              {fmt(imp.meter_bill.saved_kwh, 1)} kWh)
            </span>
          </div>
        ) : (
          <p className="text-[11px] text-[#718f7e] mt-2.5">
            อ้างอิง {imp.constants.emission_factor} kgCO2eq/kWh และ {imp.constants.reference_price} บาท/kWh จาก{" "}
            {imp.constants.source_file} (แยกจากผลบิลจริง)
          </p>
        )}
      </section>

      {/* EcoDex + Judge Demo Impact */}
      <div className="grid grid-cols-2 gap-3">
        <Link href="/ecodex" className="bg-white rounded-[20px] p-3.5 shadow-md border border-[#d9eadb]/80 block">
          <div className="flex items-center justify-between">
            <span className="px-2.5 py-0.5 rounded-full bg-[#e6f8ff] text-[#05668d] text-[11px] font-bold">EcoDex</span>
            <ChevronRight className="w-4 h-4 text-[#718f7e]" />
          </div>
          <div className="font-display font-black text-xl text-[#073d25] mt-1.5">
            {dex.discovered}/{dex.total_categories}
          </div>
          <div className="text-xs text-[#4d6b5b]">หมวดเบอร์ 5 ที่ค้นพบ</div>
        </Link>

        <Link
          href="/demo-impact"
          className="rounded-[20px] p-3.5 shadow-md bg-[#fff8df] border-[1.5px] border-[#ffd970] block"
        >
          <div className="flex items-center justify-between">
            <span className="px-2.5 py-0.5 rounded-full bg-[#ffe8a3] text-[#b47a00] text-[11px] font-bold">สำหรับกรรมการ</span>
            <ChevronRight className="w-4 h-4 text-[#b47a00]" />
          </div>
          <div className="font-extrabold text-base text-[#073d25] mt-2">Demo Impact</div>
          <div className="text-xs text-[#4d6b5b]">วิเคราะห์ 30 ครัวเรือน กฟผ.</div>
        </Link>
      </div>
    </>
  );
}
