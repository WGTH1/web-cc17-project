"use client";

import { Award, History, Settings2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/AppContext";
import { EcoIcon } from "@/components/EcoIcon";
import { ecoApi } from "@/lib/api";
import { HOME_TYPES } from "@/lib/format";
import type { MetaStatusResponse, UserData } from "@/lib/types";

export default function ProfilePage() {
  const { applianceOptions, refreshUser, setTotalXp, toast } = useApp();
  const [prof, setProf] = useState<UserData | null>(null);
  const [xpData, setXpData] = useState<Awaited<ReturnType<typeof ecoApi.getXpHistory>> | null>(null);
  const [meta, setMeta] = useState<MetaStatusResponse | null>(null);
  const [name, setName] = useState("");
  const [homeType, setHomeType] = useState("หอพัก");
  const [owned, setOwned] = useState<string[]>([]);

  const load = useCallback(async () => {
    const [p, x, m] = await Promise.all([ecoApi.getProfile(), ecoApi.getXpHistory(), ecoApi.getMetaStatus()]);
    setProf(p);
    setXpData(x);
    setMeta(m);
    setName(p.display_name);
    setHomeType(p.profile.home_type);
    setOwned(p.appliances.map((a) => a.appliance_th));
    setTotalXp(p.level.total_xp);
  }, [setTotalXp]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!prof || !xpData || !meta) {
    return <div className="text-center py-16 text-sm text-[#4d6b5b] font-semibold">กำลังโหลดโปรไฟล์...</div>;
  }

  const choices =
    applianceOptions.length > 0
      ? applianceOptions.slice(0, 12)
      : ["หลอดไฟ", "เครื่องปรับอากาศ", "พัดลม", "ตู้เย็น (2 ประตู)", "โทรทัศน์", "หม้อหุงข้าว", "เครื่องซักผ้า", "เครื่องทำน้ำอุ่น"];

  async function save() {
    try {
      await ecoApi.updateProfile({
        display_name: name.trim(),
        home_type: homeType,
        appliances: owned.map((n) => ({ appliance_th: n, quantity: 1 })),
      });
      await refreshUser();
      await load();
      toast("บันทึกโปรไฟล์และปรับภารกิจให้ตรงอุปกรณ์แล้ว!");
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  return (
    <>
      <section className="bg-white rounded-[24px] p-5 text-center shadow-md border border-[#d9eadb]/80">
        <img
          src="/assets/mascot-avatar.jpg"
          alt="อวาตาร์"
          className="w-20 h-20 rounded-full mx-auto mb-2.5 border-[3px] border-[#a3e635] object-cover"
        />
        <h2 className="text-xl font-extrabold text-[#073d25]">{prof.display_name}</h2>
        <p className="text-xs text-[#4d6b5b] mt-0.5 mb-3">
          {prof.profile.home_type} · Level {prof.level.level} · Streak {prof.streak.current_streak} วัน (สูงสุด {prof.streak.longest_streak})
        </p>
        <div className="w-full h-3 rounded-full bg-[#e1eee3] overflow-hidden mb-1.5">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#08783e] via-[#1eb85d] to-[#a3e635]"
            style={{ width: `${prof.level.progress_pct}%` }}
          />
        </div>
        <span className="text-[11px] text-[#718f7e]">{prof.level.total_xp} XP รวม (ไม่หัก XP หากไม่ได้เข้าใช้งาน)</span>
      </section>

      <section className="bg-white rounded-[22px] p-4 shadow-md border border-[#d9eadb]/80">
        <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-[#073d25] mb-3">
          <Settings2 className="w-4 h-4 text-[#08783e]" /> แก้ไขโปรไฟล์และเครื่องใช้ไฟฟ้า
        </h3>
        <div className="grid grid-cols-2 gap-2.5 mb-2.5">
          <input value={name} onChange={(e) => setName(e.target.value)} className="min-h-[42px] px-3 rounded-xl border border-[#d9eadb] text-sm" />
          <select value={homeType} onChange={(e) => setHomeType(e.target.value)} className="min-h-[42px] px-2.5 rounded-xl border border-[#d9eadb] text-sm bg-white">
            {HOME_TYPES.map((ht) => (
              <option key={ht} value={ht}>
                {ht}
              </option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-2 mb-3">
          {choices.map((ap) => {
            const active = owned.includes(ap);
            return (
              <button
                key={ap}
                type="button"
                onClick={() => setOwned((prev) => (prev.includes(ap) ? prev.filter((x) => x !== ap) : [...prev, ap]))}
                className={`px-2.5 py-2.5 rounded-xl border text-xs font-bold transition ${
                  active ? "bg-[#e2f7e9] border-[#08783e] text-[#08783e]" : "bg-white border-[#d9eadb] text-[#102a1d]"
                }`}
              >
                {ap}
              </button>
            );
          })}
        </div>
        <button type="button" onClick={() => void save()} className="w-full py-3 rounded-2xl btn-3d-green text-white font-bold text-sm">
          บันทึกการเปลี่ยนแปลง
        </button>
      </section>

      <section className="bg-white rounded-[22px] p-4 shadow-md border border-[#d9eadb]/80">
        <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-[#073d25] mb-3">
          <Award className="w-4 h-4 text-[#b47a00]" /> รางวัลความสำเร็จ (Achievements)
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {xpData.achievements.map((a) => (
            <div
              key={a.code}
              className={`rounded-2xl p-3 text-center border flex flex-col items-center gap-1 ${
                a.unlocked ? "bg-white border-[#d9eadb]" : "bg-[#eff4f0] border-dashed border-[#c7d6c9] opacity-80"
              }`}
            >
              <div
                className={`w-11 h-11 rounded-xl grid place-items-center ${
                  a.unlocked ? "bg-[#fff8df] text-[#b47a00]" : "bg-[#d5dfd7] text-[#7c8f81]"
                }`}
              >
                <EcoIcon name={a.icon_name} className="w-5 h-5" />
              </div>
              <div className="text-xs font-extrabold text-[#073d25]">{a.title}</div>
              <div className="text-[11px] text-[#4d6b5b]">{a.unlocked ? "ปลดล็อกแล้ว" : `+${a.xp_bonus} XP`}</div>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-white rounded-[22px] p-4 shadow-md border border-[#d9eadb]/80">
        <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-[#073d25] mb-2">
          <History className="w-4 h-4 text-[#08783e]" /> ประวัติ XP (Transaction Ledger)
        </h3>
        {xpData.transactions.length === 0 ? (
          <p className="text-xs text-[#718f7e]">ยังไม่มีรายการ XP</p>
        ) : (
          <div className="flex flex-col gap-2">
            {xpData.transactions.map((t) => (
              <div key={t.id} className="flex items-center justify-between gap-2 pb-2 border-b border-[#d9eadb]">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#073d25]">{t.description}</div>
                  <div className="text-[11px] text-[#718f7e]">
                    {t.created_at.slice(0, 16).replace("T", " ")} {t.evidence_level ? `· ${t.evidence_level}` : ""}
                  </div>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-[#fff8df] text-[#b47a00] text-xs font-extrabold shrink-0">
                  +{t.amount} XP
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="bg-[#edf6ec] rounded-[20px] p-3.5 border border-[#d9eadb]">
        <div className="flex items-center justify-between mb-1">
          <strong className="text-xs text-[#073d25]">สถานะฐานข้อมูล กฟผ. & AI</strong>
          <span className="px-2.5 py-0.5 rounded-full bg-[#fff3e0] text-[#b45309] text-[10px] font-bold">{meta.ai_provider_mode}</span>
        </div>
        <p className="text-[11px] text-[#4d6b5b] leading-relaxed">
          Knowledge: {meta.database_counts.egat_knowledge_total} · ครัวเรือน: {meta.database_counts.egat_households} ({meta.database_counts.egat_appliances} อุปกรณ์) · Carbon Factors:{" "}
          {meta.database_counts.egat_carbon_factors} · {meta.constants.emission_factor} {meta.constants.emission_unit}, {meta.constants.reference_price}{" "}
          {meta.constants.price_unit}
        </p>
        <Link
          href="/demo-impact"
          className="mt-2.5 block w-full text-center py-2.5 rounded-xl bg-gradient-to-b from-[#ffd76a] to-[#ffc83d] text-[#073d25] text-xs font-extrabold"
        >
          เปิดหน้าวิเคราะห์ 30 ครัวเรือน (/demo-impact)
        </Link>
      </section>
    </>
  );
}
