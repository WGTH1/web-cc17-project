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
import { SponsorsFooter } from "./SponsorsFooter";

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
    <div className="relative z-10 w-full max-w-[540px] md:max-w-[780px] lg:max-w-[1080px] xl:max-w-[1220px] mx-auto min-h-[100dvh] pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-28">
      {/* Cosmic Click Camp 17 Top Header */}
      <header className="sticky top-0 z-40 flex items-center justify-between gap-2 px-2.5 sm:px-4 md:px-5 lg:px-6 py-2 sm:py-2.5 bg-[#190a36]/82 backdrop-blur-md border-b border-[#a78bfa]/25 md:rounded-b-3xl md:mx-3 md:border md:border-t-0">
        <Link href="/" className="flex items-center gap-1.5 sm:gap-2 min-w-0 shrink-0">
          <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-br from-[#a3e635] via-[#22c55e] to-[#08783e] text-[#073d25] grid place-items-center shadow-[0_0_16px_rgba(163,230,53,0.45)] shrink-0">
            <Leaf className="w-4 h-4 sm:w-5 sm:h-5" />
          </span>
          <span className="flex flex-col leading-none">
            <span className="text-[9px] sm:text-[10px] font-black tracking-wider uppercase text-[#ffc83d] whitespace-nowrap">CLICK CAMP 17</span>
            <span className="font-display font-black text-base sm:text-xl eco-wordmark tracking-tight leading-tight whitespace-nowrap">EcoQuest</span>
          </span>
        </Link>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <Link
            href="/profile"
            className="inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1 sm:py-1.5 rounded-full bg-gradient-to-b from-[#ffeb7a] to-[#ffc83d] text-[#1c0b3d] font-display font-black text-xs sm:text-sm shadow-[0_0_16px_rgba(255,200,61,0.4)] active:scale-95 transition whitespace-nowrap"
          >
            <span className="w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full bg-[#d98800] text-white grid place-items-center shrink-0">
              <Star className="w-2.5 h-2.5 fill-white" />
            </span>
            <span>{totalXp.toLocaleString("th-TH")}</span>
            <span className="text-[10px] sm:text-[11px] opacity-85 hidden min-[350px]:inline">XP</span>
          </Link>

          <button
            type="button"
            onClick={openCoach}
            aria-label="AI Coach"
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-[#3a1c72]/85 text-[#ffeb7a] border border-[#a78bfa]/40 shadow-sm grid place-items-center active:scale-95 transition shrink-0"
          >
            <MessageCircleHeart className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
          </button>

          <Link
            href="/profile"
            aria-label="โปรไฟล์"
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-full p-0.5 bg-gradient-to-br from-[#ffc83d] via-[#a3e635] to-[#77d6ff] shadow-[0_0_14px_rgba(119,214,255,0.45)] overflow-hidden active:scale-95 transition shrink-0"
          >
            <img src="/assets/mascot-avatar.jpg" alt="อวาตาร์" className="w-full h-full object-cover rounded-full bg-[#2a1058]" />
          </Link>
        </div>
      </header>

      {/* Main Content */}
      <main className="px-3 sm:px-4 md:px-5 lg:px-6 py-3 sm:py-4 lg:py-5 flex flex-col gap-3.5 lg:gap-4">
        {!ready ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3 text-[#e9d5ff] font-semibold">
            <img src="/assets/space-bird-jetpack.png" alt="น้องคูเอส" className="w-28 animate-float" />
            <p>กำลังเตรียมยาน EcoQuest สู่ห้วงอวกาศ...</p>
          </div>
        ) : bootError ? (
          <div className="cosmic-glass rounded-[24px] p-6 text-center">
            <img src="/assets/space-bird-jetpack.png" alt="น้องคูเอส" className="w-24 mx-auto mb-2" />
            <h2 className="text-base font-extrabold text-[#ff9b9b]">เชื่อมต่อ Backend ไม่สำเร็จ</h2>
            <p className="text-xs text-[#e9d5ff] mt-1">{bootError}</p>
            <button
              type="button"
              onClick={retryBoot}
              className="mt-4 inline-flex items-center gap-1.5 px-5 py-2.5 rounded-2xl btn-3d-gold text-sm"
            >
              <RefreshCw className="w-4 h-4" /> ลองใหม่
            </button>
          </div>
        ) : (
          children
        )}
      </main>

      {!pathname.startsWith("/scan") ? <SponsorsFooter /> : null}

      {/* Desktop Floating AI Coach Button */}
      <button
        type="button"
        onClick={openCoach}
        className="hidden lg:flex fixed right-5 xl:right-8 bottom-6 z-40 items-center gap-2 pl-1.5 pr-4 py-1.5 rounded-full cosmic-glass border-[#ffc83d]/70 shadow-2xl hover:scale-[1.03] transition"
      >
        <img src="/assets/space-bird-jetpack.png" alt="น้องคูเอส" className="w-10 h-10 object-contain" />
        <span className="font-display font-extrabold text-xs text-[#ffeb7a]">AI Coach</span>
      </button>

      {/* Cosmic Bottom Navigation with Glowing Golden Center Scan Orb */}
      <nav className="fixed bottom-0 md:bottom-3.5 left-1/2 -translate-x-1/2 w-full max-w-[540px] md:max-w-[580px] min-h-[72px] safe-pb px-1.5 sm:px-3 md:px-4 bg-[#170933]/95 backdrop-blur-lg border-t md:border border-[#a78bfa]/35 md:rounded-[26px] shadow-[0_-8px_28px_rgba(7,1,22,0.55)] grid grid-cols-5 items-center z-50">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active =
            item.href === "/"
              ? pathname === "/"
              : pathname.startsWith(item.href) || (item.href === "/impact" && pathname.startsWith("/demo-impact"));
          if (item.isScan) {
            return (
              <Link key={item.href} href={item.href} className="flex flex-col items-center -mt-6">
                <span className="w-[60px] h-[60px] rounded-full bg-gradient-to-b from-[#ffeb7a] via-[#ffc83d] to-[#e59400] text-[#1c0b3d] border-4 border-[#170933] shadow-[0_0_24px_rgba(255,200,61,0.65)] grid place-items-center active:scale-95 transition">
                  <Icon className="w-6 h-6 stroke-[2.5]" />
                </span>
                <span className="text-[11px] font-extrabold text-[#ffeb7a] mt-0.5">{item.label}</span>
              </Link>
            );
          }
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center justify-center gap-0.5 py-1 rounded-2xl text-[11px] font-bold transition ${
                active ? "text-[#ffc83d]" : "text-[#d8cef2]/80 hover:text-white"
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
