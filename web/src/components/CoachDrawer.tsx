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
  const { coachOpen, closeCoach, lastScanVision, user, sessionVersion } = useApp();
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [providerLabel, setProviderLabel] = useState("เชื่อมต่อข้อมูล กฟผ.");
  const [loaded, setLoaded] = useState(false);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setLoaded(false);
    setMessages([]);
    setInput("");
    setSending(false);
  }, [user?.user_uuid, sessionVersion]);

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
                    "สวัสดีกัปตัน! น้องคูเอสสายอวกาศพร้อมช่วยแนะนำภารกิจ คำนวณค่าไฟ/คาร์บอน และค้นข้อมูลฉลากเบอร์ 5 จาก กฟผ. ลองเลือกคำถามด่วนด้านบนได้เลย!",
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
    <div className="fixed inset-0 z-[95] flex items-end justify-center md:items-end md:justify-end md:p-5">
      <div className="absolute inset-0 bg-[#0b041c]/70 backdrop-blur-xs" onClick={closeCoach} />
      <div className="relative w-full max-w-[540px] md:w-[440px] md:max-w-[440px] h-[85dvh] md:h-[min(82dvh,680px)] max-h-[720px] bg-gradient-to-b from-[#2b125a] to-[#170933] border-t border-x md:border border-[#a78bfa]/40 rounded-t-[26px] md:rounded-[26px] flex flex-col overflow-hidden shadow-2xl animate-slide-up safe-pb">
        <div className="flex items-center justify-between px-4 py-3 bg-[#1d0b40]/90 border-b border-[#a78bfa]/30">
          <div className="flex items-center gap-2.5">
            <img src="/assets/space-bird-jetpack.png" alt="น้องคูเอส" className="w-11 h-11 object-contain" />
            <div>
              <h3 className="text-base font-extrabold text-white leading-tight">น้องคูเอส AI Coach</h3>
              <p className="text-[11px] font-bold text-[#a3e635]">{providerLabel}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeCoach}
            className="w-9 h-9 rounded-full bg-[#3a1c72] text-white grid place-items-center border border-[#a78bfa]/35"
            aria-label="ปิด"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex gap-1.5 overflow-x-auto px-3 py-2 bg-[#230e4a] border-b border-[#a78bfa]/25 no-scrollbar">
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q.prompt}
              type="button"
              disabled={sending}
              onClick={() => void send(q.prompt)}
              className="px-3 py-1.5 rounded-full bg-[#3a1c72] border border-[#a78bfa]/40 text-xs font-bold text-[#f3ecff] whitespace-nowrap shrink-0 hover:border-[#ffc83d] hover:text-[#ffc83d] disabled:opacity-50"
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
                  ? "self-end bg-gradient-to-br from-[#ffc83d] to-[#f5a600] text-[#1c0b3d] font-semibold rounded-br-sm"
                  : "self-start bg-white/95 text-[#1f0d45] rounded-bl-sm shadow-lg"
              }`}
            >
              <div>{m.content}</div>
              {m.tools_used?.map(t=>t.tool==="plan_room"?<a key={t.tool} className="underline font-bold" href={"/room?target="+Number(t.args?.target)} onClick={closeCoach}>เปิดแผนในห้องของฉัน →</a>:null)}
              {m.role === "assistant" && ((m.tools_used && m.tools_used.length > 0) || (m.citations && m.citations.length > 0)) ? (
                <div className="mt-2 pt-2 border-t border-dashed border-[#c4b5fd] text-[11px] text-[#4c3775] flex flex-col gap-1">
                  {m.tools_used && m.tools_used.length > 0 ? (
                    <div>Tools: {m.tools_used.map((t) => t.tool).join(", ")}</div>
                  ) : null}
                  {m.citations?.slice(0, 3).map((c, ci) => (
                    <a
                      key={ci}
                      href={c.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#5b2bb5] font-bold underline truncate"
                    >
                      อ้างอิง: {c.title || c.source_file}
                    </a>
                  ))}
                </div>
              ) : null}
            </div>
          ))}
          {sending ? (
            <div className="self-start px-3.5 py-2.5 rounded-2xl bg-[#3a1c72] text-[#e9d5ff] border border-[#a78bfa]/30 text-xs">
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
          className="flex gap-2 p-3 bg-[#1d0b40] border-t border-[#a78bfa]/30"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="ถามเรื่องประหยัดไฟ ค่าไฟ หรือฉลากเบอร์ 5..."
            className="flex-1 min-h-[44px] px-4 rounded-full border border-[#a78bfa]/40 bg-[#2b1358] text-white placeholder:text-[#c4b5fd]/70 text-sm outline-none focus:border-[#ffc83d]"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="w-11 h-11 rounded-full btn-3d-gold grid place-items-center shrink-0 disabled:opacity-50"
            aria-label="ส่งข้อความ"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
