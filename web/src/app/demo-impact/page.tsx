"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import { ecoApi } from "@/lib/api";
import { fmt } from "@/lib/format";
import type { DemoImpactResponse } from "@/lib/types";

const DemoApplianceRankingChart = dynamic(
  () => import("@/components/Charts").then((m) => m.DemoApplianceRankingChart),
  { ssr: false },
);
const DemoLabel5Doughnut = dynamic(() => import("@/components/Charts").then((m) => m.DemoLabel5Doughnut), {
  ssr: false,
});

export default function DemoImpactPage() {
  const [data, setData] = useState<DemoImpactResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    ecoApi
      .getDemoImpact()
      .then(setData)
      .catch((e) => setError((e as Error).message));
  }, []);
  useEffect(load, [load]);

  if (error) {
    return (
      <div role="alert" className="surface rounded-2xl p-6 flex flex-col items-center gap-3 text-center">
        <p>{error}</p>
        <button type="button" onClick={load} className="btn-gold">
          ลองใหม่
        </button>
      </div>
    );
  }
  if (!data) {
    return (
      <p role="status" className="py-20 text-center text-mist">
        กำลังคำนวณจากข้อมูล 30 ครัวเรือน…
      </p>
    );
  }

  const s = data.summary;

  return (
    <>
      <div className="max-w-[70ch]">
        <h1 className="text-2xl sm:text-3xl font-bold">
          บ้านตัวอย่าง {s.total_households} หลังลดค่าไฟได้ปีละ{" "}
          <span className="text-lime tnum">{fmt(s.total_baht_year_saving_potential, 0)} บาท</span>
        </h1>
        <p className="mt-3 tnum">
          ถ้าเปลี่ยน {s.items_with_alternative} จาก {s.total_appliances} เครื่องเป็นรุ่นเบอร์ 5 จะลดไฟได้{" "}
          {fmt(s.total_kwh_year_saving_potential, 0)} หน่วย และ {fmt(s.total_co2_kg_year_saving_potential, 0)} kgCO₂e
          ต่อปี บ้านเหล่านี้มีคนอยู่ {s.total_residents} คน ใช้ไฟเฉลี่ยหลังละ {fmt(s.avg_kwh_per_household_month, 0)}{" "}
          หน่วยต่อเดือน
        </p>
        <p className="mt-2 text-sm text-mist">{data.disclaimer_th}</p>
      </div>

      <div className="grid md:grid-cols-[1.5fr_1fr] gap-4">
        <section className="surface rounded-2xl p-4 sm:p-5">
          <h2 className="font-bold mb-3">เครื่องใช้ที่ลดไฟได้มากที่สุด</h2>
          <DemoApplianceRankingChart ranking={data.appliance_ranking} />
        </section>
        <section className="surface rounded-2xl p-4 sm:p-5">
          <h2 className="font-bold mb-3">มีฉลากเบอร์ 5 แล้วกี่เครื่อง</h2>
          <DemoLabel5Doughnut dist={data.label5_distribution} />
        </section>
      </div>

      <section className="surface rounded-2xl p-4 sm:p-5">
        <h2 className="font-bold mb-2">เปลี่ยนรุ่นไหนแล้วคุ้มที่สุด</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[680px] tnum">
            <thead className="text-left text-mist">
              <tr className="border-b border-line">
                {["บ้าน", "เครื่องใช้", "รุ่นเดิม", "รุ่นเบอร์ 5", "หน่วย/ปี", "บาท/ปี", "kgCO₂e/ปี"].map((h) => (
                  <th key={h} className="py-2.5 pr-3 font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.top_replacements.map((r, i) => (
                <tr key={i} className="border-b border-line last:border-b-0">
                  <td className="py-2.5 pr-3">{r.household_id}</td>
                  <td className="pr-3">{r.appliance_th}</td>
                  <td className="pr-3 text-mist">{r.current_option}</td>
                  <td className="pr-3 font-semibold">{r.alternative_model}</td>
                  <td className="pr-3">{fmt(r.kwh_saving_yr, 1)}</td>
                  <td className="pr-3 font-bold text-lime">{fmt(r.baht_saving_yr, 0)}</td>
                  <td>{fmt(r.co2_saving_yr, 1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="surface rounded-2xl p-4 sm:p-5">
        <h2 className="font-bold mb-2">ใช้ไฟต่างกันตามภาค</h2>
        <table className="w-full text-sm tnum">
          <thead className="text-left text-mist">
            <tr className="border-b border-line">
              <th className="py-2.5 pr-3 font-semibold">ภาค</th>
              <th className="pr-3 font-semibold">จำนวนบ้าน</th>
              <th className="font-semibold">เฉลี่ย หน่วย/เดือน</th>
            </tr>
          </thead>
          <tbody>
            {data.by_region.map((rg) => (
              <tr key={rg.region} className="border-b border-line last:border-b-0">
                <td className="py-2.5 pr-3 font-semibold">{rg.region}</td>
                <td className="pr-3">{rg.households}</td>
                <td>{fmt(rg.avg_kwh_month, 1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <p className="text-sm text-mist break-words">
        ที่มา: {data.source_files.join(", ")} ของ กฟผ. คิดที่ {data.constants.reference_price} {data.constants.price_unit}{" "}
        และ {data.constants.emission_factor} {data.constants.emission_unit}
      </p>
    </>
  );
}
