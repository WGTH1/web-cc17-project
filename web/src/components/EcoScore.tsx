"use client";

import { useState, useEffect } from "react";
import { apiRequest } from "@/lib/api";
import type { Device } from "@/lib/room";

type Score = {
  total: number | null;
  available: number;
  earned: number;
  entries: {
    title: string;
    weight: number;
    points: number | null;
    note: string;
  }[];
};
type Scores = Record<string, Score>;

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
  return result?.key === key ? (result.scores ?? null) : undefined;
}

export function EcoScore({
  scores,
  id,
}: {
  scores: Scores | null | undefined;
  id: string;
}) {
  const score = scores?.[id];
  if (!score)
    return (
      <div className="eco-grade pending">
        {scores === null
          ? "โหลดคะแนนไม่ได้ ลองใหม่อีกครั้ง"
          : "กำลังประเมิน Eco Score…"}
      </div>
    );
  return (
    <details className="eco-grade">
      <summary>
        <strong>{score.total ?? "–"}</strong>
        <span>
          <b>
            Eco Score{score.total !== null && " เต็ม 100"}
          </b>
          <small>
            {score.total === null
              ? "ยังให้คะแนนไม่ได้ ต้อง" + score.entries[0].note.replace("ยังไม่มี", "มี")
              : "คิดจาก " + score.available + "% ของเกณฑ์ทั้งหมด"}
          </small>
        </span>
      </summary>
      {score.entries.map((entry) => (
        <div key={entry.title} className="grade-row">
          <div className="flex justify-between gap-2">
            <b>{entry.title}</b>
            <b>
              {entry.points === null
                ? "เว้นไว้"
                : entry.points + " / " + entry.weight}
            </b>
          </div>
          <small>{entry.note}</small>
        </div>
      ))}
      <p>
        {score.total === null
          ? "ใส่กำลังไฟ แล้วเลือกขนาดใกล้เคียงในช่องเทียบขนาด คะแนนจะขึ้นทันที"
          : score.earned +
            " ÷ " +
            score.available +
            " × 100 ปัดเป็นจำนวนเต็ม"}{" "}
        · ข้ามข้อที่ข้อมูลไม่พอ
      </p>
      <small>
        เกณฑ์ทดลองของ EcoQuest แยกจากฉลากเบอร์ 5 และ XP
        เปรียบเทียบกำลังหรือหน่วยไฟกับเครื่องขนาดและสมรรถนะใกล้เคียงเท่านั้น
        ค่าเครื่องและเวลาใช้สัดส่วนค่าอ้างอิงหารค่าที่ใช้จริง สูงสุดเต็มแต่ละข้อ
        ส่วนบิลและภารกิจเป็นคะแนนร่วมของทั้งบ้าน
      </small>
    </details>
  );
}
