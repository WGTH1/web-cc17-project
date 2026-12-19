"use client";

import { ScanLine } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useApp } from "@/components/AppContext";
import { EcoIcon } from "@/components/EcoIcon";
import { Modal } from "@/components/Modal";
import { ecoApi } from "@/lib/api";
import { fmt, fmtBangkokDate } from "@/lib/format";
import type { EcoDexProduct, EcoDexResponse } from "@/lib/types";

const FILTERS = [
  { id: "all", label: "ทั้งหมด" },
  { id: "discovered", label: "ค้นพบแล้ว" },
  { id: "undiscovered", label: "ยังไม่พบ" },
  { id: "verified_model", label: "รุ่นจริงจาก กฟผ." },
];

export default function EcoDexPage() {
  const { sessionVersion } = useApp();
  const [data, setData] = useState<EcoDexResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");
  const [selected, setSelected] = useState<EcoDexProduct | null>(null);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      ecoApi
        .getEcoDex({ search, category, filter_status: filterStatus })
        .then((res) => {
          if (!active) return;
          setData(res);
          setFailed(false);
        })
        .catch(() => {
          if (active) setFailed(true);
        });
    }, 200);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [search, category, filterStatus, sessionVersion, retry]);

  const prog = data?.progress;

  return (
    <>
      <div>
        <h1 className="text-2xl font-bold">สมุดสะสม EcoDex</h1>
        <p className="text-mist mt-1">
          {prog
            ? `เจอแล้ว ${prog.discovered_categories} จาก ${prog.total_categories} หมวดผลิตภัณฑ์เบอร์ 5 สแกนเครื่องใช้เพื่อเก็บเพิ่ม`
            : "สแกนเครื่องใช้เพื่อเก็บผลิตภัณฑ์เบอร์ 5 ให้ครบทุกหมวด"}
        </p>
        {prog ? (
          <div className="meter" aria-hidden="true">
            <i style={{ width: `${(prog.discovered_categories / Math.max(1, prog.total_categories)) * 100}%` }} />
          </div>
        ) : null}
      </div>

      <div className="grid sm:grid-cols-[1fr_240px] gap-3">
        <label className="field-label">
          ค้นหา
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ประเภท ยี่ห้อ หรือรุ่น"
            className="control"
          />
        </label>
        <label className="field-label">
          ประเภท
          <select value={category} onChange={(e) => setCategory(e.target.value)} className="control">
            <option value="all">ทุกประเภท</option>
            {data?.categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={filterStatus === f.id}
            onClick={() => setFilterStatus(f.id)}
            className="choice"
          >
            {f.label}
          </button>
        ))}
      </div>

      {failed ? (
        <div role="alert" className="surface rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3">
          <p>{data ? "โหลดผลค้นหาล่าสุดไม่ได้ รายการด้านล่างเป็นของเดิม" : "โหลดสมุดสะสมไม่ได้"}</p>
          <button type="button" onClick={() => setRetry((n) => n + 1)} className="btn-gold">
            ลองใหม่
          </button>
        </div>
      ) : null}

      {!data ? (
        failed ? null : (
          <p role="status" className="py-16 text-center text-mist">
            กำลังโหลดสมุดสะสม…
          </p>
        )
      ) : data.items.length === 0 ? (
        <div className="py-12 text-center">
          <p className="text-mist">ไม่มีรายการที่ตรงกับที่เลือก</p>
          <button
            type="button"
            onClick={() => {
              setSearch("");
              setCategory("all");
              setFilterStatus("all");
            }}
            className="btn-line mt-3"
          >
            ล้างตัวกรอง
          </button>
        </div>
      ) : (
        <ul className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-5">
          {data.items.map((item) => (
            <li key={item.id} className="border-b border-line">
              <button
                type="button"
                onClick={() => setSelected(item)}
                className="w-full min-h-[72px] flex items-center gap-3 py-3 px-2 -mx-2 rounded-xl text-left hover:bg-surface transition-colors"
              >
                <span
                  className={`w-11 h-11 rounded-xl grid place-items-center shrink-0 ${
                    item.discovered ? "bg-paper text-brand" : "bg-surface text-mist"
                  }`}
                >
                  <EcoIcon name={item.icon_name} className="w-6 h-6" />
                </span>
                <span className="min-w-0">
                  <span className="block font-semibold leading-snug">
                    {item.model ? [item.brand, item.model].filter(Boolean).join(" ") : item.category_th}
                  </span>
                  <span className={`block text-sm ${item.discovered ? "text-lime" : "text-mist"}`}>
                    {item.discovered
                      ? `เจอเมื่อ ${fmtBangkokDate(item.discovered_at)}`
                      : item.model
                        ? item.category_th
                        : "ยังไม่เจอ"}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm text-mist">หมวดผลิตภัณฑ์ตามฉลากเบอร์ 5 ส่วนรุ่นจริงอ้างอิงจากข้อมูลครัวเรือนตัวอย่างของ กฟผ.</p>

      {selected ? (
        <Modal
          title={selected.model ? [selected.brand, selected.model].filter(Boolean).join(" ") : selected.category_th}
          onClose={() => setSelected(null)}
        >
          <p className="text-sm text-ink-soft">
            {selected.category_th} {selected.discovered ? "เจอแล้ว" : "ยังไม่เจอ"}
            {selected.label5_stars ? ` ฉลากเบอร์ 5 ระดับ ${selected.label5_stars} ดาว` : ""}
          </p>
          <p className="my-3">{selected.description_th}</p>
          <dl className="divide-y divide-paper-line tnum">
            {[
              ["กำลังไฟอ้างอิง", selected.watt_reference, "วัตต์", 2],
              ["ใช้ไฟ", selected.kwh_per_year_ref, "หน่วย/ปี", 1],
              ["ค่าไฟอ้างอิง", selected.baht_per_year_ref, "บาท/ปี", 0],
            ].map(([label, value, unit, digits]) =>
              value ? (
                <div key={String(label)} className="flex justify-between gap-3 py-2">
                  <dt>{label}</dt>
                  <dd className="font-bold">
                    {fmt(Number(value), Number(digits))} {unit}
                  </dd>
                </div>
              ) : null,
            )}
          </dl>
          <a
            href={selected.source_url}
            target="_blank"
            rel="noopener noreferrer"
            className="block text-sm text-brand font-semibold underline underline-offset-4 my-4"
          >
            ที่มา: {selected.source_note || "กฟผ."}
          </a>
          {!selected.discovered ? (
            <Link href="/scan" className="btn-gold w-full">
              <ScanLine className="w-5 h-5" /> ไปสแกน
            </Link>
          ) : null}
        </Modal>
      ) : null}
    </>
  );
}
