"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ScanLine,
  Pencil,
  Trash2,
  Users,
  Orbit,
  Sparkles,
  Trophy,
} from "lucide-react";
import {
  Catalog,
  Room,
  Plan,
  catalog,
  readRoom,
  money as n,
  total,
  cost,
  monthly,
  update,
} from "@/lib/room";
import { Simulator } from "@/components/Simulator";
import { useApp } from "@/components/AppContext";

function Steps({ plan: p }: { plan: Plan }) {
  return (
    <>
      <strong className="text-2xl text-[#b6ff8d]">
        ลดได้ราว ฿{n(p.saving)}/เดือน
      </strong>
      {p.saving + 0.005 < p.target && (
        <p>
          ยังขาด ฿{n(p.target - p.saving)} จากเป้าหมาย ฿{n(p.target)}
        </p>
      )}
      {p.steps.map((s, i) => (
        <div className="step" key={i}>
          <b>
            {s.name} · ฿{n(s.saving)}/เดือน
          </b>
          <p>
            ลดวันละ {n(s.cut * 60)} นาที · จาก {n(s.use)} เหลือ {n(s.use - s.cut)}{" "}
            ชม.
          </p>
        </div>
      ))}
      <p>
        คาดว่าจะลดได้ {n(p.steps.reduce((a, d) => a + d.kwh, 0) * p.factor)}{" "}
        kgCO₂e ใน 30 วัน
      </p>
      {p.docs.length > 0 && (
        <details>
          <summary>อ่านเพิ่มเติมจาก กฟผ.</summary>
          {p.docs.map((d, i) => (
            <p key={i}>
              <a href={d.url} target="_blank" rel="noreferrer">
                {d.title} ↗
              </a>
            </p>
          ))}
        </details>
      )}
    </>
  );
}

