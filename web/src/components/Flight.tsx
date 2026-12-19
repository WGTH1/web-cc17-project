"use client";
import { useEffect, useRef, useState } from "react";
import {
  Fan,
  Lightbulb,
  Tv,
  Power,
  Star,
  RotateCcw,
  ChevronRight,
  Gamepad2,
  X,
} from "lucide-react";
import Link from "next/link";
import { money } from "@/lib/room";

const levels = [
  { name: "พัดลม", w: 50, x: 585, y: 222, icon: Fan, tip: "ปิดพัดลมเมื่อออกจากห้อง" },
  {
    name: "หลอด LED",
    w: 7,
    x: 656,
    y: 145,
    icon: Lightbulb,
    tip: "ใช้แสงธรรมชาติช่วงกลางวัน",
  },
  {
    name: "โทรทัศน์",
    w: 65.08,
    x: 719,
    y: 202,
    icon: Tv,
    tip: "ตั้งเวลาปิดทีวีก่อนนอน",
  },
];
const origin = { x: 165, y: 260 };
type Point = typeof origin;
const rest = { x: 0, y: 0 };
function fly(p: Point, t: number) {
  return {
    x: origin.x + p.x * (1 - 6.6 * t),
    y: origin.y + p.y * (1 - 6.6 * t) + 300 * t * t,
  };
}
function constrain(x: number, y: number) {
  const dx = Math.max(-124, Math.min(0, x)),
    dy = Math.max(0, Math.min(76, y));
  return { x: dx, y: dy };
}
export function Flight({ outfit = "classic" }: { outfit?: string }) {
  const [open, toggle] = useState(false);
  const [index, go] = useState(0);
  const [aim, setAim] = useState(rest);
  const [pos, setPos] = useState(origin);
  const [phase, stage] = useState<"aim" | "flying" | "miss" | "win">("aim");
  const [shots, count] = useState(0);
  const [score, stars] = useState(0);
  const [assisted, assist] = useState(false);
  const drag = useRef<Point | null>(null);
  const frame = useRef(0);
  const field = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (open)
      field.current?.closest("section")?.scrollIntoView({ block: "center" });
  }, [open]);
  const goal = levels[index],
    Icon = goal.icon;
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  function reset() {
    cancelAnimationFrame(frame.current);
    drag.current = null;
    stage("aim");
    setPos(origin);
    setAim(rest);
    assist(false);
  }
  function aimAt(p: Point) {
    stage("aim");
    setAim(p);
    setPos(fly(p, 0));
  }
  function launch(p: Point) {
    if (phase === "flying" || phase === "win") return;
    if (-p.x < 10) {
      reset();
      return;
    }
    stage("flying");
    count(shots + 1);
    const start = performance.now();
    let elapsed = 0;
    function tick(time: number) {
      const end = Math.max(0, Math.min(2, (time - start) / 1000));
      // Fixed collision substeps keep fast shots reliable on slower mobile screens.
      while (elapsed < end) {
        elapsed = Math.min(end, elapsed + 1 / 120);
        const q = fly(p, elapsed);
        if (Math.hypot(q.x - goal.x, q.y - goal.y) <= 49) {
          setPos(q);
          stage("win");
          stars((s) => s + (assisted ? 1 : Math.max(1, 3 - shots)));
          return;
        }
        if (q.y > 353 || q.x > 842 || elapsed >= 2) {
          setPos(origin);
          setAim(rest);
          stage("miss");
          return;
        }
      }
      setPos(fly(p, end));
      frame.current = requestAnimationFrame(tick);
    }
    frame.current = requestAnimationFrame(tick);
  }
  function point(e: React.PointerEvent<SVGSVGElement>) {
    const ctm = e.currentTarget.getScreenCTM();
    if (!ctm) return { x: pos.x, y: pos.y };
    const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    return { x: q.x, y: q.y };
  }
  function pull(e: React.PointerEvent<SVGSVGElement>) {
    const q = point(e);
    return constrain(q.x - drag.current!.x, q.y - drag.current!.y);
  }
  const ready = phase === "aim" || phase === "miss";
  if (!open)
    return (
      <button className="game-invite" onClick={() => toggle(true)}>
        <Gamepad2 size={26} className="shrink-0" />
        <span>
          <b>คูเอสพิชิตสวิตช์</b>
          <small>ลาก เล็ง แล้วปล่อย · 3 ด่านประหยัดไฟ</small>
        </span>
        <span className="play-now">
          เล่น <ChevronRight size={16} />
        </span>
      </button>
    );
  return (
    <section className="flight eq">
      <div className="flex items-center justify-between gap-2">
        <b>
          ด่าน {index + 1}/3 · {goal.name} {goal.w} W
        </b>
        <span className="flex items-center gap-1 text-gold">
          <Star fill="currentColor" size={17} />
          {score}/9
        </span>
        <button
          aria-label="ปิดเกม"
          onClick={() => {
            reset();
            go(0);
            count(0);
            stars(0);
            toggle(false);
          }}
        >
          <X />
        </button>
      </div>
      <svg
        ref={field}
        viewBox="0 0 820 400"
        className="field"
        role="application"
        aria-label="ลากนกไปทางซ้ายล่าง หรือใช้ลูกศรเล็งแล้วกด Enter"
        tabIndex={0}
        onPointerDown={(e) => {
          if (!ready || !e.isPrimary) return;
          const q = point(e);
          if (Math.hypot(q.x - pos.x, q.y - pos.y) > 90) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: q.x - aim.x, y: q.y - aim.y };
        }}
        onPointerMove={(e) => {
          if (drag.current && e.isPrimary) aimAt(pull(e));
        }}
        onPointerUp={(e) => {
          if (drag.current && e.isPrimary) {
            const p = pull(e);
            drag.current = null;
            launch(p);
          }
        }}
        onPointerCancel={() => {
          if (drag.current) reset();
        }}
        onKeyDown={(e) => {
          if (!ready) return;
          if (
            [
              "Enter",
              " ",
              "ArrowUp",
              "ArrowDown",
              "ArrowLeft",
              "ArrowRight",
            ].includes(e.key)
          )
            e.preventDefault();
          if (e.key === "Enter" || e.key === " ") launch(aim);
          if (e.key.startsWith("Arrow"))
            aimAt(
              constrain(
                aim.x +
                  (e.key === "ArrowLeft" ? -4 : e.key === "ArrowRight" ? 4 : 0),
                aim.y +
                  (e.key === "ArrowDown" ? 4 : e.key === "ArrowUp" ? -4 : 0),
              ),
            );
        }}
      >
        <defs>
          <linearGradient id="fork">
            <stop stopColor="#e48910" />
            <stop offset=".5" stopColor="#fff599" />
            <stop offset="1" stopColor="#ff9b0f" />
          </linearGradient>
        </defs>
        <ellipse
          cx="165"
          cy="374"
          rx="106"
          ry="23"
          fill="#164954"
          stroke="#95ffd1"
          strokeWidth="4"
        />
        <path
          d="M165 367V309L193 241"
          fill="none"
          stroke="url(#fork)"
          strokeWidth="22"
          strokeLinecap="round"
        />
        {ready && (
          <path
            d={`M193 249L${pos.x} ${pos.y} L133 251`}
            stroke="#ff8160"
            strokeWidth="10"
            fill="none"
          />
        )}
        {ready &&
          Array.from({ length: 32 }, (_, i) => {
            const q = fly(aim, (i + 1) * 0.05);
            return aim.x < 0 && q.y < 360 ? (
              <circle
                key={i}
                cx={q.x}
                cy={q.y}
                r={i % 4 === 0 ? 5 : 3}
                fill="#fffaca"
              />
            ) : null;
          })}
        <g transform={`translate(${goal.x} ${goal.y})`}>
          <ellipse
            cy="66"
            rx="76"
            ry="15"
            fill="#1c4656"
            stroke="#b8f9b8"
            strokeWidth="4"
          />
          <circle
            r="51"
            fill={phase === "win" ? "#167860" : "#cf4935"}
            stroke="#fff5b9"
            strokeWidth="6"
          />
          <Power
            x="-30"
            y="-30"
            width="60"
            height="60"
            color="white"
            strokeWidth={3}
          />
          <Icon x="-23" y="-112" width="46" height="46" color="#ffea82" />
          {phase === "win" &&
            Array.from({ length: 15 }, (_, i) => (
              <g key={i} transform={`rotate(${i * 24})`}>
                <path
                  d="M0 -66v-30"
                  stroke={i % 2 ? "#e4ff63" : "#ffc52a"}
                  strokeWidth="7"
                  strokeLinecap="round"
                />
              </g>
            ))}
        </g>
        <image
          href="/assets/space-bird-jetpack.png"
          className={"suit-" + outfit}
          x={pos.x - 55}
          y={pos.y - 55}
          width="110"
          height="110"
        />
        <path
          d="M165 367V309L133 243"
          fill="none"
          stroke="url(#fork)"
          strokeWidth="17"
          strokeLinecap="round"
        />
        {ready && !aim.x && (
          <path
            d="M95 290L43 328m0-27v27h27"
            fill="none"
            stroke="#fff8b4"
            strokeWidth="7"
            strokeLinecap="round"
          />
        )}
      </svg>
      <div aria-live="polite">
        {phase === "win" ? (
          <>
            <h3>ปิดสำเร็จ! {goal.tip}</h3>
            <p>
              ถ้าลดวันละ 1 ชม. นาน 30 วัน จะลดได้ {money(goal.w * 0.03)} kWh หรือ ฿
              {money(goal.w * 0.15)} ที่ 5 บาท/หน่วย
            </p>
            <small>ตัวอย่างจำลอง · ดาวในเกมแยกจาก XP และผลประหยัดจริง</small>
          </>
        ) : (
          <p>
            {phase === "miss"
              ? "เกือบแล้ว! ปรับแนวจุดให้ผ่านสวิตช์สีแดง"
              : phase === "flying"
                ? "คูเอสกำลังบิน…"
                : "ดึงคูเอสไปทางซ้ายล่าง เล็งจุดสีเหลืองไปที่สวิตช์แล้วปล่อย"}
          </p>
        )}
      </div>
      <div className="flex gap-3 flex-wrap">
        {phase === "win" ? (
          <>
            <button
              className="primary"
              onClick={() => {
                reset();
                count(0);
                if (index === 2) stars(0);
                go((index + 1) % 3);
              }}
            >
              {index === 2 ? "เล่นใหม่" : "ด่านต่อไป"} <ChevronRight />
            </button>
            <Link href="/scan" className="secondary">
              สแกนเครื่องจริง
            </Link>
          </>
        ) : (
          <>
            <button
              className="secondary"
              disabled={!ready}
              onClick={() => {
                assist(true);
                aimAt({
                  x: -(goal.x - origin.x) / 5.6,
                  y: (origin.y + 300 - goal.y) / 5.6,
                });
                field.current?.focus();
              }}
            >
              ช่วยเล็ง
            </button>
            <button
              className="primary"
              disabled={!ready || !aim.x}
              onClick={() => launch(aim)}
            >
              ปล่อยคูเอส
            </button>
            <button aria-label="ตั้งใหม่" onClick={reset}>
              <RotateCcw size={18} />
            </button>
          </>
        )}
      </div>
    </section>
  );
}
