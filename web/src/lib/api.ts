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

function clearToken() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

export function makeIdempotencyKey(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

type SessionResetListener = (user: UserData) => void;
const _sessionResetListeners = new Set<SessionResetListener>();

export function onSessionReset(listener: SessionResetListener): () => void {
  _sessionResetListeners.add(listener);
  return () => {
    _sessionResetListeners.delete(listener);
  };
}

function notifySessionReset(user: UserData) {
  _sessionResetListeners.forEach((fn) => fn(user));
}

let _sessionRefreshPromise: Promise<string | null> | null = null;
let _ensureSessionPromise: Promise<UserData> | null = null;

function extractErrorDetail(data: unknown, status: number): string {
  const raw = (data as { detail?: unknown } | null)?.detail;
  if (typeof raw === "string" && raw.trim()) return raw;
  if (Array.isArray(raw) && raw.length > 0) {
    const first = raw[0] as { msg?: unknown; loc?: unknown };
    if (first && typeof first.msg === "string") {
      const field = Array.isArray(first.loc) ? first.loc.filter((p) => p !== "body").join(".") : "";
      return field ? `ข้อมูลไม่ถูกต้อง (${field}): ${first.msg}` : `ข้อมูลไม่ถูกต้อง: ${first.msg}`;
    }
  }
  if (status === 404 && !raw) {
    return "เซิร์ฟเวอร์ข้อมูลยังไม่พร้อม ลองใหม่อีกครั้งในอีกสักครู่";
  }
  return status >= 500 ? "เซิร์ฟเวอร์ขัดข้อง ลองใหม่อีกครั้งในอีกสักครู่" : `ทำรายการไม่สำเร็จ (${status})`;
}

async function refreshSessionToken(staleToken: string | null): Promise<string | null> {
  // Another request already refreshed to a newer token; reuse it without creating a duplicate user
  const current = getToken();
  if (current && current !== staleToken) {
    return current;
  }
  if (_sessionRefreshPromise) return _sessionRefreshPromise;
  _sessionRefreshPromise = (async () => {
    try {
      const res = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({}),
      });
      if (!res.ok) return null;
      const created = (await res.json()) as { token?: string; user?: UserData };
      if (created?.token) {
        setToken(created.token);
        if (created.user) notifySessionReset(created.user);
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

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  _retried401 = false,
  _skipAutoRefresh = false
): Promise<T> {
  const headers = new Headers(options.headers || undefined);
  const tokenUsed = getToken();
  if (tokenUsed) headers.set("X-EcoQuest-Token", tokenUsed);
  if (options.body && !(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(path, { cache: "no-store", ...options, headers }).catch((e) => {
    if ((e as Error).name === "AbortError") throw e;
    throw new Error("ติดต่อเซิร์ฟเวอร์ไม่ได้ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่");
  });
  if (res.status === 401 && !_retried401 && !_skipAutoRefresh && path !== "/api/auth/session") {
    // Only clear storage if it still holds the exact stale token we sent
    if (getToken() === tokenUsed) clearToken();
    const newToken = await refreshSessionToken(tokenUsed);
    if (newToken) {
      return apiRequest<T>(path, options, true, _skipAutoRefresh);
    }
  }
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    const detail = extractErrorDetail(data, res.status);
    const err = new Error(detail) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export const ecoApi = {
  async ensureSession(): Promise<UserData> {
    if (_ensureSessionPromise) return _ensureSessionPromise;
    _ensureSessionPromise = (async () => {
      const existing = getToken();
      if (existing) {
        try {
          return await apiRequest<UserData>("/api/profile", {}, false, true);
        } catch (e) {
          if ((e as { status?: number }).status !== 401) throw e;
          if (getToken() === existing) clearToken();
        }
      }
      const created = await apiRequest<{ token: string; user: UserData }>("/api/auth/session", {
        method: "POST",
        body: JSON.stringify({}),
      });
      setToken(created.token);
      return created.user;
    })().finally(() => {
      _ensureSessionPromise = null;
    });
    return _ensureSessionPromise;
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
      already_submitted?: boolean;
      is_correct: boolean;
      correct_index: number | null; // hidden until the answer is right
      explanation_th: string;
      source_title: string;
      source_url: string;
      xp_awarded: number;
      bonus_xp_awarded: number;
      new_achievements?: Array<{ code: string; title: string; xp_bonus: number }>;
      total_xp?: number;
      message: string;
    }>(`/api/missions/${id}/quiz`, { method: "POST", body: JSON.stringify(payload) }),
  analyzeScan: (file: File, mode: "device" | "label", local:object) => {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("local_label",JSON.stringify(local));
    return apiRequest<ScanAnalyzeResponse>(`/api/scanner/analyze?mode=${mode}`, { method: "POST", body: fd });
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
  ocrEnergyBill: (file: File, units:number|null) => {
    const fd = new FormData();
    fd.append("file", file);
    if(units!==null)fd.append("local_kwh",String(units));
    return apiRequest<{ ocr: Record<string, unknown>; image_sha256: string; privacy_note: string; server_can_read: boolean }>("/api/energy/ocr", {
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
