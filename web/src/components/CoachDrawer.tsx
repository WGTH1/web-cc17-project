"use client";

import { Send, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ecoApi } from "@/lib/api";
import type { ChatMessageItem } from "@/lib/types";
import { useApp } from "./AppContext";

const QUICK_PROMPTS = [
  { label: "วันนี้ทำภารกิจอะไรดี", prompt: "วันนี้ฉันควรทำภารกิจอะไรดี" },
  { label: "ไม่มีแอร์ประหยัดยังไง", prompt: "ฉันไม่มีแอร์ มีวิธีประหยัดไฟอะไรบ้าง" },
  { label: "ลดค่าไฟ 200 บาท", prompt: "เดือนนี้อยากลดค่าไฟ 200 บาทต้องทำอย่างไร" },
  { label: "ลดพัดลม 2 ชม.", prompt: "ฉันลดเวลาเปิดพัดลม 2 ชั่วโมงช่วยลดคาร์บอนได้เท่าไหร่" },
];

export function CoachDrawer() {
  const { coachOpen, closeCoach, lastScanVision } = useApp();
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [providerLabel, setProviderLabel] = useState("เชื่อมต่อข้อมูล กฟผ.");
  const [loaded, setLoaded] = useState(false);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!coachOpen || loaded) return;
    void (async () => {
      try {
        const res = await ecoApi.getChatHistory();
        setProviderLabel(
          res.provider_mode === "local"
            ? "โหมดฐานข้อมูล กฟผ. (Local Grounded Agent)"
            : `AI Tool Calling (${res.provider_mode})`
        );
        setMessages(
          res.messages.length > 0
            ? res.messages
            : [
                {
                  role: "assistant",
                  content:
                    "สวัสดีครับ! น้องคูเอสพร้อมช่วยแนะนำภารกิจ คำนวณค่าไฟ/คาร์บอน และค้นข้อมูลฉลากเบอร์ 5 จาก กฟผ. ลองเลือกคำถามด่วนด้านบนได้เลย!",
                },
              ]
        );
        setLoaded(true);
      } catch {
        setMessages([{ role: "assistant", content: "ไม่สามารถโหลดประวัติแชทได้ในขณะนี้" }]);
      }
    })();
  }, [coachOpen, loaded]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  if (!coachOpen) return null;

  async function send(text: string) {
    const clean = text.trim();
    if (!clean || sending) return;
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
      setMessages((prev) => [...prev, { role: "assistant", content: `ขออภัย เกิดข้อผิดพลาด: ${(e as Error).message}` }]);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[95] flex items-end justify-center">
      <div className="absolute inset-0 bg-[#073d25]/45" onClick={closeCoach} />
      <div className="relative w-full max-w-[520px] h-[82vh] max-h-[700px] bg-[#f5faf3] rounded-t-[26px] flex flex-col overflow-hidden shadow-2xl animate-slide-up">
        <div className="flex items-center justify-between px-4 py-3 bg-white border-b border-[#d9eadb]">
          <div className="flex items-center gap-2.5">
            <img src="/assets/mascot-bird.png" alt="น้องคูเอส" className="w-11 h-11 object-contain" />
            <div>
              <h3 className="text-base font-extrabold text-[#073d25] leading-tight">น้องคูเอส AI Coach</h3>
              <p className="text-[11px] font-bold text-[#08783e]">{providerLabel}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeCoach}
            className="w-9 h-9 rounded-full bg-[#edf6ec] text-[#073d25] grid place-items-center"
            aria-label="ปิด"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex gap-1.5 overflow-x-auto px-3 py-2 bg-[#edf6ec] border-b border-[#d9eadb] no-scrollbar">
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q.prompt}
              type="button"
              onClick={() => void send(q.prompt)}
              className="px-3 py-1.5 rounded-full bg-white border border-[#d9eadb] text-xs font-bold text-[#4d6b5b] whitespace-nowrap shrink-0 hover:border-[#08783e] hover:text-[#08783e]"
            >
              {q.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto px-3.5 py-3 flex flex-col gap-2.5">
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`max-w-[88%] px-3.5 py-2.5 rounded-2xl text-sm whitespace-pre-wrap leading-relaxed ${
                m.role === "user"
                  ? "self-end bg-[#08783e] text-white rounded-br-sm"
                  : "self-start bg-white text-[#102a1d] border border-[#d9eadb] rounded-bl-sm shadow-sm"
              }`}
            >
              <div>{m.content}</div>
              {m.role === "assistant" && ((m.tools_used && m.tools_used.length > 0) || (m.citations && m.citations.length > 0)) ? (
                <div className="mt-2 pt-2 border-t border-dashed border-[#d9eadb] text-[11px] text-[#4d6b5b] flex flex-col gap-1">
                  {m.tools_used && m.tools_used.length > 0 ? (
                    <div>Tools: {m.tools_used.map((t) => t.tool).join(", ")}</div>
                  ) : null}
                  {m.citations?.slice(0, 3).map((c, ci) => (
                    <a
                      key={ci}
                      href={c.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#08783e] underline truncate"
                    >
                      อ้างอิง: {c.title || c.source_file}
                    </a>
                  ))}
                </div>
              ) : null}
            </div>
          ))}
          {sending ? (
            <div className="self-start px-3.5 py-2.5 rounded-2xl bg-white border border-[#d9eadb] text-xs text-[#4d6b5b]">
              กำลังค้นข้อมูล กฟผ. และคำนวณด้วยเครื่องมือ...
            </div>
          ) : null}
          <div ref={endRef} />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send(input);
          }}
          className="flex gap-2 p-3 bg-white border-t border-[#d9eadb]"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="ถามเรื่องประหยัดไฟ ค่าไฟ หรือฉลากเบอร์ 5..."
            className="flex-1 min-h-[44px] px-4 rounded-full border border-[#d9eadb] bg-[#f5faf3] text-sm outline-none focus:border-[#08783e]"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="w-11 h-11 rounded-full bg-[#08783e] text-white grid place-items-center shrink-0 disabled:opacity-50"
            aria-label="ส่งข้อความ"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
