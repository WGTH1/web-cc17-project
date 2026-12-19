import { fmt } from "@/lib/format";

type Period = { label: string; kwh: number };

/** Used for the player's own bills and for the example, so that both read the same way. */
export function BillResult({
  prev,
  curr,
  percent,
  kwh,
  baht,
  co2,
  children,
}: {
  prev: Period;
  curr: Period;
  percent: number;
  kwh: number;
  baht: number;
  co2: number;
  children: React.ReactNode;
}) {
  const worse = kwh < 0;
  const max = Math.max(1, prev.kwh, curr.kwh);
  return (
    <section className="paper rounded-[20px] p-4 sm:p-6 grid md:grid-cols-[1.3fr_1fr] gap-4 items-end">
      <div>
        <p className="font-bold">ใช้ไฟต่อวัน{worse ? "เพิ่มขึ้น" : "ลดลง"}</p>
        <p className={`text-5xl font-extrabold leading-tight tnum ${worse ? "text-bad-ink" : "text-brand"}`}>
          {fmt(Math.abs(percent), 1)}%
        </p>
        <div className="mt-3 space-y-2">
          {[prev, curr].map((r, i) => (
            <div key={`${i}-${r.label}`} className="grid grid-cols-[84px_1fr] items-center gap-3 text-sm font-semibold tnum">
              <span>{r.label}</span>
              <span className="flex items-center gap-2">
                <span
                  className={`h-9 rounded-lg shrink-0 ${
                    i === 0 ? "bg-violet" : worse ? "bg-bad-strong" : "bg-teal"
                  }`}
                  style={{ width: `${(r.kwh / max) * 62}%` }}
                />
                <span className="whitespace-nowrap">{fmt(r.kwh, 1)} kWh</span>
              </span>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3 mt-4 tnum">
          <p className="rounded-2xl bg-paper-2 p-3">
            <span className="block text-sm text-ink-soft">{worse ? "จ่ายเพิ่ม" : "ประหยัดเงิน"}</span>
            <strong className="text-2xl">฿{fmt(Math.abs(baht), 0)}</strong>
          </p>
          <p className="rounded-2xl bg-violet-2 p-3">
            <span className="block text-sm text-ink-soft">{worse ? "ปล่อย CO₂e เพิ่ม" : "ลด CO₂e"}</span>
            <strong className="text-2xl">{fmt(Math.abs(co2), 2)} กก.</strong>
          </p>
        </div>
        <p className="text-sm text-ink-soft mt-3">
          ต่างกัน {fmt(Math.abs(kwh), 1)} หน่วย เทียบแบบเฉลี่ยต่อวัน เงินคิดจากราคาอ้างอิงของ กฟผ.
        </p>
      </div>
      <div className="flex flex-col items-center gap-3">
        <img
          src={worse ? "/assets/art/think.webp" : "/assets/art/bill.webp"}
          alt=""
          className="w-full max-w-[220px] md:max-w-[280px]"
        />
        {children}
      </div>
    </section>
  );
}
