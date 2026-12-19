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
    return <div className="bg-white rounded-2xl p-6 text-center text-[#dc4c4c] font-bold">{error}</div>;
  }
  if (!data) {
    return <div className="text-center py-16 text-sm text-[#4d6b5b] font-semibold">กำลังวิเคราะห์ข้อมูล 30 ครัวเรือน กฟผ....</div>;
  }

  const s = data.summary;

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <Link
          href="/"
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#edf6ec] text-[#073d25] text-xs font-bold border border-[#d9eadb]"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> กลับหน้าหลัก
        </Link>
        <span className="px-3 py-1 rounded-full bg-[#fff8df] text-[#b47a00] text-xs font-extrabold">Hackathon Demo Impact</span>
      </div>

      <div className="flex gap-2.5 items-start p-3.5 rounded-2xl bg-[#fff8df] border-[1.5px] border-[#ffd970] text-xs font-semibold text-[#6b4800]">
        <AlertCircle className="w-5 h-5 shrink-0" />
        <span>{data.disclaimer_th}</span>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="bg-white rounded-[20px] p-3.5 text-center shadow-sm border border-[#d9eadb]">
          <div className="w-8 h-8 rounded-xl bg-[#edf6ec] text-[#08783e] grid place-items-center mx-auto mb-1">
            <Home className="w-4 h-4" />
          </div>
          <div className="font-display font-black text-xl text-[#073d25]">{s.total_households}</div>
          <div className="text-[11px] text-[#4d6b5b]">ครัวเรือนตัวอย่าง ({s.total_residents} คน)</div>
        </div>
        <div className="bg-white rounded-[20px] p-3.5 text-center shadow-sm border border-[#d9eadb]">
          <div className="w-8 h-8 rounded-xl bg-[#edf6ec] text-[#08783e] grid place-items-center mx-auto mb-1">
            <Plug className="w-4 h-4" />
          </div>
          <div className="font-display font-black text-xl text-[#073d25]">{s.total_appliances}</div>
          <div className="text-[11px] text-[#4d6b5b]">อุปกรณ์ ({s.items_with_alternative} มีทางเลือก)</div>
        </div>
        <div className="bg-white rounded-[20px] p-3.5 text-center shadow-sm border border-[#d9eadb]">
          <div className="w-8 h-8 rounded-xl bg-[#edf6ec] text-[#08783e] grid place-items-center mx-auto mb-1">
            <Zap className="w-4 h-4" />
          </div>
          <div className="font-display font-black text-xl text-[#073d25]">{fmt(s.total_kwh_year_saving_potential, 0)}</div>
          <div className="text-[11px] text-[#4d6b5b]">kWh/ปี ศักยภาพประหยัด</div>
        </div>
        <div className="bg-white rounded-[20px] p-3.5 text-center shadow-sm border border-[#d9eadb]">
          <div className="w-8 h-8 rounded-xl bg-[#fff8df] text-[#b47a00] grid place-items-center mx-auto mb-1">
            <Coins className="w-4 h-4" />
          </div>
          <div className="font-display font-black text-xl text-[#073d25]">{fmt(s.total_baht_year_saving_potential, 0)}</div>
          <div className="text-[11px] text-[#4d6b5b]">บาท/ปี ({fmt(s.total_co2_kg_year_saving_potential, 0)} kgCO2eq)</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        <section className="bg-white rounded-[22px] p-4 shadow-md border border-[#d9eadb]/80">
          <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-[#073d25] mb-2">
            <BarChart2 className="w-4 h-4 text-[#08783e]" /> อันดับอุปกรณ์ที่มีโอกาสประหยัดสูงสุด
          </h3>
          <DemoApplianceRankingChart ranking={data.appliance_ranking} />
        </section>
        <section className="bg-white rounded-[22px] p-4 shadow-md border border-[#d9eadb]/80">
          <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-[#073d25] mb-2">
            <PieChart className="w-4 h-4 text-[#08783e]" /> สัดส่วนฉลากประหยัดไฟเบอร์ 5
          </h3>
          <DemoLabel5Doughnut dist={data.label5_distribution} />
        </section>
      </div>

      <section className="bg-white rounded-[22px] p-4 shadow-md border border-[#d9eadb]/80 overflow-x-auto">
        <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-[#073d25] mb-2">
          <Sparkles className="w-4 h-4 text-[#08783e]" /> ตัวอย่างรุ่นทางเลือกประหยัดสูงสุดจาก CSV 2
        </h3>
        <table className="w-full text-xs min-w-[560px]">
          <thead>
            <tr className="bg-[#edf6ec] text-[#073d25]">
              <th className="p-2 text-left">บ้าน</th>
              <th className="p-2 text-left">อุปกรณ์</th>
              <th className="p-2 text-left">รุ่นเดิม</th>
              <th className="p-2 text-left">รุ่นทางเลือกเบอร์ 5</th>
              <th className="p-2 text-left">kWh/ปี</th>
              <th className="p-2 text-left">บาท/ปี</th>
              <th className="p-2 text-left">kgCO2eq/ปี</th>
            </tr>
          </thead>
          <tbody>
            {data.top_replacements.map((r, i) => (
              <tr key={i} className="border-b border-[#d9eadb]">
                <td className="p-2 font-bold">{r.household_id}</td>
                <td className="p-2">{r.appliance_th}</td>
                <td className="p-2">{r.current_option}</td>
                <td className="p-2 font-bold text-[#073d25]">{r.alternative_model}</td>
                <td className="p-2">{fmt(r.kwh_saving_yr, 1)}</td>
                <td className="p-2">{fmt(r.baht_saving_yr, 0)}</td>
                <td className="p-2">{fmt(r.co2_saving_yr, 1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="bg-white rounded-[22px] p-4 shadow-md border border-[#d9eadb]/80 overflow-x-auto">
        <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-[#073d25] mb-2">
          <MapPin className="w-4 h-4 text-[#08783e]" /> สรุปรายภูมิภาค (30 ครัวเรือน ไม่นับซ้ำ)
        </h3>
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-[#edf6ec] text-[#073d25]">
              <th className="p-2 text-left">ภูมิภาค</th>
              <th className="p-2 text-left">จำนวนบ้าน</th>
              <th className="p-2 text-left">เฉลี่ย kWh/เดือน</th>
            </tr>
          </thead>
          <tbody>
            {data.by_region.map((rg) => (
              <tr key={rg.region} className="border-b border-[#d9eadb]">
                <td className="p-2">{rg.region}</td>
                <td className="p-2">{rg.households}</td>
                <td className="p-2">{fmt(rg.avg_kwh_month, 1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
