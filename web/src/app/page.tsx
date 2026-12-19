"use client";

import { ChevronRight, ScanLine, Sofa } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useApp } from "@/components/AppContext";
import { Flight } from "@/components/Flight";
import { readRoom, Room, total, money } from "@/lib/room";
import { ecoApi } from "@/lib/api";
import { fmt, shortSourceLabel } from "@/lib/format";
import type { HomeResponse } from "@/lib/types";

export default function HomePage() {
  const { setTotalXp, openCoach, showOnboarding, sessionVersion } = useApp();
  const [data, setData] = useState<HomeResponse | null>(null);
  const [room, setRoom] = useState<Room>();
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    if (showOnboarding) return;
    let active = true;
    setError(null);
    readRoom()
      .then((r) => {
        if (active) setRoom(r);
      })
      .catch(() => {
        if (active) setRoom(undefined);
      });
    ecoApi
      .getHome()
      .then((res) => {
        if (!active) return;
        setData(res);
        setTotalXp(res.user.level.total_xp);
      })
      .catch((e) => {
        if (active) setError((e as Error).message);
      });
    return () => {
      active = false;
    };
  }, [setTotalXp, showOnboarding, sessionVersion, reloadTick]);

  if (error) {
    return (
      <div role="alert" className="surface rounded-2xl p-6 flex flex-col items-center gap-3 text-center">
        <p>{error}</p>
        <button type="button" onClick={() => setReloadTick((t) => t + 1)} className="btn-gold">
          ลองใหม่
        </button>
      </div>
    );
  }

  if (!data) {
    return (
      <p role="status" className="py-20 text-center text-mist">
        กำลังโหลดข้อมูลวันนี้…
      </p>
    );
  }

  const { user, daily_goal: goal, streak, recommendation: rec, impact_preview: imp, ecodex_progress: dex } = data;
  const remaining = Math.max(0, goal.target_count - goal.display_completed);
  const bill = imp.meter_bill;

  return (
    <>
      <section className="launch">
        <div className="brief">
          <h1>รู้ค่าไฟของเครื่องใช้แต่ละชิ้นจากรูปถ่าย</h1>
          <p>ถ่ายป้ายกำลังไฟ ดูว่าเดือนละกี่บาท แล้วลองลดเวลาใช้ก่อนลงมือจริง</p>
          <div className="actions">
            <Link href="/scan" className="btn-gold">
              <ScanLine className="w-5 h-5" /> สแกนเครื่องใช้ไฟฟ้า
            </Link>
            <Link href="/room" className="btn-line">
              <Sofa className="w-5 h-5" /> ห้องของฉัน
            </Link>
          </div>
        </div>
      </section>

      {room && room.items.length > 0 && (
        <Link href="/room" className="room-line">
          <span>
            ทั้งห้องใช้ไฟประมาณ <b className="tnum">{money(total(room.items))} บาท/เดือน</b>
          </span>
          <span className="go">
            {room.plan ? `แผน 7 วัน ทำแล้ว ${room.plan.days.length} วัน` : "วางแผนลดค่าไฟ"}
            <ChevronRight className="w-4 h-4" />
          </span>
        </Link>
      )}

      <section className="paper rounded-2xl p-4 sm:p-6 grid md:grid-cols-2 gap-5 md:gap-8">
        <div>
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-xl font-bold">เป้าหมายวันนี้</h2>
            <span className="font-bold tnum">
              {goal.display_completed} จาก {goal.target_count}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5 my-3" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className={`h-2.5 rounded-full ${i < goal.display_completed ? "bg-brand" : "bg-paper-line"}`}
              />
            ))}
          </div>
          <p className="text-sm text-ink-soft">
            {goal.bonus_claimed
              ? `รับโบนัส ${goal.bonus_xp} XP ของวันนี้แล้ว`
              : remaining > 0
                ? `ทำอีก ${remaining} ภารกิจ รับโบนัส ${goal.bonus_xp} XP`
                : `เหลือภารกิจลงมือทำ 1 ข้อ เพื่อรับโบนัส ${goal.bonus_xp} XP`}
          </p>
          <p className="text-sm text-ink-soft">
            {user.display_name} เลเวล {user.level.level}
            {streak.current_streak > 0 ? ` ทำต่อเนื่อง ${streak.current_streak} วัน` : ""}
          </p>
        </div>
        <div className="flex flex-col gap-3 justify-between border-t md:border-t-0 md:border-l border-paper-line pt-4 md:pt-0 md:pl-8">
          <div>
            <h3 className="font-bold">{rec.title}</h3>
            <p className="text-sm mt-1">
              <a
                href={rec.source_url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-brand font-semibold underline underline-offset-4"
              >
                {shortSourceLabel(rec.source_file)}
              </a>
              <span className="text-ink-soft"> หรือ </span>
              <button
                type="button"
                onClick={openCoach}
                className="text-brand font-semibold underline underline-offset-4"
              >
                ถามคูเอสต่อ
              </button>
            </p>
          </div>
          <Link href="/quests" className="btn-soft">
            เลือกภารกิจวันนี้
          </Link>
        </div>
      </section>

      <section className="surface rounded-2xl p-4 sm:p-6">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-lg font-bold">ผลประหยัดจากภารกิจ</h2>
          <Link
            href="/impact"
            className="text-sm font-bold text-gold underline underline-offset-4 whitespace-nowrap"
          >
            ดูผลทั้งหมด
          </Link>
        </div>
        {imp.estimated.kwh > 0 ? (
          <p className="mt-2 tnum">
            ประมาณ <strong className="text-lime text-xl">{fmt(imp.estimated.kwh, 2)} หน่วย</strong> คิดเป็น{" "}
            {fmt(imp.estimated.baht, 2)} บาท และ {fmt(imp.estimated.co2_kg, 2)} kgCO₂e
          </p>
        ) : (
          <p className="mt-2 text-mist">ยังไม่มี ทำภารกิจข้อที่บอกหน่วยไฟ แล้วตัวเลขจะขึ้นที่นี่</p>
        )}
        {bill ? (
          <p className="mt-1 text-sm text-mist tnum">
            บิลรอบ {bill.period_label} {bill.reduction_percent >= 0 ? "ลดลง" : "เพิ่มขึ้น"}{" "}
            {fmt(Math.abs(bill.reduction_percent), 2)}% ({fmt(Math.abs(bill.saved_kwh), 1)} หน่วย)
          </p>
        ) : null}
        <p className="mt-3 text-xs text-mist">
          คิดที่ {imp.constants.reference_price} บาท และ {imp.constants.emission_factor} kgCO₂e ต่อหน่วย
          จากข้อมูล กฟผ.
        </p>
      </section>

      <Flight outfit={room?.outfit} />

      <div className="grid sm:grid-cols-2 gap-3">
        <Link href="/ecodex" className="room-line">
          <span>
            สมุดสะสม EcoDex{" "}
            <b className="tnum">
              {dex.discovered}/{dex.total_categories}
            </b>
          </span>
          <ChevronRight className="w-5 h-5" />
        </Link>
        <Link href="/demo-impact" className="room-line">
          <span>ผลวิเคราะห์ 30 ครัวเรือนของ กฟผ.</span>
          <ChevronRight className="w-5 h-5" />
        </Link>
      </div>
    </>
  );
}
