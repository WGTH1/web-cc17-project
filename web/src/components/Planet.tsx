export type Mood = "ready" | "happy" | "cheer" | "think";

const SPARKS = [
  { left: "6%", top: "34%" },
  { left: "58%", top: "84%" },
  { left: "44%", top: "6%" },
  { left: "90%", top: "70%" },
];
const STAGE_TEXT = ["ดาวหม่นและมีหมอกควัน", "ดาวเริ่มฟื้นตัว", "ดาวสดใส", "ดาวสว่างเต็มที่"];
const MOOD_TEXT = { ready: "คูเอสพร้อมลุย", happy: "คูเอสดีใจ", cheer: "คูเอสฉลอง", think: "คูเอสกำลังคิด" };

export function Planet({ stage, mood }: { stage: number; mood: Mood }) {
  return (
    <div className="planet mt-2" data-stage={stage} role="img" aria-label={`${STAGE_TEXT[stage]} ${MOOD_TEXT[mood]}`}>
      <img src="/assets/art/planet.webp" alt="" className="world" />
      {stage === 0 ? (
        <>
          <span className="smog" style={{ left: "2%", top: "40%" }} />
          <span className="smog" style={{ left: "24%", top: "66%" }} />
        </>
      ) : null}
      {stage >= 2
        ? SPARKS.slice(0, stage === 3 ? 4 : 2).map((p, i) => (
            <span key={i} className="spark" style={{ ...p, animationDelay: `${i * 0.5}s` }} />
          ))
        : null}
      <img src={`/assets/art/${mood}.webp`} alt="" className={`bird floaty ${mood}`} />
    </div>
  );
}
