/**
 * EcoQuest REST API Client
 * Keeps auth token in localStorage; never holds any AI API key on frontend.
 */
window.EcoAPI = (() => {
  const TOKEN_KEY = "ecoquest_session_token_v1";

  function getToken() {
    return localStorage.getItem(TOKEN_KEY);
  }

  function setToken(token) {
    localStorage.setItem(TOKEN_KEY, token);
  }

  async function request(path, options = {}) {
    const headers = Object.assign({}, options.headers || {});
    const token = getToken();
    if (token) {
      headers["X-EcoQuest-Token"] = token;
    }
    if (options.body && !(options.body instanceof FormData) && !headers["Content-Type"]) {
      headers["Content-Type"] = "application/json";
    }
    const resp = await fetch(path, Object.assign({}, options, { headers }));
    let data = null;
    try {
      data = await resp.json();
    } catch {
      data = null;
    }
    if (!resp.ok) {
      const msg = (data && data.detail) || `เกิดข้อผิดพลาด (${resp.status})`;
      const err = new Error(msg);
      err.status = resp.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  async function ensureSession() {
    const existing = getToken();
    if (existing) {
      try {
        return await request("/api/profile");
      } catch (err) {
        if (err.status !== 401) throw err;
        localStorage.removeItem(TOKEN_KEY);
      }
    }
    const created = await request("/api/auth/session", {
      method: "POST",
      body: JSON.stringify({}),
    });
    setToken(created.token);
    return created.user;
  }

  function makeIdempotencyKey(prefix) {
    const rand = Math.random().toString(36).slice(2, 10);
    return `${prefix}_${Date.now()}_${rand}`;
  }

  return {
    getToken,
    ensureSession,
    makeIdempotencyKey,
    getMetaStatus: () => request("/api/meta/status"),
    getMetaAppliances: () => request("/api/meta/appliances"),
    getProfile: () => request("/api/profile"),
    updateProfile: (payload) => request("/api/profile", { method: "PUT", body: JSON.stringify(payload) }),
    getHome: () => request("/api/home"),
    getMissionsToday: () => request("/api/missions/today"),
    swapMission: (id) => request(`/api/missions/${id}/swap`, { method: "POST" }),
    completeMission: (id, payload) => request(`/api/missions/${id}/complete`, { method: "POST", body: JSON.stringify(payload) }),
    submitQuiz: (id, payload) => request(`/api/missions/${id}/quiz`, { method: "POST", body: JSON.stringify(payload) }),
    analyzeScan: (file) => {
      const fd = new FormData();
      fd.append("file", file);
      return request("/api/scanner/analyze", { method: "POST", body: fd });
    },
    confirmScan: (payload) => request("/api/scanner/confirm", { method: "POST", body: JSON.stringify(payload) }),
    getEcoDex: (params = {}) => {
      const qs = new URLSearchParams();
      if (params.search) qs.set("search", params.search);
      if (params.category && params.category !== "all") qs.set("category", params.category);
      if (params.filter_status && params.filter_status !== "all") qs.set("filter_status", params.filter_status);
      const qstr = qs.toString();
      return request(`/api/ecodex${qstr ? "?" + qstr : ""}`);
    },
    getImpactDashboard: () => request("/api/impact/dashboard"),
    calculateImpact: (payload) => request("/api/impact/calculate", { method: "POST", body: JSON.stringify(payload) }),
    ocrEnergyBill: (file) => {
      const fd = new FormData();
      fd.append("file", file);
      return request("/api/energy/ocr", { method: "POST", body: fd });
    },
    saveEnergyRecord: (payload) => request("/api/energy/records", { method: "POST", body: JSON.stringify(payload) }),
    getChatHistory: () => request("/api/agent/chat"),
    sendChatMessage: (message, lastScan = null) =>
      request("/api/agent/chat", { method: "POST", body: JSON.stringify({ message, last_scan: lastScan }) }),
    getXpHistory: () => request("/api/xp/history"),
    getDemoImpact: () => request("/api/demo-impact"),
  };
})();
