"use client";

import { AlertCircle, ArrowLeft, BarChart2, Coins, Home, MapPin, PieChart, Plug, Sparkles, Zap } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ecoApi } from "@/lib/api";
import { fmt } from "@/lib/format";
import type { DemoImpactResponse } from "@/lib/types";

const DemoApplianceRankingChart = dynamic(() => import("@/components/Charts").then((m) => m.DemoApplianceRankingChart), {
  ssr: false,
});
const DemoLabel5Doughnut = dynamic(() => import("@/components/Charts").then((m) => m.DemoLabel5Doughnut), { ssr: false });

export default function DemoImpactPage() {
  const [data, setData] = useState<DemoImpactResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    ecoApi
      .getDemoImpact()
      .then(setData)
      .catch((e) => setError((e as Error).message));
  }, []);

  if (error) {
    return (
      <div className="cosmic-glass rounded-2xl p-6 text-center text-[#fca5a5] font-bold border-[#ef4444]/40">
        {error}
      </div>
    );
  }
  if (!data) {
    return <div className="text-center py-16 text-sm text-[#e9d5ff] font-semibold">กำลังวิเคราะห์ข้อมูล 30 ครัวเรือน กฟผ....</div>;
  }

  const s = data.summary;

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <Link
          href="/"
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl cosmic-glass text-[#f8f1ff] text-xs font-bold hover:border-[#ffc83d]/60 transition"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> กลับหน้าหลัก
        </Link>
        <span className="px-3 py-1 rounded-full bg-gradient-to-b from-[#ffeb7a] to-[#ffc83d] text-[#1c0b3d] text-xs font-extrabold shadow-sm">
          Hackathon Demo Impact
        </span>
      </div>

      <div className="flex gap-2.5 items-start p-3.5 rounded-2xl bg-[#fff6d8] border-[1.5px] border-[#ffe08a] text-xs font-semibold text-[#4c2c00] shadow-md">
        <AlertCircle className="w-5 h-5 shrink-0 text-[#b45309]" />
        <span>{data.disclaimer_th}</span>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-3">
        <div className="cosmic-glass rounded-[22px] p-3.5 text-center">
          <div className="w-9 h-9 rounded-xl bg-[#77d6ff]/20 text-[#77d6ff] grid place-items-center mx-auto mb-1.5 border border-[#77d6ff]/30">
            <Home className="w-4 h-4" />
          </div>
          <div className="font-display font-black text-xl text-white glow-title">{s.total_households}</div>
          <div className="text-[11px] text-[#e9d5ff]/85">ครัวเรือนตัวอย่าง ({s.total_residents} คน)</div>
        </div>
        <div className="cosmic-glass rounded-[22px] p-3.5 text-center">
          <div className="w-9 h-9 rounded-xl bg-[#c084fc]/20 text-[#d8b4fe] grid place-items-center mx-auto mb-1.5 border border-[#c084fc]/30">
            <Plug className="w-4 h-4" />
          </div>
          <div className="font-display font-black text-xl text-white glow-title">{s.total_appliances}</div>
          <div className="text-[11px] text-[#e9d5ff]/85">อุปกรณ์ ({s.items_with_alternative} มีทางเลือก)</div>
        </div>
        <div className="cosmic-glass rounded-[22px] p-3.5 text-center">
          <div className="w-9 h-9 rounded-xl bg-[#a3e635]/20 text-[#a3e635] grid place-items-center mx-auto mb-1.5 border border-[#a3e635]/35">
            <Zap className="w-4 h-4" />
          </div>
          <div className="font-display font-black text-xl text-[#a3e635]">{fmt(s.total_kwh_year_saving_potential, 0)}</div>
          <div className="text-[11px] text-[#e9d5ff]/85">kWh/ปี ศักยภาพประหยัด</div>
        </div>
        <div className="cosmic-glass rounded-[22px] p-3.5 text-center">
          <div className="w-9 h-9 rounded-xl bg-[#ffc83d]/20 text-[#ffe08a] grid place-items-center mx-auto mb-1.5 border border-[#ffc83d]/35">
            <Coins className="w-4 h-4" />
          </div>
          <div className="font-display font-black text-xl text-[#ffe08a]">{fmt(s.total_baht_year_saving_potential, 0)}</div>
          <div className="text-[11px] text-[#e9d5ff]/85">บาท/ปี ({fmt(s.total_co2_kg_year_saving_potential, 0)} kgCO2eq)</div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        <section className="cosmic-glass rounded-[24px] p-4">
          <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-white mb-2">
            <BarChart2 className="w-4 h-4 text-[#a3e635]" /> อันดับอุปกรณ์ที่มีโอกาสประหยัดสูงสุด
          </h3>
          <DemoApplianceRankingChart ranking={data.appliance_ranking} />
        </section>
        <section className="cosmic-glass rounded-[24px] p-4">
          <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-white mb-2">
            <PieChart className="w-4 h-4 text-[#ffc83d]" /> สัดส่วนฉลากประหยัดไฟเบอร์ 5
          </h3>
          <DemoLabel5Doughnut dist={data.label5_distribution} />
        </section>
      </div>

      <section className="cosmic-glass rounded-[24px] p-4 overflow-x-auto">
        <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-white mb-2.5">
          <Sparkles className="w-4 h-4 text-[#ffc83d]" /> ตัวอย่างรุ่นทางเลือกประหยัดสูงสุดจาก CSV 2
        </h3>
        <table className="w-full text-xs min-w-[640px]">
          <thead>
            <tr className="bg-[#160930]/75 text-[#ffe08a] whitespace-nowrap">
              <th className="p-2.5 text-left rounded-l-lg">บ้าน</th>
              <th className="p-2.5 text-left">อุปกรณ์</th>
              <th className="p-2.5 text-left">รุ่นเดิม</th>
              <th className="p-2.5 text-left">รุ่นทางเลือกเบอร์ 5</th>
              <th className="p-2.5 text-left">kWh/ปี</th>
              <th className="p-2.5 text-left">บาท/ปี</th>
              <th className="p-2.5 text-left rounded-r-lg">kgCO2eq/ปี</th>
            </tr>
          </thead>
          <tbody className="text-[#f8f1ff]">
            {data.top_replacements.map((r, i) => (
              <tr key={i} className="border-b border-white/10 last:border-b-0">
                <td className="p-2.5 font-bold text-[#c4b5fd]">{r.household_id}</td>
                <td className="p-2.5">{r.appliance_th}</td>
                <td className="p-2.5 text-[#e9d5ff]/80">{r.current_option}</td>
                <td className="p-2.5 font-bold text-[#a3e635]">{r.alternative_model}</td>
                <td className="p-2.5">{fmt(r.kwh_saving_yr, 1)}</td>
                <td className="p-2.5 text-[#ffe08a] font-semibold">{fmt(r.baht_saving_yr, 0)}</td>
                <td className="p-2.5">{fmt(r.co2_saving_yr, 1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="cosmic-glass rounded-[24px] p-4 overflow-x-auto">
        <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-white mb-2.5">
          <MapPin className="w-4 h-4 text-[#77d6ff]" /> สรุปรายภูมิภาค (30 ครัวเรือน ไม่นับซ้ำ)
        </h3>
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-[#160930]/75 text-[#ffe08a]">
              <th className="p-2.5 text-left rounded-l-lg">ภูมิภาค</th>
              <th className="p-2.5 text-left">จำนวนบ้าน</th>
              <th className="p-2.5 text-left rounded-r-lg">เฉลี่ย kWh/เดือน</th>
            </tr>
          </thead>
          <tbody className="text-[#f8f1ff]">
            {data.by_region.map((rg) => (
              <tr key={rg.region} className="border-b border-white/10 last:border-b-0">
                <td className="p-2.5 font-semibold">{rg.region}</td>
                <td className="p-2.5">{rg.households}</td>
                <td className="p-2.5 text-[#77d6ff] font-bold">{fmt(rg.avg_kwh_month, 1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
