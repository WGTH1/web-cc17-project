"use client";

import { useEffect, useState } from "react";
import { ecoApi } from "@/lib/api";
import { GOAL_OPTIONS, HOME_TYPES } from "@/lib/format";
import { useApp } from "./AppContext";
import { useDialog } from "./Modal";

const DEFAULT_DEVICES = ["หลอดไฟ", "พัดลม", "ตู้เย็น (2 ประตู)"];
const DEFAULT_GOALS = ["ลดค่าไฟ", "เรียนรู้เรื่องพลังงาน"];

export function OnboardingModal() {
  const { showOnboarding, completeOnboarding, applianceOptions, user, refreshUser, toast } = useApp();
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [homeType, setHomeType] = useState("หอพัก");
  const [appliances, setAppliances] = useState<string[]>(DEFAULT_DEVICES);
  const [goals, setGoals] = useState<string[]>(DEFAULT_GOALS);
  const [saving, setSaving] = useState(false);
  const box = useDialog(showOnboarding);

  useEffect(() => {
    if (!showOnboarding || !user) return;
    setStep(0);
    setName(user.display_name && user.display_name !== "นักสำรวจพลังงาน" ? user.display_name : "");
    setHomeType(HOME_TYPES.includes(user.profile.home_type) ? user.profile.home_type : "หอพัก");
    setAppliances(user.appliances.length > 0 ? user.appliances.map((a) => a.appliance_th) : DEFAULT_DEVICES);
    setGoals(user.profile.goals.length > 0 ? user.profile.goals : DEFAULT_GOALS);
  }, [showOnboarding, user?.user_uuid]);

  if (!showOnboarding) return null;

  const choices =
    applianceOptions.length > 0
      ? applianceOptions.slice(0, 12)
      : [...DEFAULT_DEVICES, "เครื่องปรับอากาศ", "โทรทัศน์", "หม้อหุงข้าว", "เครื่องซักผ้า", "เครื่องทำน้ำอุ่น"];

  const toggle = (list: string[], item: string) =>
    list.includes(item) ? list.filter((x) => x !== item) : [...list, item];

  async function finish(skipped: boolean) {
    setSaving(true);
    try {
      await ecoApi.updateProfile({
        // What was typed on the first step is kept even when the rest is skipped.
        ...(name.trim() ? { display_name: name.trim() } : {}),
        home_type: homeType,
        ...(skipped ? {} : { goals, appliances: appliances.map((a) => ({ appliance_th: a, quantity: 1 })) }),
        onboarding_completed: true,
      });
      await refreshUser();
      completeOnboarding();
      toast("พร้อมแล้ว เริ่มจากสแกนเครื่องใช้สักเครื่อง");
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[100] bg-ground flex items-center justify-center p-3 sm:p-4">
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby="welcome-title"
        tabIndex={-1}
        className="w-full max-w-[460px] max-h-[94dvh] overflow-y-auto paper rounded-2xl p-4 sm:p-6 outline-none"
      >
        <p className="text-sm text-ink-soft mb-3">ขั้นที่ {step + 1} จาก 3</p>

        {step === 0 ? (
          <div>
            <div className="desk-art">
              ค่าไฟแพง
              <br />
              เริ่มลดตรงไหนดี?
            </div>
            <h2 id="welcome-title" className="text-xl font-bold">
              ยินดีต้อนรับสู่ EcoQuest
            </h2>
            <p className="text-ink-soft mt-1 mb-4">ถ่ายรูปเครื่องใช้ไฟฟ้า ดูค่าไฟ แล้วลองทำแผนลดไฟ 7 วัน</p>
            <label className="field-label mb-4">
              ชื่อที่ให้เรียก
              <input
                type="text"
                maxLength={40}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="เช่น มินต์"
                className="control"
              />
            </label>
            <fieldset className="mb-5">
              <legend className="text-sm font-semibold mb-2">ที่พักของคุณ</legend>
              <div className="flex flex-wrap gap-2">
                {HOME_TYPES.map((ht) => (
                  <button
                    key={ht}
                    type="button"
                    aria-pressed={homeType === ht}
                    onClick={() => setHomeType(ht)}
                    className="choice"
                  >
                    {ht}
                  </button>
                ))}
              </div>
            </fieldset>
          </div>
        ) : step === 1 ? (
          <div>
            <h2 id="welcome-title" className="text-xl font-bold">
              มีเครื่องใช้อะไรบ้าง
            </h2>
            <p className="text-ink-soft mt-1 mb-4">เราจะเลือกภารกิจเฉพาะของที่คุณมี ถ้าไม่เลือกแอร์ก็จะไม่มีภารกิจแอร์</p>
            <div className="flex flex-wrap gap-2 mb-5">
              {choices.map((ap) => (
                <button
                  key={ap}
                  type="button"
                  aria-pressed={appliances.includes(ap)}
                  onClick={() => setAppliances(toggle(appliances, ap))}
                  className="choice"
                >
                  {ap}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div>
            <h2 id="welcome-title" className="text-xl font-bold">
              อยากได้อะไรจาก EcoQuest
            </h2>
            <p className="text-ink-soft mt-1 mb-4">เลือกได้มากกว่าหนึ่งข้อ</p>
            <div className="flex flex-wrap gap-2 mb-4">
              {GOAL_OPTIONS.map((goal) => (
                <button
                  key={goal.id}
                  type="button"
                  aria-pressed={goals.includes(goal.id)}
                  onClick={() => setGoals(toggle(goals, goal.id))}
                  className="choice"
                >
                  {goal.label}
                </button>
              ))}
            </div>
            <p className="text-sm text-ink-soft mb-5">
              ข้อมูลผูกกับเบราว์เซอร์นี้ ถ้าล้างข้อมูลเว็บหรือเปลี่ยนเครื่องจะเริ่มใหม่ และไม่ต้องอัปโหลดบิลก็ใช้ได้
            </p>
          </div>
        )}

        <div className="flex gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => (step > 0 ? setStep(step - 1) : void finish(true))}
            className="btn-soft"
          >
            {step > 0 ? "ย้อนกลับ" : "ข้ามไปก่อน"}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => (step < 2 ? setStep(step + 1) : void finish(false))}
            className="btn-gold flex-1"
          >
            {step < 2 ? "ถัดไป" : saving ? "กำลังบันทึก…" : "เริ่มใช้งาน"}
          </button>
        </div>
      </div>
    </div>
  );
}
