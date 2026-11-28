"use client";

import React, { useEffect, useRef, useState } from "react";
import { ArrowDownLeft, Check, ChevronDown, Info, Link as LinkIcon, Loader2, Search } from "lucide-react";
import toast from "react-hot-toast";

import SidePanel, { PanelFooter, PanelSuccess, SaveButton } from "@/app/common/components/SidePanel";
import { customerService } from "@/app/modules/customers/customer.service";
import { userService } from "@/app/modules/users/user.service";
import { cachedLoad } from "@/app/common/lib/swrCache";
import { useAsyncAction } from "@/app/common/hooks/useAsyncAction";

const GST_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const BLANK = { companyName: "", gst: "", manager: "", address: "", email: "", crmId: "" };
const initials = (n = "") => n.split(" ").filter(Boolean).map((w) => w[0]).join("").slice(0, 2).toUpperCase();

function crmErrorMessage(err) {
  const status = err?.response?.status;
  if (status === 502 || status === 503) return "CRM is temporarily unavailable. Enter the details manually.";
  if (status === 401) return "Session expired. Please refresh the page.";
  if (status === 403) return "You don't have permission to search the CRM.";
  if (status === 429) return "Too many searches. Wait a moment and try again.";
  if (status === 400) return "That search didn't work. Try different words.";
  if (status) return `Search failed (error ${status}). Please try again.`;
  if (err?.request) return "Can't reach the CRM. Check your connection.";
  return "Search failed. Enter the details manually.";
}

/**
 * Add customer side panel. Admins pick an account manager; sales agents' customers
 * are assigned to them. `onCreated` refreshes the dashboard list.
 */
