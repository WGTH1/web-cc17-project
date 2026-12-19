/**
 * Chart.js helpers for EcoQuest Impact Dashboard & /demo-impact
 */
window.EcoCharts = (() => {
  const instances = {};

  function destroy(key) {
    if (instances[key]) {
      instances[key].destroy();
      delete instances[key];
    }
  }

  function hasChartJs() {
    return typeof window.Chart !== "undefined";
  }

  function renderMonthlyBillChart(canvasId, records) {
    destroy(canvasId);
    const el = document.getElementById(canvasId);
    if (!el || !hasChartJs() || !records || records.length === 0) return;

    const labels = records.map((r) => r.period_label);
    const kwhData = records.map((r) => r.kwh_used);
    const dailyData = records.map((r) => r.daily_kwh);

    instances[canvasId] = new window.Chart(el, {
      type: "bar",
      data: {
        labels,
        datasets: [
          {
            label: "หน่วยไฟรวม (kWh)",
            data: kwhData,
            backgroundColor: "rgba(8, 120, 62, 0.82)",
            borderRadius: 10,
            yAxisID: "y",
          },
          {
            label: "เฉลี่ยต่อวัน (kWh/วัน)",
            data: dailyData,
            type: "line",
            borderColor: "#FFC83D",
            backgroundColor: "#FFC83D",
            borderWidth: 3,
            tension: 0.35,
            pointRadius: 5,
            yAxisID: "y1",
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: "bottom", labels: { font: { family: "Noto Sans Thai", size: 11 } } },
        },
        scales: {
          y: { beginAtZero: true, title: { display: true, text: "kWh" }, grid: { color: "#e6f2e8" } },
          y1: { beginAtZero: true, position: "right", grid: { drawOnChartArea: false }, title: { display: true, text: "kWh/วัน" } },
        },
      },
    });
  }

  function renderMissionHistoryChart(canvasId, history) {
    destroy(canvasId);
    const el = document.getElementById(canvasId);
    if (!el || !hasChartJs() || !history || history.length === 0) return;

    const labels = history.map((h) => h.date.slice(5));
    instances[canvasId] = new window.Chart(el, {
      type: "bar",
      data: {
        labels,
        datasets: [
          { label: "สำรวจ", data: history.map((h) => h.DISCOVERY || 0), backgroundColor: "#77D6FF", borderRadius: 6 },
          { label: "เรียนรู้", data: history.map((h) => h.KNOWLEDGE || 0), backgroundColor: "#A78BFA", borderRadius: 6 },
          { label: "ลงมือทำ", data: history.map((h) => h.ACTION || 0), backgroundColor: "#08783E", borderRadius: 6 },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: "bottom", labels: { font: { family: "Noto Sans Thai", size: 11 } } },
        },
        scales: {
          x: { stacked: true, grid: { display: false } },
          y: { stacked: true, beginAtZero: true, ticks: { stepSize: 1 }, grid: { color: "#e6f2e8" } },
        },
      },
    });
  }

  function renderDemoApplianceChart(canvasId, ranking) {
    destroy(canvasId);
    const el = document.getElementById(canvasId);
    if (!el || !hasChartJs() || !ranking || ranking.length === 0) return;

    const top = ranking.filter((r) => r.kwh_saving_yr > 0 || r.kwh_now_yr > 0).slice(0, 7);
    instances[canvasId] = new window.Chart(el, {
      type: "bar",
      data: {
        labels: top.map((r) => r.appliance_th),
        datasets: [
          {
            label: "ศักยภาพลดไฟ (kWh/ปี)",
            data: top.map((r) => r.kwh_saving_yr),
            backgroundColor: "#08783E",
            borderRadius: 10,
          },
          {
            label: "ศักยภาพลดคาร์บอน (kgCO2eq/ปี)",
            data: top.map((r) => r.co2_saving_yr),
            backgroundColor: "#A3E635",
            borderRadius: 10,
          },
        ],
      },
      options: {
        indexAxis: "y",
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: "bottom", labels: { font: { family: "Noto Sans Thai", size: 11 } } },
        },
        scales: {
          x: { beginAtZero: true, grid: { color: "#e6f2e8" } },
          y: { grid: { display: false }, ticks: { font: { family: "Noto Sans Thai", size: 11 } } },
        },
      },
    });
  }

  function renderLabel5Doughnut(canvasId, dist) {
    destroy(canvasId);
    const el = document.getElementById(canvasId);
    if (!el || !hasChartJs() || !dist) return;

    instances[canvasId] = new window.Chart(el, {
      type: "doughnut",
      data: {
        labels: ["มีฉลากเบอร์ 5", "ไม่มีฉลากเบอร์ 5", "ไม่ระบุ/ไม่มีข้อมูล"],
        datasets: [
          {
            data: [dist.has_label5 || 0, dist.no_label5 || 0, dist.unknown || 0],
            backgroundColor: ["#08783E", "#FFC83D", "#CBD5E1"],
            borderWidth: 2,
            borderColor: "#FFFFFF",
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "62%",
        plugins: {
          legend: { position: "bottom", labels: { font: { family: "Noto Sans Thai", size: 11 } } },
        },
      },
    });
  }

  return {
    renderMonthlyBillChart,
    renderMissionHistoryChart,
    renderDemoApplianceChart,
    renderLabel5Doughnut,
  };
})();
