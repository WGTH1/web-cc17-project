"use client";

import { ChevronRight, Flame, Gift, Lightbulb, PiggyBank, ScanLine } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useApp } from "@/components/AppContext";
import { ApplianceArt } from "@/components/ApplianceArt";
import { Flight } from "@/components/Flight";
import { Planet } from "@/components/Planet";
import { ecoApi } from "@/lib/api";
import { fmt, shortSourceLabel } from "@/lib/format";
import { useCountUp } from "@/lib/motion";
import { money, readRoom, total, type Room } from "@/lib/room";
import type { HomeResponse } from "@/lib/types";

/** Picture names follow the appliance types used in the room. */
const artKind = (target: string) =>
  target.includes("หลอด") ? "หลอด LED" : target.includes("ตู้เย็น") ? "ตู้เย็น" : target;

export default function HomePage() {
  const { setTotalXp, showOnboarding, sessionVersion } = useApp();
  const [data, setData] = useState<HomeResponse | null>(null);
  const [room, setRoom] = useState<Room>();
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const bill = data?.impact_preview.meter_bill ?? null;
  const est = data?.impact_preview.estimated;
  const saved = useCountUp(Math.abs(bill ? bill.saved_baht : (est?.baht ?? 0)));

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
  if (!data || !est) {
    return (
      <p role="status" className="py-20 text-center text-mist">
        กำลังโหลดข้อมูลวันนี้…
      </p>
    );
  }

  const { user, daily_goal: goal, streak, recommendation: rec, impact_preview: imp } = data;
  const { level } = user;
  const today = goal.display_completed;
  const remaining = Math.max(0, goal.target_count - today);
  const worse = !!bill && bill.saved_kwh < 0;
  const better = !!bill && bill.saved_kwh > 0;

  // The planet only reacts to things that happened: missions, the daily goal and real bills.
  const stage = Math.max(
    0,
    Math.min(3, 1 + (today > 0 ? 1 : 0) + (goal.bonus_claimed || est.kwh > 0 ? 1 : 0) + (better ? 1 : worse ? -1 : 0)),
  );
  const mood = goal.bonus_claimed ? "cheer" : today > 0 ? "happy" : worse ? "think" : better ? "happy" : "ready";
  const headline = goal.bonus_claimed
    ? "ครบเป้าหมายวันนี้แล้ว เยี่ยมมาก!"
    : today > 0
      ? "🚀 วันนี้ดาวของคุณสดใสขึ้นแล้ว!"
      : worse
        ? "บิลล่าสุดใช้ไฟเพิ่มขึ้น มาช่วยดาวให้กลับมาสดใสกัน"
        : "ทำภารกิจแรกของวันให้ดาวสดใสขึ้น";
  const next = goal.bonus_claimed
    ? `รับโบนัส ${goal.bonus_xp} XP ของวันนี้แล้ว`
    : remaining > 0
      ? `ทำอีก ${remaining} ภารกิจเพื่อรับ ${goal.bonus_xp} XP`
      : `เหลือภารกิจลงมือทำ 1 ข้อ เพื่อรับ ${goal.bonus_xp} XP`;

  return (
    <div className="grid lg:grid-cols-[1.05fr_1fr] gap-4 lg:gap-8 items-start">
      <section className="lg:sticky lg:top-20 min-w-0">
        <h1 className="text-3xl font-bold text-center">ดาวของฉัน</h1>
        <div className="max-w-[440px] mx-auto mt-2">
          <div className="flex items-center gap-3">
            <span className="rounded-full bg-raised px-3 py-1 font-bold whitespace-nowrap">Lv. {level.level}</span>
            <div
              className="xp-bar flex-1"
              role="progressbar"
              aria-label="XP ในเลเวลนี้"
              aria-valuenow={level.level_xp}
              aria-valuemin={0}
              aria-valuemax={level.level_span}
            >
              <i style={{ width: `${level.progress_pct}%` }} />
            </div>
            <span className="font-bold whitespace-nowrap tnum">
              {level.level_xp} / {level.level_span} XP
            </span>
          </div>
          <p className="text-sm text-mist text-center mt-1 tnum">
            อีก {Math.max(0, level.level_span - level.level_xp)} XP ถึงเลเวล {level.level + 1}
          </p>
        </div>
        <Planet stage={stage} mood={mood} />
        <div className="text-center mt-2">
          <p className="text-lg font-bold">{headline}</p>
          <p className="text-gold font-bold">{next}</p>
          <p className="text-xs text-mist mt-1">ดาวสดใสขึ้นเมื่อทำภารกิจหรือบิลลดลง และหม่นลงเมื่อบิลเพิ่มขึ้น</p>
        </div>
      </section>

      <div className="flex flex-col gap-3 min-w-0">
        <Link href="/scan" className="btn-gold w-full">
          <ScanLine className="w-6 h-6" /> สแกนเครื่องใช้ไฟฟ้า
        </Link>

        <Link href="/impact" className="paper rounded-[20px] p-4 flex items-center gap-4 hover:bg-paper-2">
          <PiggyBank className="w-11 h-11 shrink-0 text-brand" aria-hidden="true" />
          <span className="flex-1 min-w-0">
            {bill || est.baht > 0 ? (
              <>
                <span className="block font-bold">
                  {bill ? (worse ? "บิลล่าสุดจ่ายเพิ่ม" : "ประหยัดจากบิลล่าสุด") : "ประหยัดจากภารกิจ (ประมาณ)"}
                </span>
                <strong className={`block text-4xl leading-tight tnum ${worse ? "text-bad-ink" : "text-brand"}`}>
                  ฿{fmt(saved, bill ? 0 : 2)}
                </strong>
                <span className="block text-sm text-ink-soft tnum">
                  {bill
                    ? `รอบ ${bill.period_label} ${worse ? "ใช้เพิ่ม" : "ลดได้"} ${fmt(Math.abs(bill.saved_kwh), 1)} หน่วย`
                    : `${fmt(est.kwh, 2)} หน่วย และ ${fmt(est.co2_kg, 2)} kgCO₂e`}
                </span>
              </>
            ) : (
              <>
                <span className="block font-bold">เงินที่ประหยัดได้</span>
                <span className="block text-sm text-ink-soft">ทำภารกิจลดใช้ไฟหรือบันทึกบิล แล้วตัวเลขจะขึ้นที่นี่</span>
              </>
            )}
          </span>
          <ChevronRight className="w-5 h-5 shrink-0" />
        </Link>

        <Link href="/quests" className="paper rounded-[20px] p-4 block hover:bg-paper-2">
          <span className="flex items-center justify-between gap-3">
            <b className="text-xl">ภารกิจวันนี้</b>
            <b className="tnum">
              {today}/{goal.target_count}
            </b>
          </span>
          <span className="flex gap-1.5 mt-3" aria-hidden="true">
            {Array.from({ length: goal.target_count }, (_, i) => (
              <span key={i} className={`h-3 flex-1 rounded-full ${i < today ? "bg-brand" : "bg-paper-line"}`} />
            ))}
          </span>
          {streak.current_streak > 0 ? (
            <span className="flex items-center gap-1 mt-2 text-sm text-ink-soft">
              <Flame className="w-4 h-4" /> ทำต่อเนื่อง {streak.current_streak} วัน
            </span>
          ) : null}
        </Link>

        <div className="bg-paper-2 text-ink rounded-[20px] p-4">
          <Link
            href={rec.daily_mission_id ? `/quests#m${rec.daily_mission_id}` : "/quests"}
            className="flex items-center gap-3"
          >
            {rec.target_appliance ? (
              <ApplianceArt kind={artKind(rec.target_appliance)} className="w-14 h-14 shrink-0" />
            ) : (
              <Lightbulb className="w-11 h-11 shrink-0" fill="#ffd21e" />
            )}
            <span className="flex-1 min-w-0">
              <span className="block text-sm text-ink-soft">
                {rec.target_appliance ? `แนะนำเพราะคุณมี${rec.target_appliance}` : "แนะนำสำหรับวันนี้"}
              </span>
              <b className="block leading-snug">{rec.title}</b>
            </span>
            {rec.xp_reward > 0 ? (
              <span className="flex items-center gap-1 font-bold text-brand whitespace-nowrap tnum">
                <Gift className="w-5 h-5" /> +{rec.xp_reward} XP
              </span>
            ) : null}
          </Link>
          <a
            href={rec.source_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center min-h-11 -mb-2 text-xs text-ink-soft underline underline-offset-4"
          >
            ที่มา {shortSourceLabel(rec.source_file)}
          </a>
        </div>

        <Flight outfit={room?.outfit} />

        {room && room.items.length > 0 ? (
          <Link href="/room" className="room-line">
            <span>
              ทั้งห้องใช้ไฟประมาณ <b className="tnum">{money(total(room.items))} บาท/เดือน</b>
            </span>
            <span className="go">
              {room.plan ? `แผน 7 วัน ทำแล้ว ${room.plan.days.length} วัน` : "วางแผนลดค่าไฟ"}
              <ChevronRight className="w-4 h-4" />
            </span>
          </Link>
        ) : null}
        <p className="text-xs text-mist">
          คิดที่ {imp.constants.reference_price} บาท และ {imp.constants.emission_factor} kgCO₂e ต่อหน่วย จากข้อมูล กฟผ.
        </p>
      </div>
    </div>
  );
}