export default function AddCustomerSheet({ open, onClose, onCreated, isAdmin }) {
  const { execute, isLoading: isSubmitting } = useAsyncAction();
  const [form, setForm] = useState(BLANK);
  const [saved, setSaved] = useState(null);

  // CRM search
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [hi, setHi] = useState(-1);
  const debounce = useRef(null);

  // Linked CRM profile
  const [linkedName, setLinkedName] = useState(null);
  const [addresses, setAddresses] = useState([]);
  const [addrIdx, setAddrIdx] = useState(0);
  const [isLoadingProfile, setIsLoadingProfile] = useState(false);

  // Manager picker
  const [managers, setManagers] = useState([]);
  const [mgrOpen, setMgrOpen] = useState(false);
  const [mgrQuery, setMgrQuery] = useState("");

  useEffect(() => {
    if (!open || !isAdmin) return;
    cachedLoad("employees", () => userService.getEmployees(), 5 * 60 * 1000)
      .then(({ data }) => setManagers(data?.data?.users || data?.users || []))
      .catch(() => toast.error("Couldn't load the manager directory."));
  }, [open, isAdmin]);

  useEffect(() => () => clearTimeout(debounce.current), []);

  const set = (name, value) => setForm((p) => ({ ...p, [name]: value }));

  const reset = () => {
    setForm(BLANK);
    setSaved(null);
    setQuery("");
    setResults([]);
    setSearched(false);
    setHi(-1);
    setLinkedName(null);
    setAddresses([]);
    setAddrIdx(0);
    setMgrOpen(false);
    setMgrQuery("");
  };

  const close = () => {
    reset();
    onClose();
  };

  const search = async (q) => {
    if (q.trim().length < 3) {
      setResults([]);
      setSearched(false);
      return;
    }
    setIsSearching(true);
    try {
      const res = await customerService.searchCRM(q.trim());
      const list = res?.data?.data || res?.data || [];
      setResults(Array.isArray(list) ? list : []);
      setSearched(true);
      setHi(-1);
    } catch (err) {
      toast.error(crmErrorMessage(err));
      setResults([]);
      setSearched(false);
    } finally {
      setIsSearching(false);
    }
  };

  const onQuery = (e) => {
    const q = e.target.value;
    setQuery(q);
    clearTimeout(debounce.current);
    debounce.current = setTimeout(() => search(q), 300);
  };

  const pickAddress = (list, i) => {
    const a = list[i];
    setAddrIdx(i);
    if (a) {
      set("address", a.fullAddress || "");
      set("gst", (a.gstNumber || "").toUpperCase());
    }
  };

  const linkCrm = async (item) => {
    setQuery("");
    setResults([]);
    setSearched(false);
    setIsLoadingProfile(true);
    try {
      const res = await customerService.getCRMProfile(item._id);
      const profile = res.data?.data;
      setForm((p) => ({ ...p, companyName: profile.companyName || "", email: profile.email || "", crmId: profile.crmId || "" }));
      const list = profile.addresses || [];
      setAddresses(list);
      pickAddress(list, 0);
      setLinkedName(profile.companyName);
    } catch {
      toast.error("Couldn't fetch the CRM profile.");
    } finally {
      setIsLoadingProfile(false);
    }
  };

  const unlink = () => {
    setLinkedName(null);
    setAddresses([]);
    set("crmId", "");
  };

  const onKey = (e) => {
    if (e.key === "Escape") {
      setQuery("");
      setResults([]);
      setSearched(false);
      return;
    }
    if (!results.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHi((h) => (h < results.length - 1 ? h + 1 : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHi((h) => (h > 0 ? h - 1 : results.length - 1));
    } else if (e.key === "Enter" && hi >= 0) {
      e.preventDefault();
      linkCrm(results[hi]);
    }
  };

  const gst = form.gst || "";
  const gstValid = GST_RE.test(gst);
  const manager = managers.find((m) => m._id === form.manager);
  const canSave = form.companyName.trim() && form.address.trim() && (!isAdmin || form.manager) && (!gst || gstValid);
  const shortQuery = query.trim().length > 0 && query.trim().length < 3;
  const visibleManagers = managers.filter((m) => !mgrQuery.trim() || (m.name || "").toLowerCase().includes(mgrQuery.trim().toLowerCase()));

  const submit = async (e) => {
    e.preventDefault();
    if (!canSave) return;
    try {
      await execute(() => customerService.createCustomer(form), {
        loadingMessage: "Adding customer…",
        successMessage: "Customer added",
        errorMessage: "Couldn't add the customer.",
      });
      setSaved({ name: form.companyName, manager: manager?.name });
      onCreated && onCreated();
    } catch {
      /* toast already shown */
    }
  };

  return (
    <SidePanel
      open={open}
      onClose={close}
      eyebrow="Receivables"
      eyebrowIcon={ArrowDownLeft}
      title="Add customer"
      subtitle="Create a business profile and assign an account manager."
    >
      {saved ? (
        <PanelSuccess title={`${saved.name} added`} onAgain={reset} onDone={close} doneLabel="Back to receivables">
          {saved.manager ? `Assigned to ${saved.manager}. ` : ""}Their ledger starts at ₹0.00.
        </PanelSuccess>
      ) : (
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <div className="flex min-h-0 flex-1 flex-col gap-[22px] overflow-y-auto px-8 pb-6 pt-1">
            {linkedName ? (
              <div className="flex items-center gap-3.5 rounded-2xl bg-[#F0FDF4] py-3.5 pl-4 pr-3.5 shadow-[inset_0_0_0_1px_#BBF7D0]">
                <span className="grid h-9 w-9 place-items-center rounded-full bg-[#DCFCE7] text-[#15803D]"><Check size={18} strokeWidth={2.4} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[#15803D]">Linked to CRM</span>
                  <span className="mt-0.5 block truncate text-[15px] font-semibold text-[#0A0A0A]">{linkedName}</span>
                </span>
                <button type="button" onClick={unlink} className="h-9 rounded-full px-3 text-[13px] font-semibold text-[#71717A] hover:text-[#0A0A0A]">Unlink</button>
              </div>
            ) : (
              <div className="relative">
                <label className="flex h-[54px] items-center gap-3 rounded-2xl bg-[#F4F4F5] pl-4 pr-3.5 text-[#71717A] focus-within:shadow-[inset_0_0_0_1px_#A1A1AA]">
                  <Search size={19} />
                  <span className="sr-only">Search Central CRM</span>
                  <input
                    type="search"
                    value={query}
                    onChange={onQuery}
                    onKeyDown={onKey}
                    placeholder="Search Central CRM to auto-fill…"
                    autoComplete="off"
                    role="combobox"
                    aria-expanded={results.length > 0}
                    aria-controls="crm-results"
                    aria-activedescendant={hi >= 0 ? `crm-result-${hi}` : undefined}
                    className="h-full min-w-0 flex-1 border-0 bg-transparent text-[15px] text-[#0A0A0A] outline-none"
                  />
                  {isSearching || isLoadingProfile ? (
                    <Loader2 size={18} className="animate-spin" />
                  ) : (
                    <span aria-hidden="true" className="rounded-[7px] bg-white px-2 py-[3px] text-[11px] font-semibold shadow-[inset_0_0_0_1px_#E4E4E7]">CRM</span>
                  )}
                </label>
                {shortQuery && <p className="bk-hint mx-1 mt-2">Type at least 3 characters to search the CRM.</p>}
                {(results.length > 0 || (searched && !isSearching)) && query.trim().length >= 3 && (
                  <div id="crm-results" role="listbox" aria-label="CRM results" className="bk-glass bk-glass-solid absolute left-0 right-0 top-[62px] z-10 rounded-[18px] p-2">
                    {results.map((item, i) => (
                      <button
                        key={item._id}
                        id={`crm-result-${i}`}
                        type="button"
                        role="option"
                        aria-selected={i === hi}
                        onClick={() => linkCrm(item)}
                        className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-[rgba(161,161,170,0.16)] ${i === hi ? "bg-[rgba(161,161,170,0.16)]" : ""}`}
                      >
                        <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] bg-[#F4F4F5] text-[13px] font-bold text-[#3F3F46]">{initials(item.name)}</span>
                        <span className="flex min-w-0 flex-col gap-[3px]">
                          <span className="truncate text-[14px] font-semibold text-[#0A0A0A]">{item.name}</span>
                          <span className="truncate text-[12px] text-[#71717A]">{[item.person, item.email].filter(Boolean).join(" · ")}</span>
                        </span>
                      </button>
                    ))}
                    {!results.length && <p className="m-0 px-3 py-3.5 text-[13px] text-[#71717A]">No CRM match. Fill in the details below to add them manually.</p>}
                    <p className="m-0 mt-1.5 flex gap-3.5 border-t border-[rgba(10,10,10,0.06)] px-3 pb-1 pt-2 text-[11px] text-[#71717A]">
                      <span>↑ ↓ navigate</span><span>↵ select</span><span>esc close</span>
                    </p>
                  </div>
                )}
              </div>
            )}

            {addresses.length > 1 && (
              <fieldset className="m-0 flex flex-col gap-2.5 rounded-2xl border-0 bg-[#FAFAFA] p-4 shadow-[inset_0_0_0_1px_#E4E4E7]">
                <legend className="float-left mb-0.5 p-0 text-[12px] font-semibold text-[#3F3F46]">{addresses.length} CRM locations found · pick the billing one</legend>
                {addresses.map((a, i) => (
                  <label key={i} className={`flex cursor-pointer items-start gap-2.5 rounded-xl px-3 py-2.5 ${i === addrIdx ? "bg-white shadow-[inset_0_0_0_1px_#A1A1AA]" : ""}`}>
                    <input type="radio" name="crm-address" checked={i === addrIdx} onChange={() => pickAddress(addresses, i)} className="mt-0.5 accent-[#3F3F46]" />
                    <span className="flex flex-col gap-0.5">
                      <span className="text-[13px] font-semibold text-[#0A0A0A]">{a.label || `Location ${i + 1}`}</span>
                      <span className="text-[12px] text-[#71717A]">{a.fullAddress || "No address"} · {a.gstNumber || "No GST attached"}</span>
                    </span>
                  </label>
                ))}
              </fieldset>
            )}

            <div className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#A1A1AA]">
              <span className="h-px flex-1 bg-[#F4F4F5]" />{linkedName ? "Review details" : "Or enter details"}<span className="h-px flex-1 bg-[#F4F4F5]" />
            </div>

            <div>
              <label className="bk-label" htmlFor="ac-name">Registered company name <span className="text-[#DC2626]">*</span></label>
              <input id="ac-name" className="bk-field" required value={form.companyName} onChange={(e) => set("companyName", e.target.value)} placeholder="e.g. Reliance Industries Ltd." />
            </div>

            <div>
              <label className="bk-label" htmlFor="ac-email">Company email</label>
              <input id="ac-email" type="email" className="bk-field" value={form.email} onChange={(e) => set("email", e.target.value)} placeholder="e.g. accounts@company.com" />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="bk-label" htmlFor="ac-gst">GST number</label>
                <div className="relative">
                  <input
                    id="ac-gst"
                    className="bk-field pr-10 font-mono text-[13px] tracking-[0.04em]"
                    maxLength={15}
                    value={gst}
                    onChange={(e) => set("gst", e.target.value.toUpperCase().replace(/[^0-9A-Z]/g, ""))}
                    placeholder="22AAAAA0000A1Z5"
                  />
                  {gstValid && <Check size={18} strokeWidth={2.4} aria-label="Valid GST number" className="absolute right-3.5 top-3.5 text-[#15803D]" />}
                </div>
                <p className={`bk-hint ${!gst ? "" : gstValid ? "!text-[#15803D]" : gst.length === 15 ? "!text-[#DC2626]" : ""}`}>
                  {!gst ? "15 characters · optional" : gstValid ? "Valid GSTIN" : `${gst.length}/15 · check the format`}
                </p>
              </div>

              {isAdmin ? (
                <div className="relative">
                  <span className="bk-label" id="ac-mgr-label">Account manager <span className="text-[#DC2626]">*</span></span>
                  <button
                    type="button"
                    className="bk-field flex cursor-pointer items-center gap-2.5 text-left"
                    aria-labelledby="ac-mgr-label"
                    aria-haspopup="listbox"
                    aria-expanded={mgrOpen}
                    onClick={() => { setMgrOpen((v) => !v); setMgrQuery(""); }}
                  >
                    {manager && <span aria-hidden="true" className="grid h-6 w-6 place-items-center rounded-full bg-[#E4E4E7] text-[10px] font-bold text-[#3F3F46]">{initials(manager.name)}</span>}
                    <span className={`flex-1 truncate ${manager ? "text-[#0A0A0A]" : "text-[#A1A1AA]"}`}>{manager?.name || "Select from directory"}</span>
                    <ChevronDown size={16} className="text-[#71717A]" />
                  </button>
                  {mgrOpen && (
                    <div role="listbox" aria-label="Account managers" className="bk-glass bk-glass-solid absolute left-0 right-0 top-[80px] z-10 rounded-[18px] p-2">
                      <input
                        className="bk-field mb-1.5 h-[38px] border-transparent bg-[rgba(244,244,245,0.8)]"
                        value={mgrQuery}
                        onChange={(e) => setMgrQuery(e.target.value)}
                        placeholder="Find a manager"
                        aria-label="Find a manager"
                      />
                      <div className="flex max-h-[232px] flex-col gap-0.5 overflow-y-auto">
                        {visibleManagers.map((m) => (
                          <button
                            key={m._id}
                            type="button"
                            role="option"
                            aria-selected={form.manager === m._id}
                            onClick={() => { set("manager", m._id); setMgrOpen(false); }}
                            className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-[rgba(161,161,170,0.16)]"
                          >
                            <span aria-hidden="true" className="grid h-[26px] w-[26px] place-items-center rounded-full bg-[#F4F4F5] text-[10px] font-bold text-[#3F3F46]">{initials(m.name)}</span>
                            <span className="flex-1 text-[14px] text-[#0A0A0A]">{m.name}</span>
                            {form.manager === m._id && <Check size={16} strokeWidth={2.4} />}
                          </button>
                        ))}
                        {!visibleManagers.length && <p className="m-0 px-2.5 py-3 text-[13px] text-[#71717A]">No managers match.</p>}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div>
                  <span className="bk-label">Account manager</span>
                  <div className="bk-field flex items-center gap-2.5 bg-[#FAFAFA] text-[#3F3F46]">
                    <span aria-hidden="true" className="grid h-6 w-6 place-items-center rounded-full bg-[#E4E4E7] text-[9px] font-bold">YOU</span>
                    Assigned to your portfolio
                  </div>
                  <p className="bk-hint">Customers you add are managed by you.</p>
                </div>
              )}
            </div>

            <div>
              <label className="bk-label" htmlFor="ac-addr">Billing / registered address <span className="text-[#DC2626]">*</span></label>
              <textarea id="ac-addr" required className="bk-field" value={form.address} onChange={(e) => set("address", e.target.value)} placeholder="Building, street, city and pincode" />
            </div>
          </div>

          <PanelFooter note="Ledger starts at ₹0.00" noteIcon={Info}>
            <button type="button" onClick={close} className="h-11 rounded-full px-4 text-[14px] font-semibold text-[#71717A] transition-colors hover:text-[#0A0A0A]">Cancel</button>
            <SaveButton disabled={!canSave} isLoading={isSubmitting} icon={linkedName ? LinkIcon : undefined}>
              {linkedName ? "Save & link CRM" : "Save customer"}
            </SaveButton>
          </PanelFooter>
        </form>
      )}
    </SidePanel>
  );
}
