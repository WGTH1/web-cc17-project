"use client";

import { Award, History, Settings2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/AppContext";
import { EcoIcon } from "@/components/EcoIcon";
import { ecoApi } from "@/lib/api";
import { fmtBangkokDateTime, HOME_TYPES } from "@/lib/format";
import type { MetaStatusResponse, UserData } from "@/lib/types";

export default function ProfilePage() {
  const { applianceOptions, refreshUser, setTotalXp, toast, sessionVersion } = useApp();
  const [prof, setProf] = useState<UserData | null>(null);
  const [xpData, setXpData] = useState<Awaited<ReturnType<typeof ecoApi.getXpHistory>> | null>(null);
  const [meta, setMeta] = useState<MetaStatusResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");
  const [homeType, setHomeType] = useState("หอพัก");
  const [owned, setOwned] = useState<string[]>([]);

  const load = useCallback(async () => {
    try {
      setLoadError(null);
      const [p, x, m] = await Promise.all([ecoApi.getProfile(), ecoApi.getXpHistory(), ecoApi.getMetaStatus()]);
      setProf(p);
      setXpData(x);
      setMeta(m);
      setName(p.display_name);
      setHomeType(p.profile.home_type);
      setOwned(p.appliances.map((a) => a.appliance_th));
      setTotalXp(p.level.total_xp);
    } catch (e) {
      const msg = (e as Error).message || "ไม่สามารถโหลดข้อมูลโปรไฟล์ได้";
      setLoadError(msg);
      toast(msg, "error");
    }
  }, [setTotalXp, toast]);

  useEffect(() => {
    void load();
  }, [load, sessionVersion]);

  if (!prof || !xpData || !meta) {
    if (loadError) {
      return (
        <div className="cosmic-glass rounded-[24px] p-6 text-center text-sm text-[#ff9b9b] font-bold flex flex-col items-center gap-3">
          <span>{loadError}</span>
          <button type="button" onClick={() => void load()} className="px-5 py-2 rounded-2xl btn-3d-gold text-xs">
            ลองโหลดใหม่
          </button>
        </div>
      );
    }
    return <div className="text-center py-16 text-sm text-[#e9d5ff] font-semibold">กำลังโหลดโปรไฟล์...</div>;
  }

  const choices =
    applianceOptions.length > 0
      ? applianceOptions.slice(0, 12)
      : ["หลอดไฟ", "เครื่องปรับอากาศ", "พัดลม", "ตู้เย็น (2 ประตู)", "โทรทัศน์", "หม้อหุงข้าว", "เครื่องซักผ้า", "เครื่องทำน้ำอุ่น"];

  async function save() {
    if (saving) return;
    const cleanName = name.trim();
    if (!cleanName) {
      toast("กรุณาระบุชื่อที่ต้องการแสดง", "error");
      return;
    }
    setSaving(true);
    try {
      await ecoApi.updateProfile({
        display_name: cleanName,
        home_type: homeType,
        appliances: owned.map((n) => ({ appliance_th: n, quantity: 1 })),
      });
      await refreshUser();
      await load();
      toast("บันทึกโปรไฟล์และปรับภารกิจให้ตรงอุปกรณ์แล้ว!");
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.35fr] gap-3.5 items-start">
        <div className="flex flex-col gap-3.5">
          <section className="cosmic-glass rounded-[26px] p-5 text-center relative overflow-hidden">
            <div className="absolute -top-12 -right-12 w-36 h-36 rounded-full bg-[#ffc83d]/20 blur-2xl pointer-events-none" />
            <div className="absolute -bottom-12 -left-12 w-36 h-36 rounded-full bg-[#a3e635]/15 blur-2xl pointer-events-none" />
            <img
              src="/assets/mascot-avatar.jpg"
              alt="อวาตาร์"
              className="relative w-20 h-20 rounded-full mx-auto mb-2.5 border-[3px] border-[#ffc83d] shadow-[0_0_20px_rgba(255,200,61,0.45)] object-cover"
            />
            <h2 className="relative text-xl font-extrabold text-white glow-title">{prof.display_name}</h2>
            <p className="relative text-xs text-[#e9d5ff]/85 mt-0.5 mb-3">
              {prof.profile.home_type} · Level {prof.level.level} · Streak {prof.streak.current_streak} วัน (สูงสุด {prof.streak.longest_streak})
            </p>
            <div className="relative w-full h-3.5 rounded-full bg-[#160930]/80 border border-white/15 overflow-hidden mb-1.5">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#22c55e] via-[#a3e635] to-[#ffc83d] shadow-[0_0_12px_rgba(163,230,53,0.55)]"
                style={{ width: `${prof.level.progress_pct}%` }}
              />
            </div>
            <span className="relative text-[11px] font-semibold text-[#ffe08a]">{prof.level.total_xp} XP รวม (ไม่หัก XP หากไม่ได้เข้าใช้งาน)</span>
          </section>

          <section className="hidden lg:block cosmic-glass rounded-[22px] p-4 border-[#a78bfa]/45">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <strong className="text-xs text-white">สถานะฐานข้อมูล กฟผ. & AI</strong>
              <span className="px-2.5 py-0.5 rounded-full bg-[#fff6d8] text-[#6b4800] text-[10px] font-bold shrink-0">{meta.ai_provider_mode}</span>
            </div>
            <p className="text-[11px] text-[#e9d5ff]/85 leading-relaxed">
              Knowledge: {meta.database_counts.egat_knowledge_total} · ครัวเรือน: {meta.database_counts.egat_households} ({meta.database_counts.egat_appliances} อุปกรณ์) · Carbon Factors:{" "}
              {meta.database_counts.egat_carbon_factors} · {meta.constants.emission_factor} {meta.constants.emission_unit}, {meta.constants.reference_price}{" "}
              {meta.constants.price_unit}
            </p>
            <Link
              href="/demo-impact"
              className="mt-3 block w-full text-center py-2.5 rounded-xl btn-3d-gold text-xs"
            >
              เปิดหน้าวิเคราะห์ 30 ครัวเรือน (/demo-impact)
            </Link>
          </section>
        </div>

        <section className="cosmic-glass rounded-[24px] p-4">
          <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-white mb-3">
            <Settings2 className="w-4 h-4 text-[#a3e635]" /> แก้ไขโปรไฟล์และเครื่องใช้ไฟฟ้า
          </h3>
          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2.5 mb-2.5">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="min-h-[42px] px-3 rounded-xl bg-[#160930]/75 border border-[#a78bfa]/40 text-white placeholder-[#c4b5fd]/60 text-sm focus:outline-none focus:border-[#ffc83d]"
            />
            <select
              value={homeType}
              onChange={(e) => setHomeType(e.target.value)}
              className="min-h-[42px] px-2.5 rounded-xl bg-[#160930]/75 border border-[#a78bfa]/40 text-white text-sm focus:outline-none focus:border-[#ffc83d]"
            >
              {HOME_TYPES.map((ht) => (
                <option key={ht} value={ht} className="bg-[#1c0b3d] text-white">
                  {ht}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mb-3">
            {choices.map((ap) => {
              const active = owned.includes(ap);
              return (
                <button
                  key={ap}
                  type="button"
                  onClick={() => setOwned((prev) => (prev.includes(ap) ? prev.filter((x) => x !== ap) : [...prev, ap]))}
                  className={`px-2.5 py-2.5 rounded-xl border text-xs font-bold transition ${
                    active
                      ? "bg-[#a3e635]/20 border-[#a3e635] text-[#eaffb0] shadow-[0_0_12px_rgba(163,230,53,0.2)]"
                      : "bg-[#160930]/55 border-[#a78bfa]/30 text-[#e9d5ff]/85 hover:border-[#a78bfa]/60"
                  }`}
                >
                  {ap}
                </button>
              );
            })}
          </div>
          <button type="button" disabled={saving} onClick={() => void save()} className="w-full py-3 rounded-2xl btn-3d-gold text-sm disabled:opacity-60">
            {saving ? "กำลังบันทึก..." : "บันทึกการเปลี่ยนแปลง"}
          </button>
        </section>
      </div>

      <section className="cosmic-glass rounded-[24px] p-4">
        <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-white mb-3">
          <Award className="w-4 h-4 text-[#ffc83d]" /> รางวัลความสำเร็จ (Achievements)
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
          {xpData.achievements.map((a) => (
            <div
              key={a.code}
              className={`rounded-2xl p-3 text-center flex flex-col items-center gap-1 ${
                a.unlocked
                  ? "cosmic-light-card"
                  : "bg-[#160930]/50 border border-dashed border-[#a78bfa]/35 opacity-80"
              }`}
            >
              <div
                className={`w-11 h-11 rounded-xl grid place-items-center ${
                  a.unlocked
                    ? "bg-gradient-to-b from-[#ffeb7a] to-[#ffc83d] text-[#1c0b3d] shadow-sm"
                    : "bg-[#2e175c] text-[#c4b5fd]/65"
                }`}
              >
                <EcoIcon name={a.icon_name} className="w-5 h-5" />
              </div>
              <div className={`text-xs font-extrabold ${a.unlocked ? "text-[#1f0d45]" : "text-[#e9d5ff]"}`}>{a.title}</div>
              <div className={`text-[11px] font-semibold ${a.unlocked ? "text-[#08783e]" : "text-[#c4b5fd]/80"}`}>
                {a.unlocked ? "ปลดล็อกแล้ว" : `+${a.xp_bonus} XP`}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="cosmic-glass rounded-[24px] p-4">
        <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-white mb-2">
          <History className="w-4 h-4 text-[#77d6ff]" /> ประวัติ XP (Transaction Ledger)
        </h3>
        {xpData.transactions.length === 0 ? (
          <p className="text-xs text-[#e9d5ff]/75">ยังไม่มีรายการ XP</p>
        ) : (
          <div className="flex flex-col gap-2">
            {xpData.transactions.map((t) => (
              <div key={t.id} className="flex items-center justify-between gap-2 pb-2 border-b border-white/10 last:border-b-0 last:pb-0">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white">{t.description}</div>
                  <div className="text-[11px] text-[#c4b5fd]/80">
                    {fmtBangkokDateTime(t.created_at)} {t.evidence_level ? `· ${t.evidence_level}` : ""}
                  </div>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-gradient-to-b from-[#ffeb7a] to-[#ffc83d] text-[#1c0b3d] text-xs font-extrabold shrink-0">
                  +{t.amount} XP
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="lg:hidden cosmic-glass rounded-[22px] p-3.5 border-[#a78bfa]/45">
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <strong className="text-xs text-white">สถานะฐานข้อมูล กฟผ. & AI</strong>
          <span className="px-2.5 py-0.5 rounded-full bg-[#fff6d8] text-[#6b4800] text-[10px] font-bold shrink-0">{meta.ai_provider_mode}</span>
        </div>
        <p className="text-[11px] text-[#e9d5ff]/85 leading-relaxed">
          Knowledge: {meta.database_counts.egat_knowledge_total} · ครัวเรือน: {meta.database_counts.egat_households} ({meta.database_counts.egat_appliances} อุปกรณ์) · Carbon Factors:{" "}
          {meta.database_counts.egat_carbon_factors} · {meta.constants.emission_factor} {meta.constants.emission_unit}, {meta.constants.reference_price}{" "}
          {meta.constants.price_unit}
        </p>
        <Link
          href="/demo-impact"
          className="mt-3 block w-full text-center py-2.5 rounded-xl btn-3d-gold text-xs"
        >
          เปิดหน้าวิเคราะห์ 30 ครัวเรือน (/demo-impact)
        </Link>
      </section>
    </>
  );
}
