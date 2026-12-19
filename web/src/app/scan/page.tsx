"use client";

import {
  AlertTriangle,
  Aperture,
  BookmarkPlus,
  BookOpen,
  Camera,
  Database,
  Flashlight,
  ImagePlus,
  RotateCcw,
  ShieldAlert,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { readLabel } from "@/lib/ocr";
import { Simulator } from "@/components/Simulator";
import { catalog, readRoom, Room, Catalog } from "@/lib/room";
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
  const linkedMissionId = searchParams.get("mission")
    ? Number(searchParams.get("mission"))
    : null;
  const { setTotalXp, showReward, toast, setLastScanVision, sessionVersion } =
    useApp();

  const mountedRef = useRef(true);
  const previewUrlRef = useRef<string | null>(null);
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

  const [applianceType, setApplianceType] = useState("");
  const [room, setRoom] = useState<Room | null>(null);
  const [data, setData] = useState<Catalog | null>(null);
  const [mode, setMode] = useState<"device" | "label">("device");
  const resultsRef = useRef<HTMLElement>(null);
  const [manual, setManual] = useState(false);
  const [failed, setFailed] = useState(false);
  const linkedDevice = useRef<{
    kind: string;
    brand: string;
    model: string;
  } | null>(null);
  const [detected, setDetected] = useState("");
  const [brand, setBrand] = useState("");
  const [model, setModel] = useState("");
  const [watt, setWatt] = useState("");
  const [hasLabel5, setHasLabel5] = useState("");
  const [stars, setStars] = useState("");

  useEffect(() => {
    mountedRef.current = true;
    let live = true;
    Promise.all([catalog(), readRoom()])
      .then(([cat, r]) => {
        if (live) {
          setData(cat);
          setRoom(r);
        }
      })
      .catch(() => setFailed(true));
    ecoApi
      .getEcoDex()
      .then((d) => {
        if (mountedRef.current)
          setDexText(
            `${d.progress.discovered_categories}/${d.progress.total_categories}`,
          );
      })
      .catch(() => undefined);
    return () => {
      live = false;
      mountedRef.current = false;
      stopCam();
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
    };
  }, [sessionVersion]);

  useEffect(() => {
    if ((manual || analysis) && matchMedia("(max-width:1023px)").matches)
      resultsRef.current?.scrollIntoView({ block: "start" });
  }, [manual, analysis]);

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
      toast("อุปกรณ์นี้ไม่รองรับการเปิดกล้องโดยตรง กดเลือกรูปแทนได้เลย", "error");
      return;
    }
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 960 },
        },
        audio: false,
      });
      if (!mountedRef.current) {
        s.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = s;
      const track = s.getVideoTracks()[0] || null;
      trackRef.current = track;
      if (videoRef.current) {
        videoRef.current.srcObject = s;
        await videoRef.current.play();
      }
      setManual(false);
      setCamActive(true);
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
      setPreviewUrl(null);
      setAnalysis(null);
      const caps =
        track && "getCapabilities" in track
          ? (track.getCapabilities() as { torch?: boolean })
          : {};
      setTorchSupported(Boolean(caps.torch));
    } catch (e) {
      const denied = (e as Error).name === "NotAllowedError";
      toast(
        denied
          ? "ยังไม่ได้อนุญาตให้ใช้กล้อง เปิดสิทธิ์ในเบราว์เซอร์ หรือกดเลือกรูปแทน"
          : "เปิดกล้องไม่ได้ กดเลือกรูปแทนได้เลย",
        "error",
      );
    }
  }

  async function toggleTorch() {
    if (!trackRef.current || !torchSupported) return;
    const next = !torchOn;
    try {
      await trackRef.current.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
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
        void processFile(
          new File([blob], `scan-${Date.now()}.jpg`, { type: "image/jpeg" }),
        );
      },
      "image/jpeg",
      0.86,
    );
  }

  async function processFile(file: File) {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    const nextUrl = URL.createObjectURL(file);
    previewUrlRef.current = nextUrl;
    setPreviewUrl(nextUrl);
    setManual(false);
    setAnalyzing(true);
    setAnalysis(null);
    try {
      const hint = await readLabel(file).catch(() => null);
      if (!mountedRef.current || previewUrlRef.current !== nextUrl) return;
      const res = await ecoApi.analyzeScan(file, mode, {
        ...hint,
        kind: hint?.kind || linkedDevice.current?.kind || "",
      });
      if (!mountedRef.current || previewUrlRef.current !== nextUrl) return;
      const vr = { ...res.vision_result };
      const vtype = (vr.appliance_type || "").trim();
      const vlow = vtype.toLowerCase();
      let matched = (data ? Object.keys(data.refs) : CATEGORIES).find(
        (c) => vtype && vtype.includes(c),
      );
      if (!matched && vtype) {
        if (vlow.includes("หลอด") || vlow.includes("led")) matched = "หลอด LED";
        else if (
          vlow.includes("แอร์") ||
          vlow.includes("ปรับอากาศ") ||
          vlow.includes("air")
        )
          matched = "เครื่องปรับอากาศ";
        else if (
          vlow.includes("ทีวี") ||
          vlow.includes("โทรทัศน์") ||
          vlow.includes("tv")
        )
          matched = "โทรทัศน์";
        else if (vlow.includes("ตู้เย็น") || vlow.includes("fridge"))
          matched = "ตู้เย็น";
        else if (vlow.includes("พัดลม") || vlow.includes("fan"))
          matched = "พัดลม";
      }
      const previous = linkedDevice.current;
      linkedDevice.current = null;
      if (previous && (!matched || previous.kind === matched)) {
        matched = previous.kind;
        vr.brand ||= previous.brand;
        vr.model ||= previous.model;
        vr.appliance_type ||= matched;
      }
      const normalizedRes = { ...res, vision_result: vr };
      setAnalysis(normalizedRes);
      setLastScanVision(vr);
      setDetected(matched || "");
      setApplianceType(matched || "");
      setBrand(vr.brand || "");
      setModel(vr.model || "");
      setWatt(vr.watt != null ? String(vr.watt) : "");
      setHasLabel5(
        vr.has_label5 === true
          ? "true"
          : vr.has_label5 === false
            ? "false"
            : "",
      );
      setStars(vr.label5_stars != null ? String(vr.label5_stars) : "");
    } catch (e) {
      setManual(true);
      setBrand("");
      setModel("");
      setWatt("");
      setApplianceType("");
      if (previewUrlRef.current === nextUrl) {
        URL.revokeObjectURL(nextUrl);
        previewUrlRef.current = null;
        setPreviewUrl(null);
      }
      toast((e as Error).message, "error");
    } finally {
      if (mountedRef.current) setAnalyzing(false);
    }
  }

  async function handleConfirm() {
    if (!analysis || confirming) return;
    if (
      watt !== "" &&
      (!Number.isFinite(Number(watt)) ||
        Number(watt) < 0 ||
        Number(watt) > 25000)
    ) {
      toast("กรุณาระบุกำลังไฟ (W) ระหว่าง 0 ถึง 25,000 W", "error");
      return;
    }
    setConfirming(true);
    try {
      const out = await ecoApi.confirmScan({
        idempotency_key: makeIdempotencyKey("scan"),
        appliance_type: applianceType,
        brand: brand.trim(),
        model: model.trim(),
        watt: watt !== "" ? Number(watt) : null,
        has_label5: hasLabel5 === "" ? null : hasLabel5 === "true",
        label5_stars:
          hasLabel5 === "true" && stars !== "" ? Number(stars) : null,
        image_sha256: analysis.anti_cheat.image_sha256,
        image_phash: analysis.anti_cheat.image_phash,
        is_duplicate_image: analysis.anti_cheat.is_duplicate_image,
        daily_mission_id: linkedMissionId,
      });
      setTotalXp(out.total_xp);
      const totalGain =
        (out.xp_awarded || 0) + (out.mission_result?.xp_awarded || 0);
      showReward({
        title: out.is_new_discovery ? "เก็บลง EcoDex แล้ว" : "มีใน EcoDex อยู่แล้ว",
        subtitle: out.verification_message,
        xpAwarded: totalGain,
        bonusXp: out.mission_result?.bonus_xp_awarded || 0,
        product: out.product,
        achievements: [
          ...(out.new_achievements || []),
          ...(out.mission_result?.new_achievements || []),
        ],
        extraNote: out.duplicate_image_blocked_xp
          ? "ภาพนี้เคยใช้แล้ว จึงไม่ได้ XP เพิ่ม"
          : out.carbon_note,
      });
      try {
        const dex = await ecoApi.getEcoDex();
        setDexText(
          `${dex.progress.discovered_categories}/${dex.progress.total_categories}`,
        );
      } catch {
        // Keep reward modal visible even if badge refresh fails transiently
      }
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setConfirming(false);
    }
  }

  const exact =
    analysis?.verification.status === "exact_model" &&
    detected === applianceType &&
    brand === analysis.vision_result.brand &&
    model === analysis.vision_result.model;

  return (
    <>
      <h1 className="font-bold text-2xl">สแกนดูค่าไฟ</h1>

      <div
        className={`grid grid-cols-1 gap-4 items-start ${analysis || manual ? "lg:grid-cols-[1.05fr_1fr]" : "max-w-[680px] mx-auto w-full"}`}
      >
        <section className="surface rounded-2xl p-3 sm:p-4 lg:sticky lg:top-20">
          <div className="scan-tabs">
            {(["device", "label"] as const).map((m) => (
              <button
                key={m}
                disabled={analyzing}
                aria-pressed={mode === m}
                onClick={() => {
                  setMode(m);
                  linkedDevice.current = null;
                }}
              >
                {m === "device" ? "ถ่ายตัวเครื่อง" : "อ่านฉลาก"}
              </button>
            ))}
          </div>
          <div className="camera-view relative w-full aspect-[4/3] max-h-[420px] bg-inset rounded-2xl overflow-hidden grid place-items-center border border-line">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={camActive ? "w-full h-full object-cover" : "hidden"}
            />
            {previewUrl ? (
              <img
                src={previewUrl}
                alt="ภาพที่สแกน"
                className="absolute inset-0 w-full h-full object-contain"
              />
            ) : null}
            {camActive && <div className="scan-brackets" />}
            {!camActive && !previewUrl && (
              <img
                className="absolute inset-0 w-full h-full object-cover"
                alt=""
                src={
                  mode === "label"
                    ? "/assets/inspect.jpeg"
                    : "/assets/smart.jpeg"
                }
              />
            )}

            {!camActive && !previewUrl ? (
              <div className="focus-tip">
                <Camera size={26} />
                <p className="font-bold text-sm">
                  {mode === "label"
                    ? "ถ่ายให้เห็นตัวเลข W หรือ kWh/ปี ชัดเจน"
                    : "ถ่ายให้เห็นทั้งเครื่อง"}
                </p>
                <p className="text-xs text-mist">
                  {mode === "label"
                    ? "หลีกเลี่ยงแสงสะท้อนและข้อมูลส่วนตัว"
                    : "ถ้าไม่เห็นวัตต์ ลองถ่ายป้ายด้านหลัง"}
                </p>
              </div>
            ) : null}
          </div>

          <fieldset
            disabled={analyzing}
            className="flex flex-wrap items-center justify-center gap-2 mt-3"
          >
            {!camActive ? (
              <button
                type="button"
                onClick={() => void startCam()}
                className="btn-gold"
              >
                <Camera className="w-4 h-4" /> เปิดกล้อง
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void captureFrame()}
                className="w-16 h-16 rounded-full bg-gold border-4 border-white text-on-gold grid place-items-center"
                aria-label="ถ่ายภาพ"
              >
                <Aperture className="w-7 h-7" />
              </button>
            )}
            {camActive && torchSupported ? (
              <button
                type="button"
                onClick={() => void toggleTorch()}
                aria-pressed={torchOn}
                className="choice inline-flex items-center gap-1"
              >
                <Flashlight className="w-4 h-4" /> ไฟฉาย
              </button>
            ) : null}
            {previewUrl ? (
              <button
                type="button"
                onClick={() => {
                  if (previewUrlRef.current) {
                    URL.revokeObjectURL(previewUrlRef.current);
                    previewUrlRef.current = null;
                  }
                  setPreviewUrl(null);
                  setAnalysis(null);
                  linkedDevice.current = null;
                }}
                className="btn-line"
              >
                <RotateCcw className="w-4 h-4" /> ถ่ายใหม่
              </button>
            ) : null}
            <label
              aria-disabled={analyzing}
              className={`btn-line has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-[#5fd0f5] ${analyzing ? "opacity-55 pointer-events-none" : ""}`}
            >
              <ImagePlus className="w-4 h-4" /> เลือกรูป
              <input
                type="file"
                accept="image/*"
                className="sr-only"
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
          </fieldset>
          {analysis && applianceType && mode === "device" && (
            <button
              className="btn-line mt-4 w-full"
              onClick={() => {
                linkedDevice.current = { kind: applianceType, brand, model };
                setMode("label");
                setAnalysis(null);
                setPreviewUrl(null);
                if (previewUrlRef.current)
                  URL.revokeObjectURL(previewUrlRef.current);
                previewUrlRef.current = null;
                window.scrollTo({ top: 0 });
              }}
            >
              ถ่ายป้ายของ{applianceType}เพิ่ม
            </button>
          )}
          <div className="eq mt-4">
            {!analysis && !manual && (
              <button
                disabled={analyzing}
                className="secondary"
                onClick={() => {
                  stopCam();
                  linkedDevice.current = null;
                  setManual(true);
                  setApplianceType("");
                  setBrand("");
                  setModel("");
                  setWatt("");
                }}
              >
                กรอกเองโดยไม่ใช้กล้อง
              </button>
            )}
            <small>
              ระบบอ่านป้ายในเครื่องคุณก่อน แล้วส่งรูปไปเทียบที่เซิร์ฟเวอร์ EcoQuest ถ้าข้อมูลไม่พอจะส่งรูปให้
              Gemini จึงไม่ควรถ่ายติดข้อมูลส่วนตัว
            </small>
            <div className="flex justify-between">
              <Link href="/room">ห้องของฉัน ({room?.items.length ?? 0})</Link>
              <Link href="/ecodex">สมุดสะสม {dexText}</Link>
            </div>
          </div>
          {linkedMissionId ? (
            <p className="text-sm text-mist mt-2">การสแกนนี้นับเป็นภารกิจสำรวจของวันนี้</p>
          ) : null}
        </section>

        {analyzing ? (
          <div role="status" className="surface rounded-2xl p-6 text-center">
            <p>กำลังอ่านตัวเลขและเทียบข้อมูล กฟผ. ครั้งแรกอาจใช้เวลาสักครู่</p>
          </div>
        ) : analysis || manual ? (
          <section
            ref={resultsRef}
            className="scroll-mt-20 surface rounded-2xl p-4 sm:p-5 animate-pop"
          >
            {analysis && (
              <>
                <h2 className="text-lg font-bold">
                  {exact ? "พบรุ่นนี้ในฐานข้อมูล กฟผ." : "ตรวจข้อมูลก่อนบันทึก"}
                </h2>
                <p className="text-sm text-mist mb-3">
                  {analysis.anti_cheat.is_duplicate_image
                    ? "ภาพนี้เคยใช้แล้ว บันทึกได้แต่ไม่ได้ XP"
                    : analysis.anti_cheat.discovery_cap_reached
                      ? "วันนี้ได้ XP จากการสแกนครบแล้ว"
                      : "บันทึกลง EcoDex ได้สูงสุด 10 XP"}
                </p>

                {analysis.error_message ? (
                  <div className="flex gap-2 p-3 rounded-xl bg-warn text-sm text-warn-ink mb-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{analysis.error_message}</span>
                  </div>
                ) : null}
                {analysis.anti_cheat.is_duplicate_image ? (
                  <div className="flex gap-2 p-3 rounded-xl bg-bad-soft text-sm text-bad-ink mb-2">
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{analysis.anti_cheat.note}</span>
                  </div>
                ) : null}
                <div className="flex gap-2 text-sm text-mist mb-3">
                  <Database className="w-4 h-4 shrink-0 mt-0.5 text-mist" />
                  <span>
                    {analysis.verification.message}{" "}
                    {analysis.provider === "OCR"
                      ? "(อ่านตัวหนังสือในเครื่องคุณ)"
                      : `(AI มั่นใจ ${Math.round(analysis.vision_result.confidence * 100)}%)`}
                  </span>
                </div>

                {analysis.vision_result.visible_evidence?.length > 0 && (
                  <p className="text-sm mb-3 break-words">
                    ข้อความที่อ่านได้:{" "}
                    {analysis.vision_result.visible_evidence
                      .slice(0, 4)
                      .join(", ")}
                  </p>
                )}
              </>
            )}
            <div className="paper rounded-2xl p-3.5 space-y-2.5 text-ink">
              <h2 className="font-bold text-lg">คำนวณค่าไฟ</h2>
              <label className="field-label">
                ประเภทเครื่องใช้
                <select
                  value={applianceType}
                  onChange={(e) => {
                    setApplianceType(e.target.value);
                    setWatt("");
                    if (applianceType) {
                      setBrand("");
                      setModel("");
                      setStars("");
                      setHasLabel5("");
                    }
                  }}
                  className="control"
                >
                  <option value="">เลือกเครื่องใช้ไฟฟ้า</option>
                  {(data ? Object.keys(data.refs) : CATEGORIES).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
              {failed && (
                <p>
                  โหลดข้อมูลไม่สำเร็จ{" "}
                  <button className="underline font-bold min-h-11" onClick={() => location.reload()}>
                    ลองอีกครั้ง
                  </button>
                </p>
              )}
              {applianceType && room && data && (
                <Simulator
                  key={applianceType}
                  kind={applianceType}
                  readBy={
                    analysis?.provider === "OCR"
                      ? "OCR ในเครื่อง"
                      : analysis?.provider?.startsWith("OCR +")
                        ? "OCR และ Gemini"
                        : "Gemini"
                  }
                  name={[applianceType, brand, model]
                    .filter(Boolean)
                    .join(" ")
                    .slice(0, 100)}
                  watt={
                    !detected || detected === applianceType
                      ? analysis?.vision_result.watt
                      : null
                  }
                  annual={
                    !detected || detected === applianceType
                      ? analysis?.vision_result.annual
                      : null
                  }
                  onPower={setWatt}
                  data={data}
                  room={room}
                  onSaved={setRoom}
                />
              )}
              {analysis && applianceType && (
                <details open={!!linkedMissionId}>
                  <summary className="cursor-pointer font-bold py-3">
                    เก็บลงสมุดสะสม EcoDex
                  </summary>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="field-label">
                      ยี่ห้อที่เห็นบนเครื่อง
                      <input
                        value={brand}
                        onChange={(e) => setBrand(e.target.value)}
                        placeholder="เช่น SAIJO DENKI"
                        className="control"
                      />
                    </label>
                    <label className="field-label">
                      รุ่น (ถ้ามี)
                      <input
                        value={model}
                        onChange={(e) => setModel(e.target.value)}
                        placeholder="เว้นว่างได้"
                        className="control"
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    <div className="text-sm py-2">
                      กำลังไฟ
                      <br />
                      {watt ? watt + " W" : "ไม่ระบุ"}
                    </div>
                    <label className="field-label">
                      ฉลากเบอร์ 5
                      <select
                        value={hasLabel5}
                        onChange={(e) => {
                          setHasLabel5(e.target.value);
                          setStars("");
                        }}
                        className="control"
                      >
                        <option value="">ไม่ระบุ</option>
                        <option value="true">มี</option>
                        <option value="false">ไม่มี</option>
                      </select>
                    </label>
                    <label className="field-label">
                      ดาวบนฉลาก
                      <select
                        disabled={hasLabel5 !== "true"}
                        value={stars}
                        onChange={(e) => setStars(e.target.value)}
                        className="control"
                      >
                        <option value="">ไม่ระบุ</option>
                        {[0, 1, 2, 3, 4, 5].map((s) => (
                          <option key={s} value={s}>
                            {s} ดาว
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <button
                    type="button"
                    disabled={confirming}
                    onClick={() => void handleConfirm()}
                    className="btn-gold w-full mt-3"
                  >
                    <BookmarkPlus className="w-5 h-5" />{" "}
                    {confirming ? "กำลังบันทึก…" : "บันทึกลง EcoDex"}
                  </button>
                </details>
              )}
            </div>
          </section>
        ) : null}
      </div>
    </>
  );
}

export default function ScanPage() {
  return (
    <Suspense
      fallback={
        <div className="text-center py-20 text-mist">
          กำลังเปิดหน้าสแกน...
        </div>
      }
    >
      <ScanInner />
    </Suspense>
  );
}
