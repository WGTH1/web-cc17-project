export function fmt(num: number | null | undefined, digits = 2): string {
  if (num === null || num === undefined || Number.isNaN(Number(num))) return "-";
  return Number(num).toLocaleString("th-TH", {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  });
}

export function shortSourceLabel(sf?: string | null): string {
  if (!sf) return "คลังความรู้ กฟผ.";
  if (sf.includes("idea1")) return "อ้างอิงคลังความรู้ กฟผ.";
  if (sf.includes("idea2")) return "ข้อมูลครัวเรือน กฟผ.";
  if (sf.includes("idea3")) return "ค่ามาตรฐาน กฟผ.";
  if (sf.includes("idea4")) return "คลังพลังงานสะอาด กฟผ.";
  return sf;
}

export function isEstimatedSource(source?: string | null): boolean {
  if (!source) return false;
  return source.startsWith("ประมาณจาก CSV") || source.startsWith("ค่าประมาณ กฟผ.");
}

export function formatSourceLabel(source?: string | null): string {
  if (!source) return "";
  return source
    .replace(/^ประมาณจาก CSV\s*\d+\s*·\s*/i, "ค่าประมาณ กฟผ. · ")
    .replace(/^ประมาณจาก CSV\s*\d+/i, "ค่าประมาณ กฟผ.")
    .replace(/\s*\(CSV\s*\d+\)/gi, " (ข้อมูล กฟผ.)");
}

export function evidenceBadgeClass(ev?: string | null): string {
  if (ev === "BILL_RECORDED" || ev === "PHOTO_SUPPORTED") return "bg-paper-2 text-brand";
  if (ev === "SELF_REPORTED") return "bg-warn text-warn-ink";
  if (ev === "DISCOVERED") return "bg-paper-2 text-brand";
  return "bg-paper-2 text-ink-soft";
}

export function evidenceLabel(ev?: string | null): string {
  const map: Record<string, string> = {
    DISCOVERED: "ค้นพบจากสแกน",
    SELF_REPORTED: "บอกเอง",
    PHOTO_SUPPORTED: "มีภาพประกอบ",
    BILL_RECORDED: "อ่านจากบิล",
  };
  return (ev && map[ev]) || ev || "-";
}

export function parseUtcDate(iso?: string | null): Date | null {
  if (!iso) return null;
  const trimmed = iso.trim();
  if (!trimmed) return null;
  // SQLite returns naive UTC ISO strings without trailing 'Z' or offset
  const hasZone = /([zZ]|[+-]\d{2}:?\d{2})$/.test(trimmed);
  const normalized = hasZone ? trimmed : `${trimmed}Z`;
  const d = new Date(normalized);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function fmtBangkokDate(iso?: string | null): string {
  const d = parseUtcDate(iso);
  if (!d) return (iso || "").slice(0, 10);
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

export function fmtBangkokDateTime(iso?: string | null): string {
  const d = parseUtcDate(iso);
  if (!d) return (iso || "").slice(0, 16).replace("T", " ");
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

export function todayBangkokMonth(): string {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
  }).format(new Date());
}

export const HOME_TYPES = ["หอพัก", "คอนโด", "ทาวน์เฮาส์", "บ้านเดี่ยว", "อาคารพาณิชย์/ร้านค้า"];

export const GOAL_OPTIONS = [
  { id: "ลดค่าไฟ", label: "ลดค่าไฟ" },
  { id: "ลดคาร์บอน", label: "ลดคาร์บอน" },
  { id: "สะสมผลิตภัณฑ์", label: "สะสมผลิตภัณฑ์" },
  { id: "เรียนรู้เรื่องพลังงาน", label: "เรียนรู้เรื่องพลังงาน" },
];
