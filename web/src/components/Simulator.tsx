"use client";
import { EcoScore, useScores } from "./EcoScore";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, Lightbulb, Pencil, Plus } from "lucide-react";
import Link from "next/link";
import { Catalog, Device, Room, monthly, money as n, readRoom, update } from "@/lib/room";
import { makeIdempotencyKey } from "@/lib/api";
import { formatSourceLabel, isEstimatedSource } from "@/lib/format";
import { useCountUp } from "@/lib/motion";
import { ApplianceArt } from "./ApplianceArt";
import { useApp } from "./AppContext";

type Props = {
  kind: string;
  readBy?: string;
  name?: string;
  watt?: number | null;
  annual?: number | null;
  data: Catalog;
  room: Room;
  existing?: Device;
  onSaved: (room: Room) => void;
  onSync?: (room: Room) => void;
  onPower?: (v: string) => void;
  /** Extra fields for the edit menu, such as the appliance type after a scan. */
  editTop?: React.ReactNode;
};
export function Simulator({
  kind,
  readBy = "AI",
  name,
  watt,
  annual,
  data,
  room,
  existing,
  onSaved,
  onSync,
  onPower,
  editTop,
}: Props) {
  const { toast } = useApp();
  const router = useRouter();
  const cold = ["ตู้เย็น", "ตู้แช่เย็นแสดงสินค้า"].includes(kind);
  const mode =
    annual || (cold && !watt)
      ? "annual"
      : kind === "เครื่องซักผ้า" && !watt
        ? "cycle"
        : "hours";
  // With a single EGAT reference there is nothing to choose, so it is used at once.
  const only = data.refs[kind]?.length === 1 ? data.refs[kind][0] : undefined;
  const [d, set] = useState<Device>(
    () =>
      existing ?? {
        peer: only && (mode === "annual" ? only.annual : mode === "hours" && only.watt && watt) ? only.label : "",
        id: makeIdempotencyKey("device"),
        kind,
        name: name || kind,
        mode,
        power: annual || (mode === "hours" ? watt || 0 : 0),
        use: cold ? 24 : mode === "cycle" ? 12 : 8,
        qty: 1,
        rate: room.items.at(-1)?.rate ?? data.rate,
        warm: 0,
        warmHours: 0,
        source:
          annual || (mode === "hours" && watt)
            ? readBy + " อ่านจากภาพ · โปรดตรวจสอบ"
            : "กรอกเอง",
      },
  );
  type NumericKey = "power" | "qty" | "rate" | "use" | "warm" | "warmHours";
  const [drafts, setDrafts] = useState<Partial<Record<NumericKey, string>>>({});
  const [cutTo, setCut] = useState<number | null>(null);
  const [hoursOpen, openHours] = useState(false);
  const [busy, setBusy] = useState(false);
  const [altIndex, chooseAlt] = useState(0);
  const [price, setPrice] = useState("");
  const timed = d.mode === "hours",
    yearly = d.mode === "annual";
  const options = data.refs[kind] || [];
  const altList = data.alternatives[kind] || [];
  const alt = altList[altIndex];
  const cut = cutTo ?? (yearly ? 5 : d.use > 1 ? 1 : d.use / 2);
  const realCut = yearly ? cut : Math.min(cut, d.use);
  const kwh = monthly(d),
    bill = kwh * d.rate;
  const saved = yearly
    ? (kwh * realCut) / 100
    : kwh - monthly({ ...d, use: d.use - realCut });
  const valid =
    d.power > 0 &&
    d.power <= (timed ? 25000 : 100000) &&
    d.qty > 0 &&
    d.qty <= 100 &&
    Number.isInteger(d.qty) &&
    d.rate > 0 &&
    d.rate <= 100 &&
    d.use > 0 &&
    d.use <= 100 &&
    d.warm >= 0 &&
    d.warm <= 25000 &&
    d.warmHours >= 0 &&
    (!timed || d.use + d.warmHours <= 24) &&
    (!d.warmHours || d.warm > 0);
  const scores = useScores(valid ? [d] : [], room.version);
  const bigBill = useCountUp(valid ? Math.round(bill * 100) / 100 : 0);
  const guessed = isEstimatedSource(d.source);
  const refValue = (o: (typeof options)[number]) => (yearly ? o.annual : o.watt) || 0;
  const sizes = d.mode === "cycle" ? [] : options.filter((o) => refValue(o) > 0);
  const stored = room.items.find((x) => x.id === d.id);
  const alreadySaved = stored && (Object.keys(d) as (keyof Device)[]).every((k) => (stored[k] ?? "") === (d[k] ?? ""));
  function edit(patch: Partial<Device>) {
    set((prev) => ({ ...prev, ...patch }));
    setDrafts((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const k of ["power", "qty", "rate", "use", "warm", "warmHours"] as const) {
        if (patch[k] !== undefined && k in next) {
          delete next[k];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
    if (patch.power !== undefined)
      onPower?.(
        (patch.mode ?? d.mode) === "hours" && patch.power
          ? String(patch.power)
          : "",
      );
  }
  function field(key: NumericKey, label: string) {
    const displayValue =
      drafts[key] !== undefined ? drafts[key]! : d[key] === 0 ? "" : String(d[key]);
    return (
      <label>
        {label}
        <input
          type="number"
          inputMode={key === "qty" ? "numeric" : "decimal"}
          min="0"
          step={key === "qty" ? 1 : "any"}
          value={displayValue}
          placeholder="0"
          onChange={(e) => {
            const raw = e.target.value;
            setDrafts((prev) => ({ ...prev, [key]: raw }));
            const num = raw.trim() === "" ? 0 : Number(raw);
            if (!Number.isFinite(num)) return;
            set((prev) => ({
              ...prev,
              [key]: num,
              ...(key === "power"
                ? { source: "กรอกเอง", peer: prev.peer || (only && refValue(only) ? only.label : "") }
                : {}),
            }));
            if (key === "power") {
              onPower?.(d.mode === "hours" && num ? String(num) : "");
            }
          }}
          onBlur={() =>
            setDrafts((prev) => {
              if (!(key in prev)) return prev;
              const next = { ...prev };
              delete next[key];
              return next;
            })
          }
        />
      </label>
    );
  }
  /** One picker does both jobs: the size to compare with, and an estimate when the watts are unknown. */
  function pickSize(label: string) {
    const o = sizes.find((x) => x.label === label);
    if (!o) return edit({ peer: "" });
    edit({
      peer: o.label,
      ...(guessed || !d.power ? { power: refValue(o), source: "ค่าประมาณ กฟผ. · " + o.label } : {}),
      ...(sizes.length > 1 && [kind, ...sizes.map((x) => `${kind} ${x.label}`.slice(0, 100))].includes(d.name) ? { name: `${kind} ${o.label}`.slice(0, 100) } : {}),
    });
  }
  const sizeLabel = (o: (typeof options)[number]) => (o.label === "ค่าเริ่มต้น GLS" ? "ขนาดทั่วไป" : o.label);
  const sizePicker =
    sizes.length === 0 ? null : sizes.length <= 4 ? (
      <div className="flex flex-wrap gap-2" role="group" aria-label="ขนาดเครื่อง">
        {sizes.map((o) => (
          <button key={o.label} type="button" className="choice" aria-pressed={d.peer === o.label} onClick={() => pickSize(o.label)}>
            {sizeLabel(o)}
          </button>
        ))}
      </div>
    ) : (
      <select aria-label="ขนาดเครื่อง" value={d.peer ?? ""} onChange={(e) => pickSize(e.target.value)}>
        <option value="">เลือกขนาดเครื่อง</option>
        {sizes.map((o) => (
          <option key={o.label} value={o.label}>
            {sizeLabel(o)}
          </option>
        ))}
      </select>
    );
  const askSize = sizes.length > 0 && !d.peer;
  const span = (h: number) => (h < 1 ? n(Math.round(h * 60)) + " นาที" : n(h) + " ชั่วโมง");
  async function save(plan: boolean) {
    if (!valid || busy) return;
    setBusy(true);
    try {
      const next = await update(room.version, "save", {
        device: { ...d, name: d.name.trim() || kind },
      });
      onSaved(next);
      toast("บันทึกในห้องแล้ว", "gold");
      if (plan)
        router.push("/room?id=" + encodeURIComponent(d.id) + "&cut=" + realCut);
    } catch (e) {
      const err = e as Error & { status?: number };
      if (err.status === 409) {
        try {
          const fresh = await readRoom();
          (onSync ?? onSaved)(fresh);
          toast(
            "ข้อมูลห้องถูกอัปเดตจากหน้าต่างอื่นแล้ว ซิงก์ข้อมูลล่าสุดให้แล้ว กดบันทึกอีกครั้งได้เลย",
            "default",
          );
          return;
        } catch {
          // Fall through to showing the original conflict error
        }
      }
      toast(err.message, "error");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="eq sim">
      <div className="device-hero">
        <ApplianceArt kind={kind} />
        <div className="min-w-0">
          <h2>{d.name || kind}</h2>
          {d.power > 0 ? (
            <div className="watt tnum">
              {n(d.power)} <span className="text-2xl">{yearly ? "หน่วย/ปี" : timed ? "W" : "หน่วย/รอบ"}</span>
            </div>
          ) : null}
          <span className={`tag mt-1 ${d.power && !guessed && d.source !== "กรอกเอง" ? "" : "wait"}`}>
            {!d.power ? (
              "ยังไม่ทราบกำลังไฟ"
            ) : guessed ? (
              "ค่าประมาณจากข้อมูล กฟผ."
            ) : d.source === "กรอกเอง" ? (
              "ตัวเลขที่กรอกเอง"
            ) : (
              <>
                <Check size={16} /> {d.source.startsWith("OCR") ? "อ่านฉลากแล้ว" : "AI อ่านจากภาพ"}
              </>
            )}
          </span>
        </div>
      </div>

      {!valid ? (
        <section className="paper rounded-[20px] p-4 eq">
          <h3>{d.power ? "ตรวจตัวเลขอีกครั้ง" : "ขอข้อมูลอีกนิดเพื่อคิดค่าไฟ"}</h3>
          {sizes.length > 0 && !d.power && (
            <div>
              <p className="mb-2">เลือกขนาดที่ใกล้เคียงเพื่อดูค่าประมาณ</p>
              {sizePicker}
            </div>
          )}
          {field("power", yearly ? "หรือใส่หน่วยต่อปีจากฉลาก (kWh)" : timed ? "หรือใส่กำลังไฟจากฉลาก (W)" : "หน่วยไฟต่อรอบ (kWh)")}
          {d.power > 0 && (
            <small>จำนวนเครื่อง 1–100 ค่าไฟไม่เกิน 100 บาทต่อหน่วย และเวลารวมไม่เกิน 24 ชั่วโมงต่อวัน</small>
          )}
        </section>
      ) : (
        <>
          <section className="bill-card paper rounded-[20px] p-4">
            <b>ค่าไฟโดยประมาณ</b>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="big" aria-label={`${n(bill)} บาทต่อเดือน`}>
                  ฿{n(bigBill >= 100 ? Math.round(bigBill) : bigBill)}
                </span>{" "}
                <span className="text-ink-soft font-bold">/ เดือน</span>
              </div>
              {!yearly && (
                <button type="button" className="hours" aria-expanded={hoursOpen} onClick={() => openHours(!hoursOpen)}>
                  <Pencil size={16} /> {n(d.use)} {timed ? "ชม./วัน" : "รอบ/เดือน"}
                </button>
              )}
            </div>
            {hoursOpen && !yearly && (
              <input
                type="range"
                aria-label={timed ? "ชั่วโมงต่อวัน" : "รอบต่อเดือน"}
                min={timed ? 0.25 : 1}
                max={timed ? Math.max(0.25, 24 - d.warmHours) : 60}
                step={timed ? 0.25 : 1}
                value={d.use}
                onChange={(e) => edit({ use: +e.target.value })}
              />
            )}
            <small className="mt-1">
              {yearly
                ? "คิดจากหน่วยไฟต่อปีหารด้วย 12"
                : timed
                  ? `สมมติว่าเปิดวันละ ${n(d.use)} ชั่วโมง ครบ 30 วัน`
                  : `สมมติว่าใช้เดือนละ ${n(d.use)} รอบ`}{" "}
              ที่ {n(d.rate)} บาทต่อหน่วย{d.qty > 1 ? ` รวม ${d.qty} เครื่อง` : ""}
            </small>
            <div className="two tnum">
              <span>
                <b>{n(kwh)}</b> kWh
              </span>
              <span>
                <b>{n(kwh * data.factor)}</b> kgCO₂e
              </span>
            </div>
          </section>

          {askSize && (
            <section className="paper rounded-[20px] p-4">
              <b className="block mb-2">เครื่องนี้ขนาดไหน เลือกเพื่อดู Eco Score</b>
              {sizePicker}
            </section>
          )}
          <EcoScore
            scores={scores}
            id={d.id}
            missing={
              guessed
                ? "ตอนนี้ใช้ค่าประมาณ ใส่กำลังไฟจริงจากฉลากเพื่อรับคะแนน"
                : askSize
                  ? "เลือกขนาดเครื่องด้านบนก่อน"
                  : undefined
            }
          />

          {!cold && realCut > 0 && (
            <details className="tip">
              <summary>
                <Lightbulb size={36} className="shrink-0 text-ink" fill="#ffd21e" />
                <span>
                  <b>{yearly ? `ถ้าใช้ไฟลดลง ${n(realCut)}%` : timed ? `ลดวันละ ${span(realCut)}` : `ลดเดือนละ ${n(realCut)} รอบ`}</b>
                  <strong>ประหยัด ฿{n(saved * d.rate * 12)} / ปี</strong>
                </span>
              </summary>
              <input
                aria-label="ลดการใช้งาน"
                type="range"
                min={0}
                max={yearly ? 30 : d.use}
                step={yearly || !timed ? 1 : "any"}
                value={realCut}
                onChange={(e) => setCut(timed ? Math.max(1 / 60, Math.round(+e.target.value * 60) / 60) : Math.max(1, +e.target.value))}
              />
              <p>
                ค่าไฟเหลือ ฿{n(bill - saved * d.rate)} จาก ฿{n(bill)} ต่อเดือน ลดได้ {n(saved)} kWh และ {n(saved * data.factor)} kgCO₂e
              </p>
              {timed && (
                <button className="btn-line" disabled={busy} onClick={() => save(true)}>
                  บันทึกและดูแผน 7 วัน <ArrowRight size={17} />
                </button>
              )}
            </details>
          )}

          {alreadySaved && !existing ? (
            <Link href="/room" className="primary">
              <Check size={20} /> อยู่ในห้องแล้ว ดูห้องของฉัน
            </Link>
          ) : (
            <button className="primary" disabled={busy || alreadySaved} onClick={() => save(false)}>
              {stored ? <Check size={20} /> : <Plus size={20} />}
              {alreadySaved ? "บันทึกแล้ว" : stored ? "บันทึกการแก้ไข" : "เพิ่มเข้าห้องของฉัน"}
            </button>
          )}
        </>
      )}

      <details className="more">
        <summary>แก้ไขข้อมูล</summary>
        <div className="paper eq">
          {editTop}
          <label>
            ชื่อเครื่องในห้อง
            <input maxLength={100} value={d.name} onChange={(e) => edit({ name: e.target.value })} />
          </label>
          {sizes.length > 0 && !askSize && (
            <div>
              <b className="block text-sm mb-2">ขนาดเครื่อง</b>
              {sizePicker}
            </div>
          )}
          <div className="fields">
            {field("power", yearly ? "หน่วยต่อปี (kWh)" : timed ? "กำลังไฟเข้า (W)" : "kWh ต่อรอบ")}
            {field("qty", "จำนวนเครื่อง")}
          </div>
          <div className="fields">
            {!yearly && field("use", timed ? "ชั่วโมงต่อวัน" : "รอบต่อเดือน")}
            {field("rate", "บาทต่อหน่วย")}
          </div>
          {timed && kind === "หม้อหุงข้าว" && (
            <div className="fields">
              {field("warm", "กำลังอุ่น (W)")}
              {field("warmHours", "ชม. อุ่นต่อวัน")}
            </div>
          )}
          <label>
            คำนวณจาก
            <select
              value={d.mode}
              onChange={(e) => {
                const m = e.target.value as Device["mode"];
                const v = m === "annual" ? annual : m === "hours" ? watt : null;
                edit({
                  mode: m,
                  power: v || 0,
                  peer: v && only ? only.label : "",
                  source: v ? readBy + " อ่านจากภาพ · โปรดตรวจสอบ" : "กรอกเอง",
                  use: m === "cycle" ? 12 : cold ? 24 : 8,
                  warm: 0,
                  warmHours: 0,
                });
                setCut(null);
              }}
            >
              <option value="hours">กำลังไฟเฉลี่ย × เวลาที่ใช้</option>
              <option value="annual">หน่วยไฟต่อปีบนฉลาก</option>
              <option value="cycle">หน่วยไฟต่อรอบ × จำนวนรอบ</option>
            </select>
          </label>
          {cold && <small>ตู้เย็นและตู้แช่ควรใช้หน่วยต่อปีบนฉลาก หรือกำลังเฉลี่ยตลอด 24 ชั่วโมง</small>}
          {timed && kind === "เครื่องปรับอากาศ" && (
            <small>แอร์ปรับกำลังระหว่างทำงาน ใช้กำลังไฟเฉลี่ย หรือเลือกหน่วยต่อปีจากฉลาก</small>
          )}
          <small>ที่มาของตัวเลข: {d.power ? formatSourceLabel(d.source) : "ยังไม่มี ถ่ายป้ายกำลังไฟหรือกรอกเอง"}</small>
          <details>
            <summary>สูตรและที่มา</summary>
            <p>
              {yearly
                ? "หน่วยต่อปี ÷ 12"
                : timed
                  ? "(วัตต์ × ชั่วโมงต่อวัน รวมโหมดอุ่น) × 30 ÷ 1,000"
                  : "หน่วยต่อรอบ × รอบต่อเดือน"}{" "}
              × จำนวนเครื่อง แล้วคูณ {n(d.rate)} บาท/หน่วย
            </p>
            <p>
              ข้อมูลอ้างอิงของ กฟผ. ค่าไฟมาตรฐาน {data.rate} บาท/หน่วย และ {data.factor} kgCO₂e/kWh จำลอง 30 วัน/เดือน 12 เดือน/ปี
              ค่าไฟจริงขึ้นกับบิลและพฤติกรรม
            </p>
            <a href="https://labelno5.egat.co.th/home/ผลิตภัณฑ์เบอร์5/" target="_blank" rel="noreferrer">
              ตรวจสอบฉลากกับ กฟผ.
            </a>
          </details>
          {alt && (
            <details>
              <summary>ถ้าเปลี่ยนเป็นรุ่นฉลากเบอร์ 5</summary>
              <select aria-label="ตัวอย่างครัวเรือน" value={altIndex} onChange={(e) => chooseAlt(+e.target.value)}>
                {altList.map((a, i) => (
                  <option key={i} value={i}>
                    {a.option} เป็น {a.model} ({a.qty} เครื่อง)
                  </option>
                ))}
              </select>
              <p>ตัวอย่างครัวเรือนจากข้อมูล กฟผ. จำนวน {alt.qty} เครื่อง ใช้เทียบเมื่อขนาดและการใช้งานใกล้เคียงกัน</p>
              <p>
                จาก {n(alt.now)} เหลือ {n(alt.now - alt.saving)} kWh/ปี ลดได้ ฿{n(alt.saving * d.rate)}/ปี และ{" "}
                {n(alt.saving * data.factor)} kgCO₂e/ปี
              </p>
              <label>
                ต้นทุนเปลี่ยนรวม (บาท)
                <input type="number" min={0} value={price} onChange={(e) => setPrice(e.target.value)} />
              </label>
              {+price > 0 && d.rate > 0 && alt.saving > 0 && (
                <b>คืนทุนประมาณ {n(+price / (alt.saving * d.rate))} ปี</b>
              )}
            </details>
          )}
        </div>
      </details>
    </div>
  );
}
