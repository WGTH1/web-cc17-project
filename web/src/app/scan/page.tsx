"use client";

import {
  AlertTriangle,
  Aperture,
  BookmarkPlus,
  BookOpen,
  Camera,
  ChevronLeft,
  Database,
  Flashlight,
  ImagePlus,
  RotateCcw,
  ShieldAlert,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { useApp } from "@/components/AppContext";
import { ecoApi, makeIdempotencyKey } from "@/lib/api";
import type { ScanAnalyzeResponse } from "@/lib/types";

const CATEGORIES = [
  "หลอด LED",
  "เครื่องปรับอากาศ",
  "พัดลม",
  "ตู้เย็น",
  "โทรทัศน์",
  "หม้อหุงข้าว",
  "เครื่องซักผ้า",
  "เครื่องทำน้ำอุ่น",
  "ไมโครเวฟ",
  "เตารีด",
  "กาต้มน้ำไฟฟ้า",
  "เครื่องฟอกอากาศ",
  "เครื่องปั๊มน้ำ",
];

function ScanInner() {
  const searchParams = useSearchParams();
  const linkedMissionId = searchParams.get("mission") ? Number(searchParams.get("mission")) : null;
  const { setTotalXp, showReward, toast, setLastScanVision } = useApp();

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);

  const [dexText, setDexText] = useState("0/27");
  const [camActive, setCamActive] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<ScanAnalyzeResponse | null>(null);
  const [confirming, setConfirming] = useState(false);

  const [applianceType, setApplianceType] = useState("หลอด LED");
  const [brand, setBrand] = useState("");
  const [model, setModel] = useState("");
  const [watt, setWatt] = useState("");
  const [hasLabel5, setHasLabel5] = useState("");
  const [stars, setStars] = useState("");

  useEffect(() => {
    ecoApi
      .getEcoDex()
      .then((d) => setDexText(`${d.progress.discovered_categories}/${d.progress.total_categories}`))
      .catch(() => undefined);
    return () => {
      stopCam();
    };
  }, []);

  function stopCam() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    trackRef.current = null;
    setCamActive(false);
    setTorchOn(false);
    setTorchSupported(false);
  }

  async function startCam() {
    stopCam();
    if (!navigator.mediaDevices?.getUserMedia) {
      toast("อุปกรณ์นี้ไม่รองรับการเปิดกล้องโดยตรง กรุณาอัปโหลดรูปภาพแทน", "error");
      return;
    }
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 960 } },
        audio: false,
      });
      streamRef.current = s;
      const track = s.getVideoTracks()[0] || null;
      trackRef.current = track;
      if (videoRef.current) {
        videoRef.current.srcObject = s;
        await videoRef.current.play();
      }
      setCamActive(true);
      setPreviewUrl(null);
      setAnalysis(null);
      const caps = track && "getCapabilities" in track ? (track.getCapabilities() as { torch?: boolean }) : {};
      setTorchSupported(Boolean(caps.torch));
    } catch (e) {
      toast((e as Error).message || "เปิดกล้องไม่สำเร็จ กรุณาใช้ปุ่มอัปโหลดรูป", "error");
    }
  }

  async function toggleTorch() {
    if (!trackRef.current || !torchSupported) return;
    const next = !torchOn;
    try {
      await trackRef.current.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setTorchOn(next);
    } catch {
      setTorchOn(false);
    }
  }

  async function captureFrame() {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const scale = Math.min(1, 1024 / v.videoWidth);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(v.videoWidth * scale);
    canvas.height = Math.round(v.videoHeight * scale);
    canvas.getContext("2d")?.drawImage(v, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        stopCam();
        void processFile(new File([blob], `scan-${Date.now()}.jpg`, { type: "image/jpeg" }));
      },
      "image/jpeg",
      0.86
    );
  }

  async function processFile(file: File) {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(URL.createObjectURL(file));
    setAnalyzing(true);
    setAnalysis(null);
    try {
      const res = await ecoApi.analyzeScan(file);
      setAnalysis(res);
      setLastScanVision(res.vision_result);
      const vr = res.vision_result;
      const matched = CATEGORIES.find((c) => vr.appliance_type && vr.appliance_type.includes(c));
      if (matched) setApplianceType(matched);
      setBrand(vr.brand || "");
      setModel(vr.model || "");
      setWatt(vr.watt != null ? String(vr.watt) : "");
      setHasLabel5(vr.has_label5 === true ? "true" : vr.has_label5 === false ? "false" : "");
      setStars(vr.label5_stars != null ? String(vr.label5_stars) : "");
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleConfirm() {
    if (!analysis) return;
    setConfirming(true);
    try {
      const out = await ecoApi.confirmScan({
        idempotency_key: makeIdempotencyKey("scan"),
        appliance_type: applianceType,
        brand: brand.trim(),
        model: model.trim(),
        watt: watt !== "" ? Number(watt) : null,
        has_label5: hasLabel5 === "" ? null : hasLabel5 === "true",
        label5_stars: stars !== "" ? Number(stars) : null,
        image_sha256: analysis.anti_cheat.image_sha256,
        image_phash: analysis.anti_cheat.image_phash,
        is_duplicate_image: analysis.anti_cheat.is_duplicate_image,
        daily_mission_id: linkedMissionId,
      });
      setTotalXp(out.total_xp);
      const totalGain = (out.xp_awarded || 0) + (out.mission_result?.xp_awarded || 0);
      showReward({
        title: out.is_new_discovery ? "ค้นพบไอเทมใหม่!" : "ดูข้อมูลสำเร็จ",
        subtitle: out.verification_message,
        xpAwarded: totalGain,
        bonusXp: out.mission_result?.bonus_xp_awarded || 0,
        product: out.product,
        achievements: [...(out.new_achievements || []), ...(out.mission_result?.new_achievements || [])],
        extraNote: out.duplicate_image_blocked_xp ? "ภาพนี้ถูกตรวจพบว่าซ้ำ จึงบันทึกเพื่อเรียนรู้โดยไม่เพิ่ม XP" : out.carbon_note,
      });
      const dex = await ecoApi.getEcoDex();
      setDexText(`${dex.progress.discovered_categories}/${dex.progress.total_categories}`);
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setConfirming(false);
    }
  }

  return (
    <>
      <div className="flex items-center justify-between">
        <Link href="/" className="w-10 h-10 rounded-full bg-white/90 grid place-items-center text-[#2e1065] shadow-md">
          <ChevronLeft className="w-5 h-5" />
        </Link>
        <h2 className="font-display font-black text-2xl text-white glow-title">EcoDex</h2>
        <span className="px-3.5 py-1 rounded-full bg-[#3a1c72]/90 border border-[#a78bfa]/50 text-[#ffeb7a] text-xs font-extrabold">
          {dexText}
        </span>
      </div>

      <div className={`grid grid-cols-1 gap-4 items-start ${analysis ? "lg:grid-cols-[1.05fr_1fr]" : "max-w-[680px] mx-auto w-full"}`}>
      <section className="cosmic-glass rounded-[26px] p-3 sm:p-4">
        <div className="relative w-full aspect-[4/3] max-h-[420px] bg-[#0f0624] rounded-[20px] overflow-hidden grid place-items-center border border-[#a78bfa]/30">
          <video ref={videoRef} autoPlay playsInline muted className={camActive ? "w-full h-full object-cover" : "hidden"} />
          {previewUrl ? <img src={previewUrl} alt="ภาพที่สแกน" className="w-full h-full object-cover" /> : null}
          <div className="scan-brackets" />
          {!camActive && !previewUrl ? (
            <div className="text-[#f3ecff] text-center p-6 flex flex-col items-center gap-2 relative z-10">
              <Camera className="w-8 h-8 text-[#ffc83d]" />
              <p className="font-bold text-sm">สแกนฉลากประหยัดไฟเบอร์ 5</p>
              <p className="text-xs text-[#c4b5fd]">เปิดกล้องหลังหรืออัปโหลดภาพ (HTTPS / localhost)</p>
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2 mt-3">
          {!camActive ? (
            <button type="button" onClick={() => void startCam()} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl btn-3d-gold text-xs">
              <Camera className="w-4 h-4" /> เปิดกล้อง
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void captureFrame()}
              className="w-16 h-16 rounded-full bg-[#ffc83d] border-4 border-white text-[#1c0b3d] grid place-items-center shadow-[0_0_24px_rgba(255,200,61,0.65)]"
              aria-label="ถ่ายภาพ"
            >
              <Aperture className="w-7 h-7" />
            </button>
          )}
          {camActive && torchSupported ? (
            <button
              type="button"
              onClick={() => void toggleTorch()}
              className={`inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-bold border ${
                torchOn ? "bg-[#ffc83d] text-[#1c0b3d]" : "bg-[#3a1c72] text-white border-[#a78bfa]/40"
              }`}
            >
              <Flashlight className="w-4 h-4" /> ไฟฉาย
            </button>
          ) : null}
          {previewUrl ? (
            <button
              type="button"
              onClick={() => {
                setPreviewUrl(null);
                setAnalysis(null);
              }}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#3a1c72] text-white text-xs font-bold border border-[#a78bfa]/40"
            >
              <RotateCcw className="w-4 h-4" /> ถ่ายใหม่
            </button>
          ) : null}
          <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#3a1c72] border border-[#7dd3fc]/60 text-[#7dd3fc] text-xs font-bold cursor-pointer">
            <ImagePlus className="w-4 h-4" /> อัปโหลดรูป
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  stopCam();
                  void processFile(f);
                }
                e.target.value = "";
              }}
            />
          </label>
        </div>
        <p className="text-[11px] text-[#c4b5fd] text-center mt-2">
          สถานะ <strong>DISCOVERED</strong> · {linkedMissionId ? "เชื่อมกับภารกิจสำรวจวันนี้" : "ไม่นับเป็นการลดคาร์บอนโดยอัตโนมัติ"}
        </p>
      </section>

      {analyzing ? (
        <div className="cosmic-glass rounded-[24px] p-6 text-center">
          <img src="/assets/space-bird-jetpack.png" alt="กำลังวิเคราะห์" className="w-24 mx-auto animate-float mb-2" />
          <p className="text-sm font-bold text-white">AI Vision กำลังตรวจสอบภาพและค้นหาในฐานข้อมูล กฟผ....</p>
        </div>
      ) : analysis ? (
        <section className="cosmic-glass rounded-[26px] p-4 sm:p-5 relative z-10 animate-pop">
          <div className="flex items-center gap-3 mb-3">
            <img src="/assets/space-bird-earth.png" alt="น้องคูเอส" className="w-20 shrink-0" />
            <div>
              <h3 className="text-base font-extrabold text-white glow-title">
                {analysis.verification.status === "exact_model" ? "พบรุ่นในฐานข้อมูล กฟผ.!" : "ตรวจสอบข้อมูลก่อนบันทึก"}
              </h3>
              <div className="flex flex-wrap gap-1.5 mt-1">
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                    analysis.verification.status === "exact_model" ? "bg-[#a3e635] text-[#073d25]" : "bg-[#ffc83d] text-[#1c0b3d]"
                  }`}
                >
                  {analysis.verification.status === "exact_model" ? "ตรวจสอบรุ่นสำเร็จ" : "ต้องยืนยันข้อมูล"}
                </span>
                {analysis.anti_cheat.is_duplicate_image ? (
                  <span className="px-2.5 py-0.5 rounded-full bg-[#ef4444] text-white text-[11px] font-bold">ภาพซ้ำ</span>
                ) : (
                  <span className="px-2.5 py-0.5 rounded-full bg-[#ffeb7a] text-[#1c0b3d] text-[11px] font-extrabold">+10 XP</span>
                )}
              </div>
            </div>
          </div>

          {analysis.error_message ? (
            <div className="flex gap-2 p-3 rounded-2xl bg-[#fff6d8] border border-[#ffe08a] text-xs text-[#5c3b00] font-semibold mb-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{analysis.error_message}</span>
            </div>
          ) : null}
          {analysis.anti_cheat.is_duplicate_image ? (
            <div className="flex gap-2 p-3 rounded-2xl bg-[#fee2e2] text-xs text-[#7f1d1d] mb-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{analysis.anti_cheat.note}</span>
            </div>
          ) : null}
          <div className="flex gap-2 p-2.5 rounded-2xl bg-[#1b0b3c]/80 border border-[#a78bfa]/35 text-xs text-[#e9d5ff] mb-3">
            <Database className="w-4 h-4 shrink-0 mt-0.5 text-[#7dd3fc]" />
            <span>
              {analysis.verification.message} ({analysis.provider}, {Math.round(analysis.vision_result.confidence * 100)}%)
            </span>
          </div>

          <div className="cosmic-light-card rounded-2xl p-3.5 space-y-2.5">
            <div>
              <label className="block text-xs font-bold text-[#1f0d45] mb-1">ประเภทอุปกรณ์</label>
              <select value={applianceType} onChange={(e) => setApplianceType(e.target.value)} className="w-full min-h-[42px] px-3 rounded-xl border border-[#c4b5fd] bg-white text-sm">
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-bold text-[#1f0d45] mb-1">ยี่ห้อ (ไม่เดา)</label>
                <input value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="เช่น SAIJO DENKI" className="w-full min-h-[42px] px-3 rounded-xl border border-[#c4b5fd] bg-white text-sm" />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#1f0d45] mb-1">รุ่น (ถ้ามี)</label>
                <input value={model} onChange={(e) => setModel(e.target.value)} placeholder="เว้นว่างได้" className="w-full min-h-[42px] px-3 rounded-xl border border-[#c4b5fd] bg-white text-sm" />
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <div className="col-span-2 sm:col-span-1">
                <label className="block text-xs font-bold text-[#1f0d45] mb-1">กำลังไฟ (W)</label>
                <input type="number" value={watt} onChange={(e) => setWatt(e.target.value)} className="w-full min-h-[42px] px-2.5 rounded-xl border border-[#c4b5fd] bg-white text-sm" />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#1f0d45] mb-1">เบอร์ 5</label>
                <select value={hasLabel5} onChange={(e) => setHasLabel5(e.target.value)} className="w-full min-h-[42px] px-2 rounded-xl border border-[#c4b5fd] bg-white text-sm">
                  <option value="">ไม่ระบุ</option>
                  <option value="true">มี</option>
                  <option value="false">ไม่มี</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#1f0d45] mb-1">ดาว</label>
                <select value={stars} onChange={(e) => setStars(e.target.value)} className="w-full min-h-[42px] px-2 rounded-xl border border-[#c4b5fd] bg-white text-sm">
                  <option value="">ไม่ระบุ</option>
                  {[0, 1, 2, 3, 4, 5].map((s) => (
                    <option key={s} value={s}>
                      {s} ดาว
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <button type="button" disabled={confirming} onClick={() => void handleConfirm()} className="w-full min-h-[50px] rounded-2xl btn-3d-gold text-sm flex items-center justify-center gap-2 disabled:opacity-60">
              <BookmarkPlus className="w-5 h-5" /> {confirming ? "กำลังบันทึก..." : "ยืนยันและบันทึกลง EcoDex"}
            </button>
          </div>
        </section>
      ) : (
        <Link href="/ecodex" className="w-full md:max-w-[420px] md:mx-auto min-h-[56px] rounded-[20px] btn-3d-gold text-base flex items-center justify-center gap-2">
          <BookOpen className="w-5 h-5 stroke-[2.5]" /> ดูสมุดสะสม ({dexText})
        </Link>
      )}
      </div>
    </>
  );
}

export default function ScanPage() {
  return (
    <Suspense fallback={<div className="text-center py-12 text-sm text-[#e9d5ff]">กำลังเปิดหน้าสแกน...</div>}>
      <ScanInner />
    </Suspense>
  );
}
