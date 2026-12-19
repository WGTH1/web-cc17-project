"use client";

import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";
import { useCountUp } from "@/lib/motion";
import type { Device } from "@/lib/room";

type Entry = { title: string; weight: number; points: number | null; note: string };
export type Score = { total: number | null; available: number; earned: number; entries: Entry[] };
type Scores = Record<string, Score>;

/** A level needs at least the device's power and its hours (40 + 30 of 100). */
const ENOUGH = 70;
const LEVELS = [
  { from: 90, name: "Eco Hero", color: "#5fe08a" },
  { from: 75, name: "ประหยัดดีมาก", color: "#a9f03a" },
  { from: 60, name: "ยังประหยัดเพิ่มได้", color: "#ffd21e" },
  { from: 40, name: "ควรปรับพฤติกรรม", color: "#ffa648" },
  { from: 0, name: "มีโอกาสลดการใช้ไฟอีกมาก", color: "#ff8a7d" },
];
const levelOf = (total: number) => LEVELS.find((l) => total >= l.from) ?? LEVELS[4];

// Fetch a room in one request, and debounce changes from the simulator slider.
export function useScores(items: Device[], version: number) {
  const payload = JSON.stringify(items);
  const [result, setResult] = useState<{ key: string; scores?: Scores }>();
  const key = version + "|" + payload;
  useEffect(() => {
    if (payload === "[]") return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      apiRequest<Scores>("/api/room/scores", {
        method: "POST",
        body: payload,
        signal: controller.signal,
      })
        .then((scores) => {
          if (!controller.signal.aborted) setResult({ key, scores });
        })
        .catch(() => {
          if (!controller.signal.aborted) setResult({ key });
        });
    }, 240);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key, payload]);
  if (result?.key === key) return result.scores ?? null;
  return undefined;
}

const SEEN = "ecoquest_scores_v1";
type Seen = Record<string, { total: number | null; entries: Entry[] }>;

/** Says whether a score moved because more is known, or because less power is used. */
export function explainChange(
  before: { total: number | null; entries: Entry[] },
  now: { total: number | null; entries: Entry[] },
) {
  if (now.total === null || before.total === now.total) return "";
  const gained = now.entries.filter((e, i) => e.points !== null && before.entries[i]?.points === null);
  const lost = now.entries.filter((e, i) => e.points === null && before.entries[i]?.points != null);
  if (before.total === null) return "เริ่มให้คะแนนได้เพราะข้อมูลครบขึ้น ไม่ได้แปลว่าใช้ไฟน้อยลง";
  const move = `คะแนน${now.total > before.total ? "เพิ่ม" : "ลด"}จาก ${before.total} เป็น ${now.total} `;
  if (gained.length)
    return move + `เพราะมีข้อมูลเพิ่ม (${gained.map((e) => e.title).join(", ")}) ไม่ใช่เพราะการใช้ไฟเปลี่ยน`;
  if (lost.length) return move + `เพราะข้อมูลบางข้อหายไป (${lost.map((e) => e.title).join(", ")})`;
  const at = now.entries.findIndex((e, i) => e.points !== before.entries[i]?.points);
  const up = now.total > before.total;
  if (at === 0) {
    const own = (n: string) => n.split(" เทียบกับ ")[0];
    return own(now.entries[0].note) === own(before.entries[0].note)
      ? move + "เพราะเปลี่ยนขนาดที่ใช้เทียบ เครื่องยังใช้ไฟเท่าเดิม"
      : move + `เพราะค่ากำลังไฟที่ใส่${up ? "ต่ำลง" : "สูงขึ้น"}`;
  }
  if (at === 1) return move + (up ? "เพราะใช้งานน้อยลงต่อวัน จึงใช้ไฟลดลงจริง" : "เพราะใช้งานนานขึ้นต่อวัน");
  if (at === 2) return move + `เพราะบิลล่าสุดของบ้านใช้ไฟ${up ? "ลดลงจริง" : "มากกว่าเดิม"}`;
  if (at === 3) return move + `เพราะวันที่ลงมือทำภารกิจ${up ? "เพิ่มขึ้น" : "ลดลง"}`;
  return move;
}

