"use client";

import { Send, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ecoApi } from "@/lib/api";
import type { ChatMessageItem } from "@/lib/types";
import { useApp } from "./AppContext";
import { useDialog } from "./Modal";

const QUICK_PROMPTS = [
  { label: "ค่าไฟทั้งห้อง", prompt: "ค่าไฟทั้งห้องเดือนละเท่าไหร่" },
  { label: "ลดค่าไฟ 200 บาท", prompt: "เดือนนี้อยากลดค่าไฟ 200 บาทต้องทำอย่างไร" },
  { label: "วันนี้ทำภารกิจอะไรดี", prompt: "วันนี้ฉันควรทำภารกิจอะไรดี" },
  { label: "Eco Score ของฉัน", prompt: "Eco Score ของฉันเป็นอย่างไร" },
  { label: "ไม่มีแอร์ประหยัดยังไง", prompt: "ฉันไม่มีแอร์ มีวิธีประหยัดไฟอะไรบ้าง" },
  { label: "ลดพัดลม 2 ชม.", prompt: "ฉันลดเวลาเปิดพัดลม 2 ชั่วโมงช่วยลดคาร์บอนได้เท่าไหร่" },
];

const WELCOME: ChatMessageItem = {
  role: "assistant",
  content: "ผมคูเอส ช่วยคิดค่าไฟ เลือกภารกิจ และค้นข้อมูลฉลากเบอร์ 5 ของ กฟผ. ได้ครับ เลือกคำถามด้านบนหรือพิมพ์ถามได้เลย",
};

export function CoachDrawer() {
  const { coachOpen, closeCoach, lastScanVision, user, sessionVersion } = useApp();
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [remote, setRemote] = useState(false);
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "failed">("idle");
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const box = useDialog(coachOpen, closeCoach);

  useEffect(() => {
    setStatus("idle");
    setMessages([]);
    setInput("");
    setSending(false);
  }, [user?.user_uuid, sessionVersion]);

  const loadHistory = useCallback(async () => {
    setStatus("loading");
    try {
      const res = await ecoApi.getChatHistory();
      setRemote(res.provider_mode !== "local");
      setMessages(res.messages.length > 0 ? res.messages : [WELCOME]);
      setStatus("ready");
    } catch {
      setStatus("failed");
    }
  }, []);

  useEffect(() => {
    if (coachOpen && status === "idle") void loadHistory();
  }, [coachOpen, status, loadHistory]);

  // Opening the drawer again tries once more after a failed load.
  useEffect(() => {
    if (!coachOpen) setStatus((s) => (s === "failed" ? "idle" : s));
  }, [coachOpen]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages, sending, coachOpen]);

  if (!coachOpen) return null;

  async function send(text: string) {
    const clean = text.trim();
    if (!clean || sending || status !== "ready") return;
    setInput("");
    setSending(true);
    setMessages((prev) => [...prev, { role: "user", content: clean }]);
    try {
      const res = await ecoApi.sendChatMessage(clean, lastScanVision);
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: res.reply,
          tools_used: res.tools_used,
          citations: res.citations,
          provider: res.provider,
        },
      ]);
    } catch (e) {
      setInput(clean);
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: `ส่งคำถามไม่สำเร็จ ${(e as Error).message} กดส่งอีกครั้งได้เลย` },
      ]);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[95] flex items-end justify-center md:justify-end md:p-5">
      <div className="absolute inset-0 bg-scrim/80" onClick={closeCoach} />
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby="coach-title"
        tabIndex={-1}
        className="relative w-full max-w-[540px] md:w-[440px] h-[88dvh] md:h-[min(82dvh,680px)] bg-surface rounded-t-2xl md:rounded-2xl flex flex-col overflow-hidden animate-slide-up safe-pb outline-none"
      >
        <div className="flex items-center gap-3 px-4 py-2.5 border-b border-line">
          <img src="/assets/space-bird-jetpack.png" alt="" className="w-11 h-11 object-contain" />
          <div className="flex-1 min-w-0">
            <h2 id="coach-title" className="font-bold">
              ถามคูเอส
            </h2>
            <p className="text-xs text-mist">
              {remote ? "ตอบจากข้อมูล กฟผ. ก่อน ใช้ AI ภายนอกเมื่อข้อมูลไม่พอ" : "ตอบจากข้อมูล กฟผ. ในระบบ"}
            </p>
          </div>
          <button
            type="button"
            onClick={closeCoach}
            aria-label="ปิดหน้าต่าง"
            className="w-11 h-11 rounded-xl hover:bg-raised grid place-items-center shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex gap-2 overflow-x-auto px-3 py-2 border-b border-line no-scrollbar">
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q.prompt}
              type="button"
              disabled={sending || status !== "ready"}
              onClick={() => void send(q.prompt)}
              className="choice whitespace-nowrap shrink-0"
            >
              {q.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto px-3.5 py-3 flex flex-col gap-2.5" aria-live="polite">
          {status === "loading" ? <p className="text-sm text-mist">กำลังโหลดบทสนทนา…</p> : null}
          {status === "failed" ? (
            <div className="text-sm">
              <p>โหลดบทสนทนาเดิมไม่ได้</p>
              <button type="button" onClick={() => void loadHistory()} className="btn-line mt-2">
                ลองใหม่
              </button>
            </div>
          ) : null}
          {messages.map((m, idx) => {
            const target = m.tools_used?.find((t) => t.tool === "plan_room")?.args?.target;
            return (
              <div
                key={idx}
                className={`max-w-[88%] px-3.5 py-2.5 rounded-2xl text-[15px] whitespace-pre-wrap break-words leading-relaxed ${
                  m.role === "user" ? "self-end bg-raised text-white" : "self-start paper"
                }`}
              >
                {m.content}
                {target ? (
                  <Link
                    href={"/room?target=" + Number(target)}
                    onClick={closeCoach}
                    className="block mt-2 underline underline-offset-4 font-bold text-brand"
                  >
                    เปิดแผนในห้องของฉัน
                  </Link>
                ) : null}
                {m.role === "assistant" && m.provider && !m.provider.startsWith("local") ? (
                  <p className="mt-2 text-xs text-ink-soft">ตอบด้วย AI ภายนอก ({m.provider}) ควรตรวจสอบซ้ำ</p>
                ) : null}
                {m.role === "assistant" && m.citations && m.citations.length > 0 ? (
                  <div className="mt-2 pt-2 border-t border-paper-line text-xs flex flex-col gap-1.5">
                    {m.citations.slice(0, 3).map((c, ci) => (
                      <a
                        key={ci}
                        href={c.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-brand font-semibold underline underline-offset-2"
                      >
                        ที่มา: {c.title || c.source_file}
                      </a>
                    ))}
                  </div>
                ) : null}
              </div>
            );
          })}
          {sending ? <p className="text-sm text-mist">กำลังค้นข้อมูลและคำนวณ…</p> : null}
          <div ref={endRef} />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send(input);
          }}
          className="flex gap-2 p-3 border-t border-line"
        >
          <input
            type="text"
            aria-label="คำถามถึงคูเอส"
            maxLength={1500}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="เช่น พัดลม 50 W เปิด 8 ชม. กี่บาท"
            className="control flex-1"
          />
          <button
            type="submit"
            disabled={sending || status !== "ready" || !input.trim()}
            className="btn-gold shrink-0"
            aria-label="ส่งคำถาม"
          >
            <Send className="w-5 h-5" />
          </button>
        </form>
      </div>
    </div>
  );
}
