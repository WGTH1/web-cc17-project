"use client";

import { FileUp, Lock, Upload } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/AppContext";
import { Modal } from "@/components/Modal";
import { ecoApi } from "@/lib/api";
import { evidenceBadgeClass, evidenceLabel, fmt, todayBangkokMonth } from "@/lib/format";
import { readBill } from "@/lib/ocr";
import type { ImpactDashboardResponse } from "@/lib/types";

const MonthlyBillChart = dynamic(() => import("@/components/Charts").then((m) => m.MonthlyBillChart), { ssr: false });
const MissionHistoryChart = dynamic(() => import("@/components/Charts").then((m) => m.MissionHistoryChart), {
  ssr: false,
});

const MODES = [
  { id: "reduction", label: "ลดเวลาใช้" },
  { id: "usage", label: "ค่าไฟที่ใช้" },
  { id: "bill", label: "เทียบบิล" },
  { id: "recycling", label: "รีไซเคิล" },
] as const;

function NumberField({
  label,
  value,
  onChange,
  max,
  step = "any",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  max?: number;
  step?: string;
}) {
  return (
    <label className="field-label">
      {label}
      <input
        type="number"
        inputMode="decimal"
        min={0}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="control"
      />
    </label>
  );
}

export default function ImpactPage() {
  const { setTotalXp, showReward, toast, recyclingOptions, sessionVersion } = useApp();
  const [dash, setDash] = useState<ImpactDashboardResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [calcMode, setCalcMode] = useState<(typeof MODES)[number]["id"]>("reduction");
  const [calcResult, setCalcResult] = useState<Record<string, unknown> | null>(null);
  const [watt, setWatt] = useState("1000");
  const [hours, setHours] = useState("1");
  const [qty, setQty] = useState("1");
  const [days, setDays] = useState("30");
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
  const [blConfirm, setBlConfirm] = useState(false);
  const [blHash, setBlHash] = useState<string | null>(null);
  const [blFile, setBlFile] = useState<File | null>(null); // kept only while a server check is still possible
  const [blOcrMsg, setBlOcrMsg] = useState("");
  const [savingBill, setSavingBill] = useState(false);
  const [ocrBusy, setOcrBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setLoadError(null);
      setDash(await ecoApi.getImpactDashboard());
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
    return loadError ? (
      <div role="alert" className="surface rounded-2xl p-6 flex flex-col items-center gap-3 text-center">
        <p>{loadError}</p>
        <button type="button" onClick={() => void load()} className="btn-gold">
          ลองใหม่
        </button>
      </div>
    ) : (
      <p role="status" className="py-20 text-center text-mist">
        กำลังโหลดผลของคุณ…
      </p>
    );
  }

  const g = dash.segregated_impacts;
  const recs = dash.energy_records;
  const consts = dash.constants;
  const prev = recs.length > 1 ? recs[recs.length - 2] : null;
  const curr = recs.length > 0 ? recs[recs.length - 1] : null;
  const saved = curr?.saved_kwh_vs_prev ?? 0;
  const increased = saved < 0;
  const maxKwh = Math.max(1, prev?.kwh_used ?? 0, curr?.kwh_used ?? 0);

  const groups = [
    {
      title: "จากบิลและมิเตอร์",
      note: "เทียบบิลจริงของบ้านคุณแต่ละรอบ",
      data: g.METER_BILL,
      period: "",
      empty: recs.length === 1 ? "มีบิลแล้ว 1 รอบ เพิ่มอีกรอบเพื่อเทียบ" : "ยังไม่มีบิล",
    },
    {
      title: "จากภารกิจที่ทำ",
      note: "ประมาณจากเวลาที่คุณบอกว่าลดได้",
      data: g.ESTIMATED,
      period: "",
      empty: "ยังไม่มีภารกิจที่คิดเป็นหน่วยไฟได้",
    },
    {
      title: "โอกาสที่ยังลดได้",
      note: g.POTENTIAL.label || "ค่าเฉลี่ยจากบ้านตัวอย่างของ กฟผ. ไม่ใช่ผลของคุณ",
      data: g.POTENTIAL,
      period: "/ปี",
      empty: "ไม่มีบ้านตัวอย่างประเภทเดียวกัน",
    },
  ];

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
      setCalcResult(null);
      toast((e as Error).message, "error");
    }
  }

  function openBill() {
    setBlHash(null);
    setBlFile(null);
    setBlOcrMsg("");
    setBlConfirm(false);
    setBillOpen(true);
  }

  // The phone reads bills first. XP needs numbers that the server read itself, so offer that as a choice.
  async function readPhoto(file: File, onServer: boolean) {
    setOcrBusy(true);
    setBlOcrMsg("กำลังอ่านตัวเลขจากภาพ…");
    setBlConfirm(false);
    setBlHash(null);
    setBlFile(null);
    setBlPrev("");
    setBlCurr("");
    setBlKwh("");
    try {
      const units = !onServer && blMethod === "bill_upload" ? await readBill(file).catch(() => null) : null;
      const res = await ecoApi.ocrEnergyBill(file, units);
      const o = res.ocr;
      setBlHash(res.image_sha256);
      if (/^20\d\d-(0[1-9]|1[0-2])$/.test(String(o.period_label || ""))) setBlPeriod(String(o.period_label));
      if (o.days_in_period) setBlDays(String(o.days_in_period));
      if (o.previous_reading != null) setBlPrev(String(o.previous_reading));
      if (o.current_reading != null) setBlCurr(String(o.current_reading));
      if (o.kwh_used != null) setBlKwh(String(o.kwh_used));
      const local = o.provider === "local_ocr";
      if (local && res.server_can_read) setBlFile(file);
      setBlOcrMsg(
        local
          ? "อ่านหน่วยไฟจากในเครื่องแล้ว ตรวจตัวเลขและรอบบิลก่อนบันทึก"
          : o.kwh_used != null || o.current_reading != null
            ? "อ่านตัวเลขจากภาพแล้ว ตรวจให้ตรงกับบิลก่อนบันทึก"
            : "อ่านตัวเลขจากภาพนี้ไม่ได้ กรอกเองได้ด้านล่าง",
      );
    } catch (err) {
      setBlOcrMsg((err as Error).message);
    } finally {
      setOcrBusy(false);
    }
  }

  async function saveBill() {
    if (savingBill) return;
    const daysNum = Number(blDays);
    const hasReadings = blPrev !== "" && blCurr !== "";
    const kwhNum = blKwh !== "" ? Number(blKwh) : 0;
    const problem = !/^20\d\d-(0[1-9]|1[0-2])$/.test(blPeriod)
      ? "เลือกเดือนของรอบบิลก่อน"
      : blPeriod > todayBangkokMonth()
        ? "ยังบันทึกรอบบิลของเดือนในอนาคตไม่ได้"
        : !Number.isInteger(daysNum) || daysNum < 1 || daysNum > 62
          ? "จำนวนวันในรอบบิลต้องอยู่ระหว่าง 1 ถึง 62 วัน"
          : blKwh === "" && !hasReadings
            ? "กรอกจำนวนหน่วยไฟ หรือเลขมิเตอร์ทั้งสองครั้ง"
            : hasReadings && Number(blCurr) < Number(blPrev)
              ? "เลขมิเตอร์ครั้งหลังต้องไม่น้อยกว่าครั้งก่อน"
              : !Number.isFinite(kwhNum) || kwhNum < 0
                ? "จำนวนหน่วยไฟไม่ถูกต้อง"
                : !blConfirm
                  ? "ตรวจตัวเลขแล้วติ๊กยืนยันก่อนบันทึก"
                  : "";
    if (problem) {
      toast(problem, "error");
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
      showReward({
        title: `บันทึกรอบบิล ${res.record.period_label} แล้ว`,
        subtitle: `เฉลี่ยวันละ ${fmt(res.record.daily_kwh, 2)} หน่วย (${evidenceLabel(res.record.evidence_level)})`,
        xpAwarded: res.record.reward_xp_awarded || 0,
        achievements: res.new_achievements || [],
        extraNote: res.reward_note,
      });
      await load();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setSavingBill(false);
    }
  }

  const num = (key: string) => Number(calcResult?.[key]);

  return (
    <>
      <div className="impact-banner">
        <h1 className="text-2xl sm:text-3xl font-bold">ผลประหยัดของฉัน</h1>
        {prev && curr ? (
          <p className="mt-2">
            รอบ {curr.period_label} ใช้ไฟต่อวัน{increased ? "เพิ่มขึ้น" : "ลดลง"}{" "}
            <strong className={`tnum ${increased ? "text-bad" : "text-lime"}`}>
              {fmt(Math.abs(curr.reduction_percent ?? 0), 1)}%
            </strong>
          </p>
        ) : (
          <p className="mt-2">บันทึกบิลสองรอบ แล้วดูว่าใช้ไฟลดลงจริงไหม</p>
        )}
        <button type="button" onClick={openBill} className="btn-gold mt-4">
          <FileUp className="w-5 h-5" /> บันทึกบิลหรือมิเตอร์
        </button>
      </div>

      {prev && curr ? (
        <section className="paper rounded-2xl p-4 sm:p-6">
          <h2 className="text-lg font-bold mb-3">
            {prev.period_label} เทียบกับ {curr.period_label}
          </h2>
          {[prev, curr].map((r) => (
            <div key={r.id} className="grid grid-cols-[70px_1fr_auto] items-center gap-3 py-1 text-sm font-semibold tnum">
              <span>{r.period_label}</span>
              <span className="h-5 rounded bg-paper-2 overflow-hidden">
                <span
                  className={`block h-full ${r === prev ? "bg-ink-soft" : increased ? "bg-bad-strong" : "bg-brand"}`}
                  style={{ width: `${(r.kwh_used / maxKwh) * 100}%` }}
                />
              </span>
              <span>{fmt(r.kwh_used, 1)} หน่วย</span>
            </div>
          ))}
          <p className="mt-3 tnum">
            {increased ? "ใช้เพิ่ม" : "ประหยัดได้"} <strong>{fmt(Math.abs(saved), 1)} หน่วย</strong> ประมาณ{" "}
            {fmt(Math.abs(curr.saved_baht_vs_prev ?? 0), 0)} บาท และ {fmt(Math.abs(curr.saved_co2_vs_prev ?? 0), 2)}{" "}
            kgCO₂e เทียบแบบเฉลี่ยต่อวัน
          </p>
        </section>
      ) : null}

      <section className="surface rounded-2xl p-4 sm:p-6">
        <h2 className="text-lg font-bold">ตัวเลขสามกลุ่มที่ไม่นำมารวมกัน</h2>
        <p className="text-sm text-mist mt-1">แต่ละกลุ่มน่าเชื่อถือไม่เท่ากัน จึงแยกไว้เพื่อไม่ให้นับซ้ำ</p>
        <div className="mt-3 divide-y divide-line">
          {groups.map((row) => (
            <div key={row.title} className="py-3 md:flex md:items-baseline md:justify-between gap-6">
              <div className="md:max-w-[55%]">
                <h3 className="font-bold">{row.title}</h3>
                <p className="text-sm text-mist">{row.note}</p>
              </div>
              {row.data.count ? (
                <p className="tnum mt-1 md:mt-0 md:text-right">
                  <strong className={row.period ? "text-snow" : row.data.kwh_saved < 0 ? "text-bad" : "text-lime"}>
                    {fmt(row.data.kwh_saved, 1)} หน่วย{row.period}
                  </strong>
                  <span className="block text-sm text-mist">
                    {fmt(row.data.baht_saved, 0)} บาท และ {fmt(row.data.co2_kg_saved, 1)} kgCO₂e
                  </span>
                </p>
              ) : (
                <p className="text-sm text-mist mt-1 md:mt-0">{row.empty}</p>
              )}
            </div>
          ))}
        </div>
        <p className="text-xs text-mist mt-2">
          คิดที่ {consts.reference_price} {consts.price_unit} และ {consts.emission_factor} {consts.emission_unit} จาก{" "}
          {consts.source_file} ของ กฟผ.{" "}
          <Link href="/demo-impact" className="text-gold font-semibold underline underline-offset-4">
            ดูผลวิเคราะห์ 30 ครัวเรือน
          </Link>
        </p>
      </section>

      {recs.length > 0 || dash.mission_history.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {recs.length > 0 ? (
            <section className="surface rounded-2xl p-4 sm:p-5">
              <h2 className="font-bold mb-3">หน่วยไฟแต่ละรอบบิล</h2>
              <MonthlyBillChart records={recs} />
            </section>
          ) : null}
          {dash.mission_history.length > 0 ? (
            <section className="surface rounded-2xl p-4 sm:p-5">
              <h2 className="font-bold mb-3">ภารกิจที่ทำสำเร็จ {dash.total_missions_completed} ครั้ง</h2>
              <MissionHistoryChart history={dash.mission_history} />
            </section>
          ) : null}
        </div>
      ) : null}

      <section className="surface rounded-2xl p-4 sm:p-6">
        <h2 className="text-lg font-bold mb-3">ลองคำนวณ</h2>
        <div className="flex flex-wrap gap-2 mb-4">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              aria-pressed={calcMode === m.id}
              onClick={() => {
                setCalcMode(m.id);
                setCalcResult(null);
              }}
              className="choice"
            >
              {m.label}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runCalc();
          }}
        >
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
            {calcMode === "reduction" || calcMode === "usage" ? (
              <>
                <NumberField label="กำลังไฟ (วัตต์)" value={watt} onChange={setWatt} max={25000} />
                <NumberField
                  label={calcMode === "reduction" ? "ลดวันละ (ชั่วโมง)" : "ใช้วันละ (ชั่วโมง)"}
                  value={hours}
                  onChange={setHours}
                  max={24}
                />
                <NumberField label="จำนวนเครื่อง" value={qty} onChange={setQty} max={1000} step="1" />
                <NumberField label="จำนวนวัน" value={days} onChange={setDays} max={3660} step="1" />
              </>
            ) : calcMode === "bill" ? (
              <>
                <NumberField label="บิลก่อน (หน่วย)" value={pkwh} onChange={setPkwh} max={1000000} />
                <NumberField label="บิลก่อน (วัน)" value={pdays} onChange={setPdays} max={366} step="1" />
                <NumberField label="บิลนี้ (หน่วย)" value={ckwh} onChange={setCkwh} max={1000000} />
                <NumberField label="บิลนี้ (วัน)" value={cdays} onChange={setCdays} max={366} step="1" />
              </>
            ) : (
              <>
                <label className="field-label">
                  วัสดุ
                  <select value={ritem} onChange={(e) => setRitem(e.target.value)} className="control">
                    {(recyclingOptions.length
                      ? recyclingOptions.map((r) => r.item_th)
                      : ["รีไซเคิลกระดาษ", "รีไซเคิลพลาสติก", "รีไซเคิลอะลูมิเนียม"]
                    ).map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </select>
                </label>
                <NumberField label="น้ำหนัก (กก.)" value={rkg} onChange={setRkg} max={100000} />
              </>
            )}
          </div>
          <button type="submit" className="btn-line">
            คำนวณ
          </button>
        </form>
        <p aria-live="polite" className="mt-3 tnum">
          {calcResult ? (
            calcMode === "recycling" ? (
              <>
                ลดคาร์บอนได้ <strong className="text-lime">{fmt(num("saved_carbon_kg"), 4)} kgCO₂e</strong>
              </>
            ) : calcMode === "usage" ? (
              <>
                ใช้ไฟ <strong className="text-gold">{fmt(num("energy_kwh"), 3)} หน่วย</strong> ประมาณ{" "}
                {fmt(num("cost_baht"), 2)} บาท และปล่อย {fmt(num("carbon_kg"), 3)} kgCO₂e
              </>
            ) : (
              <>
                {num("saved_kwh") < 0 ? "ใช้เพิ่ม " : "ประหยัดได้ "}
                <strong className={num("saved_kwh") < 0 ? "text-bad" : "text-lime"}>
                  {fmt(Math.abs(num("saved_kwh")), 2)} หน่วย
                </strong>{" "}
                ประมาณ {fmt(Math.abs(num("saved_baht")), 2)} บาท และ {fmt(Math.abs(num("saved_carbon_kg")), 3)} kgCO₂e
                {calcMode === "bill" ? ` (${fmt(Math.abs(num("reduction_percent")), 2)}% ต่อวัน)` : ""}
              </>
            )
          ) : null}
        </p>
      </section>

      {recs.length > 0 ? (
        <section className="surface rounded-2xl p-4 sm:p-6">
          <h2 className="text-lg font-bold mb-2">รอบบิลที่บันทึกไว้</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[520px] tnum">
              <thead className="text-mist text-left">
                <tr className="border-b border-line">
                  {["รอบบิล", "หน่วย", "วัน", "เฉลี่ย/วัน", "เทียบรอบก่อน", "ที่มา", "XP"].map((h) => (
                    <th key={h} className="py-2.5 pr-3 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {recs.map((r) => (
                  <tr key={r.id} className="border-b border-line last:border-b-0">
                    <td className="py-2.5 pr-3 font-bold">{r.period_label}</td>
                    <td className="pr-3">{fmt(r.kwh_used, 1)}</td>
                    <td className="pr-3">{r.days_in_period}</td>
                    <td className="pr-3">{fmt(r.daily_kwh, 2)}</td>
                    <td className="pr-3">
                      {r.reduction_percent === null
                        ? "ไม่มีรอบก่อน"
                        : `${r.reduction_percent >= 0 ? "ลด " : "เพิ่ม "}${fmt(Math.abs(r.reduction_percent), 2)}%`}
                    </td>
                    <td className="pr-3">
                      <span
                        className={`px-2 py-0.5 rounded-md text-xs font-semibold whitespace-nowrap ${evidenceBadgeClass(r.evidence_level)}`}
                      >
                        {evidenceLabel(r.evidence_level)}
                      </span>
                    </td>
                    <td>{r.reward_xp_awarded > 0 ? `+${r.reward_xp_awarded}` : "0"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {billOpen ? (
        <Modal title="บันทึกรอบบิล" onClose={() => setBillOpen(false)}>
          <form
            noValidate
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              void saveBill();
            }}
          >
            <label className="field-label">
              ใช้ข้อมูลจาก
              <select
                value={blMethod}
                onChange={(e) => {
                  setBlMethod(e.target.value);
                  setBlHash(null);
                  setBlFile(null);
                  setBlOcrMsg("");
                }}
                className="control"
              >
                <option value="manual">กรอกหน่วยไฟเอง</option>
                <option value="bill_upload">ภาพบิลค่าไฟ</option>
                <option value="meter_photo">ภาพมิเตอร์</option>
              </select>
            </label>
            {blMethod !== "manual" ? (
              <div className="space-y-2">
                <p className="flex gap-2 text-sm text-ink-soft">
                  <Lock className="w-4 h-4 shrink-0 mt-1" />
                  <span>
                    ปิดชื่อ ที่อยู่ และเลขผู้ใช้ไฟก่อนเลือกภาพ
                    {blMethod === "bill_upload"
                      ? " บิลจะอ่านในเครื่องคุณก่อน ถ้าอ่านไม่ออกจึงส่งให้ AI บนเซิร์ฟเวอร์"
                      : " ภาพมิเตอร์จะส่งให้ AI บนเซิร์ฟเวอร์อ่าน"}
                  </span>
                </p>
                <label className="btn-soft w-full has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-[#0b6158]">
                  <Upload className="w-4 h-4" /> {ocrBusy ? "กำลังอ่านภาพ…" : blHash ? "เลือกภาพใหม่" : "เลือกภาพ"}
                  <input
                    type="file"
                    accept="image/*"
                    disabled={ocrBusy}
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      if (f) void readPhoto(f, false);
                    }}
                  />
                </label>
                <p aria-live="polite" className="text-sm">
                  {blOcrMsg}
                </p>
                {blFile ? (
                  <button
                    type="button"
                    disabled={ocrBusy}
                    onClick={() => void readPhoto(blFile, true)}
                    className="text-sm text-left font-semibold text-brand underline underline-offset-4 min-h-11"
                  >
                    ส่งภาพนี้ให้ AI บนเซิร์ฟเวอร์ตรวจ เพื่อรับ XP เมื่อใช้ไฟลดลง
                  </button>
                ) : null}
              </div>
            ) : (
              <p className="text-sm text-ink-soft">กรอกเองใช้ดูกราฟและเทียบผลได้ แต่ไม่ได้ XP จากการลดใช้ไฟ</p>
            )}
            <div className="grid grid-cols-2 gap-3">
              <label className="field-label">
                เดือน
                <input
                  type="month"
                  value={blPeriod}
                  max={todayBangkokMonth()}
                  onChange={(e) => setBlPeriod(e.target.value)}
                  className="control"
                />
              </label>
              <NumberField label="จำนวนวัน" value={blDays} onChange={setBlDays} max={62} step="1" />
            </div>
            <NumberField label="หน่วยไฟที่ใช้ (kWh)" value={blKwh} onChange={setBlKwh} max={50000} />
            <div className="grid grid-cols-2 gap-3">
              <NumberField label="เลขมิเตอร์ครั้งก่อน" value={blPrev} onChange={setBlPrev} />
              <NumberField label="เลขมิเตอร์ครั้งหลัง" value={blCurr} onChange={setBlCurr} />
            </div>
            <p className="text-sm text-ink-soft">กรอกหน่วยไฟ หรือเลขมิเตอร์ทั้งสองครั้ง อย่างใดอย่างหนึ่งก็พอ</p>
            <label className="flex items-center gap-3 min-h-11 text-sm font-semibold">
              <input
                type="checkbox"
                checked={blConfirm}
                onChange={(e) => setBlConfirm(e.target.checked)}
                className="w-5 h-5 shrink-0"
              />
              ตรวจตัวเลขแล้ว ตรงกับบิลหรือมิเตอร์
            </label>
            <button type="submit" disabled={savingBill || ocrBusy} className="btn-gold w-full">
              {savingBill ? "กำลังบันทึก…" : "บันทึกรอบบิล"}
            </button>
          </form>
        </Modal>
      ) : null}
    </>
  );
}
