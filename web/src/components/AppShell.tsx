"use client";

import {
  BarChart3,
  BookOpen,
  Compass,
  Home,
  Leaf,
  MessageCircleHeart,
  RefreshCw,
  ScanLine,
  Star,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useApp } from "./AppContext";
import { CoachDrawer } from "./CoachDrawer";
import { OnboardingModal } from "./OnboardingModal";
import { RewardModal } from "./RewardModal";

const NAV_ITEMS = [
  { href: "/", label: "หน้าหลัก", icon: Home },
  { href: "/quests", label: "ภารกิจ", icon: Compass },
  { href: "/scan", label: "สแกน", icon: ScanLine, isScan: true },
  { href: "/ecodex", label: "EcoDex", icon: BookOpen },
  { href: "/impact", label: "ผลลัพธ์", icon: BarChart3 },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { ready, bootError, totalXp, openCoach, retryBoot } = useApp();

  return (
    <div className="w-full max-w-[520px] lg:max-w-[1060px] mx-auto min-h-screen bg-[#f5faf3] lg:bg-transparent shadow-[0_0_40px_rgba(7,61,37,0.08)] lg:shadow-none pb-24 lg:pb-28 relative">
      {/* Persistent Top Header */}
      <header className="sticky top-0 z-40 flex items-center justify-between px-4 py-3 bg-[#f5faf3]/90 backdrop-blur-md border-b border-[#d9eadb]/80 lg:rounded-b-3xl lg:mx-3 lg:px-6 lg:border lg:border-t-0">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#08783e] to-[#15a35a] text-white grid place-items-center shadow-md">
            <Leaf className="w-5 h-5" />
          </span>
          <span className="flex flex-col leading-tight">
            <span className="font-display font-black text-lg text-[#073d25] tracking-tight">EcoQuest</span>
            <span className="text-[11px] font-semibold text-[#4d6b5b]">Click Camp 17 · Next.js</span>
          </span>
        </Link>

        <div className="flex items-center gap-2">
          <Link
            href="/profile"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-gradient-to-br from-[#fff5c8] to-[#ffc83d] text-[#073d25] font-display font-extrabold text-sm shadow-sm active:scale-95 transition"
          >
            <span className="w-4 h-4 rounded-full bg-[#f59e0b] text-white grid place-items-center">
              <Star className="w-2.5 h-2.5 fill-white" />
            </span>
            <span>{totalXp.toLocaleString("th-TH")}</span>
            <span className="text-[11px] opacity-85">XP</span>
          </Link>

          <button
            type="button"
            onClick={openCoach}
            aria-label="AI Coach"
            className="w-9 h-9 rounded-full bg-white text-[#08783e] border border-[#d9eadb] shadow-sm grid place-items-center active:scale-95 transition"
          >
            <MessageCircleHeart className="w-4.5 h-4.5" />
          </button>

          <Link
            href="/profile"
            aria-label="โปรไฟล์"
            className="w-10 h-10 rounded-full p-0.5 bg-gradient-to-br from-[#a3e635] to-[#77d6ff] shadow-sm overflow-hidden active:scale-95 transition"
          >
            <img src="/assets/mascot-avatar.jpg" alt="อวาตาร์" className="w-full h-full object-cover rounded-full bg-[#e1f5ec]" />
          </Link>
        </div>
      </header>

      {/* Main Content */}
      <main className="px-3.5 py-3.5 lg:px-4 lg:py-5 flex flex-col gap-3.5 lg:gap-4">
        {!ready ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3 text-[#4d6b5b] font-semibold">
            <img src="/assets/mascot-bird.png" alt="น้องคูเอส" className="w-28 animate-float" />
            <p>กำลังเตรียมเกาะพลังงานสีเขียว...</p>
          </div>
        ) : bootError ? (
          <div className="bg-white rounded-[24px] p-6 text-center shadow-md border border-[#d9eadb]">
            <img src="/assets/mascot-bird.png" alt="น้องคูเอส" className="w-24 mx-auto mb-2" />
            <h2 className="text-base font-extrabold text-[#dc4c4c]">เชื่อมต่อ Backend ไม่สำเร็จ</h2>
            <p className="text-xs text-[#4d6b5b] mt-1">{bootError}</p>
            <p className="text-[11px] text-[#718f7e] mt-1">ตรวจสอบว่า FastAPI กำลังรันที่พอร์ต 8000 (run.bat)</p>
            <button
              type="button"
              onClick={retryBoot}
              className="mt-4 inline-flex items-center gap-1.5 px-5 py-2.5 rounded-2xl btn-3d-green text-white text-sm font-bold"
            >
              <RefreshCw className="w-4 h-4" /> ลองใหม่
            </button>
          </div>
        ) : (
          children
        )}
      </main>

      {/* Desktop Floating AI Coach Button (hidden on mobile so CTA cards stay spotless) */}
      <button
        type="button"
        onClick={openCoach}
        className="hidden lg:flex fixed right-6 bottom-6 z-40 items-center gap-2 pl-1.5 pr-4 py-1.5 rounded-full bg-white border-2 border-[#77d6ff] shadow-xl hover:scale-[1.03] transition"
      >
        <img src="/assets/mascot-bird.png" alt="น้องคูเอส" className="w-9 h-9 object-contain" />
        <span className="font-display font-extrabold text-xs text-[#073d25]">AI Coach</span>
      </button>

      {/* 5-Item Bottom Navigation */}
      <nav className="fixed bottom-0 lg:bottom-3.5 left-1/2 -translate-x-1/2 w-full max-w-[520px] lg:max-w-[560px] h-[74px] px-2 lg:px-4 bg-white/95 backdrop-blur-md border-t lg:border border-[#d9eadb] lg:rounded-[26px] shadow-[0_-8px_24px_rgba(7,61,37,0.08)] grid grid-cols-5 items-center z-50">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active =
            item.href === "/"
              ? pathname === "/"
              : pathname.startsWith(item.href) || (item.href === "/impact" && pathname.startsWith("/demo-impact"));
          if (item.isScan) {
            return (
              <Link key={item.href} href={item.href} className="flex flex-col items-center -mt-6">
                <span className="w-[58px] h-[58px] rounded-full bg-gradient-to-br from-[#10a357] to-[#08783e] text-white border-4 border-white shadow-[0_8px_20px_rgba(8,120,62,0.38)] grid place-items-center active:scale-95 transition">
                  <Icon className="w-6 h-6" />
                </span>
                <span className="text-[11px] font-bold text-[#073d25] mt-0.5">{item.label}</span>
              </Link>
            );
          }
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center justify-center gap-0.5 py-1 rounded-2xl text-[11px] font-bold transition ${
                active ? "text-[#08783e]" : "text-[#718f7e]"
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <OnboardingModal />
      <CoachDrawer />
      <RewardModal />
    </div>
  );
}
