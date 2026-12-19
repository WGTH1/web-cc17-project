"use client";

import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { ecoApi, onSessionReset } from "@/lib/api";
import type { MetaStatusResponse, RewardPayload, UserData } from "@/lib/types";

interface ToastItem {
  id: number;
  message: string;
  kind: "default" | "error" | "gold";
}

interface AppContextValue {
  ready: boolean;
  bootError: string | null;
  user: UserData | null;
  sessionVersion: number;
  meta: MetaStatusResponse | null;
  applianceOptions: string[];
  recyclingOptions: Array<{ item_th: string; factor_value: number; factor_unit: string }>;
  totalXp: number;
  setTotalXp: (xp: number) => void;
  refreshUser: () => Promise<void>;
  toast: (message: string, kind?: "default" | "error" | "gold") => void;
  coachOpen: boolean;
  openCoach: () => void;
  closeCoach: () => void;
  reward: RewardPayload | null;
  showReward: (payload: RewardPayload) => void;
  closeReward: () => void;
  lastScanVision: Record<string, unknown> | null;
  setLastScanVision: (v: Record<string, unknown> | null) => void;
  showOnboarding: boolean;
  completeOnboarding: () => void;
  retryBoot: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [ready, setReady] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);
  const [user, setUser] = useState<UserData | null>(null);
  const [sessionVersion, setSessionVersion] = useState(0);
  const [meta, setMeta] = useState<MetaStatusResponse | null>(null);
  const [applianceOptions, setApplianceOptions] = useState<string[]>([]);
  const [recyclingOptions, setRecyclingOptions] = useState<
    Array<{ item_th: string; factor_value: number; factor_unit: string }>
  >([]);
  const [totalXp, setTotalXp] = useState(0);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [coachOpen, setCoachOpen] = useState(false);
  const [reward, setReward] = useState<RewardPayload | null>(null);
  const [lastScanVision, setLastScanVision] = useState<Record<string, unknown> | null>(null);
  const [onboardingDismissed, setOnboardingDismissed] = useState(false);

  const toast = useCallback((message: string, kind: "default" | "error" | "gold" = "default") => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev, { id, message, kind }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  useEffect(() => {
    return onSessionReset((newUser) => {
      setUser(newUser);
      setTotalXp(newUser.level.total_xp);
      setLastScanVision(null);
      setOnboardingDismissed(false);
      setSessionVersion((v) => v + 1);
      toast("เซสชันเดิมหมดอายุหรือถูกรีเซ็ต ระบบสร้างเซสชันใหม่ให้แล้ว", "gold");
    });
  }, [toast]);

  const boot = useCallback(async () => {
    setReady(false);
    setBootError(null);
    try {
      const [u, m, apps] = await Promise.all([
        ecoApi.ensureSession(),
        ecoApi.getMetaStatus(),
        ecoApi.getMetaAppliances(),
      ]);
      setUser(u);
      setTotalXp(u.level.total_xp);
      setMeta(m);
      setApplianceOptions(apps.appliances || []);
      setRecyclingOptions(apps.recycling_items || []);
      setOnboardingDismissed(Boolean(u.profile.onboarding_completed));
      setReady(true);
    } catch (err) {
      setBootError((err as Error).message || "ไม่สามารถเชื่อมต่อ FastAPI Backend ได้ (พอร์ต 8000)");
      setReady(true);
    }
  }, []);

  useEffect(() => {
    void boot();
  }, [boot]);

  const refreshUser = useCallback(async () => {
    const u = await ecoApi.getProfile();
    setUser(u);
    setTotalXp(u.level.total_xp);
    if (u.profile.onboarding_completed) {
      setOnboardingDismissed(true);
    }
  }, []);

  const showOnboarding = Boolean(
    ready &&
      !bootError &&
      user &&
      !user.profile.onboarding_completed &&
      !onboardingDismissed &&
      !pathname?.startsWith("/demo-impact")
  );

  const value: AppContextValue = {
    ready,
    bootError,
    user,
    sessionVersion,
    meta,
    applianceOptions,
    recyclingOptions,
    totalXp,
    setTotalXp,
    refreshUser,
    toast,
    coachOpen,
    openCoach: () => setCoachOpen(true),
    closeCoach: () => setCoachOpen(false),
    reward,
    showReward: (payload) => setReward(payload),
    closeReward: () => setReward(null),
    lastScanVision,
    setLastScanVision,
    showOnboarding,
    completeOnboarding: () => setOnboardingDismissed(true),
    retryBoot: () => void boot(),
  };

  return (
    <AppContext.Provider value={value}>
      {children}
      {/* Toast Stack */}
      <div className="fixed top-[68px] left-1/2 -translate-x-1/2 z-[120] w-[calc(100%-28px)] max-w-[420px] flex flex-col gap-2 pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`px-4 py-2.5 rounded-2xl text-sm font-bold text-center shadow-xl animate-pop ${
              t.kind === "error"
                ? "bg-[#dc4c4c] text-white border border-white/25"
                : t.kind === "gold"
                ? "bg-[#ffc83d] text-[#1c0b3d] border border-[#ffeb7a]"
                : "bg-[#2b125a]/95 text-[#f8f1ff] border border-[#a78bfa]/60 backdrop-blur-md"
            }`}
          >
            {t.message}
          </div>
        ))}
      </div>
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
