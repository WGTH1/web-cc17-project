"use client";

import { BookOpen, ScanLine, Search, SearchX, Star, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { EcoIcon } from "@/components/EcoIcon";
import { ecoApi } from "@/lib/api";
import { fmt } from "@/lib/format";
import type { EcoDexProduct, EcoDexResponse } from "@/lib/types";

export default function EcoDexPage() {
  const [data, setData] = useState<EcoDexResponse | null>(null);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");
  const [selected, setSelected] = useState<EcoDexProduct | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      ecoApi
        .getEcoDex({ search, category, filter_status: filterStatus })
        .then(setData)
        .catch(() => undefined);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [search, category, filterStatus]);

  const prog = data?.progress || { discovered_categories: 0, total_categories: 27 };
  const pct = prog.total_categories ? Math.round((prog.discovered_categories / prog.total_categories) * 100) : 0;

  return (
    <>
      <section className="bg-white rounded-[22px] p-4 shadow-md border border-[#d9eadb]/80">
        <div className="flex items-center justify-between mb-2">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-[#073d25]">
            <BookOpen className="w-5 h-5 text-[#08783e]" /> สมุดสะสม EcoDex
          </h2>
          <span className="px-3 py-1 rounded-full bg-[#e6f8ff] text-[#05668d] text-xs font-extrabold">
            {prog.discovered_categories}/{prog.total_categories} หมวด
          </span>
        </div>
        <div className="w-full h-3.5 rounded-full bg-[#e1eee3] overflow-hidden mb-2">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#08783e] via-[#1eb85d] to-[#a3e635] transition-all"
            style={{ width: `${pct}%` }}
          />
        </div>
        <p className="text-[11px] text-[#718f7e]">
          รองรับผลิตภัณฑ์เบอร์ 5 ทั้งหมด 27 หมวด (ข้อมูลละเอียด 5 หมวดหลัก + รุ่นทางเลือกจริงจาก CSV 2 ของ กฟผ.)
        </p>

        <div className="flex gap-2 mt-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#718f7e] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาประเภท ยี่ห้อ หรือรุ่น..."
              className="w-full min-h-[42px] pl-9 pr-3 rounded-xl border border-[#d9eadb] text-sm outline-none focus:border-[#08783e]"
            />
          </div>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="min-h-[42px] px-2.5 rounded-xl border border-[#d9eadb] text-xs font-semibold bg-white max-w-[140px]"
          >
            <option value="all">ทุกประเภท</option>
            {data?.categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="flex gap-1.5 overflow-x-auto mt-2.5 no-scrollbar">
          {[
            { id: "all", label: "ทั้งหมด" },
            { id: "discovered", label: "ค้นพบแล้ว" },
            { id: "undiscovered", label: "ยังไม่พบ" },
            { id: "verified_model", label: "รุ่นยืนยัน CSV 2" },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilterStatus(f.id)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap border transition ${
                filterStatus === f.id
                  ? "bg-[#08783e] text-white border-[#08783e]"
                  : "bg-white text-[#4d6b5b] border-[#d9eadb]"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </section>

      {!data ? (
        <div className="text-center py-12 text-sm text-[#4d6b5b]">กำลังโหลดสมุดสะสม...</div>
      ) : data.items.length === 0 ? (
        <div className="bg-white rounded-[22px] p-8 text-center text-[#4d6b5b] flex flex-col items-center gap-2 shadow-sm">
          <SearchX className="w-8 h-8" />
          <p className="text-sm font-bold">ไม่พบรายการที่ตรงกับตัวกรอง</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 lg:gap-3.5">
          {data.items.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSelected(item)}
              className={`rounded-[20px] p-3.5 text-center flex flex-col items-center gap-1.5 shadow-sm border-[1.5px] transition active:scale-[0.97] ${
                item.discovered ? "bg-white border-[#d9eadb]" : "bg-[#eff4f0] border-dashed border-[#c7d6c9] opacity-85"
              }`}
            >
              <div
                className={`w-14 h-14 rounded-2xl grid place-items-center ${
                  item.discovered
                    ? "bg-gradient-to-br from-[#dff9e7] to-[#c2f0ff] text-[#08783e]"
                    : "bg-[#d5dfd7] text-[#7c8f81] grayscale"
                }`}
              >
                <EcoIcon name={item.icon_name} className="w-6 h-6" />
              </div>
              <div className="text-xs font-extrabold text-[#073d25] leading-snug line-clamp-2">
                {item.model ? `${item.brand} ${item.model}` : item.category_th}
              </div>
              <div className="text-[11px] text-[#4d6b5b]">
                {item.discovered ? `พบ ${(item.discovered_at || "").slice(0, 10)}` : item.model ? item.category_th : "ยังไม่ค้นพบ"}
              </div>
              {item.discovered && item.label5_stars ? (
                <div className="flex gap-0.5">
                  {Array.from({ length: item.label5_stars }).map((_, i) => (
                    <Star key={i} className="w-3 h-3 fill-[#ffc83d] text-[#ffc83d]" />
                  ))}
                </div>
              ) : null}
              {item.data_status === "verified_model" ? (
                <span className="px-2 py-0.5 rounded-full bg-[#fff8df] text-[#b47a00] text-[10px] font-bold">รุ่น CSV 2</span>
              ) : item.data_status === "coming_soon" ? (
                <span className="px-2 py-0.5 rounded-full bg-[#e4ebe6] text-[#4d6b5b] text-[10px] font-bold">รอข้อมูล</span>
              ) : null}
            </button>
          ))}
        </div>
      )}

      {selected ? (
        <div
          className="fixed inset-0 z-[90] bg-[#073d25]/45 flex items-center justify-center p-4"
          onClick={(e) => e.target === e.currentTarget && setSelected(null)}
        >
          <div className="w-full max-w-[420px] bg-white rounded-[26px] p-5 shadow-2xl animate-pop">
            <div className="flex items-center justify-between mb-2">
              <span
                className={`px-3 py-1 rounded-full text-xs font-bold ${
                  selected.discovered ? "bg-[#ddf5e6] text-[#08783e]" : "bg-[#eff3f0] text-[#4d6b5b]"
                }`}
              >
                {selected.discovered ? "ค้นพบแล้ว" : "ยังไม่ค้นพบ"}
              </span>
              <button type="button" onClick={() => setSelected(null)} className="w-9 h-9 rounded-full bg-[#edf6ec] grid place-items-center">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-center my-2">
              <div
                className={`w-[72px] h-[72px] rounded-2xl grid place-items-center mx-auto mb-2 ${
                  selected.discovered
                    ? "bg-gradient-to-br from-[#dff9e7] to-[#c2f0ff] text-[#08783e]"
                    : "bg-[#d5dfd7] text-[#7c8f81] grayscale"
                }`}
              >
                <EcoIcon name={selected.icon_name} className="w-8 h-8" />
              </div>
              <h3 className="text-lg font-extrabold text-[#073d25]">{selected.category_th}</h3>
              <p className="text-xs text-[#4d6b5b]">
                {selected.brand || selected.model ? `${selected.brand || ""} ${selected.model || ""}` : selected.category_en}
              </p>
            </div>
            <p className="text-sm text-[#102a1d] my-2">{selected.description_th}</p>
            <div className="flex flex-wrap gap-3 p-3 rounded-2xl bg-[#edf6ec] text-xs text-[#073d25]">
              {selected.watt_reference ? (
                <span>
                  กำลังไฟอ้างอิง: <strong>{fmt(selected.watt_reference)} W</strong>
                </span>
              ) : null}
              {selected.kwh_per_year_ref ? (
                <span>
                  พลังงาน: <strong>{fmt(selected.kwh_per_year_ref, 1)} kWh/ปี</strong>
                </span>
              ) : null}
              {selected.baht_per_year_ref ? (
                <span>
                  ค่าไฟอ้างอิง: <strong>{fmt(selected.baht_per_year_ref, 0)} บาท/ปี</strong>
                </span>
              ) : null}
            </div>
            <a
              href={selected.source_url}
              target="_blank"
              rel="noopener noreferrer"
              className="block text-[11px] text-[#08783e] underline my-2.5"
            >
              แหล่งอ้างอิง: {selected.source_note || "กฟผ."}
            </a>
            <div className="flex gap-2 mt-3">
              {!selected.discovered ? (
                <Link
                  href="/scan"
                  onClick={() => setSelected(null)}
                  className="flex-1 py-3 rounded-2xl btn-3d-green text-white font-bold text-sm flex items-center justify-center gap-1.5"
                >
                  <ScanLine className="w-4 h-4" /> ไปสแกนค้นหา
                </Link>
              ) : null}
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="flex-1 py-3 rounded-2xl bg-[#edf6ec] text-[#073d25] font-bold text-sm"
              >
                ปิด
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
