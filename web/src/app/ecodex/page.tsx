"use client";

import { BookOpen, ChevronDown, ScanLine, Search, SearchX, Star, X } from "lucide-react";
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
      ecoApi.getEcoDex({ search, category, filter_status: filterStatus }).then(setData).catch(() => undefined);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [search, category, filterStatus]);

  const prog = data?.progress || { discovered_categories: 0, total_categories: 27 };
  const pct = prog.total_categories ? Math.round((prog.discovered_categories / prog.total_categories) * 100) : 0;

  return (
    <>
      <section className="cosmic-glass rounded-[24px] p-4">
        <div className="flex items-center justify-between mb-2">
          <h2 className="flex items-center gap-2 text-lg font-extrabold text-white glow-title">
            <BookOpen className="w-5 h-5 text-[#ffc83d]" /> สมุดสะสม EcoDex
          </h2>
          <span className="px-3 py-1 rounded-full bg-[#ffc83d] text-[#1c0b3d] text-xs font-extrabold">
            {prog.discovered_categories}/{prog.total_categories} หมวด
          </span>
        </div>
        <div className="w-full h-3.5 rounded-full bg-[#190a36] overflow-hidden mb-2 border border-[#a78bfa]/30">
          <div className="h-full rounded-full bg-gradient-to-r from-[#22c55e] via-[#a3e635] to-[#ffc83d] transition-all" style={{ width: `${pct}%` }} />
        </div>
        <p className="text-[11px] text-[#d8cef2]">รองรับผลิตภัณฑ์เบอร์ 5 ทั้งหมด 27 หมวด (+ รุ่นทางเลือกจริงจาก CSV 2 ของ กฟผ.)</p>

        <div className="flex items-center gap-2 mt-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#c4b5fd] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาประเภท ยี่ห้อ หรือรุ่น..."
              className="w-full h-[42px] pl-9 pr-3 rounded-xl border border-[#a78bfa]/40 bg-[#190a36]/80 text-white placeholder:text-[#c4b5fd]/65 text-sm outline-none focus:border-[#ffc83d]"
            />
          </div>
          <div className="relative shrink-0 max-w-[136px]">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="appearance-none h-[42px] pl-3 pr-7 rounded-xl border border-[#a78bfa]/40 text-xs font-bold bg-[#2b1358] text-white w-full outline-none focus:border-[#ffc83d]"
            >
              <option value="all" className="bg-[#1c0b3d] text-white">ทุกประเภท</option>
              {data?.categories.map((c) => (
                <option key={c} value={c} className="bg-[#1c0b3d] text-white">
                  {c}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-[#e9d5ff] pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 mt-2.5">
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
              className={`px-2.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap border transition ${
                filterStatus === f.id ? "bg-[#ffc83d] text-[#1c0b3d] border-[#ffc83d]" : "bg-[#2b1358] text-[#e9d5ff] border-[#a78bfa]/35"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </section>

      {!data ? (
        <div className="text-center py-12 text-sm text-[#e9d5ff]">กำลังโหลดสมุดสะสม...</div>
      ) : data.items.length === 0 ? (
        <div className="cosmic-glass rounded-[22px] p-8 text-center text-[#d8cef2] flex flex-col items-center gap-2">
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
              className={`rounded-[20px] p-3.5 text-center flex flex-col items-center gap-1.5 transition active:scale-[0.97] ${
                item.discovered ? "cosmic-light-card" : "cosmic-glass border-dashed opacity-90"
              }`}
            >
              <div
                className={`w-14 h-14 rounded-2xl grid place-items-center ${
                  item.discovered
                    ? "bg-gradient-to-br from-[#dcfce7] to-[#bae6fd] text-[#08783e]"
                    : "bg-[#1b0b3c] text-[#8b7eb3] border border-[#a78bfa]/25"
                }`}
              >
                <EcoIcon name={item.icon_name} className="w-6 h-6" />
              </div>
              <div className={`text-xs font-extrabold leading-snug line-clamp-2 ${item.discovered ? "text-[#1f0d45]" : "text-white"}`}>
                {item.model ? `${item.brand} ${item.model}` : item.category_th}
              </div>
              <div className={`text-[11px] ${item.discovered ? "text-[#4c3775]" : "text-[#c4b5fd]"}`}>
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
                <span className="px-2 py-0.5 rounded-full bg-[#ffc83d] text-[#1c0b3d] text-[10px] font-extrabold">รุ่น CSV 2</span>
              ) : item.data_status === "coming_soon" ? (
                <span className="px-2 py-0.5 rounded-full bg-[#4c1d95]/70 text-[#e9d5ff] text-[10px] font-bold">รอข้อมูล</span>
              ) : null}
            </button>
          ))}
        </div>
      )}

      {selected ? (
        <div
          className="fixed inset-0 z-[90] bg-[#0b041c]/75 flex items-center justify-center p-4"
          onClick={(e) => e.target === e.currentTarget && setSelected(null)}
        >
          <div className="w-full max-w-[420px] cosmic-light-card rounded-[26px] p-5 shadow-2xl animate-pop">
            <div className="flex items-center justify-between mb-2">
              <span className={`px-3 py-1 rounded-full text-xs font-bold ${selected.discovered ? "bg-[#dcfce7] text-[#08783e]" : "bg-[#ede9fe] text-[#5b2bb5]"}`}>
                {selected.discovered ? "ค้นพบแล้ว" : "ยังไม่ค้นพบ"}
              </span>
              <button type="button" onClick={() => setSelected(null)} className="w-9 h-9 rounded-full bg-[#ede9fe] text-[#1f0d45] grid place-items-center">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-center my-2">
              <div className="w-[72px] h-[72px] rounded-2xl grid place-items-center mx-auto mb-2 bg-gradient-to-br from-[#ede9fe] to-[#dcfce7] text-[#5b2bb5]">
                <EcoIcon name={selected.icon_name} className="w-8 h-8" />
              </div>
              <h3 className="text-lg font-extrabold text-[#1f0d45]">{selected.category_th}</h3>
              <p className="text-xs text-[#4c3775]">{selected.brand || selected.model ? `${selected.brand || ""} ${selected.model || ""}` : selected.category_en}</p>
            </div>
            <p className="text-sm text-[#1f0d45] my-2">{selected.description_th}</p>
            <div className="flex flex-wrap gap-3 p-3 rounded-2xl bg-[#ede9fe] text-xs text-[#1f0d45]">
              {selected.watt_reference ? <span>กำลังไฟ: <strong>{fmt(selected.watt_reference)} W</strong></span> : null}
              {selected.kwh_per_year_ref ? <span>พลังงาน: <strong>{fmt(selected.kwh_per_year_ref, 1)} kWh/ปี</strong></span> : null}
              {selected.baht_per_year_ref ? <span>ค่าไฟอ้างอิง: <strong>{fmt(selected.baht_per_year_ref, 0)} บาท/ปี</strong></span> : null}
            </div>
            <a href={selected.source_url} target="_blank" rel="noopener noreferrer" className="block text-[11px] text-[#5b2bb5] font-bold underline my-2.5">
              แหล่งอ้างอิง: {selected.source_note || "กฟผ."}
            </a>
            <div className="flex gap-2 mt-3">
              {!selected.discovered ? (
                <Link href="/scan" onClick={() => setSelected(null)} className="flex-1 py-3 rounded-2xl btn-3d-gold text-sm flex items-center justify-center gap-1.5">
                  <ScanLine className="w-4 h-4" /> ไปสแกนค้นหา
                </Link>
              ) : null}
              <button type="button" onClick={() => setSelected(null)} className="flex-1 py-3 rounded-2xl bg-[#ede9fe] text-[#3b0764] font-bold text-sm">
                ปิด
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
