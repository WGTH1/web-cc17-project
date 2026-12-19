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
  if (sf.includes("idea3")) return "ค่ามาตรฐาน GLS (กฟผ.)";
  if (sf.includes("idea4")) return "คลังพลังงานสะอาด กฟผ.";
  return sf;
}

export function evidenceBadgeClass(ev?: string | null): string {
  if (ev === "BILL_RECORDED" || ev === "PHOTO_SUPPORTED") return "bg-[#ddf5e6] text-[#08783e]";
  if (ev === "SELF_REPORTED") return "bg-[#fff3e0] text-[#b45309]";
  if (ev === "DISCOVERED") return "bg-[#e6f8ff] text-[#05668d]";
  return "bg-[#eff3f0] text-[#4d6b5b]";
}

export function evidenceLabel(ev?: string | null): string {
  const map: Record<string, string> = {
    DISCOVERED: "Discovered",
    SELF_REPORTED: "Self Reported",
    PHOTO_SUPPORTED: "Photo Supported",
    BILL_RECORDED: "Bill Recorded",
  };
  return (ev && map[ev]) || ev || "-";
}

export const HOME_TYPES = ["หอพัก", "คอนโด", "ทาวน์เฮาส์", "บ้านเดี่ยว", "อาคารพาณิชย์/ร้านค้า"];

export const GOAL_OPTIONS = [
  { id: "ลดค่าไฟ", label: "ลดค่าไฟ" },
  { id: "ลดคาร์บอน", label: "ลดคาร์บอน" },
  { id: "สะสมผลิตภัณฑ์", label: "สะสมผลิตภัณฑ์" },
  { id: "เรียนรู้เรื่องพลังงาน", label: "เรียนรู้เรื่องพลังงาน" },
];
