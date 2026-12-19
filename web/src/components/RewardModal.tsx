"use client";

import Link from "next/link";
import { evidenceLabel, fmt } from "@/lib/format";
import { useCountUp } from "@/lib/motion";
import { useApp } from "./AppContext";
import { Modal } from "./Modal";

function Gained({ xp }: { xp: number }) {
  const shown = useCountUp(xp, 900);
  return (
    <div className="win-art">
      <span className="tnum" aria-label={`ได้ ${xp} XP`}>
        +{Math.round(shown)} XP
      </span>
      {Array.from({ length: 10 }, (_, i) => (
        <i
          key={i}
          aria-hidden="true"
          style={
            {
              "--x": `${Math.round(Math.cos((i / 10) * 2 * Math.PI) * 150)}px`,
              "--y": `${Math.round(Math.sin((i / 10) * 2 * Math.PI) * 70)}px`,
              animationDelay: `${(i % 3) * 0.12}s`,
            } as React.CSSProperties
          }
        />
      ))}
      <img src="/assets/art/cheer.webp" alt="" className="floaty" />
    </div>
  );
}

export function RewardModal() {
  const { reward, closeReward } = useApp();
  if (!reward) return null;

  const prod = reward.product;
  const stars = prod?.label5_stars ?? 0;
  const gained = reward.xpAwarded + (reward.bonusXp || 0);

  return (
    <Modal title={reward.title} onClose={closeReward}>
      {gained > 0 ? <Gained xp={gained} /> : null}
      {reward.subtitle ? <p>{reward.subtitle}</p> : null}
      {reward.bonusXp ? <p className="text-sm text-ink-soft">รวมโบนัสประจำวัน {reward.bonusXp} XP แล้ว</p> : null}
      {reward.extraNote ? <p className="text-sm text-ink-soft mt-1">{reward.extraNote}</p> : null}

      {prod ? (
        <div className="border-t border-paper-line mt-3 pt-3 text-sm">
          <h3 className="font-bold text-base">{prod.category_th}</h3>
          {prod.brand || prod.model ? (
            <p>
              {prod.brand} {prod.model}
            </p>
          ) : null}
          {stars > 0 ? <p>ฉลากเบอร์ 5 ระดับ {stars} ดาว</p> : null}
          {prod.watt_reference ? <p>กำลังไฟอ้างอิง {fmt(prod.watt_reference)} วัตต์</p> : null}
          {prod.baht_per_year_ref ? <p>ค่าไฟอ้างอิงประมาณ {fmt(prod.baht_per_year_ref, 0)} บาท/ปี</p> : null}
          {prod.source_url ? (
            <a
              href={prod.source_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block text-brand font-semibold underline underline-offset-4 mt-1"
            >
              ที่มา: {prod.source_note || "กฟผ."}
            </a>
          ) : null}
        </div>
      ) : null}

      {reward.impact ? (
        <p className="border-t border-paper-line mt-3 pt-3 tnum">
          ลดไฟได้ประมาณ <strong className="text-brand">{fmt(reward.impact.saved_kwh, 3)} หน่วย</strong> คิดเป็น{" "}
          {fmt(reward.impact.saved_baht, 2)} บาท และ {fmt(reward.impact.saved_co2_kg, 3)} kgCO₂e{" "}
          <span className="text-sm text-ink-soft">({evidenceLabel(reward.impact.evidence_level)})</span>
        </p>
      ) : null}

      {reward.achievements && reward.achievements.length > 0 ? (
        <div className="border-t border-paper-line mt-3 pt-3 text-sm">
          <h3 className="font-bold">ได้ความสำเร็จใหม่</h3>
          <ul>
            {reward.achievements.map((a) => (
              <li key={a.code}>
                {a.title} +{a.xp_bonus} XP
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="flex gap-2 mt-5">
        {prod ? (
          <Link href="/ecodex" onClick={closeReward} className="btn-soft flex-1">
            ดูสมุดสะสม
          </Link>
        ) : null}
        <button type="button" onClick={closeReward} className="btn-gold flex-1">
          ตกลง
        </button>
      </div>
    </Modal>
  );
}
