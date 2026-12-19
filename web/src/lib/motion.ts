import { useEffect, useRef, useState } from "react";

const KEY = "ecoquest_motion_v1";

/** The player's own switch in the profile page. The system setting is handled in CSS as well. */
export function motionOn() {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}
export function applyMotion(on = motionOn()) {
  document.documentElement.dataset.motion = on ? "on" : "off";
}
export function setMotion(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    // Private windows may refuse storage; the choice then lasts until reload.
  }
  applyMotion(on);
}
const still = () =>
  typeof window === "undefined" ||
  document.documentElement.dataset.motion === "off" ||
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Counts from the number on screen to the new one. */
export function useCountUp(value: number, ms = 750) {
  const [shown, setShown] = useState(0);
  const at = useRef(0);
  useEffect(() => {
    // A hidden tab gets no animation frames, so show the final number at once.
    if (still() || document.hidden || !Number.isFinite(value)) {
      at.current = value;
      setShown(value);
      return;
    }
    const from = at.current;
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      at.current = t === 1 ? value : from + (value - from) * (1 - (1 - t) ** 3);
      setShown(at.current);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    // Safety net: never leave a half-counted price on screen.
    const done = setTimeout(() => {
      at.current = value;
      setShown(value);
    }, ms + 250);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(done);
    };
  }, [value, ms]);
  return shown;
}
