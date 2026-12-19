import type {
  ChatMessageItem,
  DemoImpactResponse,
  EcoDexResponse,
  HomeResponse,
  ImpactDashboardResponse,
  MetaStatusResponse,
  MissionsTodayResponse,
  ScanAnalyzeResponse,
  UserData,
} from "./types";

const TOKEN_KEY = "ecoquest_session_token_v1";

function getToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

function setToken(token: string) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(TOKEN_KEY, token);
  } catch {
    // ignore storage errors
  }
}

export function makeIdempotencyKey(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

let _sessionRefreshPromise: Promise<string | null> | null = null;

async function refreshSessionToken(): Promise<string | null> {
  if (_sessionRefreshPromise) return _sessionRefreshPromise;
  _sessionRefreshPromise = (async () => {
    try {
      const res = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (!res.ok) return null;
      const created = (await res.json()) as { token?: string };
      if (created?.token) {
        setToken(created.token);
        return created.token;
      }
      return null;
    } catch {
      return null;
    } finally {
      _sessionRefreshPromise = null;
    }
  })();
  return _sessionRefreshPromise;
}

async function apiRequest<T>(path: string, options: RequestInit = {}, _retried401 = false): Promise<T> {
  const headers = new Headers(options.headers || undefined);
  const token = getToken();
  if (token) headers.set("X-EcoQuest-Token", token);
  if (options.body && !(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(path, { ...options, headers });
  if (res.status === 401 && !_retried401 && path !== "/api/auth/session") {
    // Recover cleanly if a serverless instance recycled an ephemeral session store
    if (typeof window !== "undefined") window.localStorage.removeItem(TOKEN_KEY);
    const newToken = await refreshSessionToken();
    if (newToken) {
      return apiRequest<T>(path, options, true);
    }
  }
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    const detailFromApi = (data as { detail?: string } | null)?.detail;
    const isMissingBackend = res.status === 404 && !detailFromApi;
    const detail =
      detailFromApi ||
      (isMissingBackend
        ? "ยังไม่พบ FastAPI Backend บนเซิร์ฟเวอร์นี้ (404) — หากเปิดบน Vercel กรุณา Deploy โปรเจกต์ Backend แล้วตั้งค่า FASTAPI_URL ใน Environment Variables แล้ว Redeploy"
        : `เกิดข้อผิดพลาด (${res.status})`);
    const err = new Error(detail) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export const ecoApi = {
  async ensureSession(): Promise<UserData> {
    const existing = getToken();
    if (existing) {
      try {
        return await apiRequest<UserData>("/api/profile");
      } catch (e) {
        if ((e as { status?: number }).status !== 401) throw e;
        if (typeof window !== "undefined") window.localStorage.removeItem(TOKEN_KEY);
      }
    }
    const created = await apiRequest<{ token: string; user: UserData }>("/api/auth/session", {
      method: "POST",
      body: JSON.stringify({}),
    });
    setToken(created.token);
    return created.user;
  },

  getMetaStatus: () => apiRequest<MetaStatusResponse>("/api/meta/status"),
  getMetaAppliances: () =>
    apiRequest<{
      appliances: string[];
      recycling_items: Array<{ item_th: string; factor_value: number; factor_unit: string }>;
    }>("/api/meta/appliances"),
  getProfile: () => apiRequest<UserData>("/api/profile"),
  updateProfile: (payload: Record<string, unknown>) =>
    apiRequest<UserData>("/api/profile", { method: "PUT", body: JSON.stringify(payload) }),
  getHome: () => apiRequest<HomeResponse>("/api/home"),
  getMissionsToday: () => apiRequest<MissionsTodayResponse>("/api/missions/today"),
  swapMission: (id: number) => apiRequest<MissionsTodayResponse>(`/api/missions/${id}/swap`, { method: "POST" }),
  completeMission: (id: number, payload: Record<string, unknown>) =>
    apiRequest<{
      already_submitted: boolean;
      xp_awarded: number;
      bonus_xp_awarded: number;
      impact_saved?: { saved_kwh: number; saved_baht: number; saved_co2_kg: number; evidence_level?: string } | null;
      new_achievements?: Array<{ code: string; title: string; xp_bonus: number }>;
      total_xp?: number;
      message: string;
    }>(`/api/missions/${id}/complete`, { method: "POST", body: JSON.stringify(payload) }),
  submitQuiz: (id: number, payload: { selected_index: number; idempotency_key: string }) =>
    apiRequest<{
      is_correct: boolean;
      correct_index: number;
      explanation_th: string;
      source_title: string;
      source_url: string;
      xp_awarded: number;
      bonus_xp_awarded: number;
      new_achievements?: Array<{ code: string; title: string; xp_bonus: number }>;
      total_xp?: number;
      message: string;
    }>(`/api/missions/${id}/quiz`, { method: "POST", body: JSON.stringify(payload) }),
  analyzeScan: (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return apiRequest<ScanAnalyzeResponse>("/api/scanner/analyze", { method: "POST", body: fd });
  },
  confirmScan: (payload: Record<string, unknown>) =>
    apiRequest<{
      is_new_discovery: boolean;
      xp_awarded: number;
      verification_status: string;
      verification_message: string;
      duplicate_image_blocked_xp: boolean;
      total_xp: number;
      product: Record<string, unknown>;
      carbon_note: string;
      new_achievements?: Array<{ code: string; title: string; xp_bonus: number }>;
      mission_result?: {
        xp_awarded: number;
        bonus_xp_awarded: number;
        new_achievements?: Array<{ code: string; title: string; xp_bonus: number }>;
      } | null;
    }>("/api/scanner/confirm", { method: "POST", body: JSON.stringify(payload) }),
  getEcoDex: (params: { search?: string; category?: string; filter_status?: string } = {}) => {
    const qs = new URLSearchParams();
    if (params.search) qs.set("search", params.search);
    if (params.category && params.category !== "all") qs.set("category", params.category);
    if (params.filter_status && params.filter_status !== "all") qs.set("filter_status", params.filter_status);
    const s = qs.toString();
    return apiRequest<EcoDexResponse>(`/api/ecodex${s ? `?${s}` : ""}`);
  },
  getImpactDashboard: () => apiRequest<ImpactDashboardResponse>("/api/impact/dashboard"),
  calculateImpact: (payload: Record<string, unknown>) =>
    apiRequest<Record<string, unknown>>("/api/impact/calculate", { method: "POST", body: JSON.stringify(payload) }),
  ocrEnergyBill: (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return apiRequest<{ ocr: Record<string, unknown>; image_sha256: string; privacy_note: string }>("/api/energy/ocr", {
      method: "POST",
      body: fd,
    });
  },
  saveEnergyRecord: (payload: Record<string, unknown>) =>
    apiRequest<{
      record: {
        period_label: string;
        daily_kwh: number;
        evidence_level: string;
        reward_xp_awarded: number;
      };
      reward_note: string;
      new_achievements?: Array<{ code: string; title: string; xp_bonus: number }>;
      total_xp: number;
    }>("/api/energy/records", { method: "POST", body: JSON.stringify(payload) }),
  getChatHistory: () => apiRequest<{ provider_mode: string; messages: ChatMessageItem[] }>("/api/agent/chat"),
  sendChatMessage: (message: string, lastScan: unknown = null) =>
    apiRequest<{
      reply: string;
      provider: string;
      tools_used: Array<{ tool: string; args?: Record<string, unknown> }>;
      citations: Array<{ title?: string; url: string; source_file?: string }>;
    }>("/api/agent/chat", { method: "POST", body: JSON.stringify({ message, last_scan: lastScan }) }),
  getXpHistory: () =>
    apiRequest<{
      total_xp: number;
      transactions: Array<{
        id: number;
        amount: number;
        source_type: string;
        description: string;
        evidence_level?: string | null;
        created_at: string;
      }>;
      achievements: Array<{
        code: string;
        title: string;
        description: string;
        icon_name: string;
        xp_bonus: number;
        unlocked: boolean;
      }>;
    }>("/api/xp/history"),
  getDemoImpact: () => apiRequest<DemoImpactResponse>("/api/demo-impact"),
};
