"use client";

import { ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { ecoApi } from "@/lib/api";
import { GOAL_OPTIONS, HOME_TYPES } from "@/lib/format";
import { useApp } from "./AppContext";

export function OnboardingModal() {
  const { showOnboarding, completeOnboarding, applianceOptions, user, refreshUser, toast } = useApp();
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [homeType, setHomeType] = useState("หอพัก");
  const [appliances, setAppliances] = useState<string[]>(["หลอดไฟ", "พัดลม", "ตู้เย็น (2 ประตู)"]);
  const [goals, setGoals] = useState<string[]>(["ลดค่าไฟ", "เรียนรู้เรื่องพลังงาน"]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!showOnboarding || !user) return;
    setStep(0);
    setName(user.display_name && user.display_name !== "นักสำรวจพลังงาน" ? user.display_name : "");
    setHomeType(HOME_TYPES.includes(user.profile.home_type) ? user.profile.home_type : "หอพัก");
    if (user.appliances.length > 0) {
      setAppliances(user.appliances.map((a) => a.appliance_th));
    } else {
      setAppliances(["หลอดไฟ", "พัดลม", "ตู้เย็น (2 ประตู)"]);
    }
    if (user.profile.goals.length > 0) {
      setGoals(user.profile.goals);
    } else {
      setGoals(["ลดค่าไฟ", "เรียนรู้เรื่องพลังงาน"]);
    }
  }, [showOnboarding, user?.user_uuid]);

  if (!showOnboarding) return null;

  const choices =
    applianceOptions.length > 0
      ? applianceOptions.slice(0, 12)
      : ["หลอดไฟ", "เครื่องปรับอากาศ", "พัดลม", "ตู้เย็น (2 ประตู)", "โทรทัศน์", "หม้อหุงข้าว", "เครื่องซักผ้า", "เครื่องทำน้ำอุ่น"];

  const toggleItem = (list: string[], setList: (next: string[]) => void, item: string) => {
    setList(list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  };

  async function finish(skipped: boolean) {
    setSaving(true);
    try {
      const payload = skipped
        ? { onboarding_completed: true }
        : {
            display_name: name.trim() || "นักสำรวจอวกาศ",
            home_type: homeType,
            goals,
            appliances: appliances.map((a) => ({ appliance_th: a, quantity: 1 })),
            onboarding_completed: true,
          };
      await ecoApi.updateProfile(payload);
      await refreshUser();
      completeOnboarding();
      toast(skipped ? "พร้อมทะยานสู่ EcoQuest!" : "บันทึกโปรไฟล์เรียบร้อย เริ่มภารกิจกันเลย!");
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[100] bg-gradient-to-b from-[#160930] via-[#2b1058] to-[#120826] flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-[460px] max-h-[92dvh] overflow-y-auto cosmic-light-card rounded-[26px] sm:rounded-[28px] p-4 sm:p-6 shadow-2xl animate-pop">
        <div className="flex gap-1.5 mb-4">
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className={`flex-1 h-1.5 rounded-full ${i <= step ? "bg-[#5b2bb5]" : "bg-[#e2d9f3]"}`}
            />
          ))}
        </div>

        {step === 0 ? (
          <div>
            <div className="text-center">
              <div className="desk-art">ค่าไฟแพง<br/>เริ่มลดตรงไหนดี?</div>
              <span className="text-[11px] font-black tracking-wider text-[#5b2bb5] uppercase">CLICK CAMP 17</span>
              <h2 className="text-xl font-extrabold text-[#1f0d45]">ยินดีต้อนรับสู่ EcoQuest!</h2>
              <p className="text-sm text-[#4c3775] mt-1 mb-4">ถ่ายรูปเครื่องใช้ไฟฟ้า เช็กค่าไฟ แล้วลองทำภารกิจลดค่าไฟ 7 วัน</p>
            </div>
            <div className="mb-3">
              <label className="block text-xs font-bold text-[#1f0d45] mb-1">ตั้งชื่อนักบินอวกาศของคุณ</label>
              <input
                type="text"
                maxLength={40}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="เช่น กัปตันมินต์"
                className="w-full min-h-[44px] px-3 rounded-2xl border border-[#c4b5fd] bg-white text-[#1f0d45] text-sm outline-none focus:border-[#5b2bb5]"
              />
            </div>
            <label className="block text-xs font-bold text-[#1f0d45] mb-1.5">ประเภทที่อยู่อาศัย</label>
            <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2 mb-4">
              {HOME_TYPES.map((ht) => (
                <button
                  key={ht}
                  type="button"
                  onClick={() => setHomeType(ht)}
                  className={`px-3 py-2.5 rounded-2xl border text-xs font-bold transition ${
                    homeType === ht
                      ? "bg-[#ede9fe] border-[#5b2bb5] text-[#5b2bb5]"
                      : "bg-white border-[#ddd6fe] text-[#1f0d45]"
                  }`}
                >
                  {ht}
                </button>
              ))}
            </div>
          </div>
        ) : step === 1 ? (
          <div>
            <h2 className="text-lg font-extrabold text-[#1f0d45]">เลือกเครื่องใช้ไฟฟ้าที่มีอยู่</h2>
            <p className="text-xs text-[#4c3775] mb-3">AI จะเลือกภารกิจให้ตรงของจริง (ถ้าไม่เลือกแอร์ จะไม่เสนอภารกิจแอร์)</p>
            <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2 mb-4">
              {choices.map((ap) => {
                const active = appliances.includes(ap);
                return (
                  <button
                    key={ap}
                    type="button"
                    onClick={() => toggleItem(appliances, setAppliances, ap)}
                    className={`px-2.5 py-2.5 rounded-2xl border text-xs font-bold transition ${
                      active
                        ? "bg-[#ede9fe] border-[#5b2bb5] text-[#5b2bb5]"
                        : "bg-white border-[#ddd6fe] text-[#1f0d45]"
                    }`}
                  >
                    {ap}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div>
            <h2 className="text-lg font-extrabold text-[#1f0d45]">เป้าหมายพลังงานของคุณ</h2>
            <p className="text-xs text-[#4c3775] mb-3">เลือกได้มากกว่า 1 ข้อ</p>
            <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2 mb-3">
              {GOAL_OPTIONS.map((g) => {
                const active = goals.includes(g.id);
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => toggleItem(goals, setGoals, g.id)}
                    className={`px-3 py-3 rounded-2xl border text-xs font-bold transition ${
                      active
                        ? "bg-[#ede9fe] border-[#5b2bb5] text-[#5b2bb5]"
                        : "bg-white border-[#ddd6fe] text-[#1f0d45]"
                    }`}
                  >
                    {g.label}
                  </button>
                );
              })}
            </div>
            <div className="flex gap-2 items-start p-3 rounded-2xl bg-[#ede9fe] border border-[#c4b5fd] text-xs text-[#3b0764] mb-4">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
              <span>ข้อมูลเก็บแยกตามบัญชีผู้เล่น ไม่บังคับอัปโหลดบิลค่าไฟ</span>
            </div>
          </div>
        )}

        <div className="flex gap-2">
          {step > 0 ? (
            <button
              type="button"
              onClick={() => setStep((s) => s - 1)}
              className="px-4 py-3 rounded-2xl bg-[#ede9fe] text-[#3b0764] font-bold text-sm"
            >
              ย้อนกลับ
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={() => void finish(true)}
              className="px-4 py-3 rounded-2xl bg-[#ede9fe] text-[#3b0764] font-bold text-sm"
            >
              เริ่มใช้งานเลย
            </button>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={() => (step < 2 ? setStep((s) => s + 1) : void finish(false))}
            className="flex-1 py-3 rounded-2xl btn-3d-gold text-sm disabled:opacity-60"
          >
            {step < 2 ? (step===0?"ตั้งค่าโปรไฟล์":"ถัดไป") : saving ? "กำลังบันทึก..." : "ปล่อยยานเลย!"}
          </button>
        </div>
      </div>
    </div>
  );
}
