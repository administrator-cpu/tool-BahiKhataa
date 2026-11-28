"use client";

import { useEffect } from "react";
import { X } from "lucide-react";

/** Glass dialog used across the app. Esc or a click on the dimmed area closes it. */
export default function ModalWrapper({ title, subtitle, onClose, children, width = 448 }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[rgba(24,24,27,0.28)] p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="bk-glass bk-glass-solid relative flex max-h-[calc(100vh-32px)] w-full flex-col gap-4 overflow-y-auto rounded-[26px] p-6"
        style={{ maxWidth: width }}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="m-0 text-[19px] font-bold tracking-[-0.01em] text-[#0A0A0A]">{title}</h2>
            {subtitle ? <p className="mt-1 text-[13px] text-[#71717A]">{subtitle}</p> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/80 text-[#3F3F46] shadow-[inset_0_0_0_1px_rgba(10,10,10,0.07)] transition-transform duration-200 hover:rotate-90 hover:text-[#0A0A0A]"
          >
            <X size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
