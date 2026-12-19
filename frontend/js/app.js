/**
 * EcoQuest Single-Page Application (Mobile-First)
 * Click Camp 17 — Sustainable Energy for the Future (EGAT)
 */
(() => {
  "use strict";

  const state = {
    route: "home",
    user: null,
    meta: null,
    applianceOptions: [],
    recyclingOptions: [],
    questFilter: "all",
    ecodexFilter: "all",
    ecodexCategory: "all",
    ecodexSearch: "",
    activeScanMissionId: null,
    lastScanAnalysis: null,
    lastScanFileUrl: null,
    lastBillOcrHash: null,
    calcMode: "reduction",
    calcResult: null,
    chatLoaded: false,
  };

  const HOME_TYPES = ["หอพัก", "คอนโด", "ทาวน์เฮาส์", "บ้านเดี่ยว", "อาคารพาณิชย์/ร้านค้า"];
  const GOAL_OPTIONS = [
    { id: "ลดค่าไฟ", label: "ลดค่าไฟ" },
    { id: "ลดคาร์บอน", label: "ลดคาร์บอน" },
    { id: "สะสมผลิตภัณฑ์", label: "สะสมผลิตภัณฑ์" },
    { id: "เรียนรู้เรื่องพลังงาน", label: "เรียนรู้เรื่องพลังงาน" },
  ];

  // ---------- Helpers ----------
  function esc(val) {
    if (val === null || val === undefined) return "";
    return String(val)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function fmt(num, digits = 2) {
    if (num === null || num === undefined || Number.isNaN(Number(num))) return "-";
    return Number(num).toLocaleString("th-TH", {
      minimumFractionDigits: 0,
      maximumFractionDigits: digits,
    });
  }

  function refreshIcons() {
    if (window.lucide && typeof window.lucide.createIcons === "function") {
      try { window.lucide.createIcons(); } catch {}
    }
  }

  function toast(message, kind = "default") {
    const c = document.getElementById("toast-container");
    const el = document.createElement("div");
    el.className = `toast ${kind}`;
    el.textContent = message;
    c.appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transition = "opacity 0.25s ease";
      setTimeout(() => el.remove(), 260);
    }, 3000);
  }

  function updateHeaderXP(xp) {
    const el = document.getElementById("header-xp-value");
    if (el) el.textContent = Number(xp || 0).toLocaleString("th-TH");
  }

  function setActiveNav(route) {
    document.querySelectorAll("#bottom-nav .nav-item").forEach((b) => {
      b.classList.toggle("active", b.dataset.nav === route);
    });
    const fab = document.getElementById("fab-coach");
    if (fab) fab.classList.toggle("hidden", route === "scanner");
  }

  function shortSourceLabel(sf) {
    if (!sf) return "คลังความรู้ กฟผ.";
    if (sf.includes("idea1")) return "อ้างอิงคลังความรู้ กฟผ.";
    if (sf.includes("idea2")) return "ข้อมูลครัวเรือน กฟผ.";
    if (sf.includes("idea3")) return "ค่ามาตรฐาน GLS (กฟผ.)";
    if (sf.includes("idea4")) return "คลังพลังงานสะอาด กฟผ.";
    return sf;
  }

  function missionTypeMeta(type) {
    if (type === "DISCOVERY") return { label: "สำรวจ", cls: "badge-discovery", icon: "scan-search" };
    if (type === "KNOWLEDGE") return { label: "เรียนรู้", cls: "badge-knowledge", icon: "book-open" };
    return { label: "ลงมือทำ", cls: "badge-action", icon: "zap" };
  }

  function evidenceBadge(ev) {
    const map = {
      DISCOVERED: { label: "Discovered", cls: "badge-discovery" },
      SELF_REPORTED: { label: "Self Reported", cls: "badge-warn" },
      PHOTO_SUPPORTED: { label: "Photo Supported", cls: "badge-green" },
      BILL_RECORDED: { label: "Bill Recorded", cls: "badge-green" },
    };
    const m = map[ev] || { label: ev || "-", cls: "badge-gray" };
    return `<span class="badge ${m.cls}">${esc(m.label)}</span>`;
  }

  function openModal(html) {
    const root = document.getElementById("modal-root");
    root.innerHTML = `<div class="modal-card">${html}</div>`;
    root.classList.remove("hidden");
    root.onclick = (e) => {
      if (e.target === root) closeModal();
    };
    refreshIcons();
  }

  function closeModal() {
    const root = document.getElementById("modal-root");
    root.classList.add("hidden");
    root.innerHTML = "";
  }

  function showRewardPopup({ title, subtitle, xpAwarded, bonusXp = 0, product = null, impact = null, achievements = [], extraNote = "" }) {
    const starRow =
      product && product.label5_stars != null
        ? `<div class="dex-star-row" style="justify-content:center;margin:4px 0;">${Array.from({ length: Math.max(0, Math.min(5, product.label5_stars)) })
            .map(() => `<i data-lucide="star" class="icon-sm" style="fill:#FFC83D;color:#FFC83D;"></i>`)
            .join("")}</div>`
        : "";

    const achHtml =
      achievements && achievements.length
        ? `<div class="card card-compact mt-2" style="background:var(--gold-soft);border-color:#ffd970;text-align:left;">
             <div style="font-weight:800;font-size:0.84rem;color:var(--gold-dark);margin-bottom:4px;">ปลดล็อกรางวัลความสำเร็จใหม่!</div>
             ${achievements.map((a) => `<div style="font-size:0.8rem;">• ${esc(a.title)} (+${esc(a.xp_bonus)} XP)</div>`).join("")}
           </div>`
        : "";

    const prodHtml = product
      ? `<div class="card card-compact mt-2" style="background:var(--surface-soft);text-align:left;">
           <div class="row-between">
             <strong style="color:var(--green-dark);">${esc(product.category_th)}</strong>
             <span class="badge badge-green">EcoDex</span>
           </div>
           ${product.brand || product.model ? `<div class="muted mt-2">${esc(product.brand || "")} ${esc(product.model || "")}</div>` : ""}
           ${starRow}
           ${product.watt_reference ? `<div class="tiny-note">กำลังไฟอ้างอิง: ${fmt(product.watt_reference)} W</div>` : ""}
           ${product.baht_per_year_ref ? `<div class="tiny-note">ค่าไฟอ้างอิงประมาณ: ${fmt(product.baht_per_year_ref, 0)} บาท/ปี</div>` : ""}
           <div class="tiny-note mt-2">แหล่งข้อมูล: <a href="${esc(product.source_url)}" target="_blank" rel="noopener">${esc(product.source_note || "กฟผ.")}</a></div>
         </div>`
      : "";

    const impHtml = impact
      ? `<div class="quest-impact-box mt-2" style="justify-content:center;">
           <span><strong>${fmt(impact.saved_kwh, 3)}</strong> kWh</span>
           <span><strong>${fmt(impact.saved_baht, 2)}</strong> บาท</span>
           <span><strong>${fmt(impact.saved_co2_kg, 3)}</strong> kgCO2eq</span>
           <span class="tiny-note w-full" style="text-align:center;">(สถานะ: Estimated / ${esc(impact.evidence_level || "SELF_REPORTED")})</span>
         </div>`
      : "";

    openModal(`
      <div class="reward-hero">
        <img src="/assets/mascot-bird.png" alt="น้องคูเอสยินดีด้วย" />
        <h2 style="margin:0;color:var(--green-dark);font-size:1.25rem;">${esc(title)}</h2>
        ${subtitle ? `<p class="muted" style="margin:4px 0 8px;">${esc(subtitle)}</p>` : ""}
        ${xpAwarded > 0 ? `<div class="reward-xp-burst"><i data-lucide="sparkles" class="icon-sm"></i> +${xpAwarded} XP</div>` : ""}
        ${bonusXp > 0 ? `<div><span class="badge badge-gold">โบนัสประจำวัน +${bonusXp} XP!</span></div>` : ""}
        ${extraNote ? `<p class="tiny-note mt-2">${esc(extraNote)}</p>` : ""}
      </div>
      ${prodHtml}
      ${impHtml}
      ${achHtml}
      <div class="row-wrap mt-3">
        ${product ? `<button type="button" class="btn btn-soft" style="flex:1;" id="modal-go-ecodex"><i data-lucide="book-open" class="icon-sm"></i> ดูสมุดสะสม</button>` : ""}
        <button type="button" class="btn btn-primary" style="flex:1;" id="modal-close-ok">ตกลง</button>
      </div>
    `);
    document.getElementById("modal-close-ok").onclick = closeModal;
    const goDex = document.getElementById("modal-go-ecodex");
    if (goDex) {
      goDex.onclick = () => {
        closeModal();
        navigate("ecodex");
      };
    }
  }

  function renderErrorState(container, message, onRetry) {
    container.innerHTML = `
      <div class="card empty-state">
        <img src="/assets/mascot-bird.png" alt="น้องคูเอส" />
        <h3 style="margin:0;color:var(--danger);">ไม่สามารถโหลดข้อมูลได้</h3>
        <p class="muted" style="margin:0;">${esc(message)}</p>
        <button type="button" class="btn btn-primary btn-sm mt-2" id="btn-retry-view">
          <i data-lucide="refresh-cw" class="icon-xs"></i> ลองใหม่อีกครั้ง
        </button>
      </div>
    `;
    refreshIcons();
    const b = document.getElementById("btn-retry-view");
    if (b && onRetry) b.onclick = onRetry;
  }

  // ---------- Router ----------
  function navigate(route, opts = {}) {
    if (state.route === "scanner" && route !== "scanner") {
      window.EcoScanner.stopCamera();
    }
    state.route = route;
    if (route === "scanner" && opts.dailyMissionId !== undefined) {
      state.activeScanMissionId = opts.dailyMissionId;
    } else if (route !== "scanner") {
      state.activeScanMissionId = null;
    }
    setActiveNav(route);

    const targetPath = route === "demo-impact" ? "/demo-impact" : "/";
    if (window.location.pathname !== targetPath) {
      window.history.pushState({ route }, "", targetPath);
    }

    renderCurrentRoute();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function renderCurrentRoute() {
    const view = document.getElementById("main-view");
    view.innerHTML = `
      <div class="page-loader">
        <img src="/assets/mascot-bird.png" alt="กำลังโหลด" class="loader-mascot" />
        <p>กำลังโหลดข้อมูล...</p>
      </div>`;
    try {
      if (state.route === "home") await renderHome(view);
      else if (state.route === "quests") await renderQuests(view);
      else if (state.route === "scanner") await renderScanner(view);
      else if (state.route === "ecodex") await renderEcoDex(view);
      else if (state.route === "impact") await renderImpact(view);
      else if (state.route === "profile") await renderProfile(view);
      else if (state.route === "demo-impact") await renderDemoImpact(view);
      else await renderHome(view);
    } catch (err) {
      renderErrorState(view, err.message || "เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์", renderCurrentRoute);
    }
    refreshIcons();
  }

  // ---------- Onboarding ----------
  function showOnboarding() {
    const root = document.getElementById("onboarding-root");
    let step = 0;
    const draft = {
      display_name: state.user?.display_name || "",
      home_type: state.user?.profile?.home_type || "หอพัก",
      appliances: new Set(["หลอดไฟ", "พัดลม", "ตู้เย็น (2 ประตู)"]),
      goals: new Set(["ลดค่าไฟ", "เรียนรู้เรื่องพลังงาน"]),
    };

    const appChoices = state.applianceOptions.length
      ? state.applianceOptions.slice(0, 12)
      : ["หลอดไฟ", "เครื่องปรับอากาศ", "พัดลม", "ตู้เย็น (2 ประตู)", "โทรทัศน์", "หม้อหุงข้าว", "เครื่องซักผ้า", "เครื่องทำน้ำอุ่น"];

    function renderStep() {
      const dots = [0, 1, 2].map((i) => `<span class="step-dot ${i <= step ? "active" : ""}"></span>`).join("");
      let body = "";
      if (step === 0) {
        body = `
          <div style="text-align:center;">
            <img src="/assets/mascot-bird.png" alt="น้องคูเอส" style="width:110px;margin:0 auto 6px;" />
            <h2 style="margin:0;color:var(--green-dark);">ยินดีต้อนรับสู่ EcoQuest!</h2>
            <p class="muted" style="margin:4px 0 14px;">เล่นสนุกทุกวัน ประหยัดไฟได้จริง — ไม่ต้องกรอกที่อยู่ ไม่ใช้ GPS</p>
          </div>
          <div class="field">
            <label for="ob-name">ตั้งชื่อผู้เล่นของคุณ</label>
            <input id="ob-name" type="text" maxlength="40" placeholder="เช่น มินต์สายกรีน" value="${esc(draft.display_name)}" />
          </div>
          <div class="field">
            <label>ประเภทที่อยู่อาศัย</label>
            <div class="select-grid">
              ${HOME_TYPES.map((ht) => `<button type="button" class="select-pill ${draft.home_type === ht ? "active" : ""}" data-home="${esc(ht)}">${esc(ht)}</button>`).join("")}
            </div>
          </div>`;
      } else if (step === 1) {
        body = `
          <h2 style="margin:0 0 4px;color:var(--green-dark);">เลือกเครื่องใช้ไฟฟ้าที่มีอยู่</h2>
          <p class="muted" style="margin:0 0 12px;">AI จะเลือกภารกิจให้ตรงกับของจริง (ถ้าไม่เลือกแอร์ ระบบจะไม่เสนอภารกิจแอร์)</p>
          <div class="select-grid">
            ${appChoices
              .map((ap) => `<button type="button" class="select-pill ${draft.appliances.has(ap) ? "active" : ""}" data-app="${esc(ap)}">${esc(ap)}</button>`)
              .join("")}
          </div>`;
      } else {
        body = `
          <h2 style="margin:0 0 4px;color:var(--green-dark);">เป้าหมายพลังงานของคุณ</h2>
          <p class="muted" style="margin:0 0 12px;">เลือกได้มากกว่า 1 ข้อ เพื่อให้เราแนะนำภารกิจที่ใช่</p>
          <div class="select-grid">
            ${GOAL_OPTIONS.map((g) => `<button type="button" class="select-pill ${draft.goals.has(g.id) ? "active" : ""}" data-goal="${esc(g.id)}">${esc(g.label)}</button>`).join("")}
          </div>
          <div class="segregated-note mt-2">
            <i data-lucide="shield-check" class="icon-sm" style="flex-shrink:0;"></i>
            <span>ข้อมูลทั้งหมดเก็บเฉพาะเครื่องและบัญชีผู้เล่นนี้ ไม่บังคับอัปโหลดบิลค่าไฟ</span>
          </div>`;
      }

      root.innerHTML = `
        <div class="onboarding-card">
          <div class="step-indicator">${dots}</div>
          ${body}
          <div class="row-wrap mt-3">
            ${step > 0 ? `<button type="button" class="btn btn-soft" id="ob-back">ย้อนกลับ</button>` : `<button type="button" class="btn btn-soft" id="ob-skip">ข้ามไปก่อน</button>`}
            <button type="button" class="btn btn-primary" style="flex:1;" id="ob-next">${step < 2 ? "ถัดไป" : "เริ่มผจญภัยเลย!"}</button>
          </div>
        </div>`;
      root.classList.remove("hidden");
      refreshIcons();

      root.querySelectorAll("[data-home]").forEach((btn) => {
        btn.onclick = () => {
          draft.home_type = btn.dataset.home;
          const inp = document.getElementById("ob-name");
          if (inp) draft.display_name = inp.value;
          renderStep();
        };
      });
      root.querySelectorAll("[data-app]").forEach((btn) => {
        btn.onclick = () => {
          const a = btn.dataset.app;
          if (draft.appliances.has(a)) draft.appliances.delete(a);
          else draft.appliances.add(a);
          renderStep();
        };
      });
      root.querySelectorAll("[data-goal]").forEach((btn) => {
        btn.onclick = () => {
          const g = btn.dataset.goal;
          if (draft.goals.has(g)) draft.goals.delete(g);
          else draft.goals.add(g);
          renderStep();
        };
      });

      const back = document.getElementById("ob-back");
      if (back) back.onclick = () => { step -= 1; renderStep(); };

      document.getElementById("ob-skip")?.addEventListener("click", async () => {
        await finishOnboarding(true);
      });

      document.getElementById("ob-next").onclick = async () => {
        if (step === 0) {
          const inp = document.getElementById("ob-name");
          draft.display_name = (inp?.value || "").trim() || "นักสำรวจพลังงาน";
        }
        if (step < 2) {
          step += 1;
          renderStep();
        } else {
          await finishOnboarding(false);
        }
      };
    }

    async function finishOnboarding(skipped) {
      try {
        const payload = skipped
          ? { onboarding_completed: true }
          : {
              display_name: draft.display_name || "นักสำรวจพลังงาน",
              home_type: draft.home_type,
              goals: Array.from(draft.goals),
              appliances: Array.from(draft.appliances).map((name) => ({ appliance_th: name, quantity: 1 })),
              onboarding_completed: true,
            };
        state.user = await window.EcoAPI.updateProfile(payload);
        updateHeaderXP(state.user.level.total_xp);
        root.classList.add("hidden");
        root.innerHTML = "";
        toast(skipped ? "พร้อมเริ่มเล่น EcoQuest แล้ว!" : "บันทึกโปรไฟล์เรียบร้อย เริ่มภารกิจกันเลย!");
        renderCurrentRoute();
      } catch (err) {
        toast(err.message, "error");
      }
    }

    renderStep();
  }

  // ---------- HOME (Matches Reference Screen 1) ----------
  async function renderHome(view) {
    const data = await window.EcoAPI.getHome();
    state.user = data.user;
    updateHeaderXP(data.user.level.total_xp);
    const goal = data.daily_goal;
    const lvl = data.user.level;
    const streak = data.streak;
    const rec = data.recommendation;
    const est = data.impact_preview.estimated;
    const bill = data.impact_preview.meter_bill;
    const remainingForGoal = Math.max(0, goal.target_count - goal.display_completed);
    const segs = [0, 1, 2].map((i) => `<div class="seg-bar ${i < goal.display_completed ? "filled" : ""}"></div>`).join("");

    view.innerHTML = `
      <!-- Lush Full-Bleed Eco Island Hero with Mascot & Overlapping Lv. Badge -->
      <section class="ref-hero">
        <img src="/assets/eco-island.jpg" alt="เกาะพลังงานธรรมชาติ" class="ref-hero-bg" />
        <div class="ref-hero-top">
          <span class="hero-greeting" style="margin:0;">
            <i data-lucide="sparkles" class="icon-xs"></i> ${esc(data.user.display_name)}
          </span>
          <div class="streak-chip" title="จำนวนวัน Streak ต่อเนื่อง">
            <i data-lucide="flame" class="icon-xs"></i> ${streak.current_streak} วัน
          </div>
        </div>
        <div class="ref-hero-bird-stage">
          <img src="/assets/mascot-bird.png" alt="น้องคูเอส มาสคอต" class="ref-hero-bird" />
        </div>
        <div class="ref-lv-badge">Lv. ${lvl.level}</div>
        <div class="ref-hero-caption">${lvl.level_xp}/${lvl.level_span} XP</div>
      </section>

      <div class="home-grid">
        <!-- Daily Goal Card with 3-Segment Green Progress Bar & Gold Bonus Banner -->
        <section class="card">
          <div class="row-between">
            <h2 class="card-title" style="font-size:1.18rem;">เป้าหมายวันนี้</h2>
            <strong style="font-family:var(--font-en);font-size:1.25rem;color:var(--green-dark);">${goal.display_completed}/${goal.target_count}</strong>
          </div>
          <div class="seg-progress" aria-label="ความคืบหน้าภารกิจประจำวัน">${segs}</div>
          <button type="button" class="bonus-banner-btn" id="home-bonus-go">
            <span style="display:flex;align-items:center;gap:10px;min-width:0;">
              <span class="bonus-gift-icon"><i data-lucide="gift" class="icon-sm"></i></span>
              <span>${
                goal.bonus_claimed
                  ? "รับโบนัสประจำวันแล้ว!"
                  : remainingForGoal > 0
                  ? `ทำอีก ${remainingForGoal} ภารกิจ`
                  : "ทำ Action Quest 1 ข้อ"
              }</span>
            </span>
            <span style="display:flex;align-items:center;gap:4px;">
              <span class="badge badge-gold" style="font-size:0.82rem;background:var(--gold);color:var(--green-dark);">+${goal.bonus_xp} XP</span>
              <i data-lucide="chevron-right" class="icon-sm" style="color:var(--gold-dark);"></i>
            </span>
          </button>
        </section>

        <!-- Mascot Recommendation Banner + Chunky Green CTA -->
        <div style="display:flex;flex-direction:column;gap:12px;">
          <section class="ref-rec-banner">
            <img src="/assets/mascot-bird.png" alt="น้องคูเอสแนะนำ" />
            <div style="flex:1;min-width:0;">
              <span class="tiny-note" style="font-weight:700;color:var(--green-primary);display:flex;align-items:center;gap:4px;">
                <i data-lucide="lightbulb" class="icon-xs"></i> น้องคูเอสแนะนำ
              </span>
              <div class="ref-rec-pill mt-2">${esc(rec.title)}</div>
              <div class="row-wrap mt-2" style="gap:6px;">
                <a class="tiny-note" href="${esc(rec.source_url)}" target="_blank" rel="noopener" style="color:var(--green-primary);font-weight:600;">
                  ${esc(shortSourceLabel(rec.source_file))} <i data-lucide="external-link" class="icon-xs" style="vertical-align:middle;"></i>
                </a>
                <button type="button" class="chip-btn" style="padding:3px 9px;font-size:0.72rem;" id="home-ask-coach">ถาม AI Coach</button>
              </div>
            </div>
          </section>

          <button type="button" class="btn btn-primary btn-cta-xl btn-block" id="home-go-quests">
            <i data-lucide="check-square" class="icon-md"></i> เลือกภารกิจ
          </button>
        </div>
      </div>

      <!-- Segregated Impact Preview -->
      <section class="card">
        <div class="card-title-row">
          <h2 class="card-title"><i data-lucide="leaf" class="icon-md" style="color:var(--green-primary);"></i> ภาพรวมผลกระทบ (Estimated)</h2>
          <button type="button" class="btn btn-soft btn-sm" id="home-go-impact">ดูทั้งหมด</button>
        </div>
        <div class="metric-grid-3">
          <div class="metric-tile">
            <div class="metric-icon"><i data-lucide="zap" class="icon-sm"></i></div>
            <div class="metric-val">${fmt(est.kwh, 2)}</div>
            <div class="metric-lbl">kWh ประเมิน</div>
          </div>
          <div class="metric-tile">
            <div class="metric-icon" style="color:var(--gold-dark);"><i data-lucide="coins" class="icon-sm"></i></div>
            <div class="metric-val">${fmt(est.baht, 2)}</div>
            <div class="metric-lbl">บาทโดยประมาณ</div>
          </div>
          <div class="metric-tile">
            <div class="metric-icon" style="color:var(--teal);"><i data-lucide="cloud-off" class="icon-sm"></i></div>
            <div class="metric-val">${fmt(est.co2_kg, 2)}</div>
            <div class="metric-lbl">kgCO2eq ลดได้</div>
          </div>
        </div>
        ${
          bill
            ? `<div class="segregated-note mt-3">
                 <i data-lucide="file-check-2" class="icon-sm" style="flex-shrink:0;"></i>
                 <span>รอบบิล ${esc(bill.period_label)} (${esc(bill.evidence_level)}): ${bill.reduction_percent >= 0 ? "ลดลง" : "เพิ่มขึ้น"} ${fmt(Math.abs(bill.reduction_percent), 2)}% (${fmt(bill.saved_kwh, 1)} kWh)</span>
               </div>`
            : `<p class="tiny-note mt-2" style="margin-bottom:0;">อ้างอิง ${data.impact_preview.constants.emission_factor} kgCO2eq/kWh และ ${data.impact_preview.constants.reference_price} บาท/kWh จาก ${esc(data.impact_preview.constants.source_file)} (ไม่รวมผลบิลกับค่าประเมิน)</p>`
        }
      </section>

      <!-- EcoDex + Judge Demo Banner -->
      <div class="metric-grid-2">
        <button type="button" class="card card-compact" style="text-align:left;" id="home-go-dex">
          <div class="row-between">
            <span class="badge badge-discovery">EcoDex</span>
            <i data-lucide="chevron-right" class="icon-sm" style="color:var(--text-light);"></i>
          </div>
          <div style="font-family:var(--font-en);font-weight:900;font-size:1.3rem;color:var(--green-dark);margin-top:6px;">
            ${data.ecodex_progress.discovered}/${data.ecodex_progress.total_categories}
          </div>
          <div class="muted" style="font-size:0.78rem;">หมวดเบอร์ 5 ที่ค้นพบ</div>
        </button>

        <button type="button" class="card card-compact" style="text-align:left;background:var(--gold-soft);border-color:#ffd970;" id="home-go-demo">
          <div class="row-between">
            <span class="badge badge-gold">สำหรับกรรมการ</span>
            <i data-lucide="chevron-right" class="icon-sm" style="color:var(--gold-dark);"></i>
          </div>
          <div style="font-weight:800;font-size:0.98rem;color:var(--green-dark);margin-top:8px;">Demo Impact</div>
          <div class="muted" style="font-size:0.78rem;">วิเคราะห์ 30 ครัวเรือน กฟผ.</div>
        </button>
      </div>
    `;

    document.getElementById("home-go-quests").onclick = () => navigate("quests");
    document.getElementById("home-bonus-go").onclick = () => navigate("quests");
    document.getElementById("home-go-impact").onclick = () => navigate("impact");
    document.getElementById("home-go-dex").onclick = () => navigate("ecodex");
    document.getElementById("home-go-demo").onclick = () => navigate("demo-impact");
    document.getElementById("home-ask-coach").onclick = openCoachDrawer;
  }

  // ---------- DAILY QUESTS (Matches Reference Screen 2) ----------
  function questIconFor(m) {
    const t = m.target_appliance || m.title || "";
    if (t.includes("หลอด") || t.includes("แสง")) return "lightbulb";
    if (t.includes("แอร์") || t.includes("ปรับอากาศ")) return "air-vent";
    if (t.includes("พัดลม")) return "fan";
    if (t.includes("ตู้เย็น")) return "refrigerator";
    if (t.includes("ทีวี") || t.includes("โทรทัศน์")) return "tv";
    if (t.includes("หม้อหุงข้าว")) return "cooking-pot";
    if (m.mission_type === "DISCOVERY") return "scan-line";
    if (m.mission_type === "KNOWLEDGE") return "book-open-check";
    return "sun";
  }

  async function renderQuests(view) {
    const data = await window.EcoAPI.getMissionsToday();
    const goal = data.daily_goal;
    const missions = data.missions;
    const groups = [
      { key: "DISCOVERY", label: "สำรวจ", icon: "binoculars", hint: `โควตา ${goal.discovery_xp_earned}/${goal.discovery_xp_cap} XP` },
      { key: "KNOWLEDGE", label: "เรียนรู้", icon: "book-open", hint: "+10 XP/ข้อ" },
      { key: "ACTION", label: "ลงมือทำ", icon: "sprout", hint: "+20 XP/ข้อ" },
    ];
    const firstActionAvail = missions.find((m) => m.mission_type === "ACTION" && m.status === "AVAILABLE");

    view.innerHTML = `
      <div style="text-align:center;">
        <h2 class="ref-page-title">
          <i data-lucide="leaf" class="icon-sm" style="color:var(--lime);"></i>
          ภารกิจวันนี้
          <i data-lucide="leaf" class="icon-sm" style="color:var(--lime);transform:scaleX(-1);"></i>
        </h2>
        <div class="row-wrap" style="justify-content:center;gap:8px;margin-bottom:6px;">
          <span class="badge badge-green" style="font-size:0.86rem;padding:6px 14px;">เลือก ${goal.target_count} จาก ${missions.length}</span>
          <span class="badge badge-gold" style="font-size:0.86rem;padding:6px 14px;background:linear-gradient(135deg,#ffe27a,var(--gold));color:var(--green-dark);">
            <i data-lucide="gift" class="icon-xs"></i> +${goal.bonus_xp} XP
          </span>
        </div>
        <div class="tiny-note" style="font-weight:700;color:var(--text-muted);">
          ลงมือทำอย่างน้อย 1 ข้อ · สำเร็จแล้ว <strong>${goal.display_completed}/${goal.target_count}</strong> · รีเซ็ต 00:00 น.
        </div>
        ${goal.needs_action_for_bonus ? `<div class="disclaimer-banner mt-2" style="text-align:left;"><i data-lucide="zap" class="icon-sm" style="flex-shrink:0;"></i><span>ต้องทำ Action Quest อย่างน้อย 1 ข้อเพื่อปลดล็อกโบนัส +${goal.bonus_xp} XP!</span></div>` : ""}
      </div>

      <div style="display:flex;flex-direction:column;gap:12px;">
        ${groups
          .map((g) => {
            const list = missions.filter((m) => m.mission_type === g.key);
            if (!list.length) return "";
            return `
              <section class="quest-group-card group-${g.key}">
                <div class="row-between">
                  <span class="quest-group-header"><i data-lucide="${g.icon}" class="icon-xs"></i> ${g.label}</span>
                  <span class="tiny-note" style="font-weight:700;">${esc(g.hint)}</span>
                </div>
                ${list
                  .map((m) => {
                    const done = m.status === "COMPLETED";
                    const featured = firstActionAvail && firstActionAvail.daily_mission_id === m.daily_mission_id;
                    return `
                      <button type="button" class="quest-row-btn ${done ? "done" : ""} ${featured ? "featured" : ""}" data-open-mission="${m.daily_mission_id}">
                        <span class="quest-row-icon"><i data-lucide="${questIconFor(m)}" class="icon-md"></i></span>
                        <span class="quest-row-title">
                          ${esc(m.title)}
                          <span class="quest-row-sub">${done ? "บันทึกสำเร็จแล้ว" : m.impact ? `ประเมินลด ~${fmt(m.impact.est_kwh_saved, 3)} kWh` : shortSourceLabel(m.source_file)}</span>
                        </span>
                        ${
                          done
                            ? `<span class="check-orb"><i data-lucide="check" class="icon-sm"></i></span>`
                            : `<span style="display:inline-flex;align-items:center;gap:4px;flex-shrink:0;">
                                 <span class="badge badge-gold" style="background:linear-gradient(135deg,#ffe58f,var(--gold));color:var(--green-dark);">+${m.effective_xp_reward} XP</span>
                                 <i data-lucide="chevron-right" class="icon-sm" style="color:var(--text-light);"></i>
                               </span>`
                        }
                      </button>`;
                  })
                  .join("")}
              </section>`;
          })
          .join("")}
      </div>

      <button type="button" class="btn btn-soft btn-cta-xl btn-block" id="btn-open-swap-picker" ${goal.swaps_remaining <= 0 ? "disabled" : ""} style="background:var(--surface);border:1.5px solid var(--green-primary);color:var(--green-dark);">
        <i data-lucide="repeat-2" class="icon-md"></i> เปลี่ยนภารกิจ ${goal.swaps_remaining}/${data.rules.max_daily_swaps}
      </button>
    `;

    view.querySelectorAll("[data-open-mission]").forEach((btn) => {
      btn.onclick = () => {
        const id = Number(btn.dataset.openMission);
        const m = missions.find((x) => x.daily_mission_id === id);
        if (m) openMissionDetailModal(m, goal);
      };
    });

    document.getElementById("btn-open-swap-picker").onclick = () => {
      const swappable = missions.filter((m) => m.status === "AVAILABLE");
      if (!swappable.length) {
        toast("ไม่มีภารกิจที่สามารถเปลี่ยนได้แล้ว");
        return;
      }
      openModal(`
        <div class="card-title-row">
          <h3 class="card-title"><i data-lucide="repeat-2" class="icon-md" style="color:var(--green-primary);"></i> เลือกภารกิจที่ต้องการเปลี่ยน</h3>
          <button type="button" class="icon-circle-btn soft" id="sw-close"><i data-lucide="x"></i></button>
        </div>
        <p class="tiny-note mb-3">เปลี่ยนฟรีได้วันละ 2 ครั้ง (เหลือ <strong>${goal.swaps_remaining}</strong> ครั้ง) · ไม่สามารถเปลี่ยนภารกิจที่สำเร็จแล้ว</p>
        <div style="display:flex;flex-direction:column;gap:8px;">
          ${swappable
            .map(
              (m) => `
              <button type="button" class="quest-row-btn" data-do-swap="${m.daily_mission_id}" style="border:1.5px solid var(--border);">
                <span class="quest-row-title">${esc(m.title)}<span class="quest-row-sub">${missionTypeMeta(m.mission_type).label}</span></span>
                <span class="badge badge-gray">เปลี่ยน</span>
              </button>`
            )
            .join("")}
        </div>
      `);
      document.getElementById("sw-close").onclick = closeModal;
      document.querySelectorAll("[data-do-swap]").forEach((b) => {
        b.onclick = async () => {
          b.disabled = true;
          try {
            await window.EcoAPI.swapMission(Number(b.dataset.doSwap));
            closeModal();
            toast("เปลี่ยนภารกิจเรียบร้อยแล้ว!");
            await renderQuests(view);
            refreshIcons();
          } catch (err) {
            toast(err.message, "error");
            b.disabled = false;
          }
        };
      });
    };
  }

  function openMissionDetailModal(m, goal) {
    const meta = missionTypeMeta(m.mission_type);
    const done = m.status === "COMPLETED";
    const actionLabel =
      m.mission_type === "DISCOVERY"
        ? "เปิดกล้องสแกน"
        : m.mission_type === "KNOWLEDGE"
        ? "เริ่มทำควิซ"
        : "รายงานผลภารกิจ";

    openModal(`
      <div class="card-title-row">
        <span class="badge ${meta.cls}"><i data-lucide="${meta.icon}" class="icon-xs"></i> ${meta.label}</span>
        <button type="button" class="icon-circle-btn soft" id="md-close"><i data-lucide="x"></i></button>
      </div>
      <h3 style="margin:4px 0 6px;color:var(--green-dark);font-size:1.15rem;">${esc(m.title)}</h3>
      <p class="muted" style="margin:0 0 10px;">${esc(m.description)}</p>
      <div class="card card-compact mb-2" style="background:var(--surface-soft);">
        <div class="tiny-note"><strong>วิธีทำ:</strong> ${esc(m.how_to)}</div>
        <div class="tiny-note mt-2"><strong>วิธีตรวจสอบ:</strong> ${esc(m.verification_method === "scan" ? "AI Scanner" : m.verification_method === "quiz" ? "ควิซ 4 ตัวเลือก" : "Self Reported")}</div>
      </div>
      ${
        m.impact
          ? `<div class="quest-impact-box mb-2">
               <span><i data-lucide="zap" class="icon-xs"></i> ~${fmt(m.impact.est_kwh_saved, 3)} kWh</span>
               <span><i data-lucide="coins" class="icon-xs"></i> ~${fmt(m.impact.est_baht_saved, 2)} บาท</span>
               <span><i data-lucide="leaf" class="icon-xs"></i> ~${fmt(m.impact.est_co2_saved, 3)} kgCO2eq</span>
             </div>`
          : ""
      }
      <div class="tiny-note mb-3">แหล่งอ้างอิง: <a href="${esc(m.source_url)}" target="_blank" rel="noopener">${esc(m.source_title || m.source_file)}</a></div>
      ${
        done
          ? `<button type="button" class="btn btn-soft btn-block" disabled><i data-lucide="check-circle-2" class="icon-sm"></i> ทำภารกิจนี้สำเร็จแล้ว</button>`
          : `<div class="row-wrap">
               <button type="button" class="btn btn-primary" style="flex:1;" id="md-go">${actionLabel} (+${m.effective_xp_reward} XP)</button>
               <button type="button" class="btn btn-soft" id="md-swap" ${goal.swaps_remaining <= 0 ? "disabled" : ""} title="เปลี่ยนภารกิจฟรี">
                 <i data-lucide="repeat-2" class="icon-sm"></i>
               </button>
             </div>`
      }
    `);
    document.getElementById("md-close").onclick = closeModal;
    document.getElementById("md-go")?.addEventListener("click", () => {
      closeModal();
      if (m.mission_type === "DISCOVERY") navigate("scanner", { dailyMissionId: m.daily_mission_id });
      else if (m.mission_type === "KNOWLEDGE") openQuizModal(m);
      else openActionModal(m);
    });
    document.getElementById("md-swap")?.addEventListener("click", async () => {
      try {
        await window.EcoAPI.swapMission(m.daily_mission_id);
        closeModal();
        toast("เปลี่ยนภารกิจเรียบร้อยแล้ว!");
        await renderQuests(document.getElementById("main-view"));
        refreshIcons();
      } catch (err) {
        toast(err.message, "error");
      }
    });
  }

  function openActionModal(mission) {
    const defaultHrs = mission.impact ? mission.impact.est_hours_saved : "";
    openModal(`
      <div class="card-title-row">
        <h3 class="card-title"><i data-lucide="zap" class="icon-md" style="color:var(--green-primary);"></i> รายงานผลการลงมือทำ</h3>
        <button type="button" class="icon-circle-btn soft" id="m-close"><i data-lucide="x"></i></button>
      </div>
      <p style="font-weight:700;margin:0 0 6px;">${esc(mission.title)}</p>
      <p class="muted" style="margin:0 0 12px;">${esc(mission.how_to)}</p>
      <div class="segregated-note mb-3">
        <i data-lucide="info" class="icon-sm" style="flex-shrink:0;"></i>
        <span>บันทึกด้วยสถานะ <strong>Self Reported</strong> — ผลประหยัดจะจัดเก็บอยู่ในกลุ่ม <strong>Estimated Impact</strong> แยกจากบิลค่าไฟจริง</span>
      </div>
      ${
        mission.impact
          ? `<div class="field">
               <label for="act-hours">จำนวนชั่วโมงที่ลดลงจริง (ชั่วโมง)</label>
               <input id="act-hours" type="number" step="0.5" min="0.5" max="24" value="${esc(defaultHrs)}" />
               <span class="tiny-note">${esc(mission.impact.impact_note || "")}</span>
             </div>`
          : ""
      }
      <div class="field">
        <label for="act-note">บันทึกเพิ่มเติม (ไม่บังคับ)</label>
        <input id="act-note" type="text" maxlength="200" placeholder="เช่น ปิดไฟห้องนอนตั้งแต่ 10 โมง" />
      </div>
      <button type="button" class="btn btn-primary btn-block" id="act-submit">ยืนยันทำภารกิจสำเร็จ (+${mission.xp_reward} XP)</button>
    `);
    document.getElementById("m-close").onclick = closeModal;
    const submitBtn = document.getElementById("act-submit");
    const idemKey = window.EcoAPI.makeIdempotencyKey(`act_${mission.daily_mission_id}`);
    submitBtn.onclick = async () => {
      submitBtn.disabled = true;
      submitBtn.textContent = "กำลังบันทึก...";
      try {
        const hrsEl = document.getElementById("act-hours");
        const payload = {
          idempotency_key: idemKey,
          note: document.getElementById("act-note").value || null,
          hours_reduced: hrsEl ? Number(hrsEl.value) : null,
          evidence_level: "SELF_REPORTED",
        };
        const res = await window.EcoAPI.completeMission(mission.daily_mission_id, payload);
        if (res.total_xp != null) updateHeaderXP(res.total_xp);
        closeModal();
        showRewardPopup({
          title: "ภารกิจสำเร็จ!",
          subtitle: mission.title,
          xpAwarded: res.xp_awarded,
          bonusXp: res.bonus_xp_awarded,
          impact: res.impact_saved,
          achievements: res.new_achievements || [],
          extraNote: res.message,
        });
        await renderQuests(document.getElementById("main-view"));
        refreshIcons();
      } catch (err) {
        toast(err.message, "error");
        submitBtn.disabled = false;
        submitBtn.textContent = `ยืนยันทำภารกิจสำเร็จ (+${mission.xp_reward} XP)`;
      }
    };
  }

  function openQuizModal(mission) {
    const q = mission.quiz;
    if (!q) {
      toast("ไม่พบข้อมูลควิซ", "error");
      return;
    }
    let selected = null;
    openModal(`
      <div class="card-title-row">
        <span class="badge badge-knowledge">ควิซความรู้พลังงาน</span>
        <button type="button" class="icon-circle-btn soft" id="q-close"><i data-lucide="x"></i></button>
      </div>
      <h3 style="margin:4px 0 12px;color:var(--green-dark);font-size:1.05rem;">${esc(q.question_th)}</h3>
      <div id="q-options">
        ${q.options
          .map(
            (opt, idx) => `
              <button type="button" class="quiz-option" data-qidx="${idx}">
                <span class="badge badge-gray">${String.fromCharCode(65 + idx)}</span>
                <span>${esc(opt)}</span>
              </button>`
          )
          .join("")}
      </div>
      <div id="q-feedback" class="mt-2"></div>
      <button type="button" class="btn btn-primary btn-block mt-2" id="q-submit" disabled>ส่งคำตอบ (+${mission.xp_reward} XP)</button>
    `);
    document.getElementById("q-close").onclick = closeModal;
    const submitBtn = document.getElementById("q-submit");
    document.querySelectorAll("[data-qidx]").forEach((btn) => {
      btn.onclick = () => {
        selected = Number(btn.dataset.qidx);
        document.querySelectorAll("[data-qidx]").forEach((b) => b.classList.remove("selected"));
        btn.classList.add("selected");
        submitBtn.disabled = false;
      };
    });

    submitBtn.onclick = async () => {
      if (selected === null) return;
      submitBtn.disabled = true;
      try {
        const res = await window.EcoAPI.submitQuiz(mission.daily_mission_id, {
          selected_index: selected,
          idempotency_key: window.EcoAPI.makeIdempotencyKey(`quiz_${mission.daily_mission_id}`),
        });
        document.querySelectorAll("[data-qidx]").forEach((b) => {
          const i = Number(b.dataset.qidx);
          b.disabled = true;
          if (i === res.correct_index) b.classList.add("correct");
          else if (i === selected && !res.is_correct) b.classList.add("wrong");
        });
        const fb = document.getElementById("q-feedback");
        fb.innerHTML = `
          <div class="segregated-note" style="background:${res.is_correct ? "#e3f9eb" : "var(--danger-soft)"};border-color:${res.is_correct ? "#9be0b5" : "#f5c2c2"};color:${res.is_correct ? "var(--green-dark)" : "#7f1d1d"};">
            <div>
              <strong>${res.is_correct ? "ถูกต้อง!" : "ยังไม่ถูกนะ"}</strong><br/>
              ${esc(res.explanation_th)}<br/>
              <a href="${esc(res.source_url)}" target="_blank" rel="noopener" style="font-size:0.74rem;">แหล่งอ้างอิง: ${esc(res.source_title)}</a>
            </div>
          </div>`;

        if (res.is_correct) {
          if (res.total_xp != null) updateHeaderXP(res.total_xp);
          submitBtn.textContent = "ปิดและรับรางวัล";
          submitBtn.disabled = false;
          submitBtn.onclick = async () => {
            closeModal();
            showRewardPopup({
              title: "ตอบถูกสุดยอด!",
              subtitle: mission.title,
              xpAwarded: res.xp_awarded,
              bonusXp: res.bonus_xp_awarded,
              achievements: res.new_achievements || [],
            });
            await renderQuests(document.getElementById("main-view"));
            refreshIcons();
          };
        } else {
          submitBtn.textContent = "ลองใหม่อีกครั้ง";
          submitBtn.disabled = false;
          submitBtn.onclick = () => openQuizModal(mission);
        }
      } catch (err) {
        toast(err.message, "error");
        submitBtn.disabled = false;
      }
    };
  }

  // ---------- AI SCANNER (Matches Reference Screen 3) ----------
  async function renderScanner(view) {
    state.lastScanAnalysis = null;
    let dexCountText = "0/27";
    try {
      const dex = await window.EcoAPI.getEcoDex({});
      dexCountText = `${dex.progress.discovered_categories}/${dex.progress.total_categories}`;
    } catch {}

    view.innerHTML = `
      <div class="scan-ref-topbar">
        <button type="button" class="icon-circle-btn soft" id="sc-back-btn" aria-label="กลับ">
          <i data-lucide="chevron-left"></i>
        </button>
        <h2 style="margin:0;font-family:var(--font-en);font-weight:900;font-size:1.25rem;color:var(--green-dark);">EcoDex</h2>
        <span class="badge badge-green" style="font-size:0.86rem;padding:6px 12px;" id="sc-dex-counter">${esc(dexCountText)}</span>
      </div>

      <section class="card" style="padding:12px;">
        <div id="scanner-viewport" class="scanner-viewport">
          <video id="scanner-video" autoplay playsinline muted class="hidden"></video>
          <img id="scanner-preview" class="preview-img hidden" alt="ภาพที่ถ่าย" />
          <div id="scanner-frame" class="scan-bracket-frame hidden"></div>
          <div id="scanner-placeholder" class="scanner-placeholder">
            <i data-lucide="camera" class="icon-lg"></i>
            <p style="margin:0;font-weight:700;">สแกนฉลากประหยัดไฟเบอร์ 5</p>
            <p style="margin:0;font-size:0.78rem;opacity:0.85;">เปิดกล้องหลังหรืออัปโหลดภาพ (HTTPS/localhost)</p>
          </div>
        </div>
        <div class="scanner-controls mt-3">
          <button type="button" class="btn btn-primary btn-sm" id="btn-start-cam"><i data-lucide="camera" class="icon-xs"></i> เปิดกล้อง</button>
          <button type="button" class="shutter-btn hidden" id="btn-shutter" aria-label="ถ่ายภาพ"><i data-lucide="aperture" class="icon-lg"></i></button>
          <button type="button" class="btn btn-soft btn-sm hidden" id="btn-torch"><i data-lucide="flashlight" class="icon-xs"></i> ไฟฉาย</button>
          <button type="button" class="btn btn-soft btn-sm hidden" id="btn-retake"><i data-lucide="rotate-ccw" class="icon-xs"></i> ถ่ายใหม่</button>
          <label class="btn btn-sky btn-sm" style="cursor:pointer;">
            <i data-lucide="image-plus" class="icon-xs"></i> อัปโหลดรูป
            <input type="file" id="scanner-file-input" accept="image/*" class="hidden" />
          </label>
        </div>
        <p class="tiny-note mt-2" style="text-align:center;margin-bottom:0;">
          สถานะ <strong>DISCOVERED</strong> · ${state.activeScanMissionId ? "เชื่อมกับภารกิจสำรวจวันนี้" : "ไม่นับเป็นการลดคาร์บอนโดยอัตโนมัติ"}
        </p>
      </section>

      <div id="scanner-result-area">
        <button type="button" class="btn btn-primary btn-cta-xl btn-block" id="sc-view-dex-idle">
          <i data-lucide="book-open" class="icon-md"></i> ดูสมุดสะสม (${esc(dexCountText)})
        </button>
      </div>
    `;

    document.getElementById("sc-back-btn").onclick = () => navigate("home");
    document.getElementById("sc-view-dex-idle")?.addEventListener("click", () => navigate("ecodex"));

    const videoEl = document.getElementById("scanner-video");
    const previewEl = document.getElementById("scanner-preview");
    const frameEl = document.getElementById("scanner-frame");
    const placeholderEl = document.getElementById("scanner-placeholder");
    const btnStart = document.getElementById("btn-start-cam");
    const btnShutter = document.getElementById("btn-shutter");
    const btnTorch = document.getElementById("btn-torch");
    const btnRetake = document.getElementById("btn-retake");
    const fileInput = document.getElementById("scanner-file-input");

    btnStart.onclick = async () => {
      try {
        const info = await window.EcoScanner.startCamera(videoEl);
        placeholderEl.classList.add("hidden");
        previewEl.classList.add("hidden");
        videoEl.classList.remove("hidden");
        frameEl.classList.remove("hidden");
        btnShutter.classList.remove("hidden");
        btnStart.classList.add("hidden");
        btnRetake.classList.add("hidden");
        if (info.torchSupported) btnTorch.classList.remove("hidden");
      } catch (err) {
        toast(err.message, "error");
      }
    };

    btnTorch.onclick = async () => {
      const on = await window.EcoScanner.toggleTorch();
      btnTorch.classList.toggle("btn-gold", on);
      toast(on ? "เปิดไฟฉายแล้ว" : "ปิดไฟฉายแล้ว");
    };

    btnShutter.onclick = async () => {
      try {
        const file = await window.EcoScanner.captureFrameBlob(videoEl);
        window.EcoScanner.stopCamera();
        videoEl.classList.add("hidden");
        frameEl.classList.add("hidden");
        btnShutter.classList.add("hidden");
        btnTorch.classList.add("hidden");
        btnRetake.classList.remove("hidden");
        await handleScanFile(file);
      } catch (err) {
        toast(err.message, "error");
      }
    };

    btnRetake.onclick = () => {
      previewEl.classList.add("hidden");
      btnRetake.classList.add("hidden");
      btnStart.classList.remove("hidden");
      placeholderEl.classList.remove("hidden");
      document.getElementById("scanner-result-area").innerHTML = "";
      state.lastScanAnalysis = null;
    };

    fileInput.onchange = async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      window.EcoScanner.stopCamera();
      videoEl.classList.add("hidden");
      frameEl.classList.add("hidden");
      btnShutter.classList.add("hidden");
      btnTorch.classList.add("hidden");
      btnStart.classList.add("hidden");
      btnRetake.classList.remove("hidden");
      placeholderEl.classList.add("hidden");
      await handleScanFile(file);
      fileInput.value = "";
    };

    async function handleScanFile(file) {
      if (state.lastScanFileUrl) URL.revokeObjectURL(state.lastScanFileUrl);
      state.lastScanFileUrl = URL.createObjectURL(file);
      previewEl.src = state.lastScanFileUrl;
      previewEl.classList.remove("hidden");

      const area = document.getElementById("scanner-result-area");
      area.innerHTML = `
        <div class="card empty-state">
          <img src="/assets/mascot-bird.png" alt="กำลังวิเคราะห์" class="loader-mascot" style="width:76px;" />
          <p style="margin:0;font-weight:700;">AI Vision กำลังตรวจสอบภาพและค้นหาในฐานข้อมูล กฟผ....</p>
        </div>`;

      try {
        const res = await window.EcoAPI.analyzeScan(file);
        state.lastScanAnalysis = res;
        renderScanResult(res);
      } catch (err) {
        area.innerHTML = `<div class="card" style="background:var(--danger-soft);color:var(--danger);font-weight:700;">${esc(err.message)}</div>`;
      }
      refreshIcons();
    }

    function renderScanResult(res) {
      const area = document.getElementById("scanner-result-area");
      const v = res.vision_result;
      const ac = res.anti_cheat;
      const ver = res.verification;

      const catChoices = [
        "หลอด LED",
        "เครื่องปรับอากาศ",
        "พัดลม",
        "ตู้เย็น",
        "โทรทัศน์",
        "หม้อหุงข้าว",
        "เครื่องซักผ้า",
        "เครื่องทำน้ำอุ่น",
        "ไมโครเวฟ",
        "เตารีด",
        "กาต้มน้ำไฟฟ้า",
        "เครื่องฟอกอากาศ",
        "เครื่องปั๊มน้ำ",
      ];

      area.innerHTML = `
        <section class="card discovery-sheet-overlap">
          <div style="display:flex;align-items:center;gap:10px;margin-bottom:10px;">
            <img src="/assets/mascot-bird.png" alt="น้องคูเอส" style="width:62px;flex-shrink:0;" />
            <div style="flex:1;min-width:0;">
              <h3 style="margin:0;color:var(--green-dark);font-size:1.12rem;">${ver.status === "exact_model" ? "พบรุ่นในฐานข้อมูล กฟผ.!" : "ตรวจสอบข้อมูลก่อนบันทึก"}</h3>
              <div class="row-wrap mt-2" style="gap:6px;">
                <span class="badge ${ver.status === "exact_model" ? "badge-green" : "badge-warn"}">
                  ${ver.status === "exact_model" ? "ตรวจสอบรุ่นสำเร็จ" : "ต้องยืนยันข้อมูล"}
                </span>
                ${ac.is_duplicate_image ? `<span class="badge badge-danger">ภาพซ้ำ</span>` : `<span class="badge badge-gold">สูงสุด +10 XP</span>`}
              </div>
            </div>
          </div>

          ${res.error_message ? `<div class="disclaimer-banner mb-2"><i data-lucide="alert-triangle" class="icon-sm" style="flex-shrink:0;"></i><span>${esc(res.error_message)}</span></div>` : ""}

          ${ac.is_duplicate_image ? `<div class="segregated-note mb-2" style="background:var(--danger-soft);border-color:#f5c2c2;color:#8f1d1d;"><i data-lucide="shield-alert" class="icon-sm" style="flex-shrink:0;"></i><span>${esc(ac.note)}</span></div>` : ""}

          <div class="segregated-note mb-3">
            <i data-lucide="database" class="icon-sm" style="flex-shrink:0;"></i>
            <span>${esc(ver.message)} (Provider: ${esc(res.provider || "-")}, Confidence: ${Math.round((v.confidence || 0) * 100)}%)</span>
          </div>

          ${v.visible_evidence && v.visible_evidence.length ? `<div class="evidence-list mb-3">${v.visible_evidence.map((e) => `<span class="badge badge-gray">${esc(e)}</span>`).join("")}</div>` : ""}

          <div class="field">
            <label for="sc-type">ประเภทอุปกรณ์ (ยืนยันหรือเลือกให้ตรง)</label>
            <select id="sc-type">
              ${catChoices.map((c) => `<option value="${esc(c)}" ${v.appliance_type && v.appliance_type.includes(c) ? "selected" : ""}>${esc(c)}</option>`).join("")}
            </select>
          </div>
          <div class="metric-grid-2">
            <div class="field">
              <label for="sc-brand">ยี่ห้อ (ไม่เดา หากไม่ชัดเว้นว่าง)</label>
              <input id="sc-brand" type="text" value="${esc(v.brand || "")}" placeholder="เช่น MITSUBISHI ELECTRIC" />
            </div>
            <div class="field">
              <label for="sc-model">รุ่น (หากมีบนฉลาก)</label>
              <input id="sc-model" type="text" value="${esc(v.model || "")}" placeholder="เว้นว่างได้" />
            </div>
          </div>
          <div class="metric-grid-3">
            <div class="field">
              <label for="sc-watt">กำลังไฟ (W)</label>
              <input id="sc-watt" type="number" step="0.1" min="0" value="${v.watt ?? ""}" placeholder="ไม่บังคับ" />
            </div>
            <div class="field">
              <label for="sc-l5">ฉลากเบอร์ 5</label>
              <select id="sc-l5">
                <option value="" ${v.has_label5 === null ? "selected" : ""}>ไม่ระบุ</option>
                <option value="true" ${v.has_label5 === true ? "selected" : ""}>มี</option>
                <option value="false" ${v.has_label5 === false ? "selected" : ""}>ไม่มี</option>
              </select>
            </div>
            <div class="field">
              <label for="sc-stars">จำนวนดาว</label>
              <select id="sc-stars">
                <option value="">ไม่ระบุ</option>
                ${[0, 1, 2, 3, 4, 5].map((s) => `<option value="${s}" ${v.label5_stars === s ? "selected" : ""}>${s} ดาว</option>`).join("")}
              </select>
            </div>
          </div>

          <button type="button" class="btn btn-primary btn-block" id="btn-confirm-scan">
            <i data-lucide="bookmark-plus" class="icon-sm"></i> ยืนยันและบันทึกลง EcoDex
          </button>
          <p class="tiny-note mt-2" style="margin-bottom:0;">${esc(res.carbon_note)}</p>
        </section>`;

      document.getElementById("btn-confirm-scan").onclick = async () => {
        const btn = document.getElementById("btn-confirm-scan");
        btn.disabled = true;
        btn.textContent = "กำลังบันทึก...";
        try {
          const l5Val = document.getElementById("sc-l5").value;
          const starsVal = document.getElementById("sc-stars").value;
          const wattVal = document.getElementById("sc-watt").value;
          const payload = {
            idempotency_key: window.EcoAPI.makeIdempotencyKey("scan"),
            appliance_type: document.getElementById("sc-type").value,
            brand: document.getElementById("sc-brand").value.trim(),
            model: document.getElementById("sc-model").value.trim(),
            watt: wattVal !== "" ? Number(wattVal) : null,
            has_label5: l5Val === "" ? null : l5Val === "true",
            label5_stars: starsVal !== "" ? Number(starsVal) : null,
            image_sha256: ac.image_sha256,
            image_phash: ac.image_phash,
            is_duplicate_image: ac.is_duplicate_image,
            daily_mission_id: state.activeScanMissionId,
          };
          const out = await window.EcoAPI.confirmScan(payload);
          updateHeaderXP(out.total_xp);
          const totalGain = (out.xp_awarded || 0) + (out.mission_result?.xp_awarded || 0);
          showRewardPopup({
            title: out.is_new_discovery ? "ค้นพบรายการใหม่!" : "ดูข้อมูลสำเร็จ",
            subtitle: out.verification_message,
            xpAwarded: totalGain,
            bonusXp: out.mission_result?.bonus_xp_awarded || 0,
            product: out.product,
            achievements: [...(out.new_achievements || []), ...(out.mission_result?.new_achievements || [])],
            extraNote: out.duplicate_image_blocked_xp
              ? "ภาพนี้ถูกตรวจพบว่าซ้ำ จึงบันทึกเพื่อเรียนรู้โดยไม่เพิ่ม XP"
              : out.carbon_note,
          });
          state.activeScanMissionId = null;
          btn.disabled = false;
          btn.innerHTML = `<i data-lucide="check" class="icon-sm"></i> บันทึกแล้ว`;
        } catch (err) {
          toast(err.message, "error");
          btn.disabled = false;
          btn.innerHTML = `<i data-lucide="bookmark-plus" class="icon-sm"></i> ยืนยันและบันทึกลง EcoDex`;
        }
      };
    }
  }

  // ---------- ECODEX ----------
  async function renderEcoDex(view) {
    const data = await window.EcoAPI.getEcoDex({
      search: state.ecodexSearch,
      category: state.ecodexCategory,
      filter_status: state.ecodexFilter,
    });
    const prog = data.progress;
    const pct = prog.total_categories ? Math.round((prog.discovered_categories / prog.total_categories) * 100) : 0;

    view.innerHTML = `
      <section class="card">
        <div class="card-title-row">
          <h2 class="card-title"><i data-lucide="book-open" class="icon-md" style="color:var(--green-primary);"></i> สมุดสะสม EcoDex</h2>
          <span class="badge badge-discovery">${prog.discovered_categories}/${prog.total_categories} หมวด</span>
        </div>
        <div class="progress-track lg mb-2">
          <div class="progress-fill" style="width:${pct}%;"></div>
        </div>
        <p class="tiny-note" style="margin:0;">รองรับผลิตภัณฑ์เบอร์ 5 ทั้งหมด 27 หมวด (เริ่มต้นข้อมูลละเอียดจาก 5 หมวดหลัก + รุ่นทางเลือกจริงจาก CSV 2 ของ กฟผ.)</p>

        <div class="row-wrap mt-3">
          <div class="search-box">
            <i data-lucide="search"></i>
            <input id="dex-search" type="search" placeholder="ค้นหาประเภท ยี่ห้อ หรือรุ่น..." value="${esc(state.ecodexSearch)}" />
          </div>
          <select id="dex-cat" style="min-height:42px;border-radius:14px;border:1.5px solid var(--border);padding:6px 10px;background:var(--surface);">
            <option value="all">ทุกประเภท</option>
            ${data.categories.map((c) => `<option value="${esc(c)}" ${state.ecodexCategory === c ? "selected" : ""}>${esc(c)}</option>`).join("")}
          </select>
        </div>

        <div class="filter-tabs mt-2">
          <button type="button" class="chip-btn ${state.ecodexFilter === "all" ? "active" : ""}" data-df="all">ทั้งหมด</button>
          <button type="button" class="chip-btn ${state.ecodexFilter === "discovered" ? "active" : ""}" data-df="discovered">ค้นพบแล้ว</button>
          <button type="button" class="chip-btn ${state.ecodexFilter === "undiscovered" ? "active" : ""}" data-df="undiscovered">ยังไม่พบ</button>
          <button type="button" class="chip-btn ${state.ecodexFilter === "verified_model" ? "active" : ""}" data-df="verified_model">รุ่นที่ยืนยันใน CSV</button>
        </div>
      </section>

      ${
        data.items.length === 0
          ? `<div class="card empty-state"><i data-lucide="search-x" class="icon-lg"></i><p style="margin:0;">ไม่พบรายการที่ตรงกับตัวกรอง</p></div>`
          : `<div class="ecodex-grid">
               ${data.items
                 .map((item) => {
                   const stars =
                     item.discovered && item.label5_stars != null && item.label5_stars > 0
                       ? `<div class="dex-star-row">${Array.from({ length: item.label5_stars }).map(() => `<i data-lucide="star" class="icon-xs" style="fill:#FFC83D;color:#FFC83D;"></i>`).join("")}</div>`
                       : "";
                   const statusBadge =
                     item.data_status === "verified_model"
                       ? `<span class="badge badge-gold">รุ่น CSV 2</span>`
                       : item.data_status === "coming_soon"
                       ? `<span class="badge badge-gray">รอข้อมูล</span>`
                       : "";
                   return `
                     <button type="button" class="dex-card ${item.discovered ? "" : "locked"}" data-dex-id="${item.id}">
                       <div class="dex-icon-circle">
                         <i data-lucide="${esc(item.icon_name || "zap")}" class="icon-md"></i>
                       </div>
                       <div class="dex-name">${esc(item.model ? `${item.brand} ${item.model}` : item.category_th)}</div>
                       <div class="dex-sub">${item.discovered ? `พบเมื่อ ${esc((item.discovered_at || "").slice(0, 10))}` : item.model ? esc(item.category_th) : "ยังไม่ค้นพบ"}</div>
                       ${stars}
                       ${statusBadge}
                     </button>`;
                 })
                 .join("")}
             </div>`
      }
    `;

    document.getElementById("dex-search").oninput = (e) => {
      state.ecodexSearch = e.target.value;
      const pos = e.target.selectionStart;
      clearTimeout(window._dexTimer);
      window._dexTimer = setTimeout(async () => {
        await renderEcoDex(view);
        refreshIcons();
        const inp = document.getElementById("dex-search");
        if (inp) {
          inp.focus();
          try { inp.setSelectionRange(pos, pos); } catch {}
        }
      }, 280);
    };
    document.getElementById("dex-cat").onchange = (e) => {
      state.ecodexCategory = e.target.value;
      renderEcoDex(view).then(refreshIcons);
    };
    view.querySelectorAll("[data-df]").forEach((btn) => {
      btn.onclick = () => {
        state.ecodexFilter = btn.dataset.df;
        renderEcoDex(view).then(refreshIcons);
      };
    });
    view.querySelectorAll("[data-dex-id]").forEach((btn) => {
      btn.onclick = () => {
        const item = data.items.find((x) => x.id === Number(btn.dataset.dexId));
        if (!item) return;
        openModal(`
          <div class="card-title-row">
            <span class="badge ${item.discovered ? "badge-green" : "badge-gray"}">${item.discovered ? "ค้นพบแล้ว" : "ยังไม่ค้นพบ"}</span>
            <button type="button" class="icon-circle-btn soft" id="dx-close"><i data-lucide="x"></i></button>
          </div>
          <div style="text-align:center;margin-bottom:12px;">
            <div class="dex-icon-circle" style="width:76px;height:76px;margin:0 auto 10px;${item.discovered ? "" : "filter:grayscale(1);background:#d5dfd7;color:#7c8f81;"}">
              <i data-lucide="${esc(item.icon_name || "zap")}" class="icon-lg"></i>
            </div>
            <h3 style="margin:0;color:var(--green-dark);">${esc(item.category_th)}</h3>
            ${item.brand || item.model ? `<div class="muted">${esc(item.brand || "")} ${esc(item.model || "")}</div>` : `<div class="muted">${esc(item.category_en || "")}</div>`}
          </div>
          <p style="font-size:0.88rem;margin:0 0 10px;">${esc(item.description_th)}</p>
          <div class="quest-impact-box mb-2">
            ${item.watt_reference ? `<span>กำลังไฟอ้างอิง: <strong>${fmt(item.watt_reference)} W</strong></span>` : ""}
            ${item.kwh_per_year_ref ? `<span>พลังงาน: <strong>${fmt(item.kwh_per_year_ref, 1)} kWh/ปี</strong></span>` : ""}
            ${item.baht_per_year_ref ? `<span>ค่าไฟอ้างอิง: <strong>${fmt(item.baht_per_year_ref, 0)} บาท/ปี</strong></span>` : ""}
          </div>
          <div class="tiny-note mb-3">
            แหล่งอ้างอิง: <a href="${esc(item.source_url)}" target="_blank" rel="noopener">${esc(item.source_note || "กฟผ.")}</a>
            ${item.verification_status ? `<br/>สถานะการตรวจสอบ: ${esc(item.verification_status)}` : ""}
          </div>
          <div class="row-wrap">
            ${!item.discovered ? `<button type="button" class="btn btn-primary" style="flex:1;" id="dx-scan"><i data-lucide="scan-line" class="icon-sm"></i> ไปสแกนค้นหา</button>` : ""}
            <button type="button" class="btn btn-soft" style="flex:1;" id="dx-ok">ปิด</button>
          </div>
        `);
        document.getElementById("dx-close").onclick = closeModal;
        document.getElementById("dx-ok").onclick = closeModal;
        document.getElementById("dx-scan")?.addEventListener("click", () => {
          closeModal();
          navigate("scanner");
        });
      };
    });
  }

  // ---------- IMPACT DASHBOARD + CALCULATOR + MONTHLY CHALLENGE (Matches Reference Screen 4) ----------
  async function renderImpact(view) {
    const dash = await window.EcoAPI.getImpactDashboard();
    const g = dash.segregated_impacts;
    const recs = dash.energy_records;
    const consts = dash.constants;

    // Build Hero comparison from REAL user bills when >=2 records exist; otherwise show clearly-tagged formula preview!
    let heroData = null;
    let isSamplePreview = false;
    if (recs.length >= 2) {
      const prev = recs[recs.length - 2];
      const curr = recs[recs.length - 1];
      heroData = {
        badgeText: `รอบบิล ${curr.period_label} (${curr.days_in_period} วัน)`,
        prevLabel: prev.period_label,
        prevKwh: prev.kwh_used,
        currLabel: curr.period_label,
        currKwh: curr.kwh_used,
        reductionPct: curr.reduction_percent ?? 0,
        savedKwh: curr.saved_kwh_vs_prev ?? 0,
        savedBaht: curr.saved_baht_vs_prev ?? 0,
        savedCo2: curr.saved_co2_vs_prev ?? 0,
        evidence: curr.evidence_level,
      };
    } else {
      isSamplePreview = true;
      heroData = {
        badgeText: "ตัวอย่างสูตร 30 วัน (ไม่ใช่บิลจริง)",
        prevLabel: "เดือนก่อน",
        prevKwh: 300,
        currLabel: "เดือนนี้",
        currKwh: 250,
        reductionPct: 16.67,
        savedKwh: 50,
        savedBaht: 50 * consts.reference_price,
        savedCo2: 50 * consts.emission_factor,
        evidence: "DEMO_FORMULA",
      };
    }
    const maxKwh = Math.max(1, heroData.prevKwh, heroData.currKwh);
    const prevWidth = Math.max(6, Math.round((heroData.prevKwh / maxKwh) * 100));
    const currWidth = Math.max(6, Math.round((heroData.currKwh / maxKwh) * 100));
    const increased = heroData.savedKwh < 0;

    view.innerHTML = `
      <div style="text-align:center;">
        <h2 class="ref-page-title">
          <i data-lucide="sparkles" class="icon-sm" style="color:var(--gold);"></i>
          ผลประหยัดของฉัน
          <i data-lucide="sparkles" class="icon-sm" style="color:var(--gold);"></i>
        </h2>
        <span class="badge ${isSamplePreview ? "badge-warn" : "badge-green"}" style="font-size:0.8rem;padding:5px 13px;">
          <i data-lucide="${isSamplePreview ? "calculator" : "file-check-2"}" class="icon-xs"></i>
          ${esc(heroData.badgeText)}
        </span>
      </div>

      <!-- Lush Green Savings Hero Card (Matching Reference Screen 4) -->
      <section class="savings-hero-card ${increased ? "increased" : ""}">
        <div>
          <div class="savings-hero-label">${increased ? "ใช้ไฟเพิ่มขึ้น" : "ลดลง"}</div>
          <div class="savings-hero-pct">${fmt(Math.abs(heroData.reductionPct), 1)}%</div>
          <span class="savings-hero-pill">${increased ? "เพิ่ม" : "ประหยัดไฟ"} ${fmt(Math.abs(heroData.savedKwh), 1)} หน่วย</span>
          ${isSamplePreview ? `<div style="font-size:0.7rem;opacity:0.9;margin-top:8px;">* ตัวอย่างการคำนวณจริงจาก CSV 3 — อัปโหลดบิลเพื่อดูผลจริงของคุณ</div>` : ""}
        </div>
        <img src="/assets/mascot-leaf-hug.png" alt="น้องคูเอสถือใบไม้" class="savings-hero-bird" onerror="this.src='/assets/mascot-bird.png'" />
      </section>

      <!-- Horizontal Bill Comparison Bars -->
      <section class="card bill-compare-card">
        <div class="bill-bar-row">
          <span>${esc(heroData.prevLabel)}</span>
          <div class="bill-bar-track"><div class="bill-bar-fill-prev" style="width:${prevWidth}%;"></div></div>
          <span style="text-align:right;font-family:var(--font-en);">${fmt(heroData.prevKwh, 0)} kWh</span>
        </div>
        <div class="bill-bar-row">
          <span>${esc(heroData.currLabel)}</span>
          <div class="bill-bar-track"><div class="bill-bar-fill-curr" style="width:${currWidth}%;"></div></div>
          <span style="text-align:right;font-family:var(--font-en);color:var(--green-primary);">${fmt(heroData.currKwh, 0)} kWh</span>
        </div>
      </section>

      <!-- 2 Side-by-Side Big Metric Cards -->
      <div class="metric-grid-2">
        <div class="impact-pair-card">
          <div class="impact-pair-icon" style="background:var(--gold-soft);color:var(--gold-dark);">
            <i data-lucide="coins" class="icon-md"></i>
          </div>
          <div style="min-width:0;">
            <div class="tiny-note" style="font-weight:700;">ค่าไฟที่ลดได้</div>
            <div style="font-family:var(--font-en);font-weight:900;font-size:1.05rem;color:var(--green-dark);white-space:nowrap;">≈ ${fmt(heroData.savedBaht, 0)} <span style="font-size:0.78rem;font-family:var(--font-th);">บาท</span></div>
          </div>
        </div>
        <div class="impact-pair-card">
          <div class="impact-pair-icon" style="background:#dcfce7;color:var(--green-primary);">
            <i data-lucide="leaf" class="icon-md"></i>
          </div>
          <div style="min-width:0;">
            <div class="tiny-note" style="font-weight:700;">ลด CO2e</div>
            <div style="font-family:var(--font-en);font-weight:900;font-size:1.05rem;color:var(--green-dark);white-space:nowrap;">≈ ${fmt(heroData.savedCo2, 2)} <span style="font-size:0.78rem;font-family:var(--font-th);">กก.</span></div>
          </div>
        </div>
      </div>

      <!-- Primary Upload Bill CTA -->
      <button type="button" class="btn btn-primary btn-cta-xl btn-block" id="btn-open-bill-modal">
        <i data-lucide="file-up" class="icon-md"></i> อัปโหลดบิล / บันทึกมิเตอร์
      </button>

      <div class="row-between mt-2">
        <strong style="color:var(--green-dark);font-size:0.95rem;">ข้อมูลผลกระทบที่แยก 3 กลุ่ม</strong>
        <button type="button" class="btn btn-gold btn-sm" id="imp-go-demo">Demo 30 ครัวเรือน</button>
      </div>

      <div class="segregated-note">
        <i data-lucide="shield-check" class="icon-sm" style="flex-shrink:0;"></i>
        <span>${esc(dash.do_not_combine_note)} (อ้างอิง ${consts.emission_factor} ${consts.emission_unit}, ${consts.reference_price} ${consts.price_unit} จาก ${esc(consts.source_file)})</span>
      </div>

      <!-- 3 Strictly Segregated Groups -->
      <div class="quest-list" style="grid-template-columns:1fr;">
        <section class="card card-compact" style="border-left:5px solid var(--sky);">
          <div class="card-title-row">
            <strong>1. Potential Impact (ศักยภาพ)</strong>
            <span class="badge badge-discovery">ไม่ใช่ผลที่เกิดขึ้นจริง</span>
          </div>
          <div class="metric-grid-3">
            <div class="metric-tile"><div class="metric-val">${fmt(g.POTENTIAL.kwh_saved, 1)}</div><div class="metric-lbl">kWh/ปี (ตัวอย่าง)</div></div>
            <div class="metric-tile"><div class="metric-val">${fmt(g.POTENTIAL.baht_saved, 0)}</div><div class="metric-lbl">บาท/ปี</div></div>
            <div class="metric-tile"><div class="metric-val">${fmt(g.POTENTIAL.co2_kg_saved, 1)}</div><div class="metric-lbl">kgCO2eq/ปี</div></div>
          </div>
          <p class="tiny-note mt-2" style="margin-bottom:0;">${esc(g.POTENTIAL.label || "ศักยภาพจากการปรับอุปกรณ์ตามข้อมูล กฟผ. CSV 2")}</p>
        </section>

        <div class="home-grid">
          <section class="card card-compact" style="border-left:5px solid var(--lime);">
            <div class="card-title-row">
              <strong>2. Estimated Impact (รายงานเอง)</strong>
              <span class="badge badge-warn">Self Reported</span>
            </div>
            <div class="metric-grid-3">
              <div class="metric-tile"><div class="metric-val">${fmt(g.ESTIMATED.kwh_saved, 2)}</div><div class="metric-lbl">kWh</div></div>
              <div class="metric-tile"><div class="metric-val">${fmt(g.ESTIMATED.baht_saved, 2)}</div><div class="metric-lbl">บาท</div></div>
              <div class="metric-tile"><div class="metric-val">${fmt(g.ESTIMATED.co2_kg_saved, 2)}</div><div class="metric-lbl">kgCO2eq</div></div>
            </div>
            <p class="tiny-note mt-2" style="margin-bottom:0;">รวมจาก Action Quest ที่มีค่ากำลังไฟและชั่วโมงชัดเจน (${g.ESTIMATED.count} รายการ)</p>
          </section>

          <section class="card card-compact" style="border-left:5px solid var(--green-primary);">
            <div class="card-title-row">
              <strong>3. Meter / Bill Impact</strong>
              <span class="badge badge-green">จากมิเตอร์/บิล</span>
            </div>
            <div class="metric-grid-3">
              <div class="metric-tile"><div class="metric-val">${fmt(g.METER_BILL.kwh_saved, 1)}</div><div class="metric-lbl">kWh</div></div>
              <div class="metric-tile"><div class="metric-val">${fmt(g.METER_BILL.baht_saved, 0)}</div><div class="metric-lbl">บาท</div></div>
              <div class="metric-tile"><div class="metric-val">${fmt(g.METER_BILL.co2_kg_saved, 1)}</div><div class="metric-lbl">kgCO2eq</div></div>
            </div>
            <p class="tiny-note mt-2" style="margin-bottom:0;">เทียบค่าเฉลี่ยต่อวันระหว่างรอบบิล (${recs.length} รอบบิล)</p>
          </section>
        </div>
      </div>

      <!-- Charts -->
      <div class="home-grid">
        <section class="card">
          <div class="card-title-row">
            <h3 class="card-title"><i data-lucide="trending-down" class="icon-sm"></i> กราฟการใช้ไฟรายเดือน</h3>
          </div>
          ${
            recs.length === 0
              ? `<div class="empty-state">
                   <i data-lucide="file-text" class="icon-lg" style="color:var(--text-light);"></i>
                   <p style="margin:0;">ยังไม่มีข้อมูลรอบบิลจริง — ไม่แสดงกราฟปลอม</p>
                   <span class="tiny-note">กด "อัปโหลดบิล / บันทึกมิเตอร์" เพื่อเริ่มติดตาม Monthly Challenge</span>
                 </div>`
              : `<div class="chart-wrap"><canvas id="chart-monthly-bill"></canvas></div>`
          }
        </section>

        <section class="card">
          <div class="card-title-row">
            <h3 class="card-title"><i data-lucide="check-square" class="icon-sm"></i> ประวัติภารกิจ (${dash.total_missions_completed})</h3>
          </div>
          ${
            dash.mission_history.length === 0
              ? `<div class="empty-state">
                   <i data-lucide="compass" class="icon-lg" style="color:var(--text-light);"></i>
                   <p style="margin:0;">ยังไม่มีภารกิจที่สำเร็จ</p>
                   <button type="button" class="btn btn-soft btn-sm" id="imp-go-quests">ไปหน้าภารกิจ</button>
                 </div>`
              : `<div class="chart-wrap"><canvas id="chart-mission-hist"></canvas></div>`
          }
        </section>
      </div>

      <!-- Deterministic Eco Impact Calculator -->
      <section class="card">
        <div class="card-title-row">
          <h3 class="card-title"><i data-lucide="calculator" class="icon-md" style="color:var(--green-primary);"></i> Eco Impact Calculator</h3>
          <span class="badge badge-green">Python Deterministic</span>
        </div>
        <div class="filter-tabs mb-3">
          <button type="button" class="chip-btn ${state.calcMode === "reduction" ? "active" : ""}" data-cm="reduction">ลดชั่วโมงใช้งาน</button>
          <button type="button" class="chip-btn ${state.calcMode === "usage" ? "active" : ""}" data-cm="usage">คำนวณการกินไฟ</button>
          <button type="button" class="chip-btn ${state.calcMode === "bill" ? "active" : ""}" data-cm="bill">เทียบบิล 2 เดือน</button>
          <button type="button" class="chip-btn ${state.calcMode === "recycling" ? "active" : ""}" data-cm="recycling">รีไซเคิล</button>
        </div>
        <div id="calc-form-area"></div>
        <div id="calc-result-area" class="mt-2"></div>
      </section>

      <!-- Monthly Energy Challenge Records Table -->
      ${
        recs.length > 0
          ? `<section class="card">
               <h3 class="card-title mb-2"><i data-lucide="calendar-check" class="icon-sm"></i> ประวัติรอบบิล (Monthly Energy Challenge)</h3>
               <div class="table-scroll">
                 <table class="data-table">
                   <thead><tr><th>รอบบิล</th><th>หน่วยไฟ (kWh)</th><th>วัน</th><th>เฉลี่ย/วัน</th><th>เทียบก่อนหน้า</th><th>สถานะ</th><th>XP</th></tr></thead>
                   <tbody>
                     ${recs
                       .map(
                         (r) => `<tr>
                           <td><strong>${esc(r.period_label)}</strong></td>
                           <td>${fmt(r.kwh_used, 1)}</td>
                           <td>${r.days_in_period}</td>
                           <td>${fmt(r.daily_kwh, 2)}</td>
                           <td>${r.reduction_percent === null ? "-" : `${r.reduction_percent >= 0 ? "ลด " : "เพิ่ม "}${fmt(Math.abs(r.reduction_percent), 2)}%`}</td>
                           <td>${evidenceBadge(r.evidence_level)}</td>
                           <td>${r.reward_xp_awarded > 0 ? `+${r.reward_xp_awarded}` : "0"}</td>
                         </tr>`
                       )
                       .join("")}
                   </tbody>
                 </table>
               </div>
             </section>`
          : ""
      }
    `;

    document.getElementById("imp-go-demo").onclick = () => navigate("demo-impact");
    document.getElementById("imp-go-quests")?.addEventListener("click", () => navigate("quests"));
    document.getElementById("btn-open-bill-modal").onclick = openBillModal;

    if (recs.length > 0) window.EcoCharts.renderMonthlyBillChart("chart-monthly-bill", recs);
    if (dash.mission_history.length > 0) window.EcoCharts.renderMissionHistoryChart("chart-mission-hist", dash.mission_history);

    view.querySelectorAll("[data-cm]").forEach((btn) => {
      btn.onclick = () => {
        state.calcMode = btn.dataset.cm;
        state.calcResult = null;
        view.querySelectorAll("[data-cm]").forEach((b) => b.classList.toggle("active", b.dataset.cm === state.calcMode));
        renderCalcForm();
      };
    });
    renderCalcForm();
  }

  function renderCalcForm() {
    const area = document.getElementById("calc-form-area");
    const resArea = document.getElementById("calc-result-area");
    if (!area) return;
    resArea.innerHTML = "";
    const mode = state.calcMode;

    if (mode === "reduction") {
      area.innerHTML = `
        <div class="metric-grid-2">
          <div class="field"><label>กำลังไฟ (W)</label><input id="c-watt" type="number" min="0" value="1000" /></div>
          <div class="field"><label>ชั่วโมงที่ลดลง/วัน</label><input id="c-hrs" type="number" step="0.5" min="0" value="1" /></div>
          <div class="field"><label>จำนวนเครื่อง</label><input id="c-qty" type="number" min="1" value="1" /></div>
          <div class="field"><label>จำนวนวัน</label><input id="c-days" type="number" min="1" value="1" /></div>
        </div>
        <button type="button" class="btn btn-primary btn-block" id="btn-calc-run">คำนวณผลประหยัด</button>`;
    } else if (mode === "usage") {
      area.innerHTML = `
        <div class="metric-grid-2">
          <div class="field"><label>กำลังไฟ (W)</label><input id="c-watt" type="number" min="0" value="875" /></div>
          <div class="field"><label>เปิดใช้งาน (ชม./วัน)</label><input id="c-hrs" type="number" step="0.5" min="0" value="6" /></div>
          <div class="field"><label>จำนวนเครื่อง</label><input id="c-qty" type="number" min="1" value="1" /></div>
          <div class="field"><label>จำนวนวัน</label><input id="c-days" type="number" min="1" value="30" /></div>
        </div>
        <button type="button" class="btn btn-primary btn-block" id="btn-calc-run">คำนวณการใช้ไฟ</button>`;
    } else if (mode === "bill") {
      area.innerHTML = `
        <div class="metric-grid-2">
          <div class="field"><label>บิลก่อนหน้า (kWh)</label><input id="c-pkwh" type="number" min="0" value="300" /></div>
          <div class="field"><label>จำนวนวันบิลก่อนหน้า</label><input id="c-pdays" type="number" min="1" value="30" /></div>
          <div class="field"><label>บิลปัจจุบัน (kWh)</label><input id="c-ckwh" type="number" min="0" value="250" /></div>
          <div class="field"><label>จำนวนวันบิลปัจจุบัน</label><input id="c-cdays" type="number" min="1" value="30" /></div>
        </div>
        <button type="button" class="btn btn-primary btn-block" id="btn-calc-run">เปรียบเทียบรอบบิล</button>`;
    } else {
      const opts = state.recyclingOptions.length ? state.recyclingOptions.map((r) => r.item_th) : ["รีไซเคิลกระดาษ", "รีไซเคิลพลาสติก", "รีไซเคิลอะลูมิเนียม"];
      area.innerHTML = `
        <div class="metric-grid-2">
          <div class="field"><label>ประเภทวัสดุรีไซเคิล</label><select id="c-ritem">${opts.map((o) => `<option value="${esc(o)}">${esc(o)}</option>`).join("")}</select></div>
          <div class="field"><label>น้ำหนัก (กก.)</label><input id="c-rkg" type="number" step="0.1" min="0" value="1" /></div>
        </div>
        <button type="button" class="btn btn-primary btn-block" id="btn-calc-run">คำนวณคาร์บอนที่ลดได้</button>`;
    }

    document.getElementById("btn-calc-run").onclick = async () => {
      try {
        let payload = { mode };
        if (mode === "reduction") {
          payload = { mode, watt: Number(document.getElementById("c-watt").value), hours_reduced: Number(document.getElementById("c-hrs").value), quantity: Number(document.getElementById("c-qty").value), days: Number(document.getElementById("c-days").value) };
        } else if (mode === "usage") {
          payload = { mode, watt: Number(document.getElementById("c-watt").value), hours: Number(document.getElementById("c-hrs").value), quantity: Number(document.getElementById("c-qty").value), days: Number(document.getElementById("c-days").value) };
        } else if (mode === "bill") {
          payload = { mode, previous_kwh: Number(document.getElementById("c-pkwh").value), previous_days: Number(document.getElementById("c-pdays").value), current_kwh: Number(document.getElementById("c-ckwh").value), current_days: Number(document.getElementById("c-cdays").value) };
        } else {
          payload = { mode, recycling_item: document.getElementById("c-ritem").value, kg_amount: Number(document.getElementById("c-rkg").value) };
        }
        const r = await window.EcoAPI.calculateImpact(payload);
        if (mode === "recycling") {
          resArea.innerHTML = `<div class="quest-impact-box"><span>ลดคาร์บอนได้ <strong>${fmt(r.saved_carbon_kg, 4)} kgCO2eq</strong> (${fmt(r.factor_value, 4)} ${esc(r.factor_unit)})</span></div>`;
        } else if (mode === "usage") {
          resArea.innerHTML = `
            <div class="metric-grid-3">
              <div class="metric-tile"><div class="metric-val">${fmt(r.energy_kwh, 3)}</div><div class="metric-lbl">kWh</div></div>
              <div class="metric-tile"><div class="metric-val">${fmt(r.cost_baht, 2)}</div><div class="metric-lbl">บาท</div></div>
              <div class="metric-tile"><div class="metric-val">${fmt(r.carbon_kg, 3)}</div><div class="metric-lbl">kgCO2eq</div></div>
            </div>
            <p class="tiny-note mt-2" style="margin-bottom:0;">สูตร: ${esc(r.formula)} · ${esc(r.source_detail)}</p>`;
        } else {
          const increased = r.saved_kwh < 0;
          resArea.innerHTML = `
            <div class="metric-grid-3">
              <div class="metric-tile"><div class="metric-val" style="color:${increased ? "var(--danger)" : "var(--green-dark)"};">${fmt(r.saved_kwh, 2)}</div><div class="metric-lbl">${increased ? "kWh เพิ่มขึ้น" : "kWh ลดลง"}</div></div>
              <div class="metric-tile"><div class="metric-val">${fmt(r.saved_baht, 2)}</div><div class="metric-lbl">บาท</div></div>
              <div class="metric-tile"><div class="metric-val">${fmt(r.saved_carbon_kg, 3)}</div><div class="metric-lbl">kgCO2eq</div></div>
            </div>
            ${mode === "bill" ? `<p class="tiny-note mt-2" style="margin-bottom:0;">เฉลี่ยก่อนหน้า ${fmt(r.previous_daily, 2)} → ปัจจุบัน ${fmt(r.current_daily, 2)} kWh/วัน (เปลี่ยนแปลง <strong>${fmt(r.reduction_percent, 2)}%</strong>)</p>` : `<p class="tiny-note mt-2" style="margin-bottom:0;">อ้างอิง ${r.emission_factor} ${esc(r.emission_unit)}, ${r.reference_price} ${esc(r.price_unit)}</p>`}`;
        }
      } catch (err) {
        toast(err.message, "error");
      }
    };
  }

  function openBillModal() {
    state.lastBillOcrHash = null;
    const nowMonth = new Date().toISOString().slice(0, 7);
    openModal(`
      <div class="card-title-row">
        <h3 class="card-title"><i data-lucide="file-plus-2" class="icon-md" style="color:var(--green-primary);"></i> Monthly Energy Challenge</h3>
        <button type="button" class="icon-circle-btn soft" id="bl-close"><i data-lucide="x"></i></button>
      </div>
      <div class="segregated-note mb-3">
        <i data-lucide="lock" class="icon-sm" style="flex-shrink:0;"></i>
        <span>ความเป็นส่วนตัว: ระบบไม่เก็บชื่อจริง ที่อยู่ หรือหมายเลขผู้ใช้ไฟฟ้าบนบิล</span>
      </div>
      <div class="field">
        <label for="bl-method">วิธีบันทึกข้อมูล</label>
        <select id="bl-method">
          <option value="manual">กรอกจำนวนหน่วยไฟเอง (Self Reported)</option>
          <option value="meter_photo">ถ่ายภาพมิเตอร์ไฟฟ้า (Photo Supported)</option>
          <option value="bill_upload">อัปโหลดบิลค่าไฟ/ภาพหน้าจอแอป (Bill Recorded)</option>
        </select>
      </div>
      <div id="bl-ocr-wrap" class="hidden mb-2">
        <label class="btn btn-sky btn-block" style="cursor:pointer;">
          <i data-lucide="upload" class="icon-sm"></i> เลือกรูปมิเตอร์หรือบิลเพื่อทำ OCR
          <input type="file" id="bl-file" accept="image/*" class="hidden" />
        </label>
        <div id="bl-ocr-msg" class="tiny-note mt-2"></div>
      </div>
      <div class="metric-grid-2">
        <div class="field"><label>รอบบิล (YYYY-MM)</label><input id="bl-period" type="month" value="${nowMonth}" /></div>
        <div class="field"><label>จำนวนวันในรอบบิล</label><input id="bl-days" type="number" min="1" max="62" value="30" /></div>
        <div class="field"><label>เลขอ่านก่อนหน้า (ถ้ามี)</label><input id="bl-prev" type="number" step="0.1" min="0" /></div>
        <div class="field"><label>เลขอ่านครั้งหลัง (ถ้ามี)</label><input id="bl-curr" type="number" step="0.1" min="0" /></div>
      </div>
      <div class="field"><label>จำนวนหน่วยไฟที่ใช้ (kWh)</label><input id="bl-kwh" type="number" step="0.1" min="0" placeholder="เช่น 250" /></div>
      <label class="row-wrap mb-3" style="font-size:0.84rem;font-weight:600;cursor:pointer;">
        <input type="checkbox" id="bl-confirm" checked /> ฉันตรวจสอบและยืนยันตัวเลขข้างต้นว่าถูกต้อง
      </label>
      <div class="tiny-note mb-3">
        รางวัล Monthly Reward (เฉพาะหลักฐานภาพมิเตอร์/บิล): ลดลง 5% = +100 XP · 10% = +200 XP · 15% = +300 XP (รับเฉพาะระดับสูงสุด 1 ครั้ง/รอบบิล)
      </div>
      <button type="button" class="btn btn-primary btn-block" id="bl-save">บันทึกข้อมูลรอบบิล</button>
    `);

    document.getElementById("bl-close").onclick = closeModal;
    const methodEl = document.getElementById("bl-method");
    const ocrWrap = document.getElementById("bl-ocr-wrap");
    methodEl.onchange = () => {
      ocrWrap.classList.toggle("hidden", methodEl.value === "manual");
    };

    document.getElementById("bl-file").onchange = async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const msgEl = document.getElementById("bl-ocr-msg");
      msgEl.textContent = "กำลังอ่านข้อมูลตัวเลขจากภาพ...";
      try {
        const res = await window.EcoAPI.ocrEnergyBill(file);
        state.lastBillOcrHash = res.image_sha256;
        const o = res.ocr;
        if (o.period_label) document.getElementById("bl-period").value = o.period_label;
        if (o.days_in_period) document.getElementById("bl-days").value = o.days_in_period;
        if (o.previous_reading != null) document.getElementById("bl-prev").value = o.previous_reading;
        if (o.current_reading != null) document.getElementById("bl-curr").value = o.current_reading;
        if (o.kwh_used != null) document.getElementById("bl-kwh").value = o.kwh_used;
        msgEl.textContent = o.error_message || "อ่านภาพเสร็จแล้ว กรุณาตรวจสอบตัวเลขก่อนกดบันทึก";
      } catch (err) {
        msgEl.textContent = err.message;
      }
    };

    document.getElementById("bl-save").onclick = async () => {
      const kwhRaw = document.getElementById("bl-kwh").value;
      const prevRaw = document.getElementById("bl-prev").value;
      const currRaw = document.getElementById("bl-curr").value;
      const payload = {
        period_label: document.getElementById("bl-period").value,
        input_method: methodEl.value,
        previous_reading: prevRaw !== "" ? Number(prevRaw) : null,
        current_reading: currRaw !== "" ? Number(currRaw) : null,
        kwh_used: kwhRaw !== "" ? Number(kwhRaw) : 0,
        days_in_period: Number(document.getElementById("bl-days").value || 30),
        confirmed_by_user: document.getElementById("bl-confirm").checked,
        image_sha256: state.lastBillOcrHash,
      };
      try {
        const res = await window.EcoAPI.saveEnergyRecord(payload);
        updateHeaderXP(res.total_xp);
        closeModal();
        showRewardPopup({
          title: `บันทึกรอบบิล ${res.record.period_label} สำเร็จ`,
          subtitle: `เฉลี่ย ${fmt(res.record.daily_kwh, 2)} kWh/วัน (${res.record.evidence_level})`,
          xpAwarded: res.record.reward_xp_awarded || 0,
          achievements: res.new_achievements || [],
          extraNote: res.reward_note || "บันทึกข้อมูลเข้ากราฟเปรียบเทียบเรียบร้อยแล้ว",
        });
        await renderImpact(document.getElementById("main-view"));
        refreshIcons();
      } catch (err) {
        toast(err.message, "error");
      }
    };
  }

  // ---------- PROFILE ----------
  async function renderProfile(view) {
    const [prof, xpData, meta] = await Promise.all([
      window.EcoAPI.getProfile(),
      window.EcoAPI.getXpHistory(),
      window.EcoAPI.getMetaStatus(),
    ]);
    state.user = prof;
    updateHeaderXP(prof.level.total_xp);
    const owned = new Set(prof.appliances.map((a) => a.appliance_th));
    const appChoices = state.applianceOptions.length
      ? state.applianceOptions.slice(0, 12)
      : ["หลอดไฟ", "เครื่องปรับอากาศ", "พัดลม", "ตู้เย็น (2 ประตู)", "โทรทัศน์", "หม้อหุงข้าว", "เครื่องซักผ้า", "เครื่องทำน้ำอุ่น"];

    view.innerHTML = `
      <section class="card" style="text-align:center;">
        <img src="/assets/mascot-avatar.jpg" alt="อวาตาร์" style="width:82px;height:82px;border-radius:50%;margin:0 auto 10px;border:3px solid var(--lime);object-fit:cover;" />
        <h2 style="margin:0;color:var(--green-dark);">${esc(prof.display_name)}</h2>
        <p class="muted" style="margin:2px 0 10px;">${esc(prof.profile.home_type)} · Level ${prof.level.level} · Streak ${prof.streak.current_streak} วัน (สูงสุด ${prof.streak.longest_streak} วัน)</p>
        <div class="progress-track lg mb-2"><div class="progress-fill" style="width:${prof.level.progress_pct}%;"></div></div>
        <div class="tiny-note">${prof.level.total_xp} XP รวม (ไม่หัก XP หากไม่ได้เข้าใช้งาน)</div>
      </section>

      <section class="card">
        <h3 class="card-title mb-2"><i data-lucide="settings-2" class="icon-sm"></i> แก้ไขโปรไฟล์และเครื่องใช้ไฟฟ้า</h3>
        <div class="metric-grid-2">
          <div class="field"><label>ชื่อผู้เล่น</label><input id="pf-name" type="text" value="${esc(prof.display_name)}" /></div>
          <div class="field">
            <label>ที่อยู่อาศัย</label>
            <select id="pf-home">${HOME_TYPES.map((ht) => `<option value="${esc(ht)}" ${prof.profile.home_type === ht ? "selected" : ""}>${esc(ht)}</option>`).join("")}</select>
          </div>
        </div>
        <div class="tiny-note mb-2">เลือกเครื่องใช้ไฟฟ้าที่มีอยู่จริง (เมื่อบันทึก ระบบจะปรับภารกิจวันนี้ที่ยังไม่ทำให้อัตโนมัติ)</div>
        <div class="select-grid">
          ${appChoices.map((ap) => `<button type="button" class="select-pill ${owned.has(ap) ? "active" : ""}" data-pf-app="${esc(ap)}">${esc(ap)}</button>`).join("")}
        </div>
        <button type="button" class="btn btn-primary btn-block" id="pf-save">บันทึกการเปลี่ยนแปลง</button>
      </section>

      <section class="card">
        <h3 class="card-title mb-2"><i data-lucide="award" class="icon-sm" style="color:var(--gold-dark);"></i> รางวัลความสำเร็จ (Achievements)</h3>
        <div class="ecodex-grid">
          ${xpData.achievements
            .map(
              (a) => `
              <div class="dex-card ${a.unlocked ? "" : "locked"}">
                <div class="dex-icon-circle" style="${a.unlocked ? "background:var(--gold-soft);color:var(--gold-dark);" : ""}">
                  <i data-lucide="${esc(a.icon_name)}" class="icon-md"></i>
                </div>
                <div class="dex-name">${esc(a.title)}</div>
                <div class="dex-sub">${a.unlocked ? "ปลดล็อกแล้ว" : `+${a.xp_bonus} XP`}</div>
              </div>`
            )
            .join("")}
        </div>
      </section>

      <section class="card">
        <h3 class="card-title mb-2"><i data-lucide="history" class="icon-sm"></i> ประวัติ XP (Transaction Ledger)</h3>
        ${
          xpData.transactions.length === 0
            ? `<p class="muted" style="margin:0;">ยังไม่มีรายการ XP — เริ่มทำภารกิจแรกของคุณได้เลย!</p>`
            : `<div style="display:flex;flex-direction:column;gap:8px;">
                 ${xpData.transactions
                   .map(
                     (t) => `<div class="row-between" style="padding-bottom:8px;border-bottom:1px solid var(--border);">
                       <div style="min-width:0;">
                         <div style="font-size:0.86rem;font-weight:700;">${esc(t.description)}</div>
                         <div class="tiny-note">${esc(t.created_at.slice(0, 16).replace("T", " "))} ${t.evidence_level ? `· ${esc(t.evidence_level)}` : ""}</div>
                       </div>
                       <span class="badge badge-gold">+${t.amount} XP</span>
                     </div>`
                   )
                   .join("")}
               </div>`
        }
      </section>

      <section class="card card-compact" style="background:var(--surface-soft);">
        <div class="card-title-row">
          <strong style="font-size:0.9rem;">สถานะฐานข้อมูล กฟผ. & AI</strong>
          <span class="badge ${meta.vision_api_ready ? "badge-green" : "badge-warn"}">${esc(meta.ai_provider_mode)}</span>
        </div>
        <div class="tiny-note">
          Knowledge: ${meta.database_counts.egat_knowledge_total} ชิ้น (idea1: ${meta.database_counts.egat_knowledge_idea1}, idea4: ${meta.database_counts.egat_knowledge_idea4}) ·
          ครัวเรือนตัวอย่าง: ${meta.database_counts.egat_households} (${meta.database_counts.egat_appliances} อุปกรณ์) ·
          Carbon Factors: ${meta.database_counts.egat_carbon_factors} ·
          ค่าคงที่: ${meta.constants.emission_factor} ${esc(meta.constants.emission_unit)}, ${meta.constants.reference_price} ${esc(meta.constants.price_unit)}
        </div>
        <button type="button" class="btn btn-gold btn-sm w-full mt-2" id="pf-go-demo">เปิดหน้าวิเคราะห์ 30 ครัวเรือน (/demo-impact)</button>
      </section>
    `;

    view.querySelectorAll("[data-pf-app]").forEach((btn) => {
      btn.onclick = () => {
        const a = btn.dataset.pfApp;
        if (owned.has(a)) owned.delete(a);
        else owned.add(a);
        btn.classList.toggle("active", owned.has(a));
      };
    });

    document.getElementById("pf-save").onclick = async () => {
      try {
        await window.EcoAPI.updateProfile({
          display_name: document.getElementById("pf-name").value.trim(),
          home_type: document.getElementById("pf-home").value,
          appliances: Array.from(owned).map((n) => ({ appliance_th: n, quantity: 1 })),
        });
        toast("บันทึกโปรไฟล์และอัปเดตภารกิจให้ตรงกับอุปกรณ์แล้ว!");
        await renderProfile(view);
        refreshIcons();
      } catch (err) {
        toast(err.message, "error");
      }
    };

    document.getElementById("pf-go-demo").onclick = () => navigate("demo-impact");
  }

  // ---------- DEMO IMPACT (/demo-impact) ----------
  async function renderDemoImpact(view) {
    const data = await window.EcoAPI.getDemoImpact();
    const s = data.summary;

    view.innerHTML = `
      <div class="row-between">
        <button type="button" class="btn btn-soft btn-sm" id="demo-back"><i data-lucide="arrow-left" class="icon-xs"></i> กลับหน้าหลัก</button>
        <span class="badge badge-gold">Hackathon Demo Impact</span>
      </div>

      <div class="disclaimer-banner">
        <i data-lucide="alert-circle" class="icon-md" style="flex-shrink:0;"></i>
        <span>${esc(data.disclaimer_th)}</span>
      </div>

      <div class="metric-grid-4">
        <div class="card card-compact metric-tile">
          <div class="metric-icon"><i data-lucide="home" class="icon-sm"></i></div>
          <div class="metric-val">${s.total_households}</div>
          <div class="metric-lbl">ครัวเรือนตัวอย่าง (${s.total_residents} คน)</div>
        </div>
        <div class="card card-compact metric-tile">
          <div class="metric-icon"><i data-lucide="plug" class="icon-sm"></i></div>
          <div class="metric-val">${s.total_appliances}</div>
          <div class="metric-lbl">รายการอุปกรณ์ (${s.items_with_alternative} มีทางเลือก)</div>
        </div>
        <div class="card card-compact metric-tile">
          <div class="metric-icon"><i data-lucide="zap" class="icon-sm"></i></div>
          <div class="metric-val">${fmt(s.total_kwh_year_saving_potential, 0)}</div>
          <div class="metric-lbl">kWh/ปี ศักยภาพประหยัด</div>
        </div>
        <div class="card card-compact metric-tile">
          <div class="metric-icon" style="color:var(--gold-dark);"><i data-lucide="coins" class="icon-sm"></i></div>
          <div class="metric-val">${fmt(s.total_baht_year_saving_potential, 0)}</div>
          <div class="metric-lbl">บาท/ปี (${fmt(s.total_co2_kg_year_saving_potential, 0)} kgCO2eq)</div>
        </div>
      </div>

      <div class="home-grid">
        <section class="card">
          <h3 class="card-title mb-2"><i data-lucide="bar-chart-2" class="icon-sm"></i> อันดับอุปกรณ์ที่มีโอกาสประหยัดสูงสุด</h3>
          <div class="chart-wrap" style="height:260px;"><canvas id="chart-demo-rank"></canvas></div>
        </section>
        <section class="card">
          <h3 class="card-title mb-2"><i data-lucide="pie-chart" class="icon-sm"></i> สัดส่วนฉลากประหยัดไฟเบอร์ 5</h3>
          <div class="chart-wrap" style="height:260px;"><canvas id="chart-demo-label5"></canvas></div>
        </section>
      </div>

      <section class="card">
        <h3 class="card-title mb-2"><i data-lucide="sparkles" class="icon-sm" style="color:var(--green-primary);"></i> ตัวอย่างรุ่นทางเลือกประหยัดสูงสุดจาก CSV 2</h3>
        <div class="table-scroll">
          <table class="data-table">
            <thead><tr><th>บ้าน</th><th>อุปกรณ์</th><th>รุ่นเดิม</th><th>รุ่นทางเลือกเบอร์ 5</th><th>ประหยัด/ปี (kWh)</th><th>บาท/ปี</th><th>kgCO2eq/ปี</th></tr></thead>
            <tbody>
              ${data.top_replacements
                .map(
                  (r) => `<tr>
                    <td><strong>${esc(r.household_id)}</strong></td>
                    <td>${esc(r.appliance_th)}</td>
                    <td>${esc(r.current_option)}</td>
                    <td><strong>${esc(r.alternative_model)}</strong></td>
                    <td>${fmt(r.kwh_saving_yr, 1)}</td>
                    <td>${fmt(r.baht_saving_yr, 0)}</td>
                    <td>${fmt(r.co2_saving_yr, 1)}</td>
                  </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
        <p class="tiny-note mt-2" style="margin-bottom:0;">
          แหล่งข้อมูล: ${data.source_files.join(", ")} · ค่าไฟรวมรายเดือนครัวเรือน (ไม่นับซ้ำแถว): เฉลี่ย ${fmt(s.avg_kwh_per_household_month, 1)} kWh/เดือน/บ้าน ·
          Emission Factor: ${data.constants.emission_factor} ${esc(data.constants.emission_unit)} · ราคาไฟอ้างอิง: ${data.constants.reference_price} ${esc(data.constants.price_unit)}
        </p>
      </section>

      <section class="card">
        <h3 class="card-title mb-2"><i data-lucide="map-pin" class="icon-sm"></i> สรุปรายภูมิภาค (30 ครัวเรือน ไม่นับซ้ำ)</h3>
        <div class="table-scroll">
          <table class="data-table">
            <thead><tr><th>ภูมิภาค</th><th>จำนวนบ้าน</th><th>เฉลี่ย kWh/เดือน</th></tr></thead>
            <tbody>
              ${data.by_region.map((rg) => `<tr><td>${esc(rg.region)}</td><td>${rg.households}</td><td>${fmt(rg.avg_kwh_month, 1)}</td></tr>`).join("")}
            </tbody>
          </table>
        </div>
      </section>
    `;

    document.getElementById("demo-back").onclick = () => navigate("home");
    window.EcoCharts.renderDemoApplianceChart("chart-demo-rank", data.appliance_ranking);
    window.EcoCharts.renderLabel5Doughnut("chart-demo-label5", data.label5_distribution);
  }

  // ---------- AI Coach Drawer ----------
  async function openCoachDrawer() {
    const drawer = document.getElementById("coach-drawer");
    drawer.classList.remove("hidden");
    refreshIcons();
    if (!state.chatLoaded) {
      await loadChatHistory();
      state.chatLoaded = true;
    }
  }

  function closeCoachDrawer() {
    document.getElementById("coach-drawer").classList.add("hidden");
  }

  async function loadChatHistory() {
    const box = document.getElementById("coach-messages");
    try {
      const data = await window.EcoAPI.getChatHistory();
      const badge = document.getElementById("coach-provider-badge");
      if (badge) {
        badge.textContent =
          data.provider_mode === "local"
            ? "โหมดฐานข้อมูล กฟผ. (Local Grounded Agent)"
            : `AI Tool Calling (${data.provider_mode})`;
      }
      box.innerHTML = "";
      if (!data.messages.length) {
        appendBubble(
          "assistant",
          "สวัสดีครับ! น้องคูเอสพร้อมช่วยแนะนำภารกิจประหยัดไฟ คำนวณค่าไฟ/คาร์บอน และค้นข้อมูลฉลากเบอร์ 5 จาก กฟผ. ลองเลือกคำถามด่วนด้านบนได้เลย!",
          [],
          []
        );
      } else {
        data.messages.forEach((m) => appendBubble(m.role, m.content, m.tools_used, m.citations));
      }
      box.scrollTop = box.scrollHeight;
    } catch (err) {
      box.innerHTML = `<div class="muted">${esc(err.message)}</div>`;
    }
  }

  function appendBubble(role, content, toolsUsed = [], citations = []) {
    const box = document.getElementById("coach-messages");
    const div = document.createElement("div");
    div.className = `msg-bubble ${role}`;
    div.textContent = content;

    if (role === "assistant" && ((toolsUsed && toolsUsed.length) || (citations && citations.length))) {
      const meta = document.createElement("div");
      meta.className = "msg-meta";
      if (toolsUsed && toolsUsed.length) {
        const t = document.createElement("div");
        t.textContent = "Tools: " + toolsUsed.map((x) => x.tool).join(", ");
        meta.appendChild(t);
      }
      if (citations && citations.length) {
        citations.slice(0, 3).forEach((c) => {
          const a = document.createElement("a");
          a.href = c.url;
          a.target = "_blank";
          a.rel = "noopener";
          a.textContent = `อ้างอิง: ${c.title || c.source_file}`;
          meta.appendChild(a);
        });
      }
      div.appendChild(meta);
    }
    box.appendChild(div);
    box.scrollTop = box.scrollHeight;
  }

  async function sendCoachText(text) {
    const clean = (text || "").trim();
    if (!clean) return;
    const input = document.getElementById("coach-input");
    const sendBtn = document.getElementById("coach-send-btn");
    input.value = "";
    sendBtn.disabled = true;
    appendBubble("user", clean);

    const thinking = document.createElement("div");
    thinking.className = "msg-bubble assistant";
    thinking.textContent = "กำลังค้นข้อมูล กฟผ. และคำนวณด้วยเครื่องมือ...";
    const box = document.getElementById("coach-messages");
    box.appendChild(thinking);
    box.scrollTop = box.scrollHeight;

    try {
      const scanCtx = state.lastScanAnalysis ? state.lastScanAnalysis.vision_result : null;
      const res = await window.EcoAPI.sendChatMessage(clean, scanCtx);
      thinking.remove();
      appendBubble("assistant", res.reply, res.tools_used, res.citations);
    } catch (err) {
      thinking.remove();
      appendBubble("assistant", `ขออภัย เกิดข้อผิดพลาด: ${err.message}`);
    } finally {
      sendBtn.disabled = false;
      refreshIcons();
    }
  }

  // ---------- Boot ----------
  async function boot() {
    // Nav bindings
    document.querySelectorAll("[data-nav]").forEach((el) => {
      el.addEventListener("click", () => navigate(el.dataset.nav));
    });
    document.getElementById("fab-coach").onclick = openCoachDrawer;
    document.getElementById("btn-open-coach-top").onclick = openCoachDrawer;
    document.querySelectorAll("[data-close-coach]").forEach((el) => {
      el.onclick = closeCoachDrawer;
    });
    document.querySelectorAll("[data-prompt]").forEach((btn) => {
      btn.onclick = () => sendCoachText(btn.dataset.prompt);
    });
    document.getElementById("coach-form").onsubmit = (e) => {
      e.preventDefault();
      sendCoachText(document.getElementById("coach-input").value);
    };

    window.addEventListener("popstate", () => {
      const route = window.location.pathname === "/demo-impact" ? "demo-impact" : "home";
      state.route = route;
      setActiveNav(route);
      renderCurrentRoute();
    });

    try {
      const [user, meta, metaApps] = await Promise.all([
        window.EcoAPI.ensureSession(),
        window.EcoAPI.getMetaStatus(),
        window.EcoAPI.getMetaAppliances(),
      ]);
      state.user = user;
      state.meta = meta;
      state.applianceOptions = metaApps.appliances || [];
      state.recyclingOptions = metaApps.recycling_items || [];
      updateHeaderXP(user.level.total_xp);

      if (window.location.pathname === "/demo-impact") {
        state.route = "demo-impact";
        setActiveNav("impact");
        await renderCurrentRoute();
      } else {
        await renderCurrentRoute();
        if (!user.profile.onboarding_completed) {
          showOnboarding();
        }
      }
    } catch (err) {
      renderErrorState(document.getElementById("main-view"), err.message || "ไม่สามารถเชื่อมต่อ Backend ได้", boot);
    }
    refreshIcons();
  }

  document.addEventListener("DOMContentLoaded", boot);
})();
