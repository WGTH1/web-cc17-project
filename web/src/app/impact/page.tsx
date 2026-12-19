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
import { evidenceBadgeClass, evidenceLabel, fmt } from "@/lib/format";
import type { ImpactDashboardResponse } from "@/lib/types";

const MonthlyBillChart = dynamic(() => import("@/components/Charts").then((m) => m.MonthlyBillChart), { ssr: false });
const MissionHistoryChart = dynamic(() => import("@/components/Charts").then((m) => m.MissionHistoryChart), { ssr: false });

export default function ImpactPage() {
  const { setTotalXp, showReward, toast, recyclingOptions } = useApp();
  const [dash, setDash] = useState<ImpactDashboardResponse | null>(null);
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
  const [blPeriod, setBlPeriod] = useState(() => new Date().toISOString().slice(0, 7));
  const [blDays, setBlDays] = useState("30");
  const [blPrev, setBlPrev] = useState("");
  const [blCurr, setBlCurr] = useState("");
  const [blKwh, setBlKwh] = useState("");
  const [blConfirm, setBlConfirm] = useState(true);
  const [blHash, setBlHash] = useState<string | null>(null);
  const [blOcrMsg, setBlOcrMsg] = useState("");

  const load = useCallback(async () => {
    try {
      const d = await ecoApi.getImpactDashboard();
      setDash(d);
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!dash) {
    return <div className="text-center py-16 text-sm text-[#4d6b5b] font-semibold">กำลังโหลดผลกระทบด้านพลังงาน...</div>;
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
    try {
      const res = await ecoApi.saveEnergyRecord({
        period_label: blPeriod,
        input_method: blMethod,
        previous_reading: blPrev !== "" ? Number(blPrev) : null,
        current_reading: blCurr !== "" ? Number(blCurr) : null,
        kwh_used: blKwh !== "" ? Number(blKwh) : 0,
        days_in_period: Number(blDays || 30),
        confirmed_by_user: blConfirm,
        image_sha256: blHash,
      });
      setTotalXp(res.total_xp);
      setBillOpen(false);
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
    }
  }

  return (
    <>
      <div className="text-center">
        <h2 className="flex items-center justify-center gap-2 text-2xl font-extrabold text-[#073d25]">
          <Sparkles className="w-5 h-5 text-[#ffc83d]" />
          ผลประหยัดของฉัน
          <Sparkles className="w-5 h-5 text-[#ffc83d]" />
        </h2>
        <span
          className={`mt-1.5 inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-xs font-bold ${
            isSample ? "bg-[#fff3e0] text-[#b45309]" : "bg-[#ddf5e6] text-[#08783e]"
          }`}
        >
          {isSample ? <Calculator className="w-3.5 h-3.5" /> : <FileCheck2 className="w-3.5 h-3.5" />}
          {hero.badge}
        </span>
      </div>

      {/* Lush Emerald Hero Card */}
      <section
        className={`rounded-[26px] p-5 text-white grid grid-cols-[1.3fr_auto] items-center gap-2 shadow-[0_14px_30px_rgba(7,61,37,0.24)] ${
          increased
            ? "bg-gradient-to-br from-[#7c2d12] via-[#c2410c] to-[#ea580c]"
            : "bg-gradient-to-br from-[#064e2c] via-[#08783e] to-[#1ea85a]"
        }`}
      >
        <div>
          <div className="text-base font-bold opacity-95">{increased ? "ใช้ไฟเพิ่มขึ้น" : "ลดลง"}</div>
          <div className="font-display font-black text-[2.5rem] leading-tight tracking-tight">{fmt(Math.abs(hero.pct), 1)}%</div>
          <span className="inline-block px-3 py-1 rounded-full bg-[#a3e635] text-[#073d25] font-extrabold text-xs mt-1">
            {increased ? "เพิ่ม" : "ประหยัดไฟ"} {fmt(Math.abs(hero.savedKwh), 1)} หน่วย
          </span>
          {isSample ? (
            <p className="text-[11px] opacity-90 mt-2">* ตัวอย่างคำนวณจริงจาก CSV 3 — อัปโหลดบิลเพื่อดูผลจริง</p>
          ) : null}
        </div>
        <img src="/assets/mascot-leaf-hug.png" alt="น้องคูเอสถือใบไม้" className="w-[112px] drop-shadow-xl animate-float" />
      </section>

      {/* Horizontal Bill Comparison Bars */}
      <section className="bg-white rounded-[22px] p-4 shadow-md border border-[#d9eadb]/80 flex flex-col gap-2.5">
        <div className="grid grid-cols-[68px_1fr_74px] items-center gap-2 text-xs font-bold text-[#073d25]">
          <span>{hero.prevLabel}</span>
          <div className="h-4 rounded-full bg-[#edf3ee] overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#93b4d0] to-[#b3cce0]"
              style={{ width: `${Math.max(6, Math.round((hero.prevKwh / maxKwh) * 100))}%` }}
            />
          </div>
          <span className="text-right font-display">{fmt(hero.prevKwh, 0)} kWh</span>
        </div>
        <div className="grid grid-cols-[68px_1fr_74px] items-center gap-2 text-xs font-bold text-[#073d25]">
          <span>{hero.currLabel}</span>
          <div className="h-4 rounded-full bg-[#edf3ee] overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#08783e] via-[#22c55e] to-[#a3e635]"
              style={{ width: `${Math.max(6, Math.round((hero.currKwh / maxKwh) * 100))}%` }}
            />
          </div>
          <span className="text-right font-display text-[#08783e]">{fmt(hero.currKwh, 0)} kWh</span>
        </div>
      </section>

      {/* Side-by-Side Single-Line Metric Cards */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="bg-white rounded-[20px] p-3.5 border-[1.5px] border-[#d9eadb] shadow-sm flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-[#fff8df] text-[#b47a00] grid place-items-center shrink-0">
            <Coins className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-[#718f7e]">ค่าไฟที่ลดได้</div>
            <div className="font-display font-black text-base text-[#073d25] whitespace-nowrap">
              ≈ {fmt(hero.savedBaht, 0)} <span className="text-xs font-sans">บาท</span>
            </div>
          </div>
        </div>
        <div className="bg-white rounded-[20px] p-3.5 border-[1.5px] border-[#d9eadb] shadow-sm flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-[#dcfce7] text-[#08783e] grid place-items-center shrink-0">
            <Leaf className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-[#718f7e]">ลด CO2e</div>
            <div className="font-display font-black text-base text-[#073d25] whitespace-nowrap">
              ≈ {fmt(hero.savedCo2, 2)} <span className="text-xs font-sans">กก.</span>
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
        className="w-full min-h-[54px] rounded-[18px] btn-3d-green text-white font-extrabold text-base flex items-center justify-center gap-2"
      >
        <FileUp className="w-5 h-5" /> อัปโหลดบิล / บันทึกมิเตอร์
      </button>

      {/* 3 Segregated Groups */}
      <div className="flex items-center justify-between mt-1">
        <strong className="text-sm text-[#073d25]">ข้อมูลผลกระทบที่แยก 3 กลุ่ม</strong>
        <Link
          href="/demo-impact"
          className="px-3 py-1.5 rounded-xl bg-gradient-to-b from-[#ffd76a] to-[#ffc83d] text-[#073d25] text-xs font-extrabold shadow-xs"
        >
          Demo 30 ครัวเรือน
        </Link>
      </div>
      <div className="flex gap-2 items-start p-3 rounded-2xl bg-[#e6f8ff] border border-[#bee8fa] text-xs text-[#0b4f6c]">
        <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
        <span>
          {dash.do_not_combine_note} ({consts.emission_factor} {consts.emission_unit}, {consts.reference_price} {consts.price_unit} จาก{" "}
          {consts.source_file})
        </span>
      </div>

      <section className="bg-white rounded-[20px] p-3.5 border-l-4 border-[#77d6ff] shadow-sm">
        <div className="flex items-center justify-between mb-2">
          <strong className="text-sm text-[#073d25]">1. Potential Impact (ศักยภาพ)</strong>
          <span className="px-2.5 py-0.5 rounded-full bg-[#e6f8ff] text-[#05668d] text-[11px] font-bold">ไม่ใช่ผลจริง</span>
        </div>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="bg-[#edf6ec] rounded-xl p-2">
            <div className="font-display font-black text-sm">{fmt(g.POTENTIAL.kwh_saved, 1)}</div>
            <div className="text-[11px] text-[#4d6b5b]">kWh/ปี</div>
          </div>
          <div className="bg-[#edf6ec] rounded-xl p-2">
            <div className="font-display font-black text-sm">{fmt(g.POTENTIAL.baht_saved, 0)}</div>
            <div className="text-[11px] text-[#4d6b5b]">บาท/ปี</div>
          </div>
          <div className="bg-[#edf6ec] rounded-xl p-2">
            <div className="font-display font-black text-sm">{fmt(g.POTENTIAL.co2_kg_saved, 1)}</div>
            <div className="text-[11px] text-[#4d6b5b]">kgCO2eq/ปี</div>
          </div>
        </div>
        <p className="text-[11px] text-[#718f7e] mt-1.5">{g.POTENTIAL.label}</p>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <section className="bg-white rounded-[20px] p-3.5 border-l-4 border-[#a3e635] shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <strong className="text-sm text-[#073d25]">2. Estimated Impact</strong>
            <span className="px-2.5 py-0.5 rounded-full bg-[#fff3e0] text-[#b45309] text-[11px] font-bold">Self Reported</span>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="bg-[#edf6ec] rounded-xl p-2">
              <div className="font-display font-black text-sm">{fmt(g.ESTIMATED.kwh_saved, 2)}</div>
              <div className="text-[11px] text-[#4d6b5b]">kWh</div>
            </div>
            <div className="bg-[#edf6ec] rounded-xl p-2">
              <div className="font-display font-black text-sm">{fmt(g.ESTIMATED.baht_saved, 2)}</div>
              <div className="text-[11px] text-[#4d6b5b]">บาท</div>
            </div>
            <div className="bg-[#edf6ec] rounded-xl p-2">
              <div className="font-display font-black text-sm">{fmt(g.ESTIMATED.co2_kg_saved, 2)}</div>
              <div className="text-[11px] text-[#4d6b5b]">kgCO2eq</div>
            </div>
          </div>
        </section>

        <section className="bg-white rounded-[20px] p-3.5 border-l-4 border-[#08783e] shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <strong className="text-sm text-[#073d25]">3. Meter / Bill Impact</strong>
            <span className="px-2.5 py-0.5 rounded-full bg-[#ddf5e6] text-[#08783e] text-[11px] font-bold">จากบิล/มิเตอร์</span>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="bg-[#edf6ec] rounded-xl p-2">
              <div className="font-display font-black text-sm">{fmt(g.METER_BILL.kwh_saved, 1)}</div>
              <div className="text-[11px] text-[#4d6b5b]">kWh</div>
            </div>
            <div className="bg-[#edf6ec] rounded-xl p-2">
              <div className="font-display font-black text-sm">{fmt(g.METER_BILL.baht_saved, 0)}</div>
              <div className="text-[11px] text-[#4d6b5b]">บาท</div>
            </div>
            <div className="bg-[#edf6ec] rounded-xl p-2">
              <div className="font-display font-black text-sm">{fmt(g.METER_BILL.co2_kg_saved, 1)}</div>
              <div className="text-[11px] text-[#4d6b5b]">kgCO2eq</div>
            </div>
          </div>
        </section>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        <section className="bg-white rounded-[22px] p-4 shadow-md border border-[#d9eadb]/80">
          <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-[#073d25] mb-3">
            <TrendingDown className="w-4 h-4 text-[#08783e]" /> กราฟการใช้ไฟรายเดือน
          </h3>
          {recs.length === 0 ? (
            <div className="py-8 text-center text-[#718f7e] flex flex-col items-center gap-1.5">
              <FileText className="w-7 h-7" />
              <p className="text-xs font-bold">ยังไม่มีข้อมูลรอบบิลจริง — ไม่แสดงกราฟปลอม</p>
            </div>
          ) : (
            <MonthlyBillChart records={recs} />
          )}
        </section>

        <section className="bg-white rounded-[22px] p-4 shadow-md border border-[#d9eadb]/80">
          <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-[#073d25] mb-3">
            <Compass className="w-4 h-4 text-[#08783e]" /> ประวัติภารกิจ ({dash.total_missions_completed})
          </h3>
          {dash.mission_history.length === 0 ? (
            <div className="py-8 text-center text-[#718f7e] flex flex-col items-center gap-2">
              <Compass className="w-7 h-7" />
              <p className="text-xs font-bold">ยังไม่มีภารกิจที่สำเร็จ</p>
              <Link href="/quests" className="px-3 py-1.5 rounded-xl bg-[#edf6ec] text-[#073d25] text-xs font-bold">
                ไปหน้าภารกิจ
              </Link>
            </div>
          ) : (
            <MissionHistoryChart history={dash.mission_history} />
          )}
        </section>
      </div>

      {/* Deterministic Python Calculator */}
      <section className="bg-white rounded-[22px] p-4 shadow-md border border-[#d9eadb]/80">
        <div className="flex items-center justify-between mb-3">
          <h3 className="flex items-center gap-1.5 text-base font-extrabold text-[#073d25]">
            <Calculator className="w-5 h-5 text-[#08783e]" /> Eco Impact Calculator
          </h3>
          <span className="px-2.5 py-0.5 rounded-full bg-[#ddf5e6] text-[#08783e] text-[11px] font-bold">Python Deterministic</span>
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
              className={`px-3 py-1.5 rounded-full text-xs font-bold border whitespace-nowrap ${
                calcMode === m.id ? "bg-[#08783e] text-white border-[#08783e]" : "bg-white text-[#4d6b5b] border-[#d9eadb]"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {calcMode === "reduction" || calcMode === "usage" ? (
          <div className="grid grid-cols-2 gap-2.5 mb-3">
            <label className="text-xs font-bold text-[#073d25]">
              กำลังไฟ (W)
              <input value={watt} onChange={(e) => setWatt(e.target.value)} type="number" className="mt-1 w-full min-h-[42px] px-3 rounded-xl border border-[#d9eadb] font-normal text-sm" />
            </label>
            <label className="text-xs font-bold text-[#073d25]">
              {calcMode === "reduction" ? "ลดลง (ชม./วัน)" : "ใช้งาน (ชม./วัน)"}
              <input value={hours} onChange={(e) => setHours(e.target.value)} type="number" step="0.5" className="mt-1 w-full min-h-[42px] px-3 rounded-xl border border-[#d9eadb] font-normal text-sm" />
            </label>
            <label className="text-xs font-bold text-[#073d25]">
              จำนวนเครื่อง
              <input value={qty} onChange={(e) => setQty(e.target.value)} type="number" className="mt-1 w-full min-h-[42px] px-3 rounded-xl border border-[#d9eadb] font-normal text-sm" />
            </label>
            <label className="text-xs font-bold text-[#073d25]">
              จำนวนวัน
              <input value={days} onChange={(e) => setDays(e.target.value)} type="number" className="mt-1 w-full min-h-[42px] px-3 rounded-xl border border-[#d9eadb] font-normal text-sm" />
            </label>
          </div>
        ) : calcMode === "bill" ? (
          <div className="grid grid-cols-2 gap-2.5 mb-3">
            <label className="text-xs font-bold text-[#073d25]">
              บิลก่อนหน้า (kWh)
              <input value={pkwh} onChange={(e) => setPkwh(e.target.value)} type="number" className="mt-1 w-full min-h-[42px] px-3 rounded-xl border border-[#d9eadb] font-normal text-sm" />
            </label>
            <label className="text-xs font-bold text-[#073d25]">
              วันบิลก่อนหน้า
              <input value={pdays} onChange={(e) => setPdays(e.target.value)} type="number" className="mt-1 w-full min-h-[42px] px-3 rounded-xl border border-[#d9eadb] font-normal text-sm" />
            </label>
            <label className="text-xs font-bold text-[#073d25]">
              บิลปัจจุบัน (kWh)
              <input value={ckwh} onChange={(e) => setCkwh(e.target.value)} type="number" className="mt-1 w-full min-h-[42px] px-3 rounded-xl border border-[#d9eadb] font-normal text-sm" />
            </label>
            <label className="text-xs font-bold text-[#073d25]">
              วันบิลปัจจุบัน
              <input value={cdays} onChange={(e) => setCdays(e.target.value)} type="number" className="mt-1 w-full min-h-[42px] px-3 rounded-xl border border-[#d9eadb] font-normal text-sm" />
            </label>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2.5 mb-3">
            <label className="text-xs font-bold text-[#073d25]">
              ประเภทวัสดุ
              <select value={ritem} onChange={(e) => setRitem(e.target.value)} className="mt-1 w-full min-h-[42px] px-2.5 rounded-xl border border-[#d9eadb] font-normal text-sm bg-white">
                {(recyclingOptions.length ? recyclingOptions.map((r) => r.item_th) : ["รีไซเคิลกระดาษ", "รีไซเคิลพลาสติก", "รีไซเคิลอะลูมิเนียม"]).map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-bold text-[#073d25]">
              น้ำหนัก (กก.)
              <input value={rkg} onChange={(e) => setRkg(e.target.value)} type="number" step="0.1" className="mt-1 w-full min-h-[42px] px-3 rounded-xl border border-[#d9eadb] font-normal text-sm" />
            </label>
          </div>
        )}

        <button type="button" onClick={() => void runCalc()} className="w-full py-3 rounded-2xl btn-3d-green text-white font-bold text-sm">
          คำนวณผลประหยัด
        </button>

        {calcResult ? (
          <div className="mt-3">
            {calcMode === "recycling" ? (
              <div className="p-3 rounded-2xl bg-[#edf6ec] text-sm font-bold text-[#073d25] text-center">
                ลดคาร์บอนได้ {fmt(Number(calcResult.saved_carbon_kg), 4)} kgCO2eq
              </div>
            ) : calcMode === "usage" ? (
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="bg-[#edf6ec] rounded-xl p-2.5">
                  <div className="font-display font-black">{fmt(Number(calcResult.energy_kwh), 3)}</div>
                  <div className="text-[11px] text-[#4d6b5b]">kWh</div>
                </div>
                <div className="bg-[#edf6ec] rounded-xl p-2.5">
                  <div className="font-display font-black">{fmt(Number(calcResult.cost_baht), 2)}</div>
                  <div className="text-[11px] text-[#4d6b5b]">บาท</div>
                </div>
                <div className="bg-[#edf6ec] rounded-xl p-2.5">
                  <div className="font-display font-black">{fmt(Number(calcResult.carbon_kg), 3)}</div>
                  <div className="text-[11px] text-[#4d6b5b]">kgCO2eq</div>
                </div>
              </div>
            ) : (
              <div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="bg-[#edf6ec] rounded-xl p-2.5">
                    <div className={`font-display font-black ${Number(calcResult.saved_kwh) < 0 ? "text-[#dc4c4c]" : "text-[#073d25]"}`}>
                      {fmt(Number(calcResult.saved_kwh), 2)}
                    </div>
                    <div className="text-[11px] text-[#4d6b5b]">kWh</div>
                  </div>
                  <div className="bg-[#edf6ec] rounded-xl p-2.5">
                    <div className="font-display font-black">{fmt(Number(calcResult.saved_baht), 2)}</div>
                    <div className="text-[11px] text-[#4d6b5b]">บาท</div>
                  </div>
                  <div className="bg-[#edf6ec] rounded-xl p-2.5">
                    <div className="font-display font-black">{fmt(Number(calcResult.saved_carbon_kg), 3)}</div>
                    <div className="text-[11px] text-[#4d6b5b]">kgCO2eq</div>
                  </div>
                </div>
                {calcMode === "bill" ? (
                  <p className="text-[11px] text-[#4d6b5b] mt-1.5 text-center">
                    เปลี่ยนแปลง <strong>{fmt(Number(calcResult.reduction_percent), 2)}%</strong>
                  </p>
                ) : null}
              </div>
            )}
          </div>
        ) : null}
      </section>

      {/* Energy Records Table */}
      {recs.length > 0 ? (
        <section className="bg-white rounded-[22px] p-4 shadow-md border border-[#d9eadb]/80 overflow-x-auto">
          <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-[#073d25] mb-2">
            <CalendarCheck className="w-4 h-4 text-[#08783e]" /> ประวัติรอบบิล
          </h3>
          <table className="w-full text-xs min-w-[440px]">
            <thead>
              <tr className="bg-[#edf6ec] text-[#073d25]">
                <th className="p-2 text-left rounded-l-lg">รอบบิล</th>
                <th className="p-2 text-left">kWh</th>
                <th className="p-2 text-left">วัน</th>
                <th className="p-2 text-left">เฉลี่ย/วัน</th>
                <th className="p-2 text-left">เทียบก่อน</th>
                <th className="p-2 text-left">สถานะ</th>
                <th className="p-2 text-left rounded-r-lg">XP</th>
              </tr>
            </thead>
            <tbody>
              {recs.map((r) => (
                <tr key={r.id} className="border-b border-[#d9eadb]">
                  <td className="p-2 font-bold">{r.period_label}</td>
                  <td className="p-2">{fmt(r.kwh_used, 1)}</td>
                  <td className="p-2">{r.days_in_period}</td>
                  <td className="p-2">{fmt(r.daily_kwh, 2)}</td>
                  <td className="p-2">
                    {r.reduction_percent === null ? "-" : `${r.reduction_percent >= 0 ? "ลด " : "เพิ่ม "}${fmt(Math.abs(r.reduction_percent), 2)}%`}
                  </td>
                  <td className="p-2">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${evidenceBadgeClass(r.evidence_level)}`}>
                      {evidenceLabel(r.evidence_level)}
                    </span>
                  </td>
                  <td className="p-2">{r.reward_xp_awarded > 0 ? `+${r.reward_xp_awarded}` : "0"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      {/* Monthly Bill Modal */}
      {billOpen ? (
        <div
          className="fixed inset-0 z-[95] bg-[#073d25]/45 flex items-center justify-center p-4"
          onClick={(e) => e.target === e.currentTarget && setBillOpen(false)}
        >
          <div className="w-full max-w-[430px] max-h-[90vh] overflow-y-auto bg-white rounded-[26px] p-5 shadow-2xl animate-pop">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-base font-extrabold text-[#073d25]">Monthly Energy Challenge</h3>
              <button type="button" onClick={() => setBillOpen(false)} className="w-9 h-9 rounded-full bg-[#edf6ec] grid place-items-center">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex gap-2 p-2.5 rounded-2xl bg-[#e6f8ff] text-xs text-[#0b4f6c] mb-3">
              <Lock className="w-4 h-4 shrink-0 mt-0.5" />
              <span>ความเป็นส่วนตัว: ระบบไม่เก็บชื่อจริง ที่อยู่ หรือหมายเลขผู้ใช้ไฟฟ้า</span>
            </div>
            <div className="space-y-2.5">
              <select
                value={blMethod}
                onChange={(e) => setBlMethod(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-[#d9eadb] text-sm bg-white"
              >
                <option value="manual">กรอกจำนวนหน่วยไฟเอง (Self Reported)</option>
                <option value="meter_photo">ถ่ายภาพมิเตอร์ไฟฟ้า (Photo Supported)</option>
                <option value="bill_upload">อัปโหลดบิลค่าไฟ/ภาพหน้าจอแอป (Bill Recorded)</option>
              </select>
              {blMethod !== "manual" ? (
                <div>
                  <label className="w-full py-2.5 rounded-xl bg-[#77d6ff]/40 text-[#073d25] font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer">
                    <Upload className="w-4 h-4" /> เลือกรูปมิเตอร์หรือบิลเพื่อทำ OCR
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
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
                        }
                      }}
                    />
                  </label>
                  {blOcrMsg ? <p className="text-[11px] text-[#4d6b5b] mt-1">{blOcrMsg}</p> : null}
                </div>
              ) : null}
              <div className="grid grid-cols-2 gap-2">
                <input type="month" value={blPeriod} onChange={(e) => setBlPeriod(e.target.value)} className="min-h-[42px] px-3 rounded-xl border border-[#d9eadb] text-sm" />
                <input type="number" value={blDays} onChange={(e) => setBlDays(e.target.value)} placeholder="วันในรอบบิล" className="min-h-[42px] px-3 rounded-xl border border-[#d9eadb] text-sm" />
                <input type="number" value={blPrev} onChange={(e) => setBlPrev(e.target.value)} placeholder="เลขอ่านก่อน" className="min-h-[42px] px-3 rounded-xl border border-[#d9eadb] text-sm" />
                <input type="number" value={blCurr} onChange={(e) => setBlCurr(e.target.value)} placeholder="เลขอ่านหลัง" className="min-h-[42px] px-3 rounded-xl border border-[#d9eadb] text-sm" />
              </div>
              <input type="number" value={blKwh} onChange={(e) => setBlKwh(e.target.value)} placeholder="จำนวนหน่วยไฟ kWh" className="w-full min-h-[42px] px-3 rounded-xl border border-[#d9eadb] text-sm" />
              <label className="flex items-center gap-2 text-xs font-semibold text-[#073d25]">
                <input type="checkbox" checked={blConfirm} onChange={(e) => setBlConfirm(e.target.checked)} />
                ฉันตรวจสอบและยืนยันตัวเลขข้างต้นว่าถูกต้อง
              </label>
              <button type="button" onClick={() => void saveBill()} className="w-full py-3 rounded-2xl btn-3d-green text-white font-bold text-sm">
                บันทึกข้อมูลรอบบิล
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