function useReason(id: string, score?: Score) {
  const [why, setWhy] = useState("");
  const key = score ? JSON.stringify(score) : "";
  useEffect(() => {
    if (!key) return;
    const now = JSON.parse(key) as Score;
    try {
      const seen = JSON.parse(localStorage.getItem(SEEN) || "{}") as Seen;
      const before = seen[id];
      if (before && before.total !== now.total) setWhy(explainChange(before, now));
      delete seen[id];
      seen[id] = { total: now.total, entries: now.entries };
      const keep = Object.entries(seen).slice(-60);
      localStorage.setItem(SEEN, JSON.stringify(Object.fromEntries(keep)));
    } catch {
      // Without storage there is nothing to compare with.
    }
  }, [id, key]);
  return why;
}

const R = 40;
const ROUND = 2 * Math.PI * R;

export function EcoScore({ scores, id, missing }: { scores: Scores | null | undefined; id: string; missing?: string }) {
  const fresh = scores?.[id];
  // Keep the last score on screen while the next one is being worked out.
  const [last, setLast] = useState<Score>();
  useEffect(() => {
    if (fresh) setLast(fresh);
  }, [fresh]);
  const score = fresh ?? (scores === undefined ? last : undefined);
  const why = useReason(id, fresh);
  const total = score?.total ?? null;
  const shown = useCountUp(total ?? 0);
  if (!score)
    return (
      <div className="score min-h-[116px] flex items-center">
        {scores === null ? "โหลดคะแนนไม่ได้ ลองใหม่อีกครั้ง" : "กำลังประเมิน Eco Score…"}
      </div>
    );
  const known = score.entries.filter((e) => e.points !== null).length;
  const level = total !== null && score.available >= ENOUGH ? levelOf(total) : null;
  const color = level?.color ?? "#9fd3e6";
  return (
    <div className="score">
    <details>
      <summary>
        <span className="dial" style={{ flex: "none" }}>
          <svg viewBox="0 0 92 92" aria-hidden="true">
            <circle cx="46" cy="46" r={R} stroke="#2b7d99" />
            {total !== null && (
              <circle
                className="fill"
                cx="46"
                cy="46"
                r={R}
                stroke={color}
                strokeDasharray={ROUND}
                strokeDashoffset={ROUND * (1 - shown / 100)}
              />
            )}
          </svg>
          <span className="tnum relative" aria-label={total === null ? "ยังไม่มีคะแนน" : `${total} เต็ม 100`}>
            {total === null ? "?" : Math.round(shown)}
          </span>
        </span>
        <span>
          <b className="block text-xl">Eco Score</b>
          {level && (
            <b className="block" style={{ color }}>
              {level.name}
            </b>
          )}
          <small>
            {total === null
              ? missing || score.entries[0]?.note || "ใส่กำลังไฟจริงจากป้ายเครื่องและเลือกขนาดเพื่อรับคะแนน"
              : `ประเมินได้ ${known} จาก ${score.entries.length} ข้อ` + (level ? "" : " ข้อมูลยังน้อย จึงยังไม่จัดระดับ")}
          </small>
        </span>
      </summary>
      <div className="mt-2">
        {score.entries.map((entry) => (
          <div key={entry.title} className="grade-row">
            <div className="flex justify-between gap-2">
              <b>{entry.title}</b>
              <b>{entry.points === null ? "ข้ามไว้" : entry.points + " / " + entry.weight}</b>
            </div>
            <small>{entry.note}</small>
          </div>
        ))}
        <p>
          {total === null
            ? "ใส่กำลังไฟจริงและเลือกขนาดเครื่อง คะแนนจะขึ้นทันที"
            : `${score.earned} ÷ ${score.available} × 100 ปัดเป็นจำนวนเต็ม`}{" "}
          ข้ามข้อที่ข้อมูลไม่พอ
        </p>
        <small>
          ระดับ: {LEVELS.map((l, i) => `${l.from}–${i ? LEVELS[i - 1].from - 1 : 100} ${l.name}`).join(" · ")}
        </small>
        <small className="mt-2">
          เป็นเกณฑ์ทดลองของ EcoQuest แยกจากฉลากเบอร์ 5 และ XP ส่วนบิลและภารกิจเป็นคะแนนร่วมของทั้งบ้าน
        </small>
      </div>
    </details>
      {why && (
        <p className="why" role="status">
          {why}
        </p>
      )}
    </div>
  );
}
