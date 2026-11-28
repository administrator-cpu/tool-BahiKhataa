"use client";

import React, { useState } from "react";
import { Eye, EyeOff, RefreshCw, ShieldCheck, Users } from "lucide-react";
import toast from "react-hot-toast";

import SidePanel, { PanelFooter, PanelSuccess, SaveButton } from "@/app/common/components/SidePanel";
import { authService } from "@/app/modules/auth/auth.service";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const BLANK = { fullName: "", email: "", password: "", role: "sales" };
const ROLES = [
  { id: "sales", title: "Sales agent", tag: "Maker", desc: "Views their assigned portfolio and logs payments from the field." },
  { id: "admin", title: "Administrator", tag: "Checker", desc: "Full access to the global ledger, invoicing and payment approvals." },
];
const STRENGTH = ["Too short", "Weak", "Fair", "Good", "Strong"];

function strength(pw) {
  let s = 0;
  if (pw.length >= 8) s++;
  if (pw.length >= 12) s++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++;
  if (/[0-9]/.test(pw) && /[^A-Za-z0-9]/.test(pw)) s++;
  return pw.length < 8 ? Math.min(s, 1) : s;
}

function generatePassword() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%&*";
  const arr = new Uint32Array(14);
  window.crypto.getRandomValues(arr);
  return Array.from(arr, (n) => chars[n % chars.length]).join("");
}

