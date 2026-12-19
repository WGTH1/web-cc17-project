"use client";

import { BookOpen, Sparkles, Star } from "lucide-react";
import Link from "next/link";
import { fmt } from "@/lib/format";
import { useApp } from "./AppContext";

export function RewardModal() {
  const { reward, closeReward } = useApp();
  if (!reward) return null;

  const prod = reward.product;
  const stars = prod?.label5_stars != null ? Math.max(0, Math.min(5, prod.label5_stars)) : 0;

  return (
    <div
      className="fixed inset-0 z-[105] bg-[#0b041c]/75 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeReward();
      }}
    >
      <div className="w-full max-w-[430px] max-h-[90dvh] overflow-y-auto cosmic-glass rounded-[28px] p-4 sm:p-5 shadow-2xl animate-pop">
        <div className="text-center py-2">
          <img src="/assets/space-bird-earth.png" alt="น้องคูเอสยินดีด้วย" className="w-28 mx-auto mb-2 animate-float" />
          <h2 className="text-xl font-extrabold text-white glow-title">{reward.title}</h2>
          {reward.subtitle ? <p className="text-sm text-[#e9d5ff] mt-1">{reward.subtitle}</p> : null}
          {reward.xpAwarded > 0 ? (
            <div className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-gradient-to-br from-[#ffeb7a] to-[#ffc83d] text-[#1c0b3d] font-display font-black text-lg shadow-[0_0_24px_rgba(255,200,61,0.5)] mt-2">
              <Sparkles className="w-4 h-4" /> +{reward.xpAwarded} XP
            </div>
          ) : null}
          {reward.bonusXp && reward.bonusXp > 0 ? (
            <div className="mt-2">
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#a3e635] text-[#073d25] text-xs font-extrabold">
                โบนัสประจำวัน +{reward.bonusXp} XP!
              </span>
            </div>
          ) : null}
          {reward.extraNote ? <p className="text-xs text-[#d8cef2] mt-2">{reward.extraNote}</p> : null}
        </div>

        {prod ? (
          <div className="rounded-2xl cosmic-light-card p-3.5 mt-2">
            <div className="flex items-center justify-between">
              <strong className="text-[#1f0d45] text-sm">{prod.category_th}</strong>
              <span className="px-2.5 py-0.5 rounded-full bg-[#5b2bb5] text-white text-[11px] font-bold">EcoDex</span>
            </div>
            {prod.brand || prod.model ? (
              <div className="text-xs text-[#4c3775] mt-1">
                {prod.brand} {prod.model}
              </div>
            ) : null}
            {stars > 0 ? (
              <div className="flex gap-0.5 mt-1.5">
                {Array.from({ length: stars }).map((_, i) => (
                  <Star key={i} className="w-4 h-4 fill-[#ffc83d] text-[#ffc83d]" />
                ))}
              </div>
            ) : null}
            {prod.watt_reference ? (
              <div className="text-xs text-[#4c3775] mt-1">กำลังไฟอ้างอิง: {fmt(prod.watt_reference)} W</div>
            ) : null}
            {prod.baht_per_year_ref ? (
              <div className="text-xs font-bold text-[#08783e]">ค่าไฟอ้างอิงประมาณ: {fmt(prod.baht_per_year_ref, 0)} บาท/ปี</div>
            ) : null}
            {prod.source_url ? (
              <a
                href={prod.source_url}
                target="_blank"
                rel="noopener noreferrer"
                className="block text-[11px] text-[#5b2bb5] font-bold underline mt-1.5"
              >
                ที่มา กฟผ.: {prod.source_note || "กฟผ."}
              </a>
            ) : null}
          </div>
        ) : null}

        {reward.impact ? (
          <div className="flex flex-wrap justify-center gap-4 p-3 rounded-2xl bg-[#1d0b40]/80 border border-[#a3e635]/40 text-xs font-bold text-[#a3e635] mt-2">
            <span>{fmt(reward.impact.saved_kwh, 3)} kWh</span>
            <span className="text-[#ffc83d]">{fmt(reward.impact.saved_baht, 2)} บาท</span>
            <span>{fmt(reward.impact.saved_co2_kg, 3)} kgCO2eq</span>
            <span className="w-full text-center text-[11px] font-medium text-[#e9d5ff]">
              (สถานะ: Estimated / {reward.impact.evidence_level || "SELF_REPORTED"})
            </span>
          </div>
        ) : null}

        {reward.achievements && reward.achievements.length > 0 ? (
          <div className="rounded-2xl bg-[#fff6d8] border border-[#ffe08a] p-3 mt-2 text-xs text-[#5c3b00]">
            <div className="font-extrabold mb-1">ปลดล็อกรางวัลความสำเร็จใหม่!</div>
            {reward.achievements.map((a) => (
              <div key={a.code}>
                • {a.title} (+{a.xp_bonus} XP)
              </div>
            ))}
          </div>
        ) : null}

        <div className="flex gap-2 mt-4">
          {prod ? (
            <Link
              href="/ecodex"
              onClick={closeReward}
              className="flex-1 flex items-center justify-center gap-1.5 py-3 rounded-2xl bg-[#3a1c72] border border-[#a78bfa]/40 text-white font-bold text-sm"
            >
              <BookOpen className="w-4 h-4" /> ดูสมุดสะสม
            </Link>
          ) : null}
          <button
            type="button"
            onClick={closeReward}
            className="flex-1 py-3 rounded-2xl btn-3d-gold text-sm"
          >
            ตกลง
          </button>
        </div>
      </div>
    </div>
  );
}
