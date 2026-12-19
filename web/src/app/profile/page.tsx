"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { motionOn, setMotion } from "@/lib/motion";
import { useApp } from "@/components/AppContext";
import { EcoIcon } from "@/components/EcoIcon";
import { ecoApi } from "@/lib/api";
import { evidenceLabel, fmtBangkokDateTime, HOME_TYPES } from "@/lib/format";
import type { MetaStatusResponse, UserData } from "@/lib/types";

function MotionSwitch() {
  const [on, setOn] = useState(true);
  useEffect(() => setOn(motionOn()), []);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label="ภาพเคลื่อนไหว"
      className="room-line text-left"
      onClick={() => {
        setMotion(!on);
        setOn(!on);
      }}
    >
      <span>
        ภาพเคลื่อนไหว
        <span className="block text-sm text-mist">{on ? "เปิดอยู่" : "ปิดอยู่"} (จำไว้ในเบราว์เซอร์นี้)</span>
      </span>
      <span aria-hidden="true" className={`w-13 h-8 rounded-full p-1 shrink-0 ${on ? "bg-brand" : "bg-inset"}`}>
        <span className={`block w-6 h-6 rounded-full bg-white transition-transform ${on ? "translate-x-5" : ""}`} />
      </span>
    </button>
  );
}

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
      const msg = (e as Error).message || "โหลดโปรไฟล์ไม่ได้";
      setLoadError(msg);
      toast(msg, "error");
    }
  }, [setTotalXp, toast]);

  useEffect(() => {
    void load();
  }, [load, sessionVersion]);

  if (!prof || !xpData || !meta) {
    return loadError ? (
      <div role="alert" className="surface rounded-2xl p-6 flex flex-col items-center gap-3 text-center">
        <p>{loadError}</p>
        <button type="button" onClick={() => void load()} className="btn-gold">
          ลองใหม่
        </button>
      </div>
    ) : (
      <p role="status" className="py-20 text-center text-mist">
        กำลังโหลดโปรไฟล์…
      </p>
    );
  }

  // Devices already saved stay in the list even if they are not among the first suggestions.
  const choices = [
    ...new Set([
      ...(applianceOptions.length > 0
        ? applianceOptions.slice(0, 12)
        : ["หลอดไฟ", "เครื่องปรับอากาศ", "พัดลม", "ตู้เย็น (2 ประตู)", "โทรทัศน์", "หม้อหุงข้าว", "เครื่องซักผ้า"]),
      ...prof.appliances.map((a) => a.appliance_th),
    ]),
  ];
  const quantity = Object.fromEntries(prof.appliances.map((a) => [a.appliance_th, a.quantity]));

  async function save() {
    if (saving) return;
    const cleanName = name.trim();
    if (!cleanName) {
      toast("ใส่ชื่อก่อนบันทึก", "error");
      return;
    }
    setSaving(true);
    try {
      await ecoApi.updateProfile({
        display_name: cleanName,
        home_type: homeType,
        appliances: owned.map((n) => ({ appliance_th: n, quantity: quantity[n] || 1 })),
      });
      await refreshUser();
      await load();
      toast("บันทึกโปรไฟล์แล้ว");
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setSaving(false);
    }
  }

  const counts = meta.database_counts;

  return (
    <>
      <div className="flex items-center gap-4">
        <img src="/assets/mascot-avatar.jpg" alt="" className="w-20 h-20 rounded-2xl object-cover shrink-0" />
        <div className="min-w-0 flex-1 max-w-[520px]">
          <h1 className="text-2xl font-bold break-words">{prof.display_name}</h1>
          <p className="text-mist tnum">
            เลเวล {prof.level.level} มี {prof.level.total_xp.toLocaleString("th-TH")} XP
            {prof.streak.current_streak > 0 ? ` ทำต่อเนื่อง ${prof.streak.current_streak} วัน` : ""}
          </p>
          <div className="meter" aria-hidden="true">
            <i style={{ width: `${prof.level.progress_pct}%` }} />
          </div>
        </div>
      </div>

      <section className="surface rounded-2xl p-4 sm:p-6">
        <h2 className="text-lg font-bold mb-3">ข้อมูลของคุณ</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <div className="grid sm:grid-cols-2 gap-3">
            <label className="field-label">
              ชื่อที่ให้เรียก
              <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} className="control" />
            </label>
            <label className="field-label">
              ที่พัก
              <select value={homeType} onChange={(e) => setHomeType(e.target.value)} className="control">
                {HOME_TYPES.map((ht) => (
                  <option key={ht} value={ht}>
                    {ht}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <fieldset className="mt-4">
            <legend className="text-sm font-semibold mb-2">เครื่องใช้ที่มี (ใช้เลือกภารกิจให้ตรงกับบ้านคุณ)</legend>
            <div className="flex flex-wrap gap-2">
              {choices.map((ap) => (
                <button
                  key={ap}
                  type="button"
                  aria-pressed={owned.includes(ap)}
                  onClick={() =>
                    setOwned((prev) => (prev.includes(ap) ? prev.filter((x) => x !== ap) : [...prev, ap]))
                  }
                  className="choice"
                >
                  {ap}
                </button>
              ))}
            </div>
          </fieldset>
          <button type="submit" disabled={saving} className="btn-gold mt-5">
            {saving ? "กำลังบันทึก…" : "บันทึก"}
          </button>
        </form>
      </section>

      <div className="grid sm:grid-cols-2 gap-3">
        <MotionSwitch />
        <Link href="/ecodex" className="room-line">
          <span>สมุดสะสม EcoDex</span>
          <ChevronRight className="w-5 h-5" />
        </Link>
      </div>

      <div className="grid md:grid-cols-2 gap-4 items-start">
        <section className="surface rounded-2xl p-4 sm:p-6">
          <h2 className="text-lg font-bold mb-2">ความสำเร็จ</h2>
          <ul className="divide-y divide-line">
            {xpData.achievements.map((a) => (
              <li key={a.code} className="flex items-center gap-3 py-3">
                <EcoIcon name={a.icon_name} className={`w-6 h-6 shrink-0 ${a.unlocked ? "text-gold" : "text-mist"}`} />
                <div className="flex-1 min-w-0">
                  <p className="font-semibold">{a.title}</p>
                  <p className="text-sm text-mist">{a.description}</p>
                </div>
                <span className={`text-sm font-bold shrink-0 ${a.unlocked ? "text-lime" : "text-mist"}`}>
                  {a.unlocked ? "ได้แล้ว" : `${a.xp_bonus} XP`}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="surface rounded-2xl p-4 sm:p-6">
          <h2 className="text-lg font-bold mb-2">ประวัติ XP</h2>
          {xpData.transactions.length === 0 ? (
            <p className="text-mist">ยังไม่มี ทำภารกิจหรือสแกนเครื่องใช้เพื่อรับ XP แรก</p>
          ) : (
            <ul className="divide-y divide-line">
              {xpData.transactions.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="font-semibold">{t.description}</p>
                    <p className="text-sm text-mist">
                      {fmtBangkokDateTime(t.created_at)}
                      {t.evidence_level ? ` (${evidenceLabel(t.evidence_level)})` : ""}
                    </p>
                  </div>
                  <span className="font-bold text-gold shrink-0 tnum">+{t.amount}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="text-sm text-mist">
        <h2 className="text-base font-bold text-snow">ข้อมูล กฟผ. ที่ใช้ในแอป</h2>
        <p className="mt-1">
          ความรู้และคำถาม {counts.egat_knowledge_total} รายการ บ้านตัวอย่าง {counts.egat_households} หลัง{" "}
          {counts.egat_appliances} เครื่อง และค่าคาร์บอน {counts.egat_carbon_factors} รายการ คิดที่{" "}
          {meta.constants.reference_price} {meta.constants.price_unit} และ {meta.constants.emission_factor}{" "}
          {meta.constants.emission_unit}
        </p>
        <Link
          href="/demo-impact"
          className="inline-flex items-center gap-1 min-h-11 text-gold font-bold underline underline-offset-4"
        >
          ดูผลวิเคราะห์บ้านตัวอย่าง <ChevronRight className="w-4 h-4" />
        </Link>
        <p>โปรไฟล์ผูกกับเบราว์เซอร์นี้ ยังย้ายไปเครื่องอื่นหรือกู้คืนไม่ได้</p>
      </section>
    </>
  );
}
