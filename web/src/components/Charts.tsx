"use client";

import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Tooltip,
  type ChartOptions,
} from "chart.js";
import { Bar, Doughnut } from "react-chartjs-2";
import type { DemoImpactResponse, EnergyRecord } from "@/lib/types";

ChartJS.register(CategoryScale, LinearScale, BarElement, LineElement, PointElement, ArcElement, Tooltip, Legend);

const TICK_COLOR = "#e9d5ff";
const GRID_COLOR = "rgba(196, 181, 253, 0.16)";

export function MonthlyBillChart({ records }: { records: EnergyRecord[] }) {
  const data = {
    labels: records.map((r) => r.period_label),
    datasets: [
      {
        label: "หน่วยไฟรวม (kWh)",
        data: records.map((r) => r.kwh_used),
        backgroundColor: "#a3e635",
        borderRadius: 10,
      },
      {
        label: "เฉลี่ยต่อวัน (kWh/วัน)",
        data: records.map((r) => r.daily_kwh),
        backgroundColor: "#ffc83d",
        borderRadius: 10,
      },
    ],
  };
  const options: ChartOptions<"bar"> = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { position: "bottom", labels: { color: TICK_COLOR } } },
    scales: {
      x: { ticks: { color: TICK_COLOR }, grid: { display: false } },
      y: { beginAtZero: true, ticks: { color: TICK_COLOR }, grid: { color: GRID_COLOR } },
    },
  };
  return (
    <div className="h-[230px] w-full">
      <Bar data={data} options={options} />
    </div>
  );
}

export function MissionHistoryChart({
  history,
}: {
  history: Array<{ date: string; DISCOVERY: number; KNOWLEDGE: number; ACTION: number }>;
}) {
  const data = {
    labels: history.map((h) => h.date.slice(5)),
    datasets: [
      { label: "สำรวจ", data: history.map((h) => h.DISCOVERY || 0), backgroundColor: "#77D6FF", borderRadius: 6 },
      { label: "เรียนรู้", data: history.map((h) => h.KNOWLEDGE || 0), backgroundColor: "#C084FC", borderRadius: 6 },
      { label: "ลงมือทำ", data: history.map((h) => h.ACTION || 0), backgroundColor: "#A3E635", borderRadius: 6 },
    ],
  };
  const options: ChartOptions<"bar"> = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { position: "bottom", labels: { color: TICK_COLOR } } },
    scales: {
      x: { stacked: true, ticks: { color: TICK_COLOR }, grid: { display: false } },
      y: { stacked: true, beginAtZero: true, ticks: { stepSize: 1, color: TICK_COLOR }, grid: { color: GRID_COLOR } },
    },
  };
  return (
    <div className="h-[230px] w-full">
      <Bar data={data} options={options} />
    </div>
  );
}

export function DemoApplianceRankingChart({ ranking }: { ranking: DemoImpactResponse["appliance_ranking"] }) {
  const top = ranking.filter((r) => r.kwh_saving_yr > 0 || r.kwh_now_yr > 0).slice(0, 7);
  const data = {
    labels: top.map((r) => r.appliance_th),
    datasets: [
      { label: "ศักยภาพลดไฟ (kWh/ปี)", data: top.map((r) => r.kwh_saving_yr), backgroundColor: "#a3e635", borderRadius: 10 },
      { label: "ลดคาร์บอน (kgCO2eq/ปี)", data: top.map((r) => r.co2_saving_yr), backgroundColor: "#ffc83d", borderRadius: 10 },
    ],
  };
  const options: ChartOptions<"bar"> = {
    indexAxis: "y",
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { position: "bottom", labels: { color: TICK_COLOR } } },
    scales: {
      x: { beginAtZero: true, ticks: { color: TICK_COLOR }, grid: { color: GRID_COLOR } },
      y: { ticks: { color: TICK_COLOR }, grid: { display: false } },
    },
  };
  return (
    <div className="h-[260px] w-full">
      <Bar data={data} options={options} />
    </div>
  );
}

export function DemoLabel5Doughnut({ dist }: { dist: DemoImpactResponse["label5_distribution"] }) {
  const data = {
    labels: ["มีฉลากเบอร์ 5", "ไม่มีฉลากเบอร์ 5", "ไม่ระบุ/ไม่มีข้อมูล"],
    datasets: [
      {
        data: [dist.has_label5, dist.no_label5, dist.unknown],
        backgroundColor: ["#22c55e", "#ffc83d", "#8b7eb3"],
        borderWidth: 2,
        borderColor: "#261050",
      },
    ],
  };
  const options: ChartOptions<"doughnut"> = {
    responsive: true,
    maintainAspectRatio: false,
    cutout: "62%",
    plugins: { legend: { position: "bottom", labels: { color: TICK_COLOR } } },
  };
  return (
    <div className="h-[260px] w-full">
      <Doughnut data={data} options={options} />
    </div>
  );
}
