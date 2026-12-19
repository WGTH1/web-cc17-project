"use client";
import { EcoScore, useScores } from "./EcoScore";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Leaf, Zap, SlidersHorizontal, ArrowRight, Check } from "lucide-react";
import { Catalog, Device, Room, monthly, money as n, readRoom, update } from "@/lib/room";
import { makeIdempotencyKey } from "@/lib/api";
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
  const [d, set] = useState<Device>(
    () =>
      existing ?? {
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
  const [cut, setCut] = useState(1);
  const [busy, setBusy] = useState(false);
  const [altIndex, chooseAlt] = useState(0);
  const [price, setPrice] = useState("");
  const timed = d.mode === "hours",
    yearly = d.mode === "annual";
  const options = data.refs[kind] || [];
  const altList = data.alternatives[kind] || [];
  const alt = altList[altIndex];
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
              ...(key === "power" ? { source: "กรอกเอง" } : {}),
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
      <label>
        ชื่อเครื่องในห้อง
        <input
          maxLength={100}
          value={d.name}
          onChange={(e) => edit({ name: e.target.value })}
        />
      </label>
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
              source: v ? readBy + " อ่านจากภาพ · โปรดตรวจสอบ" : "กรอกเอง",
              use: m === "cycle" ? 12 : cold ? 24 : 8,
              warm: 0,
              warmHours: 0,
            });
            setCut(1);
          }}
        >
          <option value="hours">กำลังไฟเฉลี่ย × เวลาที่ใช้</option>
          <option value="annual">หน่วยไฟต่อปีบนฉลาก</option>
          <option value="cycle">หน่วยไฟต่อรอบ × จำนวนรอบ</option>
        </select>
      </label>
      {cold && (
        <small>ตู้เย็นและตู้แช่ควรใช้หน่วยต่อปีบนฉลาก หรือกำลังเฉลี่ยตลอด 24 ชั่วโมง</small>
      )}
      {timed && kind === "เครื่องปรับอากาศ" && (
        <small>แอร์ปรับกำลังระหว่างทำงาน ใช้กำลังไฟเฉลี่ย หรือเลือกหน่วยต่อปีจากฉลาก</small>
      )}
      {options.length > 0 && d.mode !== "cycle" && (
        <label>
          ไม่มีตัวเลขบนฉลาก? เลือกตัวอย่าง กฟผ.
          <select
            value=""
            onChange={(e) => {
              const o = options[Number(e.target.value)];
              if (o)
                edit({
                  power: (yearly ? o.annual : o.watt) || 0,
                  source: "ประมาณจาก CSV 3 · " + o.label,
                  peer: o.label,
                });
            }}
          >
            <option value="" disabled>
              เลือกขนาดหรือประเภทที่ใกล้เคียง
            </option>
            {options.map((o, i) => (
              <option key={i} value={i} disabled={yearly && !o.annual}>
                {o.label} · {yearly ? o.annual + " kWh/ปี" : o.watt + " W"}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="fields">
        {field(
          "power",
          yearly ? "หน่วยต่อปี (kWh)" : timed ? "กำลังไฟเข้า (W)" : "kWh ต่อรอบ",
        )}
        {field("qty", "จำนวนเครื่อง")}
      </div>
      <small>
        {d.power ? d.source : "ยังไม่ทราบค่า · ถ่ายป้ายกำลังไฟหรือกรอกเอง"}
      </small>
      <div className="fields">
        {!yearly && field("use", timed ? "ชั่วโมงต่อวัน" : "รอบต่อเดือน")}
        {field("rate", "บาทต่อหน่วย")}
      </div>
      {timed && (
        <input
          type="range"
          aria-label="ชั่วโมงต่อวัน"
          min="0"
          max="24"
          step=".25"
          value={d.use}
          onChange={(e) => edit({ use: +e.target.value })}
        />
      )}
      {timed && kind === "หม้อหุงข้าว" && (
        <div className="fields">
          {field("warm", "กำลังอุ่น (W)")}
          {field("warmHours", "ชม. อุ่นต่อวัน")}
        </div>
      )}
      {valid ? (
        <>
          <div className="receipt" aria-live="polite">
            <div>ค่าไฟประมาณการ</div>
            <strong>฿{n(bill)}</strong> / เดือน
            <div className="metrics">
              <span>
                <Zap size={16} />
                {n(kwh)} kWh
              </span>
              <span>
                <Leaf size={16} />
                {n(kwh * data.factor)} kgCO₂e
              </span>
            </div>
            <p>
              {timed
                ? "฿" + n((d.power * d.qty * d.rate) / 1000) + "/ชม. · "
                : ""}
              ฿{n(bill / 30)}/วัน · ฿{n(bill * 12)}/ปี
            </p>
          </div>
          {!d.source.startsWith("ประมาณจาก CSV") &&
            !(!options.length || d.mode === "cycle") && (
              <label>
                ขนาดที่ใช้เทียบ (จำเป็นสำหรับ Eco Score)
                <select
                  value={d.peer ?? ""}
                  onChange={(e) => edit({ peer: e.target.value })}
                >
                  <option value="">ยังไม่เลือก</option>
                  {options.map((o, i) => (
                    <option
                      key={i}
                      value={o.label}
                      disabled={yearly && !o.annual}
                    >
                      {o.label} · {yearly ? o.annual + " kWh/ปี" : o.watt + " W"}
                    </option>
                  ))}
                </select>
              </label>
            )}
          <EcoScore scores={scores} id={d.id} />
          <div className="saving">
            <h3>
              <SlidersHorizontal size={19} />
              ลองลด{yearly ? "การใช้ไฟ" : timed ? "เวลาใช้งาน" : "จำนวนรอบ"}
            </h3>
            {cold && timed ? (
              <small>ใช้หน่วยต่อปีเพื่อจำลองการเปลี่ยนเครื่อง โดยยังเปิดตู้เย็นตลอดวัน</small>
            ) : (
              <>
                <b>
                  {yearly
                    ? n(realCut) + "%"
                    : "จาก " +
                      n(d.use) +
                      " เหลือ " +
                      n(d.use - realCut) +
                      (timed ? " ชม./วัน" : " รอบ/เดือน")}
                </b>
                <input
                  aria-label="ลดการใช้งาน"
                  type="range"
                  min={0}
                  max={yearly ? 30 : d.use}
                  step={yearly || !timed ? 1 : "any"}
                  value={realCut}
                  onChange={(e) =>
                    setCut(
                      timed
                        ? Math.round(+e.target.value * 60) / 60
                        : +e.target.value,
                    )
                  }
                />
                <p>
                  ค่าไฟเหลือ ฿{n(bill - saved * d.rate)} จาก ฿{n(bill)} ต่อเดือน
                </p>
                <strong>ประหยัด ฿{n(saved * d.rate)}/เดือน</strong>
                <p>
                  ฿{n(saved * d.rate * 12)}/ปี · ลด {n(saved)} kWh และ{" "}
                  {n(saved * data.factor)} kgCO₂e ต่อเดือน
                </p>
                {timed && realCut > 0 && (
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() => save(true)}
                  >
                    บันทึกและดูแผน 7 วัน <ArrowRight size={17} />
                  </button>
                )}
              </>
            )}
          </div>
          <button
            className="secondary"
            disabled={busy}
            onClick={() => save(false)}
          >
            <Check size={18} />
            {room.items.some((x) => x.id === d.id)
              ? "อัปเดตเครื่องในห้อง"
              : "ยืนยันและเพิ่มเข้าห้องของฉัน"}
          </button>
          <details>
            <summary>สูตรและที่มาของตัวเลข</summary>
            <p>
              {yearly
                ? "หน่วยต่อปี ÷ 12"
                : timed
                  ? "(วัตต์ × ชั่วโมงต่อวัน รวมโหมดอุ่น) × 30 ÷ 1,000"
                  : "หน่วยต่อรอบ × รอบต่อเดือน"}{" "}
              × จำนวนเครื่อง แล้วคูณ {n(d.rate)} บาท/หน่วย
            </p>
            <p>
              CSV 3 ของ กฟผ. · ค่าอ้างอิง {data.rate} บาท/หน่วย · {data.factor}{" "}
              kgCO₂e/kWh · จำลอง 30 วัน/เดือน 12 เดือน/ปี ค่าไฟจริงขึ้นกับบิลและพฤติกรรม
            </p>
          </details>
        </>
      ) : (
        <p>
          กรอกกำลังหรือหน่วยไฟ จำนวนเต็ม 1–100 เครื่อง อัตราไม่เกิน 100 บาท
          และเวลารวมไม่เกิน 24 ชม./วัน
        </p>
      )}
      {alt && (
        <details>
          <summary>เทียบตัวอย่างฉลากเบอร์ 5</summary>
          <select
            aria-label="ตัวอย่างครัวเรือน"
            value={altIndex}
            onChange={(e) => chooseAlt(+e.target.value)}
          >
            {altList.map((a, i) => (
              <option key={i} value={i}>
                {a.option} เป็น {a.model} ({a.qty} เครื่อง)
              </option>
            ))}
          </select>
          <p>
            ตัวอย่างครัวเรือน CSV 2 · {alt.qty} เครื่อง ·
            ใช้เพื่อเปรียบเทียบเมื่อขนาดและการใช้งานใกล้เคียงกัน
          </p>
          <b>{alt.model}</b>
          <p>
            จาก {n(alt.now)} เหลือ {n(alt.now - alt.saving)} kWh/ปี
          </p>
          <p>
            ลดได้ ฿{n(alt.saving * d.rate)}/ปี · {n(alt.saving * data.factor)}{" "}
            kgCO₂e/ปี
          </p>
          <label>
            ต้นทุนเปลี่ยนรวม (บาท)
            <input
              type="number"
              min={0}
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          </label>
          {+price > 0 && d.rate > 0 && alt.saving > 0 && (
            <b>คืนทุนประมาณ {n(+price / (alt.saving * d.rate))} ปี</b>
          )}
        </details>
      )}
      <a
        href="https://labelno5.egat.co.th/home/ผลิตภัณฑ์เบอร์5/"
        target="_blank"
        rel="noreferrer"
      >
        ตรวจสอบฉลากกับ กฟผ.
      </a>
    </div>
  );
}
