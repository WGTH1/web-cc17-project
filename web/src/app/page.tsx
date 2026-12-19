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
    return <div className="cosmic-glass rounded-[24px] p-6 text-center text-sm text-[#ff9b9b] font-bold">{error}</div>;
  }

  if (!data) {
    return (
      <div className="flex flex-col items-center justify-center py-16 gap-3 text-[#e9d5ff] font-semibold">
        <img src="/assets/space-bird-jetpack.png" alt="น้องคูเอส" className="w-28 animate-float" />
        <p>กำลังออกบินสู่เกาะพลังงานอวกาศ...</p>
      </div>
    );
  }

  const { user, daily_goal: goal, streak, recommendation: rec, impact_preview: imp, ecodex_progress: dex } = data;
  const remaining = Math.max(0, goal.target_count - goal.display_completed);

  return (
    <>
      {/* Cosmic Galaxy Hero Banner with Angry-Birds Style Jetpack Space Bird */}
      <section className="relative rounded-[24px] sm:rounded-[26px] overflow-hidden min-h-[220px] sm:min-h-[250px] md:min-h-[275px] lg:min-h-[300px] border-[1.5px] border-[#a78bfa]/40 shadow-[0_14px_38px_rgba(6,0,22,0.6)]">
        <img src="/assets/space-hero-bg.jpg" alt="ห้วงอวกาศ Click Camp 17" className="absolute inset-0 w-full h-full object-cover" />
        <div className="relative z-10 flex justify-between items-center gap-2 p-3 sm:p-4">
          <span className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-full bg-[#190a36]/80 border border-[#a78bfa]/40 text-[#ffeb7a] text-[11px] sm:text-xs font-bold backdrop-blur-xs truncate max-w-[65%]">
            <Sparkles className="w-3.5 h-3.5 shrink-0" /> <span className="truncate">{user.display_name}</span>
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1 rounded-xl bg-[#2a1058]/85 border border-[#ffc83d]/60 text-[#ffeb7a] text-[11px] sm:text-xs font-extrabold backdrop-blur-xs shrink-0 whitespace-nowrap">
            <Flame className="w-3.5 h-3.5 text-[#ffc83d]" /> {streak.current_streak} วัน
          </span>
        </div>
        <div className="relative z-10 flex items-end px-3 sm:px-4 pb-3 min-h-[168px] sm:min-h-[195px] md:min-h-[220px] lg:min-h-[240px]">
          <img
            src="/assets/space-bird-jetpack.png"
            alt="น้องคูเอส นกอวกาศ"
            className="w-[136px] sm:w-[164px] md:w-[190px] lg:w-[215px] max-w-[52%] ml-1 md:ml-6 lg:ml-10 drop-shadow-[0_16px_26px_rgba(0,0,0,0.55)] animate-float"
          />
        </div>
        <div className="absolute left-3 sm:left-3.5 bottom-3 z-20 px-3 sm:px-4 py-1 rounded-full bg-gradient-to-b from-[#6d28d9] to-[#2e1065] text-[#ffeb7a] font-display font-black text-sm sm:text-base border-2 border-[#ffc83d] shadow-[0_4px_16px_rgba(255,200,61,0.35)]">
          Lv. {user.level.level}
        </div>
        <div className="absolute right-3 sm:right-3.5 bottom-3.5 z-20 px-2.5 sm:px-3 py-1 rounded-full bg-[#190a36]/85 border border-[#a78bfa]/40 text-[#f8f1ff] text-[11px] sm:text-xs font-extrabold">
          {user.level.level_xp}/{user.level.level_span} XP
        </div>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-[1.15fr_1fr] gap-3.5 lg:gap-4 items-stretch">
        {/* Crisp Lavender-White Daily Goal Card (pops vividly on purple space!) */}
        <section className="cosmic-light-card rounded-[24px] p-4 sm:p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-extrabold text-[#1f0d45]">เป้าหมายวันนี้</h2>
            <strong className="font-display text-xl text-[#1f0d45]">
              {goal.display_completed}/{goal.target_count}
            </strong>
          </div>
          <div className="grid grid-cols-3 gap-2 my-3">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className={`h-3.5 rounded-full border transition-all ${
                  i < goal.display_completed
                    ? "bg-gradient-to-r from-[#16a34a] via-[#4ade80] to-[#a3e635] border-[#15803d] shadow-sm"
                    : "bg-[#e3daf5] border-[#d0c3ec]"
                }`}
              />
            ))}
          </div>
          <Link
            href="/quests"
            className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-[18px] bg-gradient-to-r from-[#fff5d1] to-[#fffbeb] border-[1.5px] border-[#ffc83d] text-[#1f0d45] font-extrabold text-sm active:scale-[0.98] transition"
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
              <span className="px-2.5 py-0.5 rounded-full bg-[#ffc83d] text-[#1c0b3d] text-xs font-extrabold">
                +{goal.bonus_xp} XP
              </span>
              <ChevronRight className="w-4 h-4 text-[#b47a00]" />
            </span>
          </Link>
        </section>

        {/* Recommendation Strip + Glossy GOLDEN 3D CTA Button */}
        <div className="flex flex-col gap-3">
          <section className="cosmic-light-card flex items-center gap-3 p-3.5 rounded-[22px]">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#fef3c7] to-[#dcfce7] text-[#08783e] grid place-items-center shrink-0 border border-[#bbf7d0]">
              <Lightbulb className="w-6 h-6" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-[11px] font-bold text-[#5b2bb5]">น้องคูเอสแนะนำ</div>
              <div className="font-extrabold text-sm text-[#1f0d45] leading-snug">{rec.title}</div>
              <div className="flex flex-wrap items-center gap-2 mt-1">
                <a
                  href={rec.source_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#08783e] hover:underline"
                >
                  {shortSourceLabel(rec.source_file)} <ExternalLink className="w-3 h-3" />
                </a>
                <button
                  type="button"
                  onClick={openCoach}
                  className="px-2.5 py-0.5 rounded-full bg-[#ede9fe] text-[#5b2bb5] text-[11px] font-bold"
                >
                  ถาม AI Coach
                </button>
              </div>
            </div>
          </section>

          <Link
            href="/quests"
            className="w-full min-h-[56px] rounded-[20px] btn-3d-gold text-base flex items-center justify-center gap-2"
          >
            <CheckSquare className="w-5 h-5 stroke-[2.5]" /> เลือกภารกิจ
          </Link>
        </div>
      </div>

      {/* Cosmic Glass Impact Preview */}
      <section className="cosmic-glass rounded-[22px] p-4">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-white">
            <Leaf className="w-5 h-5 text-[#a3e635]" /> ภาพรวมผลกระทบ (Estimated)
          </h2>
          <Link
            href="/impact"
            className="px-3 py-1.5 rounded-xl bg-[#4c1d95]/85 text-[#ffeb7a] text-xs font-bold border border-[#a78bfa]/40 whitespace-nowrap shrink-0"
          >
            ดูทั้งหมด
          </Link>
        </div>
        <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5 md:gap-3">
          <div className="bg-[#1b0b3c]/75 rounded-2xl p-2 sm:p-3 md:p-4 text-center border border-[#a78bfa]/25">
            <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-[#a3e635]/20 text-[#a3e635] grid place-items-center mx-auto mb-1">
              <Zap className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </div>
            <div className="font-display font-black text-sm sm:text-base md:text-lg text-white">{fmt(imp.estimated.kwh, 2)}</div>
            <div className="text-[10px] sm:text-[11px] text-[#d8cef2] whitespace-nowrap">kWh ประเมิน</div>
          </div>
          <div className="bg-[#1b0b3c]/75 rounded-2xl p-2 sm:p-3 md:p-4 text-center border border-[#a78bfa]/25">
            <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-[#ffc83d]/20 text-[#ffc83d] grid place-items-center mx-auto mb-1">
              <Coins className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </div>
            <div className="font-display font-black text-sm sm:text-base md:text-lg text-[#ffeb7a]">{fmt(imp.estimated.baht, 2)}</div>
            <div className="text-[10px] sm:text-[11px] text-[#d8cef2] whitespace-nowrap">บาทประเมิน</div>
          </div>
          <div className="bg-[#1b0b3c]/75 rounded-2xl p-2 sm:p-3 md:p-4 text-center border border-[#a78bfa]/25">
            <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-[#77d6ff]/20 text-[#77d6ff] grid place-items-center mx-auto mb-1">
              <CloudOff className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </div>
            <div className="font-display font-black text-sm sm:text-base md:text-lg text-[#77d6ff]">{fmt(imp.estimated.co2_kg, 2)}</div>
            <div className="text-[10px] sm:text-[11px] text-[#d8cef2] whitespace-nowrap">kgCO2eq</div>
          </div>
        </div>
        {imp.meter_bill ? (
          <div className="mt-3 flex items-start gap-2 p-2.5 rounded-2xl bg-[#164e63]/50 border border-[#67e8f9]/40 text-xs text-[#cffafe]">
            <FileCheck2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              รอบบิล {imp.meter_bill.period_label} ({imp.meter_bill.evidence_level}):{" "}
              {imp.meter_bill.reduction_percent >= 0 ? "ลดลง" : "เพิ่มขึ้น"} {fmt(Math.abs(imp.meter_bill.reduction_percent), 2)}% (
              {fmt(imp.meter_bill.saved_kwh, 1)} kWh)
            </span>
          </div>
        ) : (
          <p className="text-[11px] text-[#c4b5fd] mt-2.5">
            อ้างอิง {imp.constants.emission_factor} kgCO2eq/kWh และ {imp.constants.reference_price} บาท/kWh จาก{" "}
            {imp.constants.source_file}
          </p>
        )}
      </section>

      {/* EcoDex + Judge Demo Impact */}
      <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2.5 sm:gap-3">
        <Link href="/ecodex" className="cosmic-glass rounded-[20px] p-3.5 block hover:border-[#a3e635]/60 transition">
          <div className="flex items-center justify-between">
            <span className="px-2.5 py-0.5 rounded-full bg-[#38bdf8]/25 text-[#7dd3fc] text-[11px] font-bold">EcoDex</span>
            <ChevronRight className="w-4 h-4 text-[#c4b5fd]" />
          </div>
          <div className="font-display font-black text-xl text-white mt-1.5">
            {dex.discovered}/{dex.total_categories}
          </div>
          <div className="text-xs text-[#d8cef2]">หมวดเบอร์ 5 ที่ค้นพบ</div>
        </Link>

        <Link
          href="/demo-impact"
          className="rounded-[20px] p-3.5 bg-gradient-to-br from-[#6d4200]/80 to-[#4a2600]/85 border-[1.5px] border-[#ffc83d]/70 shadow-lg block hover:brightness-110 transition"
        >
          <div className="flex items-center justify-between">
            <span className="px-2.5 py-0.5 rounded-full bg-[#ffc83d] text-[#1c0b3d] text-[11px] font-extrabold">สำหรับกรรมการ</span>
            <ChevronRight className="w-4 h-4 text-[#ffeb7a]" />
          </div>
          <div className="font-extrabold text-base text-[#ffeb7a] mt-2">Demo Impact</div>
          <div className="text-xs text-[#fef3c7]">วิเคราะห์ 30 ครัวเรือน กฟผ.</div>
        </Link>
      </div>
    </>
  );
}
