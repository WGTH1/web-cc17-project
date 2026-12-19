"use client";

import {
  Calculator,
  CalendarCheck,
  Coins,
  Compass,
  FileCheck2,
  FileText,
  FileUp,
  Leaf,
  Lock,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  Upload,
  X,
} from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/AppContext";
import { ecoApi } from "@/lib/api";
import { evidenceBadgeClass, evidenceLabel, fmt, todayBangkokMonth } from "@/lib/format";
import type { ImpactDashboardResponse } from "@/lib/types";

const MonthlyBillChart = dynamic(() => import("@/components/Charts").then((m) => m.MonthlyBillChart), { ssr: false });
const MissionHistoryChart = dynamic(() => import("@/components/Charts").then((m) => m.MissionHistoryChart), { ssr: false });

export default function ImpactPage() {
  const { setTotalXp, showReward, toast, recyclingOptions, sessionVersion } = useApp();
  const [dash, setDash] = useState<ImpactDashboardResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [calcMode, setCalcMode] = useState<"reduction" | "usage" | "bill" | "recycling">("reduction");
  const [calcResult, setCalcResult] = useState<Record<string, unknown> | null>(null);
  const [watt, setWatt] = useState("1000");
  const [hours, setHours] = useState("1");
  const [qty, setQty] = useState("1");
  const [days, setDays] = useState("1");
  const [pkwh, setPkwh] = useState("300");
  const [pdays, setPdays] = useState("30");
  const [ckwh, setCkwh] = useState("250");
  const [cdays, setCdays] = useState("30");
  const [ritem, setRitem] = useState("รีไซเคิลอะลูมิเนียม");
  const [rkg, setRkg] = useState("1");

  const [billOpen, setBillOpen] = useState(false);
  const [blMethod, setBlMethod] = useState("manual");
  const [blPeriod, setBlPeriod] = useState(() => todayBangkokMonth());
  const [blDays, setBlDays] = useState("30");
  const [blPrev, setBlPrev] = useState("");
  const [blCurr, setBlCurr] = useState("");
  const [blKwh, setBlKwh] = useState("");
  const [blConfirm, setBlConfirm] = useState(true);
  const [blHash, setBlHash] = useState<string | null>(null);
  const [blOcrMsg, setBlOcrMsg] = useState("");
  const [savingBill, setSavingBill] = useState(false);
  const [ocrBusy, setOcrBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setLoadError(null);
      const d = await ecoApi.getImpactDashboard();
      setDash(d);
    } catch (e) {
      const msg = (e as Error).message;
      setLoadError(msg);
      toast(msg, "error");
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load, sessionVersion]);

  if (!dash) {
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
    return <div className="text-center py-16 text-sm text-[#e9d5ff] font-semibold">กำลังโหลดผลกระทบด้านพลังงาน...</div>;
  }

  const g = dash.segregated_impacts;
  const recs = dash.energy_records;
  const consts = dash.constants;

  const isSample = recs.length < 2;
  const hero = isSample
    ? {
        badge: "ตัวอย่างสูตร 30 วัน (ไม่ใช่บิลจริง)",
        prevLabel: "เดือนก่อน",
        prevKwh: 300,
        currLabel: "เดือนนี้",
        currKwh: 250,
        pct: 16.67,
        savedKwh: 50,
        savedBaht: 50 * consts.reference_price,
        savedCo2: 50 * consts.emission_factor,
      }
    : (() => {
        const prev = recs[recs.length - 2];
        const curr = recs[recs.length - 1];
        return {
          badge: `รอบบิล ${curr.period_label} (${curr.days_in_period} วัน)`,
          prevLabel: prev.period_label,
          prevKwh: prev.kwh_used,
          currLabel: curr.period_label,
          currKwh: curr.kwh_used,
          pct: curr.reduction_percent ?? 0,
          savedKwh: curr.saved_kwh_vs_prev ?? 0,
          savedBaht: curr.saved_baht_vs_prev ?? 0,
          savedCo2: curr.saved_co2_vs_prev ?? 0,
        };
      })();

  const maxKwh = Math.max(1, hero.prevKwh, hero.currKwh);
  const increased = hero.savedKwh < 0;

  async function runCalc() {
    try {
      const payload =
        calcMode === "reduction"
          ? { mode: "reduction", watt: Number(watt), hours_reduced: Number(hours), quantity: Number(qty), days: Number(days) }
          : calcMode === "usage"
          ? { mode: "usage", watt: Number(watt), hours: Number(hours), quantity: Number(qty), days: Number(days) }
          : calcMode === "bill"
          ? {
              mode: "bill",
              previous_kwh: Number(pkwh),
              previous_days: Number(pdays),
              current_kwh: Number(ckwh),
              current_days: Number(cdays),
            }
          : { mode: "recycling", recycling_item: ritem, kg_amount: Number(rkg) };
      setCalcResult(await ecoApi.calculateImpact(payload));
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  async function saveBill() {
    if (savingBill) return;
    if (!blConfirm) {
      toast("กรุณาตรวจสอบและยืนยันตัวเลขก่อนบันทึก", "error");
      return;
    }
    const daysNum = Number(blDays || 30);
    if (!Number.isInteger(daysNum) || daysNum < 1 || daysNum > 62) {
      toast("จำนวนวันในรอบบิลต้องอยู่ระหว่าง 1 ถึง 62 วัน", "error");
      return;
    }
    const hasReadings = blPrev !== "" && blCurr !== "";
    const kwhNum = blKwh !== "" ? Number(blKwh) : 0;
    if (blKwh === "" && !hasReadings) {
      toast("กรุณากรอกจำนวนหน่วยไฟ (kWh) หรือเลขอ่านมิเตอร์ก่อนและหลัง", "error");
      return;
    }
    if (hasReadings && Number(blCurr) < Number(blPrev)) {
      toast("เลขอ่านครั้งหลังต้องไม่น้อยกว่าเลขอ่านครั้งก่อน", "error");
      return;
    }
    if (!Number.isFinite(kwhNum) || kwhNum < 0) {
      toast("จำนวนหน่วยไฟ (kWh) ไม่ถูกต้อง", "error");
      return;
    }
    setSavingBill(true);
    try {
      const res = await ecoApi.saveEnergyRecord({
        period_label: blPeriod,
        input_method: blMethod,
        previous_reading: blPrev !== "" ? Number(blPrev) : null,
        current_reading: blCurr !== "" ? Number(blCurr) : null,
        kwh_used: kwhNum,
        days_in_period: daysNum,
        confirmed_by_user: blConfirm,
        image_sha256: blHash,
      });
      setTotalXp(res.total_xp);
      setBillOpen(false);
      setBlPrev("");
      setBlCurr("");
      setBlKwh("");
      setBlHash(null);
      setBlOcrMsg("");
      showReward({
        title: `บันทึกรอบบิล ${res.record.period_label} สำเร็จ`,
        subtitle: `เฉลี่ย ${fmt(res.record.daily_kwh, 2)} kWh/วัน (${res.record.evidence_level})`,
        xpAwarded: res.record.reward_xp_awarded || 0,
        achievements: res.new_achievements || [],
        extraNote: res.reward_note || "บันทึกข้อมูลเข้ากราฟเปรียบเทียบเรียบร้อยแล้ว",
      });
      await load();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setSavingBill(false);
    }
  }

  return (
    <>
      <div className="impact-banner text-center">
        <h2 className="flex items-center justify-center gap-2 text-2xl font-extrabold text-white glow-title">
          <Sparkles className="w-5 h-5 text-[#ffc83d]" />
          ผลประหยัดของฉัน
          <Sparkles className="w-5 h-5 text-[#ffc83d]" />
        </h2>
        <span
          className={`mt-1.5 inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-xs font-bold border ${
            isSample
              ? "bg-[#fff6d8]/15 border-[#ffe08a]/50 text-[#ffe08a]"
              : "bg-[#22c55e]/20 border-[#a3e635]/55 text-[#a3e635]"
          }`}
        >
          {isSample ? <Calculator className="w-3.5 h-3.5" /> : <FileCheck2 className="w-3.5 h-3.5" />}
          {hero.badge}
        </span>
      </div>

      {/* Cosmic Space Bird Hero Stage matching Screen 4 */}
      <section className="relative rounded-[24px] sm:rounded-[26px] px-3.5 sm:px-5 md:px-7 py-4 md:py-5 grid grid-cols-[1.15fr_auto] items-center gap-2 overflow-hidden bg-gradient-to-br from-[#2b1060]/70 via-[#3d177c]/55 to-[#1b0c42]/75 border border-[#a78bfa]/35 shadow-[0_14px_34px_rgba(8,2,24,0.45)]">
        <div
          className={`absolute -right-8 -top-8 w-44 h-44 rounded-full blur-3xl pointer-events-none ${
            increased ? "bg-[#f97316]/30" : "bg-[#77d6ff]/25"
          }`}
        />
        <div className="relative z-10 min-w-0">
          <div className="text-sm sm:text-base font-extrabold text-[#f8f1ff]">{increased ? "ใช้ไฟเพิ่มขึ้น" : "ลดลง"}</div>
          <div
            className={`font-display font-black text-[2.15rem] sm:text-[2.75rem] md:text-[3.1rem] leading-[1.05] tracking-tight ${
              increased
                ? "text-[#fdba74] drop-shadow-[0_4px_18px_rgba(249,115,22,0.5)]"
                : "text-[#ffe066] drop-shadow-[0_4px_18px_rgba(255,200,61,0.55)]"
            }`}
          >
            {fmt(Math.abs(hero.pct), 1)}%
          </div>
          <span
            className={`inline-block px-2.5 sm:px-3 py-1 rounded-full font-extrabold text-[11px] sm:text-xs mt-1.5 shadow-sm whitespace-nowrap ${
              increased ? "bg-[#fdba74] text-[#431407]" : "bg-[#a3e635] text-[#1c0b3d]"
            }`}
          >
            {increased ? "เพิ่ม" : "ประหยัดไฟ"} {fmt(Math.abs(hero.savedKwh), 1)} หน่วย
          </span>
          {isSample ? (
            <p className="text-[11px] text-[#e9d5ff]/85 mt-2">* ตัวอย่างคำนวณจริงจาก CSV 3 — อัปโหลดบิลเพื่อดูผลจริง</p>
          ) : null}
        </div>
        <img
          src="/assets/space-bird-earth.png"
          alt="น้องคูเอสกอดโลก"
          className={`relative z-10 w-[104px] sm:w-[132px] md:w-[165px] drop-shadow-[0_12px_26px_rgba(119,214,255,0.4)] animate-float ${
            increased ? "sepia-[.25] saturate-150" : ""
          }`}
        />
      </section>

      {/* Horizontal Bill Comparison Bars + Side-by-Side Metric Cards */}
      <div className="grid grid-cols-1 md:grid-cols-[1.2fr_1fr] gap-3 items-stretch">
        <section className="cosmic-light-card rounded-[22px] p-3.5 sm:p-4 flex flex-col justify-center gap-3">
          <div className="grid grid-cols-[58px_1fr_68px] sm:grid-cols-[68px_1fr_76px] items-center gap-2 text-xs font-extrabold text-[#1f0d45]">
            <span className="truncate">{hero.prevLabel}</span>
            <div className="h-4 rounded-full bg-[#e6ddfa] overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#6d4bd4] to-[#a78bfa]"
                style={{ width: `${Math.max(6, Math.round((hero.prevKwh / maxKwh) * 100))}%` }}
              />
            </div>
            <span className="text-right font-display whitespace-nowrap">{fmt(hero.prevKwh, 0)} kWh</span>
          </div>
          <div className="grid grid-cols-[58px_1fr_68px] sm:grid-cols-[68px_1fr_76px] items-center gap-2 text-xs font-extrabold text-[#1f0d45]">
            <span className="truncate">{hero.currLabel}</span>
            <div className="h-4 rounded-full bg-[#e6ddfa] overflow-hidden">
              <div
                className={`h-full rounded-full ${
                  increased
                    ? "bg-gradient-to-r from-[#ea580c] to-[#fb923c]"
                    : "bg-gradient-to-r from-[#16a34a] via-[#4ade80] to-[#a3e635]"
                }`}
                style={{ width: `${Math.max(6, Math.round((hero.currKwh / maxKwh) * 100))}%` }}
              />
            </div>
            <span className={`text-right font-display whitespace-nowrap ${increased ? "text-[#c2410c]" : "text-[#08783e]"}`}>
              {fmt(hero.currKwh, 0)} kWh
            </span>
          </div>
        </section>

        <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2.5">
          <div className="cosmic-light-card rounded-[20px] p-3 sm:p-3.5 flex items-center gap-2.5">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#fff3c4] text-[#b47a00] grid place-items-center shrink-0">
              <Coins className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-[#5d4685]">{increased ? "ค่าไฟที่เพิ่มขึ้น" : "ค่าไฟที่ลดได้"}</div>
              <div className={`font-display font-black text-base whitespace-nowrap ${increased ? "text-[#c2410c]" : "text-[#1f0d45]"}`}>
                ≈ {fmt(Math.abs(hero.savedBaht), 0)} <span className="text-xs font-sans">บาท</span>
              </div>
            </div>
          </div>
          <div className="cosmic-light-card rounded-[20px] p-3 sm:p-3.5 flex items-center gap-2.5">
            <div className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl grid place-items-center shrink-0 ${increased ? "bg-[#ffedd5] text-[#c2410c]" : "bg-[#dcfce7] text-[#08783e]"}`}>
              <Leaf className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-[#5d4685]">{increased ? "CO2e เพิ่มขึ้น" : "ลด CO2e"}</div>
              <div className={`font-display font-black text-base whitespace-nowrap ${increased ? "text-[#c2410c]" : "text-[#1f0d45]"}`}>
                ≈ {fmt(Math.abs(hero.savedCo2), 2)} <span className="text-xs font-sans">กก.</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={() => {
          setBlHash(null);
          setBlOcrMsg("");
          setBillOpen(true);
        }}
        className="w-full md:max-w-[420px] md:mx-auto min-h-[54px] rounded-[20px] btn-3d-gold text-base flex items-center justify-center gap-2"
      >
        <FileUp className="w-5 h-5" /> อัปโหลดบิล / บันทึกมิเตอร์
      </button>

      {/* 3 Segregated Groups */}
      <div className="flex items-center justify-between gap-2 mt-1">
        <strong className="text-sm text-white glow-title">ข้อมูลผลกระทบที่แยก 3 กลุ่ม</strong>
        <Link
          href="/demo-impact"
          className="px-3 py-1.5 rounded-xl bg-gradient-to-b from-[#ffeb7a] to-[#ffc83d] text-[#1c0b3d] text-xs font-extrabold shadow-sm whitespace-nowrap shrink-0"
        >
          Demo 30 ครัวเรือน
        </Link>
      </div>
      <div className="flex gap-2 items-start p-3 rounded-2xl bg-[#77d6ff]/15 border border-[#77d6ff]/35 text-xs text-[#e0f2fe]">
        <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[#77d6ff]" />
        <span>
          {dash.do_not_combine_note} ({consts.emission_factor} {consts.emission_unit}, {consts.reference_price} {consts.price_unit} จาก{" "}
          {consts.source_file})
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <section className="cosmic-glass rounded-[22px] p-3.5 border-l-4 border-l-[#77d6ff]">
          <div className="flex items-center justify-between mb-2 gap-1">
            <strong className="text-sm text-white">1. Potential Impact</strong>
            <span className="px-2 py-0.5 rounded-full bg-[#77d6ff]/20 border border-[#77d6ff]/40 text-[#bae6fd] text-[10px] font-bold whitespace-nowrap">
              ไม่ใช่ผลจริง
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5 sm:gap-2 text-center">
            <div className="bg-[#160930]/60 border border-white/10 rounded-xl p-2">
              <div className="font-display font-black text-sm text-[#77d6ff]">{fmt(g.POTENTIAL.kwh_saved, 1)}</div>
              <div className="text-[10px] sm:text-[11px] text-[#e9d5ff]/80">kWh/ปี</div>
            </div>
            <div className="bg-[#160930]/60 border border-white/10 rounded-xl p-2">
              <div className="font-display font-black text-sm text-[#ffe08a]">{fmt(g.POTENTIAL.baht_saved, 0)}</div>
              <div className="text-[10px] sm:text-[11px] text-[#e9d5ff]/80">บาท/ปี</div>
            </div>
            <div className="bg-[#160930]/60 border border-white/10 rounded-xl p-2">
              <div className="font-display font-black text-sm text-[#a3e635]">{fmt(g.POTENTIAL.co2_kg_saved, 1)}</div>
              <div className="text-[10px] sm:text-[11px] text-[#e9d5ff]/80">kgCO2e/ปี</div>
            </div>
          </div>
          <p className="text-[11px] text-[#c4b5fd]/85 mt-1.5">{g.POTENTIAL.label}</p>
        </section>

        <section className="cosmic-glass rounded-[22px] p-3.5 border-l-4 border-l-[#ffc83d]">
          <div className="flex items-center justify-between mb-2 gap-1">
            <strong className="text-sm text-white">2. Estimated Impact</strong>
            <span className="px-2 py-0.5 rounded-full bg-[#fff6d8] text-[#6b4800] text-[10px] font-bold whitespace-nowrap">Self Reported</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5 sm:gap-2 text-center">
            <div className="bg-[#160930]/60 border border-white/10 rounded-xl p-2">
              <div className="font-display font-black text-sm text-white">{fmt(g.ESTIMATED.kwh_saved, 2)}</div>
              <div className="text-[10px] sm:text-[11px] text-[#e9d5ff]/80">kWh</div>
            </div>
            <div className="bg-[#160930]/60 border border-white/10 rounded-xl p-2">
              <div className="font-display font-black text-sm text-[#ffe08a]">{fmt(g.ESTIMATED.baht_saved, 2)}</div>
              <div className="text-[10px] sm:text-[11px] text-[#e9d5ff]/80">บาท</div>
            </div>
            <div className="bg-[#160930]/60 border border-white/10 rounded-xl p-2">
              <div className="font-display font-black text-sm text-[#a3e635]">{fmt(g.ESTIMATED.co2_kg_saved, 2)}</div>
              <div className="text-[10px] sm:text-[11px] text-[#e9d5ff]/80">kgCO2e</div>
            </div>
          </div>
        </section>

        <section className="cosmic-glass rounded-[22px] p-3.5 border-l-4 border-l-[#a3e635]">
          <div className="flex items-center justify-between mb-2 gap-1">
            <strong className="text-sm text-white">3. Meter / Bill Impact</strong>
            <span className="px-2 py-0.5 rounded-full bg-[#a3e635]/20 border border-[#a3e635]/45 text-[#a3e635] text-[10px] font-bold whitespace-nowrap">
              จากบิล/มิเตอร์
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5 sm:gap-2 text-center">
            <div className="bg-[#160930]/60 border border-white/10 rounded-xl p-2">
              <div className="font-display font-black text-sm text-white">{fmt(g.METER_BILL.kwh_saved, 1)}</div>
              <div className="text-[10px] sm:text-[11px] text-[#e9d5ff]/80">kWh</div>
            </div>
            <div className="bg-[#160930]/60 border border-white/10 rounded-xl p-2">
              <div className="font-display font-black text-sm text-[#ffe08a]">{fmt(g.METER_BILL.baht_saved, 0)}</div>
              <div className="text-[10px] sm:text-[11px] text-[#e9d5ff]/80">บาท</div>
            </div>
            <div className="bg-[#160930]/60 border border-white/10 rounded-xl p-2">
              <div className="font-display font-black text-sm text-[#a3e635]">{fmt(g.METER_BILL.co2_kg_saved, 1)}</div>
              <div className="text-[10px] sm:text-[11px] text-[#e9d5ff]/80">kgCO2e</div>
            </div>
          </div>
        </section>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        <section className="cosmic-glass rounded-[24px] p-4">
          <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-white mb-3">
            <TrendingDown className="w-4 h-4 text-[#a3e635]" /> กราฟการใช้ไฟรายเดือน
          </h3>
          {recs.length === 0 ? (
            <div className="py-8 text-center text-[#c4b5fd]/85 flex flex-col items-center gap-1.5">
              <FileText className="w-7 h-7" />
              <p className="text-xs font-bold">ยังไม่มีข้อมูลรอบบิลจริง — ไม่แสดงกราฟปลอม</p>
            </div>
          ) : (
            <MonthlyBillChart records={recs} />
          )}
        </section>

        <section className="cosmic-glass rounded-[24px] p-4">
          <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-white mb-3">
            <Compass className="w-4 h-4 text-[#ffc83d]" /> ประวัติภารกิจ ({dash.total_missions_completed})
          </h3>
          {dash.mission_history.length === 0 ? (
            <div className="py-8 text-center text-[#c4b5fd]/85 flex flex-col items-center gap-2">
              <Compass className="w-7 h-7" />
              <p className="text-xs font-bold">ยังไม่มีภารกิจที่สำเร็จ</p>
              <Link
                href="/quests"
                className="px-3.5 py-1.5 rounded-xl bg-gradient-to-b from-[#ffeb7a] to-[#ffc83d] text-[#1c0b3d] text-xs font-extrabold"
              >
                ไปหน้าภารกิจ
              </Link>
            </div>
          ) : (
            <MissionHistoryChart history={dash.mission_history} />
          )}
        </section>
      </div>

      {/* Deterministic Python Calculator */}
      <section className="cosmic-glass rounded-[24px] p-4">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h3 className="flex items-center gap-1.5 text-base font-extrabold text-white">
            <Calculator className="w-5 h-5 text-[#a3e635]" /> Eco Impact Calculator
          </h3>
          <span className="px-2.5 py-0.5 rounded-full bg-[#a3e635]/20 border border-[#a3e635]/40 text-[#a3e635] text-[10px] font-bold shrink-0">
            Python Deterministic
          </span>
        </div>
        <div className="flex gap-1.5 overflow-x-auto mb-3 no-scrollbar">
          {[
            { id: "reduction" as const, label: "ลดชั่วโมง" },
            { id: "usage" as const, label: "การกินไฟ" },
            { id: "bill" as const, label: "เทียบบิล" },
            { id: "recycling" as const, label: "รีไซเคิล" },
          ].map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                setCalcMode(m.id);
                setCalcResult(null);
              }}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold border whitespace-nowrap transition ${
                calcMode === m.id
                  ? "bg-gradient-to-b from-[#ffeb7a] to-[#ffc83d] text-[#1c0b3d] border-[#ffeb7a]"
                  : "bg-[#160930]/60 text-[#e9d5ff] border-[#a78bfa]/35 hover:border-[#ffc83d]/60"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {calcMode === "reduction" || calcMode === "usage" ? (
          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 md:grid-cols-4 gap-2.5 mb-3">
            <label className="text-xs font-bold text-[#e9d5ff]">
              กำลังไฟ (W)
              <input
                value={watt}
                onChange={(e) => setWatt(e.target.value)}
                type="number"
                className="mt-1 w-full min-h-[42px] px-3 rounded-xl bg-[#160930]/75 border border-[#a78bfa]/40 text-white font-normal text-sm focus:outline-none focus:border-[#ffc83d]"
              />
            </label>
            <label className="text-xs font-bold text-[#e9d5ff]">
              {calcMode === "reduction" ? "ลดลง (ชม./วัน)" : "ใช้งาน (ชม./วัน)"}
              <input
                value={hours}
                onChange={(e) => setHours(e.target.value)}
                type="number"
                step="0.5"
                className="mt-1 w-full min-h-[42px] px-3 rounded-xl bg-[#160930]/75 border border-[#a78bfa]/40 text-white font-normal text-sm focus:outline-none focus:border-[#ffc83d]"
              />
            </label>
            <label className="text-xs font-bold text-[#e9d5ff]">
              จำนวนเครื่อง
              <input
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                type="number"
                className="mt-1 w-full min-h-[42px] px-3 rounded-xl bg-[#160930]/75 border border-[#a78bfa]/40 text-white font-normal text-sm focus:outline-none focus:border-[#ffc83d]"
              />
            </label>
            <label className="text-xs font-bold text-[#e9d5ff]">
              จำนวนวัน
              <input
                value={days}
                onChange={(e) => setDays(e.target.value)}
                type="number"
                className="mt-1 w-full min-h-[42px] px-3 rounded-xl bg-[#160930]/75 border border-[#a78bfa]/40 text-white font-normal text-sm focus:outline-none focus:border-[#ffc83d]"
              />
            </label>
          </div>
        ) : calcMode === "bill" ? (
          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 md:grid-cols-4 gap-2.5 mb-3">
            <label className="text-xs font-bold text-[#e9d5ff]">
              บิลก่อนหน้า (kWh)
              <input
                value={pkwh}
                onChange={(e) => setPkwh(e.target.value)}
                type="number"
                className="mt-1 w-full min-h-[42px] px-3 rounded-xl bg-[#160930]/75 border border-[#a78bfa]/40 text-white font-normal text-sm focus:outline-none focus:border-[#ffc83d]"
              />
            </label>
            <label className="text-xs font-bold text-[#e9d5ff]">
              วันบิลก่อนหน้า
              <input
                value={pdays}
                onChange={(e) => setPdays(e.target.value)}
                type="number"
                className="mt-1 w-full min-h-[42px] px-3 rounded-xl bg-[#160930]/75 border border-[#a78bfa]/40 text-white font-normal text-sm focus:outline-none focus:border-[#ffc83d]"
              />
            </label>
            <label className="text-xs font-bold text-[#e9d5ff]">
              บิลปัจจุบัน (kWh)
              <input
                value={ckwh}
                onChange={(e) => setCkwh(e.target.value)}
                type="number"
                className="mt-1 w-full min-h-[42px] px-3 rounded-xl bg-[#160930]/75 border border-[#a78bfa]/40 text-white font-normal text-sm focus:outline-none focus:border-[#ffc83d]"
              />
            </label>
            <label className="text-xs font-bold text-[#e9d5ff]">
              วันบิลปัจจุบัน
              <input
                value={cdays}
                onChange={(e) => setCdays(e.target.value)}
                type="number"
                className="mt-1 w-full min-h-[42px] px-3 rounded-xl bg-[#160930]/75 border border-[#a78bfa]/40 text-white font-normal text-sm focus:outline-none focus:border-[#ffc83d]"
              />
            </label>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2.5 mb-3">
            <label className="text-xs font-bold text-[#e9d5ff]">
              ประเภทวัสดุ
              <select
                value={ritem}
                onChange={(e) => setRitem(e.target.value)}
                className="mt-1 w-full min-h-[42px] px-2.5 rounded-xl bg-[#160930]/75 border border-[#a78bfa]/40 text-white font-normal text-sm focus:outline-none focus:border-[#ffc83d]"
              >
                {(recyclingOptions.length ? recyclingOptions.map((r) => r.item_th) : ["รีไซเคิลกระดาษ", "รีไซเคิลพลาสติก", "รีไซเคิลอะลูมิเนียม"]).map((o) => (
                  <option key={o} value={o} className="bg-[#1c0b3d] text-white">
                    {o}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-bold text-[#e9d5ff]">
              น้ำหนัก (กก.)
              <input
                value={rkg}
                onChange={(e) => setRkg(e.target.value)}
                type="number"
                step="0.1"
                className="mt-1 w-full min-h-[42px] px-3 rounded-xl bg-[#160930]/75 border border-[#a78bfa]/40 text-white font-normal text-sm focus:outline-none focus:border-[#ffc83d]"
              />
            </label>
          </div>
        )}

        <button type="button" onClick={() => void runCalc()} className="w-full py-3 rounded-2xl btn-3d-gold text-sm">
          คำนวณผลประหยัด
        </button>

        {calcResult ? (
          <div className="mt-3">
            {calcMode === "recycling" ? (
              <div className="p-3 rounded-2xl bg-[#160930]/70 border border-[#a3e635]/40 text-sm font-bold text-[#a3e635] text-center">
                ลดคาร์บอนได้ {fmt(Number(calcResult.saved_carbon_kg), 4)} kgCO2eq
              </div>
            ) : calcMode === "usage" ? (
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="bg-[#160930]/65 border border-white/10 rounded-xl p-2.5">
                  <div className="font-display font-black text-white">{fmt(Number(calcResult.energy_kwh), 3)}</div>
                  <div className="text-[11px] text-[#e9d5ff]/80">kWh</div>
                </div>
                <div className="bg-[#160930]/65 border border-white/10 rounded-xl p-2.5">
                  <div className="font-display font-black text-[#ffe08a]">{fmt(Number(calcResult.cost_baht), 2)}</div>
                  <div className="text-[11px] text-[#e9d5ff]/80">บาท</div>
                </div>
                <div className="bg-[#160930]/65 border border-white/10 rounded-xl p-2.5">
                  <div className="font-display font-black text-[#a3e635]">{fmt(Number(calcResult.carbon_kg), 3)}</div>
                  <div className="text-[11px] text-[#e9d5ff]/80">kgCO2eq</div>
                </div>
              </div>
            ) : (
              <div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="bg-[#160930]/65 border border-white/10 rounded-xl p-2.5">
                    <div className={`font-display font-black ${Number(calcResult.saved_kwh) < 0 ? "text-[#fca5a5]" : "text-white"}`}>
                      {fmt(Number(calcResult.saved_kwh), 2)}
                    </div>
                    <div className="text-[11px] text-[#e9d5ff]/80">kWh</div>
                  </div>
                  <div className="bg-[#160930]/65 border border-white/10 rounded-xl p-2.5">
                    <div className="font-display font-black text-[#ffe08a]">{fmt(Number(calcResult.saved_baht), 2)}</div>
                    <div className="text-[11px] text-[#e9d5ff]/80">บาท</div>
                  </div>
                  <div className="bg-[#160930]/65 border border-white/10 rounded-xl p-2.5">
                    <div className="font-display font-black text-[#a3e635]">{fmt(Number(calcResult.saved_carbon_kg), 3)}</div>
                    <div className="text-[11px] text-[#e9d5ff]/80">kgCO2eq</div>
                  </div>
                </div>
                {calcMode === "bill" ? (
                  <p className="text-[11px] text-[#e9d5ff] mt-1.5 text-center">
                    เปลี่ยนแปลง <strong className="text-[#ffe08a]">{fmt(Number(calcResult.reduction_percent), 2)}%</strong>
                  </p>
                ) : null}
              </div>
            )}
          </div>
        ) : null}
      </section>

      {/* Energy Records Table */}
      {recs.length > 0 ? (
        <section className="cosmic-glass rounded-[24px] p-4 overflow-x-auto">
          <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-white mb-2.5">
            <CalendarCheck className="w-4 h-4 text-[#a3e635]" /> ประวัติรอบบิล
          </h3>
          <table className="w-full text-xs min-w-[480px]">
            <thead>
              <tr className="bg-[#160930]/75 text-[#ffe08a] whitespace-nowrap">
                <th className="p-2.5 text-left rounded-l-lg">รอบบิล</th>
                <th className="p-2.5 text-left">kWh</th>
                <th className="p-2.5 text-left">วัน</th>
                <th className="p-2.5 text-left">เฉลี่ย/วัน</th>
                <th className="p-2.5 text-left">เทียบก่อน</th>
                <th className="p-2.5 text-left">สถานะ</th>
                <th className="p-2.5 text-left rounded-r-lg">XP</th>
              </tr>
            </thead>
            <tbody className="text-[#f8f1ff]">
              {recs.map((r) => (
                <tr key={r.id} className="border-b border-white/10 last:border-b-0">
                  <td className="p-2.5 font-bold">{r.period_label}</td>
                  <td className="p-2.5">{fmt(r.kwh_used, 1)}</td>
                  <td className="p-2.5">{r.days_in_period}</td>
                  <td className="p-2.5">{fmt(r.daily_kwh, 2)}</td>
                  <td className="p-2.5">
                    {r.reduction_percent === null ? "-" : `${r.reduction_percent >= 0 ? "ลด " : "เพิ่ม "}${fmt(Math.abs(r.reduction_percent), 2)}%`}
                  </td>
                  <td className="p-2.5">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${evidenceBadgeClass(r.evidence_level)}`}>
                      {evidenceLabel(r.evidence_level)}
                    </span>
                  </td>
                  <td className="p-2.5 text-[#ffe08a] font-bold">{r.reward_xp_awarded > 0 ? `+${r.reward_xp_awarded}` : "0"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      {/* Monthly Bill Modal */}
      {billOpen ? (
        <div
          className="fixed inset-0 z-[95] bg-[#120826]/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={(e) => e.target === e.currentTarget && setBillOpen(false)}
        >
          <div className="w-full max-w-[430px] max-h-[90dvh] overflow-y-auto cosmic-light-card rounded-[26px] p-4 sm:p-5 shadow-2xl animate-pop">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-base font-extrabold text-[#1f0d45]">Monthly Energy Challenge</h3>
              <button
                type="button"
                onClick={() => setBillOpen(false)}
                className="w-9 h-9 rounded-full bg-[#ebe3ff] text-[#3a1c72] grid place-items-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex gap-2 p-2.5 rounded-2xl bg-[#ede9fe] border border-[#d8b4fe]/60 text-xs text-[#3b0764] mb-3">
              <Lock className="w-4 h-4 shrink-0 mt-0.5 text-[#5b2bb5]" />
              <span>ความเป็นส่วนตัว: ระบบไม่เก็บชื่อจริง ที่อยู่ หรือหมายเลขผู้ใช้ไฟฟ้า</span>
            </div>
            <div className="space-y-2.5">
              <select
                value={blMethod}
                onChange={(e) => setBlMethod(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-[#d8cef5] text-sm bg-white text-[#1f0d45] focus:outline-none focus:border-[#5b2bb5]"
              >
                <option value="manual">กรอกจำนวนหน่วยไฟเอง (Self Reported)</option>
                <option value="meter_photo">ถ่ายภาพมิเตอร์ไฟฟ้า (Photo Supported)</option>
                <option value="bill_upload">อัปโหลดบิลค่าไฟ/ภาพหน้าจอแอป (Bill Recorded)</option>
              </select>
              {blMethod !== "manual" ? (
                <div>
                  <label className="w-full py-2.5 rounded-xl bg-[#ede9fe] hover:bg-[#ddd6fe] border border-[#c4b5fd] text-[#3b0764] font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition">
                    <Upload className="w-4 h-4 text-[#5b2bb5]" /> เลือกรูปมิเตอร์หรือบิลเพื่อทำ OCR
                    <input
                      type="file"
                      accept="image/*"
                      disabled={ocrBusy}
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (!f) return;
                        setOcrBusy(true);
                        setBlOcrMsg("กำลังอ่านตัวเลขจากภาพ...");
                        try {
                          const r = await ecoApi.ocrEnergyBill(f);
                          setBlHash(r.image_sha256);
                          const o = r.ocr as Record<string, unknown>;
                          if (o.period_label) setBlPeriod(String(o.period_label));
                          if (o.days_in_period) setBlDays(String(o.days_in_period));
                          if (o.previous_reading != null) setBlPrev(String(o.previous_reading));
                          if (o.current_reading != null) setBlCurr(String(o.current_reading));
                          if (o.kwh_used != null) setBlKwh(String(o.kwh_used));
                          setBlOcrMsg(String(o.error_message || "อ่านภาพเสร็จแล้ว กรุณาตรวจสอบตัวเลข"));
                        } catch (err) {
                          setBlOcrMsg((err as Error).message);
                        } finally {
                          setOcrBusy(false);
                        }
                      }}
                    />
                  </label>
                  {blOcrMsg ? <p className="text-[11px] text-[#5d4685] mt-1">{blOcrMsg}</p> : null}
                </div>
              ) : null}
              <div className="grid grid-cols-2 gap-2">
                <input type="month" value={blPeriod} onChange={(e) => setBlPeriod(e.target.value)} className="min-h-[42px] px-3 rounded-xl border border-[#d8cef5] bg-white text-[#1f0d45] text-sm" />
                <input type="number" value={blDays} onChange={(e) => setBlDays(e.target.value)} placeholder="วันในรอบบิล" className="min-h-[42px] px-3 rounded-xl border border-[#d8cef5] bg-white text-[#1f0d45] text-sm" />
                <input type="number" value={blPrev} onChange={(e) => setBlPrev(e.target.value)} placeholder="เลขอ่านก่อน" className="min-h-[42px] px-3 rounded-xl border border-[#d8cef5] bg-white text-[#1f0d45] text-sm" />
                <input type="number" value={blCurr} onChange={(e) => setBlCurr(e.target.value)} placeholder="เลขอ่านหลัง" className="min-h-[42px] px-3 rounded-xl border border-[#d8cef5] bg-white text-[#1f0d45] text-sm" />
              </div>
              <input type="number" value={blKwh} onChange={(e) => setBlKwh(e.target.value)} placeholder="จำนวนหน่วยไฟ kWh" className="w-full min-h-[42px] px-3 rounded-xl border border-[#d8cef5] bg-white text-[#1f0d45] text-sm" />
              <label className="flex items-center gap-2 text-xs font-semibold text-[#1f0d45]">
                <input type="checkbox" checked={blConfirm} onChange={(e) => setBlConfirm(e.target.checked)} className="accent-[#5b2bb5]" />
                ฉันตรวจสอบและยืนยันตัวเลขข้างต้นว่าถูกต้อง
              </label>
              <button
                type="button"
                disabled={savingBill || ocrBusy}
                onClick={() => void saveBill()}
                className="w-full py-3 rounded-2xl btn-3d-gold text-sm disabled:opacity-60"
              >
                {savingBill ? "กำลังบันทึก..." : "บันทึกข้อมูลรอบบิล"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
