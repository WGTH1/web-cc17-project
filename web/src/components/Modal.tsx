"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef } from "react";

let openDialogCount = 0;
let savedBodyOverflow: string | null = null;

/** Keeps focus inside an open dialog, closes it with Esc, and puts focus back afterwards. */
export function useDialog(open: boolean, onClose?: () => void) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    if (openDialogCount === 0) {
      savedBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    openDialogCount += 1;
    function key(e: KeyboardEvent) {
      if (e.key === "Escape") close.current?.();
      if (e.key !== "Tab" || !box.current) return;
      const items = [
        ...box.current.querySelectorAll<HTMLElement>(
          "a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),summary",
        ),
      ].filter((el) => el.offsetParent !== null);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      const at = document.activeElement;
      const outside = !box.current.contains(at);
      if (e.shiftKey && (at === first || at === box.current || outside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (at === last || outside)) {
        e.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      openDialogCount = Math.max(0, openDialogCount - 1);
      if (openDialogCount === 0) {
        document.body.style.overflow = savedBodyOverflow ?? "";
        savedBodyOverflow = null;
      }
      before?.focus?.();
    };
  }, [open]);
  return box;
}

export function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const id = useId();
  const box = useDialog(true, onClose);
  return (
    <div
      className="fixed inset-0 z-[95] bg-scrim/80 flex items-center justify-center p-3 sm:p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        tabIndex={-1}
        className="w-full max-w-[440px] max-h-[90dvh] overflow-y-auto paper rounded-2xl p-4 sm:p-5 animate-pop outline-none"
      >
        <div className="flex items-start justify-between gap-3 mb-2">
          <h2 id={id} className="text-lg font-bold pt-1.5">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="w-11 h-11 -mt-1 -mr-1 rounded-xl hover:bg-paper-2 grid place-items-center shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
