"use client";
import { EcoScore, useScores } from "@/components/EcoScore";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ScanLine,
  Pencil,
  Trash2,
  Plus,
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
import { formatSourceLabel, isEstimatedSource } from "@/lib/format";
import { Simulator } from "@/components/Simulator";
import { useApp } from "@/components/AppContext";

const OUTFIT_NAMES: Record<string, string> = {
  classic: "ดั้งเดิม",
  mint: "มิ้นต์",
  sun: "สุริยะ",
  galaxy: "กาแล็กซี",
};

function Steps({ plan: p }: { plan: Plan }) {
  return (
    <>
      <strong className="text-2xl text-lime">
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
                {d.title}
              </a>
            </p>
          ))}
        </details>
      )}
    </>
  );
}

export default function MyRoom() {
  const { toast, setTotalXp, sessionVersion } = useApp();
  const [r, setRoom] = useState<Room>();
  const [data, setData] = useState<Catalog>();
  const [editing, edit] = useState("");
  const [adding, add] = useState("");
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
          try {
            const p = await update<Plan>(room.version, "preview", {
              target: goal,
              ...custom,
            });
            if (live) show(p);
          } catch (previewErr) {
            if (live) {
              select(undefined);
              toast((previewErr as Error).message, "error");
            }
          }
        }
      })
      .catch((e) => {
        if (live) error((e as Error).message);
      });
    return () => {
      live = false;
    };
  }, [sessionVersion, toast]);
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
      const apiErr = e as Error & { status?: number };
      if (apiErr.status === 409) {
        try {
          const fresh = await readRoom();
          setRoom(fresh);
          setTotalXp(fresh.xp);
          show(undefined);
          select(undefined);
          toast(
            "ข้อมูลห้องถูกอัปเดตจากหน้าต่างอื่นแล้ว ซิงก์ข้อมูลล่าสุดให้แล้ว ลองทำรายการอีกครั้ง",
            "default",
          );
          return;
        } catch {
          // Fall through to error display
        }
      }
      error(apiErr.message);
      toast(apiErr.message, "error");
    } finally {
      setBusy(false);
    }
  }
  const scores = useScores(r?.items ?? [], r?.version ?? 0);
  if (!r || !data)
    return err ? (
      <div role="alert" className="surface rounded-2xl p-6 flex flex-col items-center gap-3">
        <p>{err}</p>
        <button className="btn-gold" onClick={() => location.reload()}>
          ลองใหม่
        </button>
      </div>
    ) : (
      <p role="status" className="py-20 text-center text-mist">
        กำลังเปิดห้องของคุณ…
      </p>
    );
  const sum = total(r.items);
  const active = r.plan && r.plan.days.length < 7 ? r.plan : null;
  const sorted = [...r.items].sort((a, b) => cost(b) - cost(a));
  const days = r.members.reduce((a, m) => a + m.days, 0);
  return (
    <div className="eq">
      <div className="room-head">
        <div>
          <h1 className="text-xl font-bold">ห้องของฉัน</h1>
          {r.items.length > 0 ? (
            <>
              <strong className="tnum">฿{n(sum)}</strong> / เดือน
              <p>
                {r.items.reduce((a, x) => a + x.qty, 0)} เครื่อง ใช้ไฟประมาณ{" "}
                {n(r.items.reduce((a, x) => a + monthly(x), 0))} kWh
              </p>
            </>
          ) : (
            <p>ยังไม่มีเครื่องใช้ เพิ่มเครื่องแรกแล้วค่าไฟรวมจะขึ้นที่นี่</p>
          )}
        </div>
        <Link className="primary" href="/scan">
          <ScanLine /> เพิ่มเครื่องใช้
        </Link>
      </div>
      <div className="grid gap-4 lg:grid-cols-2 items-start">
        <section className="panel eq">
          <h2>เครื่องไหนใช้เงินมากที่สุด</h2>
          {!sorted.length && !r.todo.length && (
            <p>
              เริ่มจากพัดลมสักเครื่อง ถ่ายป้ายกำลังไฟหรือกรอกข้อมูลเอง แล้วกลับมาดูสัดส่วนค่าไฟที่นี่
            </p>
          )}
          {r.todo.length > 0 && (
            <div>
              <p>ของในโปรไฟล์ที่ยังไม่ได้คิดค่าไฟ</p>
              <div className="flex flex-wrap gap-2 mt-2">
                {r.todo.map((kind) => (
                  <button
                    key={kind}
                    className="choice"
                    aria-pressed={adding === kind}
                    onClick={() => add(adding === kind ? "" : kind)}
                  >
                    <Plus size={16} /> {kind}
                  </button>
                ))}
              </div>
              {adding && r.todo.includes(adding) && (
                <div className="mt-3">
                  <Simulator
                    key={adding}
                    room={r}
                    data={data}
                    kind={adding}
                    onSync={setRoom}
                    onSaved={(next) => {
                      setRoom(next);
                      add("");
                      show(undefined);
                      select(undefined);
                    }}
                  />
                </div>
              )}
            </div>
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
                <i style={{ width: (sum > 0 ? Math.min(100, (cost(d) / sum) * 100) : 0) + "%" }} />
              </div>
              <small>
                {sum > 0 ? Math.round((cost(d) / sum) * 100) : 0}% ของทั้งห้อง {n(monthly(d))} kWh คิดที่ {d.rate}{" "}
                บาท/หน่วย ({formatSourceLabel(d.source)})
              </small>
              {editing !== d.id && (
                <EcoScore
                  scores={scores}
                  id={d.id}
                  missing={
                    isEstimatedSource(d.source)
                      ? "กำลังใช้ค่าประมาณ กฟผ. — กด 'แก้ไข / ทดลองลด' แล้วใส่กำลังไฟจริงจากป้ายเครื่อง เพื่อรับคะแนน"
                      : undefined
                  }
                />
              )}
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
                  onSync={setRoom}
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
          <Link href="/ecodex">ดูสมุดสะสม EcoDex</Link>
        </section>
        <section className="panel eq">
          <h2>แผนลดค่าไฟ 7 วัน</h2>
          {active ? (
            <>
              <b>ทำแล้ว {active.days.length} จาก 7 วัน</b>
              <div className="meter">
                <i style={{ width: (active.days.length / 7) * 100 + "%" }} />
              </div>
              <Steps plan={active} />
              <small>
                แผนใช้ข้อมูลห้องในวันที่เริ่ม กดบันทึกเมื่อทำครบทุกข้อ ผลที่ได้เป็นค่าประมาณ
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
                  แผนนี้มาจากเครื่องเดียว เปลี่ยนเป็นดูทั้งห้อง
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
                    หาวิธีลดให้ถึงเป้า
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
        </section>
        <section className="panel eq">
          <h2>ทีมประหยัดไฟ</h2>
          <small>สมาชิกที่มีรหัสจะเห็นชื่อ XP และจำนวนวันที่ทำแผนปัจจุบัน</small>
          {r.code ? (
            <>
              <b>รหัสชวนเพื่อน {r.code}</b>
              <p>
                เป้าหมายทีม {days}/{r.members.length * 7} วันรวม
              </p>
              <div className="meter">
                <i
                  style={{
                    width:
                      (r.members.length > 0
                        ? Math.min(100, (days / (7 * r.members.length)) * 100)
                        : 0) + "%",
                  }}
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
                className="secondary"
                disabled={busy || !code}
                onClick={() => act("join", { code })}
              >
                เข้าร่วมทีม
              </button>
            </>
          )}
        </section>
        <section className="panel eq">
          <h2>ชุดของคูเอส</h2>
          <p>ตอนนี้คุณอยู่เลเวล {r.level}</p>
          <div className="grid grid-cols-2 gap-2">
            {Object.entries(r.outfits).map(([key, l]) => (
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
                  src="/assets/art/happy.webp"
                />
                {OUTFIT_NAMES[key] ?? key}
                <small>{l > r.level ? "ปลดล็อกที่เลเวล " + l : "ใช้ได้แล้ว"}</small>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