/** Add user side panel: name, work email, temporary password and access role. */
export default function AddUserSheet({ open, onClose }) {
  const [form, setForm] = useState(BLANK);
  const [showPw, setShowPw] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [saved, setSaved] = useState(null);

  const set = (name, value) => setForm((p) => ({ ...p, [name]: value }));
  const reset = () => {
    setForm(BLANK);
    setShowPw(false);
    setSaved(null);
  };
  const close = () => {
    reset();
    onClose();
  };

  const emailOk = EMAIL_RE.test(form.email);
  const st = strength(form.password);
  const barColor = st <= 1 ? "#DC2626" : st === 2 ? "#F59E0B" : "#16A34A";
  const canSave = form.fullName.trim() && emailOk && form.password.length >= 8;
  const role = ROLES.find((r) => r.id === form.role);

  const submit = async (e) => {
    e.preventDefault();
    if (!canSave) return;
    setIsSubmitting(true);
    const toastId = toast.loading("Creating user…");
    try {
      await authService.createEmployee(form);
      toast.success("User created", { id: toastId });
      setSaved({ name: form.fullName.trim(), email: form.email, role: `${role.title} (${role.tag})` });
    } catch (error) {
      toast.error(error?.response?.data?.message || error?.message || "Couldn't create the user.", { id: toastId });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <SidePanel open={open} onClose={close} eyebrow="Team" eyebrowIcon={Users} title="Add user" subtitle="Create secure access and choose what they can do.">
      {saved ? (
        <PanelSuccess title={`${saved.name} can sign in now`} onAgain={reset} onDone={close} doneLabel="Back to dashboard">
          {saved.role} access for {saved.email}. Share the temporary password privately.
        </PanelSuccess>
      ) : (
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <div className="flex min-h-0 flex-1 flex-col gap-[22px] overflow-y-auto px-8 pb-6 pt-1">
            <div>
              <label className="bk-label" htmlFor="au-name">Full name <span className="text-[#DC2626]">*</span></label>
              <input id="au-name" required className="bk-field" value={form.fullName} onChange={(e) => set("fullName", e.target.value)} placeholder="e.g. Rahul Sharma" autoComplete="off" />
            </div>

            <div>
              <label className="bk-label" htmlFor="au-email">Work email <span className="text-[#DC2626]">*</span></label>
              <input id="au-email" required type="email" className="bk-field" value={form.email} onChange={(e) => set("email", e.target.value.trim())} placeholder="name@company.com" autoComplete="off" />
              <p className={`bk-hint ${form.email && !emailOk ? "!text-[#DC2626]" : ""}`}>{form.email && !emailOk ? "Enter a valid email address" : "They sign in with this address."}</p>
            </div>

            <div>
              <div className="mb-2 flex items-end justify-between">
                <label className="bk-label !m-0" htmlFor="au-pw">Temporary password <span className="text-[#DC2626]">*</span></label>
                <button
                  type="button"
                  onClick={() => { set("password", generatePassword()); setShowPw(true); }}
                  className="flex h-[34px] items-center gap-1.5 rounded-full bg-[#F4F4F5] px-3 text-[12px] font-semibold text-[#3F3F46] hover:bg-[#E4E4E7] hover:text-[#0A0A0A]"
                >
                  <RefreshCw size={13} strokeWidth={2.2} /> Generate
                </button>
              </div>
              <div className="relative">
                <input
                  id="au-pw"
                  required
                  type={showPw ? "text" : "password"}
                  className="bk-field pr-[52px] font-mono text-[13px]"
                  value={form.password}
                  onChange={(e) => set("password", e.target.value)}
                  placeholder="At least 8 characters"
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  aria-label={showPw ? "Hide password" : "Show password"}
                  title={showPw ? "Hide password" : "Show password"}
                  className="absolute right-[3px] top-[3px] grid h-10 w-10 place-items-center rounded-[10px] text-[#71717A] hover:text-[#0A0A0A]"
                >
                  {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              <div aria-hidden="true" className="mt-2.5 flex gap-1">
                {[0, 1, 2, 3].map((i) => (
                  <span key={i} className="h-1 flex-1 rounded-full" style={{ background: i < st ? barColor : "#E4E4E7" }} />
                ))}
              </div>
              <p className="bk-hint" style={form.password ? { color: barColor } : undefined}>
                {!form.password ? "Mix upper and lower case, numbers and a symbol." : STRENGTH[st] + (st < 3 ? " · add length, numbers or symbols" : "")}
              </p>
            </div>

            <div className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#A1A1AA]">
              <span className="h-px flex-1 bg-[#F4F4F5]" />Access role<span className="h-px flex-1 bg-[#F4F4F5]" />
            </div>

            <fieldset className="m-0 grid grid-cols-1 gap-3 border-0 p-0 sm:grid-cols-2">
              <legend className="sr-only">Access role</legend>
              {ROLES.map((r) => {
                const on = form.role === r.id;
                return (
                  <label
                    key={r.id}
                    className={`flex cursor-pointer gap-3 rounded-2xl p-4 transition-shadow ${on ? "bg-[#F4F4F5] shadow-[inset_0_0_0_1.5px_#A1A1AA]" : "bg-white shadow-[inset_0_0_0_1px_#E4E4E7] hover:shadow-[inset_0_0_0_1px_#D4D4D8]"}`}
                  >
                    <input type="radio" name="role" value={r.id} checked={on} onChange={() => set("role", r.id)} className="mt-0.5 h-[18px] w-[18px] shrink-0 accent-[#3F3F46]" />
                    <span className="flex flex-col gap-1">
                      <span className="text-[14px] font-semibold text-[#0A0A0A]">{r.title} <span className="font-medium text-[#71717A]">· {r.tag}</span></span>
                      <span className="text-[13px] leading-[1.45] text-[#71717A]">{r.desc}</span>
                    </span>
                  </label>
                );
              })}
            </fieldset>
          </div>

          <PanelFooter note="Account activates immediately" noteIcon={ShieldCheck}>
            <button type="button" onClick={close} className="h-11 rounded-full px-4 text-[14px] font-semibold text-[#71717A] transition-colors hover:text-[#0A0A0A]">Cancel</button>
            <SaveButton disabled={!canSave} isLoading={isSubmitting}>Create user</SaveButton>
          </PanelFooter>
        </form>
      )}
    </SidePanel>
  );
}
