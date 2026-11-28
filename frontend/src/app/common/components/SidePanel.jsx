"use client";

import { useEffect, useRef } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { X } from "lucide-react";

/**
 * Right-hand sheet that slides over the dashboard.
 * `footer` stays pinned under the scrolling body. Esc or a click on the dimmed area closes it.
 */
export default function SidePanel({ open, onClose, eyebrow, eyebrowIcon: EyebrowIcon, title, subtitle, footer, children }) {
  const reduce = useReducedMotion();
  const panelRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === "Escape" && onClose && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // Move focus into the sheet so keyboard users land on the form
    const t = setTimeout(() => panelRef.current?.querySelector("input, button, textarea")?.focus(), 60);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
      clearTimeout(t);
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50">
          <motion.button
            type="button"
            aria-label="Close panel"
            onClick={onClose}
            className="absolute inset-0 cursor-default bg-[rgba(24,24,27,0.22)]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
          />
          <motion.aside
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className="absolute bottom-3 right-3 top-3 flex w-[min(600px,calc(100vw-24px))] flex-col overflow-hidden rounded-[28px] bg-white shadow-[0_30px_80px_rgba(10,10,10,0.18),0_4px_14px_rgba(10,10,10,0.06)]"
            initial={reduce ? { opacity: 0 } : { x: 48, opacity: 0 }}
            animate={reduce ? { opacity: 1 } : { x: 0, opacity: 1 }}
            exit={reduce ? { opacity: 0 } : { x: 48, opacity: 0 }}
            transition={reduce ? { duration: 0.15 } : { type: "spring", duration: 0.42, bounce: 0.25 }}
          >
            <div className="flex items-start justify-between gap-4 px-8 pb-5 pt-7">
              <div>
                {eyebrow ? (
                  <p className="mb-1.5 flex items-center gap-1.5 text-[12px] font-semibold text-[#71717A]">
                    {EyebrowIcon ? <EyebrowIcon size={14} strokeWidth={2.4} className="text-[#E85002]" /> : null}
                    {eyebrow}
                  </p>
                ) : null}
                <h2 className="m-0 text-[26px] font-bold leading-8 tracking-[-0.02em] text-[#0A0A0A]">{title}</h2>
                {subtitle ? <p className="mt-1.5 text-[14px] text-[#71717A]">{subtitle}</p> : null}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/70 text-[#3F3F46] shadow-[inset_1px_1px_0_#fff,inset_0_0_0_1px_rgba(10,10,10,0.07)] transition-transform duration-200 hover:rotate-90 hover:text-[#0A0A0A]"
              >
                <X size={18} />
              </button>
            </div>
            {children}
            {footer}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}

/** Pinned footer: note on the left, actions on the right. */
export function PanelFooter({ note, noteIcon: NoteIcon, children }) {
  return (
    <div className="flex items-center justify-between gap-4 border-t border-[#F4F4F5] bg-[#FCFCFC] py-[18px] pl-8 pr-6">
      <p className="m-0 flex items-center gap-2 text-[13px] text-[#71717A]">
        {NoteIcon ? <NoteIcon size={16} /> : null}
        {note}
      </p>
      <div className="flex items-center gap-1.5">{children}</div>
    </div>
  );
}

/** Primary save button: orange when ready, grey while disabled. */
export function SaveButton({ disabled, isLoading, icon: Icon, children, ...props }) {
  return (
    <button
      type="submit"
      disabled={disabled || isLoading}
      className="flex h-[46px] items-center gap-2 rounded-full bg-[#E85002] px-[22px] text-[14px] font-semibold text-[#0A0A0A] transition-[transform,filter] duration-200 hover:brightness-105 active:scale-95 disabled:cursor-not-allowed disabled:bg-[#F4F4F5] disabled:text-[#A1A1AA] disabled:hover:brightness-100 disabled:active:scale-100"
      {...props}
    >
      {isLoading ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" /> : Icon ? <Icon size={16} /> : null}
      {children}
    </button>
  );
}

/** "Saved" screen shown inside a panel after success. */
export function PanelSuccess({ title, children, onAgain, onDone, doneLabel }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3.5 p-8 text-center">
      <span aria-hidden="true" className="grid h-16 w-16 place-items-center rounded-full bg-[#F0FDF4] text-[#15803D] shadow-[inset_0_0_0_1px_#BBF7D0]">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
      </span>
      <h3 className="m-0 text-[22px] font-bold tracking-[-0.01em] text-[#0A0A0A]">{title}</h3>
      <p className="m-0 max-w-[380px] text-[14px] leading-relaxed text-[#71717A]">{children}</p>
      <div className="mt-2 flex gap-2">
        <button type="button" onClick={onAgain} className="h-11 rounded-full px-4 text-[14px] font-semibold text-[#71717A] transition-colors hover:text-[#0A0A0A]">Add another</button>
        <button type="button" onClick={onDone} className="h-11 rounded-full bg-[#F4F4F5] px-5 text-[14px] font-semibold text-[#0A0A0A] shadow-[inset_0_0_0_1px_#E4E4E7]">{doneLabel}</button>
      </div>
    </div>
  );
}
