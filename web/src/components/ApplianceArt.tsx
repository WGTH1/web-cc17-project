/** Simple pictures of the appliances, in the mint colours of the mascot artwork. */
const body = "#c9f5e2";
const edge = "#7ad3b5";
const dark = "#1d6b62";
const glass = "#8fd8ff";

const ART: Record<string, React.ReactNode> = {
  "หลอด LED": (
    <>
      <circle cx="80" cy="66" r="62" fill="#ffe97a" opacity=".28" />
      <path d="M80 20a44 44 0 0 0-27 79c6 5 8 11 8 17h38c0-6 2-12 8-17A44 44 0 0 0 80 20Z" fill="#fff6c4" stroke="#ffd21e" strokeWidth="4" />
      <path d="M61 116h38v10H61zm3 14h32v9H64zm6 13h20l-5 8H75z" fill="#b9c5d8" />
      <path d="M62 48c4-9 10-13 18-14" stroke="#fff" strokeWidth="6" strokeLinecap="round" fill="none" />
    </>
  ),
  เครื่องปรับอากาศ: (
    <>
      <rect x="8" y="38" width="144" height="56" rx="14" fill={body} stroke={edge} strokeWidth="4" />
      <rect x="20" y="76" width="120" height="9" rx="4" fill={dark} />
      <circle cx="134" cy="54" r="4" fill="#52d726" />
      <path d="M44 108c-8 12 8 16 0 30m36-30c-8 12 8 16 0 30m36-30c-8 12 8 16 0 30" stroke={glass} strokeWidth="6" strokeLinecap="round" fill="none" />
    </>
  ),
  ตู้เย็น: (
    <>
      <rect x="38" y="8" width="84" height="142" rx="13" fill={body} stroke={edge} strokeWidth="4" />
      <path d="M38 58h84" stroke={edge} strokeWidth="4" />
      <path d="M52 28v18M52 72v34" stroke={dark} strokeWidth="6" strokeLinecap="round" />
      <rect x="86" y="72" width="22" height="26" rx="4" fill="#ffd21e" />
      <path d="M97 76l-6 10h5l-2 9 8-12h-5z" fill="#0e1a45" />
    </>
  ),
  โทรทัศน์: (
    <>
      <rect x="8" y="28" width="144" height="92" rx="10" fill={dark} />
      <rect x="16" y="36" width="128" height="76" rx="5" fill={glass} />
      <path d="M16 112l40-36 26 20 24-28 38 34v10z" fill="#63cf74" />
      <circle cx="46" cy="58" r="9" fill="#ffe97a" />
      <path d="M62 120h36l8 20H54z" fill={edge} />
    </>
  ),
  หม้อหุงข้าว: (
    <>
      <path d="M22 62h116v46a30 30 0 0 1-30 30H52a30 30 0 0 1-30-30z" fill={body} stroke={edge} strokeWidth="4" />
      <path d="M22 62a58 34 0 0 1 116 0z" fill={edge} />
      <rect x="68" y="18" width="24" height="12" rx="6" fill={dark} />
      <rect x="58" y="88" width="44" height="28" rx="8" fill={dark} />
      <circle cx="71" cy="102" r="5" fill="#ffd21e" />
      <path d="M82 102h13" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
    </>
  ),
  เครื่องซักผ้า: (
    <>
      <rect x="24" y="12" width="112" height="136" rx="14" fill={body} stroke={edge} strokeWidth="4" />
      <path d="M24 42h112" stroke={edge} strokeWidth="4" />
      <circle cx="80" cy="94" r="38" fill={dark} />
      <circle cx="80" cy="94" r="29" fill={glass} />
      <path d="M51 98c10-9 19 8 29 0s19-8 29 0a29 29 0 0 1-58 0z" fill="#3aa0e8" />
      <circle cx="42" cy="28" r="5" fill="#ffd21e" />
      <rect x="92" y="23" width="32" height="10" rx="5" fill={dark} />
    </>
  ),
  เครื่องทำน้ำอุ่น: (
    <>
      <rect x="36" y="10" width="88" height="106" rx="16" fill={body} stroke={edge} strokeWidth="4" />
      <circle cx="80" cy="74" r="20" fill={dark} />
      <path d="M80 60c9 9 11 14 11 18a11 11 0 0 1-22 0c0-4 2-9 11-18Z" fill="#ff9f3d" />
      <rect x="58" y="28" width="44" height="14" rx="5" fill={glass} />
      <path d="M62 116v20m36-20v20" stroke="#b9c5d8" strokeWidth="8" strokeLinecap="round" />
    </>
  ),
  ไมโครเวฟ: (
    <>
      <rect x="8" y="34" width="144" height="92" rx="12" fill={body} stroke={edge} strokeWidth="4" />
      <rect x="20" y="46" width="88" height="68" rx="8" fill={dark} />
      <ellipse cx="64" cy="98" rx="30" ry="7" fill={glass} />
      <path d="M46 92a18 14 0 0 1 36 0z" fill="#ffd21e" />
      <rect x="118" y="50" width="22" height="12" rx="4" fill={glass} />
      <circle cx="129" cy="80" r="8" fill={edge} />
      <circle cx="129" cy="102" r="8" fill={edge} />
    </>
  ),
  เตารีด: (
    <>
      <path d="M10 122c4-36 34-56 76-56h44l16 56z" fill={body} stroke={edge} strokeWidth="4" strokeLinejoin="round" />
      <path d="M6 122h144v12H6z" fill="#b9c5d8" />
      <path d="M62 66c4-22 18-30 38-30h26v30" fill="none" stroke={dark} strokeWidth="12" strokeLinejoin="round" />
      <circle cx="96" cy="96" r="11" fill="#ffd21e" />
    </>
  ),
  กาต้มน้ำไฟฟ้า: (
    <>
      <path d="M50 40h62l12 86H38z" fill={body} stroke={edge} strokeWidth="4" strokeLinejoin="round" />
      <path d="M52 52L26 42l16 40z" fill={edge} />
      <path d="M112 48c30 0 30 58 10 62" fill="none" stroke={dark} strokeWidth="11" />
      <rect x="32" y="126" width="98" height="14" rx="7" fill={dark} />
      <path d="M60 40c0-12 42-12 42 0z" fill={dark} />
      <path d="M78 70h14l-2 36H74z" fill={glass} />
    </>
  ),
  เครื่องฟอกอากาศ: (
    <>
      <rect x="40" y="14" width="80" height="134" rx="20" fill={body} stroke={edge} strokeWidth="4" />
      <circle cx="80" cy="54" r="22" fill={dark} />
      <path d="M68 54c6-9 18 9 24 0" stroke={glass} strokeWidth="5" strokeLinecap="round" fill="none" />
      <path d="M58 94h44M58 108h44M58 122h44" stroke={edge} strokeWidth="6" strokeLinecap="round" />
    </>
  ),
  เครื่องปั๊มน้ำ: (
    <>
      <rect x="18" y="58" width="78" height="60" rx="24" fill={body} stroke={edge} strokeWidth="4" />
      <circle cx="110" cy="88" r="32" fill={edge} />
      <circle cx="110" cy="88" r="16" fill={dark} />
      <path d="M110 56V30h26" fill="none" stroke="#b9c5d8" strokeWidth="13" />
      <path d="M38 62v52m18-56v60m18-60v60" stroke={edge} strokeWidth="4" />
      <path d="M22 130h120" stroke={dark} strokeWidth="12" strokeLinecap="round" />
    </>
  ),
};
const other = (
  <>
    <path d="M44 62h72v34a36 36 0 0 1-72 0z" fill={body} stroke={edge} strokeWidth="4" />
    <path d="M60 60V28m40 32V28" stroke="#b9c5d8" strokeWidth="11" strokeLinecap="round" />
    <path d="M80 132v20" stroke={dark} strokeWidth="11" strokeLinecap="round" />
    <path d="M84 70L66 96h13l-4 22 20-28H82z" fill="#ffd21e" />
  </>
);

export function ApplianceArt({ kind, className = "art" }: { kind: string; className?: string }) {
  if (kind === "พัดลม") return <img src="/assets/art/fan.webp" alt="" className={`${className} object-contain`} />;
  return (
    <svg viewBox="0 0 160 160" aria-hidden="true" className={className}>
      {ART[kind] ?? other}
    </svg>
  );
}