export default function MyRoom() {
  const { toast, setTotalXp, sessionVersion, openCoach } = useApp();
  const [r, setRoom] = useState<Room>();
  const [data, setData] = useState<Catalog>();
  const [editing, edit] = useState("");
  const [target, setTarget] = useState("300");
  const [preview, show] = useState<Plan>();
  const [specific, select] = useState<{ id: string; reduction: number }>();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, error] = useState("");
  useEffect(() => {
    let live = true;
    Promise.all([readRoom(), catalog()])
      .then(async ([room, c]) => {
        if (!live) return;
        setRoom(room);
        setData(c);
        const params = new URLSearchParams(location.search);
        const id = params.get("id"),
          reduction = Number(params.get("cut"));
        const item = room.items.find((x) => x.id === id);
        const custom =
          item && id && reduction > 0 ? { id, reduction } : undefined;
        const goal =
          custom && item
            ? (item.power * item.qty * reduction * 30 * item.rate) / 1000
            : Number(params.get("target"));
        if (goal > 0 && (!room.plan || room.plan.days.length === 7)) {
          select(custom);
          setTarget(String(goal));
          const p = await update<Plan>(room.version, "preview", {
            target: goal,
            ...custom,
          });
          if (live) show(p);
        }
      })
      .catch((e) => error(e.message));
    return () => {
      live = false;
    };
  }, [sessionVersion]);
  async function act(action: string, body: Record<string, unknown> = {}) {
    if (!r || busy) return;
    setBusy(true);
    error("");
    try {
      if (action === "preview") {
        show(await update<Plan>(r.version, action, { target: Number(target) }));
        return;
      }
      const next = await update(r.version, action, body);
      if (next.xp > r.xp) toast("ทำสำเร็จ +" + (next.xp - r.xp) + " XP", "gold");
      setRoom(next);
      setTotalXp(next.xp);
      show(undefined);
      select(undefined);
      edit("");
      if (action === "start") window.history.replaceState(null, "", "/room");
    } catch (e) {
      error((e as Error).message);
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }
  if (!r || !data) return <p>{err || "กำลังเปิดห้องของคุณ…"}</p>;
  const sum = total(r.items);
  const active = r.plan && r.plan.days.length < 7 ? r.plan : null;
  const sorted = [...r.items].sort((a, b) => cost(b) - cost(a));
  const days = r.members.reduce((a, m) => a + m.days, 0);
  return (
    <div className="eq">
      <div className="room-head">
        <div>
          <p>ห้องของฉัน · {r.items.reduce((a, x) => a + x.qty, 0)} เครื่อง</p>
          <strong>฿{n(sum)}</strong> / เดือน
          <p>
            ประมาณ {n(r.items.reduce((a, x) => a + monthly(x), 0))} kWh
            จากรายการที่เพิ่มเอง
          </p>
        </div>
        <Link className="primary" href="/scan">
          <ScanLine /> เพิ่มเครื่องใช้
        </Link>
      </div>
      <div className="grid gap-4 lg:grid-cols-2 items-start">
        <section className="panel eq">
          <h2>
            <Orbit /> เครื่องไหนใช้เงินมากที่สุด?
          </h2>
          {!sorted.length && (
            <p>
              เริ่มจากพัดลมสักเครื่อง ถ่ายป้ายกำลังไฟหรือกรอกข้อมูลเอง แล้วกลับมาดูสัดส่วนค่าไฟที่นี่
            </p>
          )}
          {sorted.map((d) => (
            <div key={d.id} className="step">
              <div className="flex items-center justify-between gap-2">
                <b>
                  {d.name} × {d.qty}
                </b>
                <b>฿{n(cost(d))}</b>
              </div>
              <div className="meter">
                <i style={{ width: (cost(d) / sum) * 100 + "%" }} />
              </div>
              <small>
                {n((cost(d) / sum) * 100)}% · {n(monthly(d))} kWh · {d.rate}{" "}
                บาท/หน่วย · {d.source}
              </small>
              <div className="flex gap-4 mt-2">
                <button onClick={() => edit(editing === d.id ? "" : d.id)}>
                  <Pencil size={15} />
                  {editing === d.id ? "ปิด" : "แก้ไข / ทดลองลด"}
                </button>
                <button
                  disabled={busy}
                  onClick={() =>
                    confirm("นำ " + d.name + " ออกจากห้อง?") &&
                    act("remove", { id: d.id })
                  }
                >
                  <Trash2 size={15} />
                  นำออก
                </button>
              </div>
              {editing === d.id && (
                <Simulator
                  existing={d}
                  room={r}
                  data={data}
                  kind={d.kind}
                  onSaved={(next) => {
                    setRoom(next);
                    edit("");
                    show(undefined);
                    select(undefined);
                  }}
                />
              )}
            </div>
          ))}
          <Link href="/ecodex">ดูสมุดสะสม EcoDex ↗</Link>
        </section>
        <section className="panel eq">
          <h2>
            <Sparkles /> แผนส่วนตัวของคูเอส
          </h2>
          {active ? (
            <>
              <b>ภารกิจ 7 วัน · ทำแล้ว {active.days.length}/7 วัน</b>
              <div className="meter">
                <i style={{ width: (active.days.length / 7) * 100 + "%" }} />
              </div>
              <Steps plan={active} />
              <small>
                แผนยึดข้อมูลวันที่เริ่ม บันทึกเมื่อทำครบทุกข้อแล้วเท่านั้น ผลจะอยู่ในกลุ่มประมาณการ
                อย่านับซ้ำกับภารกิจอื่น
              </small>
              <button
                className="primary"
                disabled={busy || active.days.includes(r.today)}
                onClick={() => act("check")}
              >
                {active.days.includes(r.today)
                  ? "บันทึกวันนี้แล้ว"
                  : "วันนี้ทำครบแล้ว +20 XP"}
              </button>
              <button
                disabled={busy}
                onClick={() =>
                  confirm("ยกเลิกแผนนี้? ประวัติผลที่บันทึกไว้จะยังอยู่") && act("cancel")
                }
              >
                ยกเลิกแผน
              </button>
            </>
          ) : (
            <>
              {r.plan && <b>ทำครบ 7 วันแล้ว เริ่มเป้าหมายใหม่ได้เลย</b>}
              {specific && preview ? (
                <button
                  onClick={() => {
                    select(undefined);
                    show(undefined);
                    setTarget("300");
                  }}
                >
                  แผนจากตัวจำลอง · เปลี่ยนเป็นทั้งห้อง
                </button>
              ) : (
                <>
                  <p>
                    เลือกเครื่องที่ค่าไฟสูงก่อน ลดเวลาไม่เกิน 25% หรือ 2 ชั่วโมงต่อวัน เว้นตู้เย็น
                    ตู้แช่ และรายการที่ไม่มีชั่วโมงใช้งาน
                  </p>
                  <label>
                    อยากประหยัดกี่บาทต่อเดือน?
                    <input
                      type="number"
                      value={target}
                      min="1"
                      onChange={(e) => {
                        setTarget(e.target.value);
                        show(undefined);
                        select(undefined);
                      }}
                    />
                  </label>
                  <button
                    className="secondary"
                    disabled={busy || !r.items.length || !(+target > 0)}
                    onClick={() => act("preview")}
                  >
                    วิเคราะห์ทั้งห้อง
                  </button>
                </>
              )}
              {preview && (
                <>
                  <Steps plan={preview} />
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() =>
                      act("start", { target: +target, ...specific })
                    }
                  >
                    เริ่มภารกิจ 7 วัน
                  </button>
                </>
              )}
            </>
          )}
          <small>รับโบนัส 100 XP เมื่อทำติดต่อกัน 7 วัน</small>
          {err && <p role="alert">{err}</p>}
          <button onClick={openCoach}>ถาม AI Coach เพิ่มเติม ↗</button>
        </section>
        <section className="panel eq">
          <h2>
            <Users /> ทีมประหยัดไฟ
          </h2>
          <small>สมาชิกที่มีรหัสจะเห็นชื่อ XP และจำนวนวันที่ทำแผนปัจจุบัน</small>
          {r.code ? (
            <>
              <b>รหัสชวนเพื่อน · {r.code}</b>
              <p>
                เป้าหมายทีม {days}/{r.members.length * 7} วันรวม
              </p>
              <div className="meter">
                <i
                  style={{ width: (days / (7 * r.members.length)) * 100 + "%" }}
                />
              </div>
              {r.members.map((m, i) => (
                <div key={i} className="flex justify-between">
                  <b>
                    {i + 1}. {m.name}
                  </b>
                  <span>
                    {m.days} วัน · {m.xp} XP
                  </span>
                </div>
              ))}
              <button disabled={busy} onClick={() => act("leave")}>
                ออกจากทีม
              </button>
            </>
          ) : (
            <>
              <button
                className="secondary"
                disabled={busy}
                onClick={() => act("createTeam")}
              >
                สร้างทีมและรับรหัส
              </button>
              <label>
                รหัสจากเพื่อน
                <input
                  value={code}
                  onChange={(e) => setCode(e.target.value.trim().toUpperCase())}
                />
              </label>
              <button
                disabled={busy || !code}
                onClick={() => act("join", { code })}
              >
                เข้าร่วมทีม
              </button>
            </>
          )}
        </section>
        <section className="panel eq">
          <h2>
            <Trophy /> สีชุดคูเอส · Lv. {r.level}
          </h2>
          <div className="grid grid-cols-2 gap-2">
            {Object.entries(r.outfits).map(([key, l], i) => (
              <button
                key={key}
                aria-pressed={r.outfit === key}
                disabled={busy || l > r.level}
                className="step flex-col"
                onClick={() => act("outfit", { code: key })}
              >
                <img
                  className={"suit-" + key}
                  width="72"
                  alt=""
                  src="/assets/space-bird-jetpack.png"
                />
                {["ดั้งเดิม", "มิ้นต์", "สุริยะ", "กาแล็กซี"][i]} · Lv.{l}
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
