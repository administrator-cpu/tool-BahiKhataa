"use client";

import React, { useState } from "react";
import { ArrowUpRight, Check, Info } from "lucide-react";
import toast from "react-hot-toast";

import SidePanel, { PanelFooter, PanelSuccess, SaveButton } from "@/app/common/components/SidePanel";
import { vendorService } from "@/app/modules/Vendor/vendor.service";

const GST_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const BLANK = { companyName: "", address: "", gstNumber: "", panNumber: "", email: "" };
const clean = (v) => v.toUpperCase().replace(/[^0-9A-Z]/g, "");

/** Add vendor side panel. A valid GSTIN fills the PAN (characters 3–12) until the PAN is edited by hand. */
export default function AddVendorSheet({ open, onClose, onCreated }) {
  const [form, setForm] = useState(BLANK);
  const [panTouched, setPanTouched] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [saved, setSaved] = useState(null);

  const set = (name, value) => setForm((p) => ({ ...p, [name]: value }));
  const reset = () => {
    setForm(BLANK);
    setPanTouched(false);
    setSaved(null);
  };
  const close = () => {
    reset();
    onClose();
  };

  const gst = form.gstNumber;
  const pan = form.panNumber;
  const gstValid = GST_RE.test(gst);
  const panValid = PAN_RE.test(pan);
  const panMatches = !gstValid || !pan || gst.slice(2, 12) === pan;
  const canSave = form.companyName.trim() && form.address.trim() && (!gst || gstValid) && (!pan || panValid) && panMatches;

  const onGst = (e) => {
    const v = clean(e.target.value);
    setForm((p) => ({ ...p, gstNumber: v, ...(GST_RE.test(v) && !panTouched ? { panNumber: v.slice(2, 12) } : {}) }));
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!canSave) return;
    setIsSubmitting(true);
    const toastId = toast.loading("Adding vendor…");
    try {
      await vendorService.createVendor({ ...form, companyName: form.companyName.trim().toUpperCase(), email: form.email.trim().toLowerCase() });
      toast.success("Vendor added", { id: toastId });
      setSaved(form.companyName.trim().toUpperCase());
      onCreated && onCreated();
    } catch (error) {
      toast.error(error?.response?.data?.message || "Couldn't add the vendor.", { id: toastId });
    } finally {
      setIsSubmitting(false);
    }
  };

  const hint = (empty, ok, bad, okText, emptyText, badText) => (
    <p className={`bk-hint ${empty ? "" : ok ? "!text-[#15803D]" : bad ? "!text-[#DC2626]" : ""}`}>{empty ? emptyText : ok ? okText : badText}</p>
  );

  return (
    <SidePanel open={open} onClose={close} eyebrow="Payables" eyebrowIcon={ArrowUpRight} title="Add vendor" subtitle="Create a new accounts payable profile.">
      {saved ? (
        <PanelSuccess title={`${saved} added`} onAgain={reset} onDone={close} doneLabel="Back to payables">
          Their payables ledger starts at ₹0.00.
        </PanelSuccess>
      ) : (
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <div className="flex min-h-0 flex-1 flex-col gap-[22px] overflow-y-auto px-8 pb-6 pt-1">
            <div>
              <label className="bk-label" htmlFor="av-name">Company / vendor name <span className="text-[#DC2626]">*</span></label>
              <input id="av-name" required className="bk-field uppercase" value={form.companyName} onChange={(e) => set("companyName", e.target.value.toUpperCase())} placeholder="E.G. ABC RAW MATERIALS LTD." />
              <p className="bk-hint">Saved in capitals, as on your ledger.</p>
            </div>

            <div>
              <label className="bk-label" htmlFor="av-email">Accounts email</label>
              <input id="av-email" type="email" className="bk-field" value={form.email} onChange={(e) => set("email", e.target.value)} placeholder="accounts@vendor.com" />
              <p className="bk-hint">Remittance advice and TDS certificates go here.</p>
            </div>

            <div className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#A1A1AA]">
              <span className="h-px flex-1 bg-[#F4F4F5]" />Tax details<span className="h-px flex-1 bg-[#F4F4F5]" />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="bk-label" htmlFor="av-gst">GST number</label>
                <div className="relative">
                  <input id="av-gst" className="bk-field pr-10 font-mono text-[13px] tracking-[0.04em]" maxLength={15} value={gst} onChange={onGst} placeholder="22AAAAA0000A1Z5" />
                  {gstValid && <Check size={18} strokeWidth={2.4} aria-label="Valid GST number" className="absolute right-3.5 top-3.5 text-[#15803D]" />}
                </div>
                {hint(!gst, gstValid, gst.length === 15, "Valid GSTIN · PAN filled from it", "15 characters · optional", `${gst.length}/15 · check the format`)}
              </div>
              <div>
                <label className="bk-label" htmlFor="av-pan">PAN number</label>
                <div className="relative">
                  <input
                    id="av-pan"
                    className="bk-field pr-10 font-mono text-[13px] tracking-[0.04em]"
                    maxLength={10}
                    value={pan}
                    onChange={(e) => { setPanTouched(true); set("panNumber", clean(e.target.value)); }}
                    placeholder="ABCDE1234F"
                  />
                  {panValid && panMatches && <Check size={18} strokeWidth={2.4} aria-label="Valid PAN" className="absolute right-3.5 top-3.5 text-[#15803D]" />}
                </div>
                {hint(!pan, panValid && panMatches, pan.length === 10 || !panMatches, "Valid PAN", "10 characters · optional", !panValid ? `${pan.length}/10 · check the format` : "Doesn’t match the GSTIN")}
              </div>
            </div>

            <div>
              <label className="bk-label" htmlFor="av-addr">Billing address <span className="text-[#DC2626]">*</span></label>
              <textarea id="av-addr" required className="bk-field" value={form.address} onChange={(e) => set("address", e.target.value)} placeholder="Full registered address" />
            </div>
          </div>

          <PanelFooter note="Ledger starts at ₹0.00" noteIcon={Info}>
            <button type="button" onClick={close} className="h-11 rounded-full px-4 text-[14px] font-semibold text-[#71717A] transition-colors hover:text-[#0A0A0A]">Cancel</button>
            <SaveButton disabled={!canSave} isLoading={isSubmitting}>Save vendor</SaveButton>
          </PanelFooter>
        </form>
      )}
    </SidePanel>
  );
}
