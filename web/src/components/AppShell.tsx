"use client";

import { BarChart3, Compass, Home, Leaf, RefreshCw, ScanLine, Sofa } from "lucide-react";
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
  { href: "/scan", label: "สแกน", icon: ScanLine },
  { href: "/room", label: "ห้องของฉัน", icon: Sofa },
  { href: "/impact", label: "ผลลัพธ์", icon: BarChart3 },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { ready, bootError, totalXp, openCoach, retryBoot, showOnboarding } = useApp();
  const isActive = (href: string) =>
    href === "/"
      ? pathname === "/"
      : pathname.startsWith(href) ||
        (href === "/impact" && pathname.startsWith("/demo-impact")) ||
        (href === "/room" && pathname.startsWith("/ecodex"));

  return (
    <div className="w-full max-w-[540px] md:max-w-[780px] lg:max-w-[1080px] xl:max-w-[1180px] mx-auto min-h-[100dvh] pb-[calc(7rem+env(safe-area-inset-bottom))] lg:pb-6">
      <header className="sticky top-0 z-40 flex items-center justify-between gap-2 px-3 sm:px-4 md:px-5 lg:px-6 py-2 bg-ground border-b border-line">
        <Link href="/" className="flex items-center gap-2 min-h-11 shrink-0 text-lg sm:text-xl font-bold">
          <Leaf className="w-6 h-6 text-lime" />
          EcoQuest
        </Link>

        <nav aria-label="เมนูหลัก" className="hidden lg:flex items-center gap-1">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              aria-current={isActive(href) ? "page" : undefined}
              className={`flex items-center gap-2 min-h-11 px-3 rounded-xl font-bold whitespace-nowrap transition-colors ${
                href === "/scan"
                  ? "bg-gold text-on-gold"
                  : isActive(href)
                    ? "bg-raised text-gold"
                    : "text-mist hover:text-white hover:bg-raised"
              }`}
            >
              <Icon className="w-5 h-5" /> {label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={openCoach}
            className="min-h-11 px-3 rounded-xl bg-raised hover:bg-line text-sm font-bold transition-colors whitespace-nowrap"
          >
            ถามคูเอส
          </button>
          <Link
            href="/profile"
            aria-label={`โปรไฟล์ มี ${totalXp.toLocaleString("th-TH")} XP`}
            className="flex items-center gap-2 min-h-11 pl-2 rounded-xl hover:bg-raised text-sm font-bold transition-colors whitespace-nowrap"
          >
            <span className="tnum">{totalXp.toLocaleString("th-TH")} XP</span>
            <img src="/assets/mascot-avatar.jpg" alt="" className="w-11 h-11 object-cover rounded-xl" />
          </Link>
        </div>
      </header>

      <main className="px-3 sm:px-4 md:px-5 lg:px-6 py-4 lg:py-6 flex flex-col gap-4 lg:gap-5">
        {!ready ? (
          <p role="status" className="py-20 text-center text-mist">
            กำลังเปิด EcoQuest…
          </p>
        ) : bootError ? (
          <div role="alert" className="surface rounded-2xl p-6 text-center">
            <img src="/assets/art/think.webp" alt="" className="w-24 mx-auto mb-2" />
            <h1 className="text-lg font-bold">เปิดข้อมูลของคุณไม่ได้</h1>
            <p className="text-sm text-mist mt-1">ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่อีกครั้ง ({bootError})</p>
            <button type="button" onClick={retryBoot} className="btn-gold mt-4">
              <RefreshCw className="w-4 h-4" /> ลองใหม่
            </button>
          </div>
        ) : showOnboarding ? null : (
          children
        )}
      </main>

      {!pathname.startsWith("/scan") ? <SponsorsFooter /> : null}

      <nav aria-label="เมนูหลัก" className="lg:hidden fixed bottom-0 inset-x-0 safe-pb bg-ground border-t border-line z-50">
        <div className="grid grid-cols-5 max-w-[640px] mx-auto px-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex flex-col items-center justify-center gap-1 min-h-[68px] text-xs font-bold whitespace-nowrap transition-colors ${
                  active ? "text-gold" : "text-mist hover:text-white"
                }`}
              >
                {item.href === "/scan" ? (
                  <span className="w-16 h-16 -mt-8 rounded-full bg-gold text-on-gold border-4 border-ground grid place-items-center">
                    <Icon className="w-7 h-7" />
                  </span>
                ) : (
                  <Icon className="w-6 h-6" />
                )}
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>

      <OnboardingModal />
      <CoachDrawer />
      <RewardModal />
    </div>
  );
}
