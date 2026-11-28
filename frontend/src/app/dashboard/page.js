"use client";

import React, { useState, useEffect, useMemo, useDeferredValue, useRef, useCallback } from "react";
import {
  Search, Plus, Loader2, LogOut, ChartLine, ArrowDownLeft, ArrowUpRight,
  FileSpreadsheet, SlidersHorizontal, X, Network, UserRound, UserPlus, Users,
} from "lucide-react";
import { motion } from "framer-motion";
import toast from "react-hot-toast";
import { useRouter } from "next/navigation";

import { useAuth } from "../common/context/AuthContext";
import { useCustomers } from "../modules/customers/hooks/useCustomers";
import { vendorService } from "../modules/Vendor/vendor.service";
import { peek, load } from "@/app/common/lib/swrCache";
import { purchaseLedgerService } from "../modules/purchaseLedger/purchaseLedger.service";

import CustomerTable from "../modules/customers/components/CustomerTable";
import VendorTable from "../modules/Vendor/comnponents/VendorTable";
import NotificationMenu from "../common/components/NotificationDrawer";
import ModalWrapper from "../common/components/ModalWrapper";
import AddCustomerSheet from "../modules/customers/components/AddCustomerSheet";
import AddVendorSheet from "../modules/Vendor/comnponents/AddVendorSheet";
import AddUserSheet from "../modules/users/components/AddUserSheet";
import { buildAgeing, customerAgeing, vendorAgeing, ageingTotals } from "../common/lib/ageing";
import { safeFormatCurrency } from "../common/lib/utils";

const VENDORS_KEY = "vendors-dashboard";
const TAB_KEY = "bahiKhata_dashboardTab";
const TAB_W = 200;
const TAB_GAP = 6;
const STATUS = [
  { key: "all", label: "All" },
  { key: "overdue", label: "Overdue" },
  { key: "d90", label: "90+ days" },
  { key: "credit", label: "Credit balance" },
  { key: "settled", label: "Settled" },
];
const ICON_BTN =
  "grid h-[34px] w-[34px] place-items-center rounded-[10px] text-[#333333] transition-colors hover:bg-white/55 hover:text-[#0A0A0A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E85002]";

/** Normalised ageing figures for either list. */
const figures = (row, isPay) =>
  isPay
    ? { total: row?.aging?.total || 0, d30: row?.aging?.thirtyPlus || 0, d60: row?.aging?.sixtyPlus || 0, d90: row?.aging?.ninetyPlus || 0 }
    : { total: row?.outstanding || 0, d30: row?.d30 || 0, d60: row?.d60 || 0, d90: row?.d90 || 0 };

const STATUS_TEST = {
  all: () => true,
  overdue: (f) => f.d30 + f.d60 + f.d90 > 0,
  d90: (f) => f.d90 > 0,
  credit: (f) => f.total < 0,
  settled: (f) => f.total === 0,
};

const sortByAge = (isPay) => (a, b) => {
  const x = figures(a, isPay);
  const y = figures(b, isPay);
  return y.d90 - x.d90 || y.d60 - x.d60 || y.d30 - x.d30 || y.total - x.total;
};

/** Close a popover on outside click or Esc. */
function useDismiss(open, onClose) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e) => ref.current && !ref.current.contains(e.target) && onClose();
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);
  return ref;
}

export default function UnifiedDashboard() {
  const router = useRouter();
  const { userRole, isAuthChecking, logout } = useAuth();
  const isAdmin = userRole === "admin";

  const [activeTab, setActiveTab] = useState("customers");
  const [searchQuery, setSearchQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [managerId, setManagerId] = useState("all");

  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filterSnap, setFilterSnap] = useState(null);
  const [addOpen, setAddOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [panel, setPanel] = useState(null); // "customer" | "vendor" | "user"

  // Last vendor list paints instantly; a fresh one is always fetched behind it
  const [vendors, setVendors] = useState(() => peek(VENDORS_KEY)?.data?.vendors || []);
  const vendorsRequested = useRef(false);
  const [isVendorsLoading, setIsVendorsLoading] = useState(false);
  const [isTdsLoading, setIsTdsLoading] = useState(false);
  const [showTdsModal, setShowTdsModal] = useState(false);
  const [tdsDates, setTdsDates] = useState({ fromDate: "", toDate: "" });

  const { customers, isLoading: isCustomersLoading, refresh: refreshCustomers } = useCustomers();
  const isPay = isAdmin && activeTab === "vendors";

  const closeFilters = useCallback(() => setFiltersOpen(false), []);
  const closeAdd = useCallback(() => setAddOpen(false), []);
  const closeAccount = useCallback(() => setAccountOpen(false), []);
  const filtersRef = useDismiss(filtersOpen, closeFilters);
  const addRef = useDismiss(addOpen, closeAdd);
  const accountRef = useDismiss(accountOpen, closeAccount);

  useEffect(() => {
    const saved = sessionStorage.getItem(TAB_KEY);
    if (saved === "vendors" || saved === "customers") setActiveTab(saved);
    // Old /create routes land here with ?add=… to open the matching panel
    const add = new URLSearchParams(window.location.search).get("add");
    if (add === "customer" || add === "vendor" || add === "user") {
      setPanel(add);
      if (add === "vendor") setActiveTab("vendors");
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, []);

  const handleTabSwitch = (tab) => {
    setActiveTab(tab);
    setSearchQuery("");
    setStatus("all");
    setManagerId("all");
    setFiltersOpen(false);
    sessionStorage.setItem(TAB_KEY, tab);
  };

  const loadVendors = useCallback(async (force = false) => {
    if (!peek(VENDORS_KEY) || force) setIsVendorsLoading(true);
    try {
      const res = await load(VENDORS_KEY, () => vendorService.getVendorsDashboard());
      setVendors(res.data.vendors);
    } catch (error) {
      console.error("Failed to load vendors", error);
    } finally {
      setIsVendorsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isAdmin && isPay && !vendorsRequested.current) {
      vendorsRequested.current = true;
      loadVendors();
    }
  }, [isPay, isAdmin, loadVendors]);

  const handleDownloadTDS = async (isFull) => {
    const params = isFull ? {} : { fromDate: tdsDates.fromDate, toDate: tdsDates.toDate };
    if (!isFull && (!params.fromDate || !params.toDate)) {
      return toast.error("Pick both a start and an end date.");
    }

    const toastId = toast.loading("Generating TDS report…");
    setIsTdsLoading(true);
    try {
      const response = await purchaseLedgerService.exportTdsReport(params);
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const suffix = isFull ? new Date().toISOString().split("T")[0] : `${params.fromDate}_to_${params.toDate}`;
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", `Vendor_TDS_Report_${suffix}.xlsx`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      toast.success("Report downloaded", { id: toastId });
      setShowTdsModal(false);
      setTdsDates({ fromDate: "", toDate: "" });
    } catch (error) {
      console.error(error);
      let errorMsg = "Couldn't download the TDS report.";
      if (error.response?.data instanceof Blob) {
        try {
          errorMsg = JSON.parse(await error.response.data.text()).message || errorMsg;
        } catch (parseError) {
          console.error("Could not parse error blob", parseError);
        }
      } else if (error?.response?.data?.message) {
        errorMsg = error.response.data.message;
      }
      toast.error(errorMsg, { id: toastId });
    } finally {
      setIsTdsLoading(false);
    }
  };

  const deferredQuery = useDeferredValue(searchQuery);
  const q = deferredQuery.trim().toLowerCase();
  const source = useMemo(() => (isPay ? vendors : customers || []), [isPay, vendors, customers]);

  const managers = useMemo(() => {
    const seen = new Map();
    (customers || []).forEach((c) => c?.managerId && c.managerId !== "none" && seen.set(c.managerId, c.manager));
    return [...seen].map(([id, name]) => ({ id, name })).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  }, [customers]);

  const visibleRows = useMemo(() => {
    const test = STATUS_TEST[status] || STATUS_TEST.all;
    return source
      .filter((row) => {
        const name = String(isPay ? row.name : row.company || row.companyName || "").toLowerCase();
        const manager = String(row.managerName || row.manager || "").toLowerCase();
        const match = !q || name.includes(q) || (!isPay && manager.includes(q));
        const byManager = isPay || managerId === "all" || row.managerId === managerId;
        return match && byManager && test(figures(row, isPay));
      })
      .sort(sortByAge(isPay));
  }, [source, q, status, managerId, isPay]);

  // Summary + counts cover the whole list; the totals row covers what's on screen
  const fullAgeing = useMemo(
    () => (isPay ? buildAgeing(vendors, vendorAgeing) : buildAgeing(customers || [], customerAgeing)),
    [isPay, vendors, customers]
  );
  const visibleAgeing = useMemo(
    () => buildAgeing(visibleRows, isPay ? vendorAgeing : customerAgeing),
    [visibleRows, isPay]
  );

  const isTableLoading = isPay ? isVendorsLoading : isCustomersLoading;
  const noun = isPay ? "vendors" : "customers";
  const totalsLabel = isPay ? "All vendors" : isAdmin ? "All customers" : "My portfolio";
  const totals = useMemo(
    () => ageingTotals(visibleAgeing, totalsLabel, { isLoading: isTableLoading }),
    [visibleAgeing, totalsLabel, isTableLoading]
  );
  const activeCount = (status !== "all" ? 1 : 0) + (managerId !== "all" ? 1 : 0);
  const statusCount = (key) => (key === "all" ? fullAgeing.count : key === "d90" ? fullAgeing.risk : null);

  const openFilters = () => {
    if (filtersOpen) return setFiltersOpen(false);
    setFilterSnap({ status, managerId });
    setFiltersOpen(true);
  };
  const cancelFilters = () => {
    if (filterSnap) {
      setStatus(filterSnap.status);
      setManagerId(filterSnap.managerId);
    }
    setFiltersOpen(false);
  };

  if (isAuthChecking) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#F9F9F9] text-[#0A0A0A]">
        <Loader2 size={30} className="mb-4 animate-spin text-[#E85002]" />
        <p className="text-[14px] font-medium text-[#646464]">Checking your workspace…</p>
      </div>
    );
  }

  const tabs = isAdmin
    ? [
        { key: "customers", label: "Receivables", Icon: ArrowDownLeft, count: (customers || []).length || null },
        { key: "vendors", label: "Payables", Icon: ArrowUpRight, count: vendors.length || null },
      ]
    : [{ key: "customers", label: "My portfolio", Icon: ArrowDownLeft, count: (customers || []).length || null }];
  const activeIndex = Math.max(0, tabs.findIndex((t) => t.key === (isPay ? "vendors" : "customers")));

  return (
    <div className="min-h-screen bg-[#F9F9F9] pb-12 font-sans text-[#0A0A0A] [font-variant-numeric:tabular-nums]">
      <h1 className="sr-only">{isPay ? "Payables" : isAdmin ? "Receivables" : "My portfolio"}</h1>

      {/* Tab strip */}
      <header className="flex h-[42px] items-end justify-between gap-3 bg-[#EAEAEA] px-[clamp(16px,3vw,40px)]">
        <nav aria-label="Ledger" className="relative flex items-end gap-1.5 self-stretch pl-3">
          <motion.div
            aria-hidden="true"
            className="bk-tab-flare bottom-0 left-3 h-9 rounded-t-xl bg-[#F9F9F9]"
            style={{ width: TAB_W }}
            animate={{ x: activeIndex * (TAB_W + TAB_GAP) }}
            transition={{ type: "spring", duration: 0.2, bounce: 0.35 }}
          />
          {tabs.map(({ key, label, Icon, count }, i) => {
            const active = i === activeIndex;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={active}
                onClick={() => isAdmin && handleTabSwitch(key)}
                className={`relative z-[1] flex h-9 items-center gap-2.5 bg-transparent pl-3 pr-4 text-[13px] font-semibold transition-colors duration-200 ${active ? "text-[#0A0A0A]" : "text-[#646464] hover:text-[#0A0A0A]"}`}
                style={{ width: TAB_W }}
              >
                <motion.span
                  aria-hidden="true"
                  className="grid h-[22px] w-[22px] place-items-center"
                  animate={{ scale: active ? 1.12 : 0.92, color: active ? "#E85002" : "#737373" }}
                  transition={{ type: "spring", duration: 0.2, bounce: 0.5 }}
                >
                  <Icon size={18} strokeWidth={2.4} />
                </motion.span>
                {label}
                {count ? <span className="ml-auto text-[12px] font-medium text-[#646464]">{count}</span> : null}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-1 self-center">
          {isAdmin && (
            <>
              <div className="relative" ref={addRef}>
                <button type="button" className={ICON_BTN} aria-label="Add new" title="Add new" aria-haspopup="menu" aria-expanded={addOpen} onClick={() => setAddOpen((v) => !v)}>
                  <Plus size={18} strokeWidth={2} />
                </button>
                {addOpen && (
                  <div role="menu" aria-label="Add new" className="bk-glass absolute right-0 top-[42px] z-30 flex w-[248px] flex-col gap-0.5 rounded-[20px] p-2" style={{ transformOrigin: "calc(100% - 16px) 0" }}>
                    {[
                      { key: "customer", label: "Add customer", hint: "New receivables account", Icon: ArrowDownLeft },
                      { key: "vendor", label: "Add vendor", hint: "New payables profile", Icon: ArrowUpRight },
                      null,
                      { key: "user", label: "Add user", hint: "Give a teammate access", Icon: UserPlus },
                    ].map((item, i) =>
                      item ? (
                        <button
                          key={item.key}
                          type="button"
                          role="menuitem"
                          onClick={() => { setAddOpen(false); setPanel(item.key); }}
                          className="flex items-center gap-3 rounded-[14px] p-2.5 text-left transition-colors hover:bg-[rgba(161,161,170,0.18)]"
                        >
                          <span className="grid h-8 w-8 place-items-center rounded-[10px] bg-white/80 text-[#E85002] shadow-[inset_0_0_0_1px_rgba(10,10,10,0.07)]">
                            <item.Icon size={16} strokeWidth={2.2} />
                          </span>
                          <span>
                            <span className="block text-[14px] font-semibold">{item.label}</span>
                            <span className="block text-[12px] text-[#71717A]">{item.hint}</span>
                          </span>
                        </button>
                      ) : (
                        <span key={`sep-${i}`} aria-hidden="true" className="mx-2.5 my-1 h-px bg-[rgba(10,10,10,0.07)]" />
                      )
                    )}
                  </div>
                )}
              </div>
              {isPay && (
                <>
                  <button type="button" className={ICON_BTN} aria-label="TDS report" title="TDS report" onClick={() => setShowTdsModal(true)}>
                    <FileSpreadsheet size={18} strokeWidth={1.8} />
                  </button>
                  <button type="button" className={ICON_BTN} aria-label="Unbilled circuits" title="Unbilled circuits" onClick={() => router.push("/dashboard/circuits/unbilled")}>
                    <Network size={18} strokeWidth={1.8} />
                  </button>
                  <span aria-hidden="true" className="mx-1 h-[18px] w-px bg-[#D4D4D4]" />
                </>
              )}
              <button type="button" className={ICON_BTN} aria-label="Audit log" title="Audit log" onClick={() => router.push("/dashboard/audit")}>
                <ChartLine size={18} strokeWidth={1.8} />
              </button>
              <NotificationMenu />
            </>
          )}
          <div className="relative" ref={accountRef}>
            <button type="button" className={ICON_BTN} aria-label="Account menu" title="Account" aria-haspopup="menu" aria-expanded={accountOpen} onClick={() => setAccountOpen((v) => !v)}>
              <UserRound size={18} strokeWidth={1.8} />
            </button>
            {accountOpen && (
              <div role="menu" aria-label="Account" className="bk-glass absolute right-0 top-[42px] z-30 w-[200px] rounded-[18px] p-2" style={{ transformOrigin: "calc(100% - 16px) 0" }}>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => { setAccountOpen(false); logout(); }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[14px] font-semibold text-[#0A0A0A] transition-colors hover:bg-[rgba(220,38,38,0.08)] hover:text-[#DC2626]"
                >
                  <LogOut size={16} /> Log out
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3 border-b border-[#E8E8E8] bg-[#F9F9F9] px-[clamp(16px,3vw,40px)] py-3.5">
        <div className="flex min-w-0 flex-[1_1_auto] items-center gap-2">
          <label className="flex h-11 min-w-[200px] flex-[1_1_auto] items-center gap-2 rounded-xl border border-[#DCDCDC] bg-[#F3F3F3] px-3 text-[#646464] transition-colors focus-within:border-[#A1A1AA]">
            <Search size={18} strokeWidth={1.8} className="shrink-0" />
            <span className="sr-only">{isPay ? "Search vendors" : "Search customers or managers"}</span>
            <input
              type="search"
              value={searchQuery}
              disabled={isTableLoading}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isPay ? "Search vendors" : "Search customers or managers"}
              className="h-full min-w-0 flex-1 border-0 bg-transparent text-[14px] text-[#0A0A0A] outline-none placeholder:text-[#737373] disabled:cursor-not-allowed"
            />
            {searchQuery && (
              <button type="button" onClick={() => setSearchQuery("")} aria-label="Clear search" title="Clear search" className="grid h-7 w-7 place-items-center rounded-full bg-[#E4E4E7] text-[#3F3F46]">
                <X size={12} strokeWidth={2.6} />
              </button>
            )}
          </label>

          <div className="relative" ref={filtersRef}>
            <button
              type="button"
              onClick={openFilters}
              disabled={isTableLoading}
              aria-haspopup="dialog"
              aria-expanded={filtersOpen}
              className="flex h-11 items-center gap-2 rounded-xl bg-white/75 pl-3.5 pr-4 text-[14px] font-medium text-[#0A0A0A] shadow-[inset_1px_1px_0_#fff,inset_0_0_0_1px_rgba(10,10,10,0.08),0_2px_8px_rgba(10,10,10,0.06)] transition-[transform,background] duration-200 hover:bg-white active:scale-95 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <SlidersHorizontal size={17} strokeWidth={1.8} />
              Filters
              {activeCount > 0 && (
                <span className="grid h-5 min-w-5 place-items-center rounded-full bg-[#E85002] px-1.5 text-[11px] font-bold text-[#0A0A0A]">{activeCount}</span>
              )}
            </button>

            {filtersOpen && (
              <div role="dialog" aria-label="Filters" className="bk-glass absolute left-0 top-[54px] z-30 flex w-[344px] flex-col gap-[18px] rounded-[26px] p-[18px]" style={{ transformOrigin: "28px 0" }}>
                <div className="flex flex-col gap-2.5">
                  <p className="bk-group-label">Status</p>
                  <div className="flex flex-wrap gap-1.5">
                    {STATUS.map((s) => {
                      const n = statusCount(s.key);
                      return (
                        <button key={s.key} type="button" aria-pressed={status === s.key} onClick={() => setStatus(s.key)} className={`bk-pill ${status === s.key ? "is-on" : ""}`}>
                          {s.label}
                          {n ? <span className="bk-count">{n}</span> : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
                {!isPay && isAdmin && managers.length > 0 && (
                  <div className="flex flex-col gap-2.5">
                    <p className="bk-group-label">Account manager</p>
                    <div className="flex max-h-[180px] flex-wrap gap-1.5 overflow-y-auto">
                      {[{ id: "all", name: "All managers" }, ...managers].map((m) => (
                        <button key={m.id} type="button" aria-pressed={managerId === m.id} onClick={() => setManagerId(m.id)} className={`bk-pill ${managerId === m.id ? "is-on" : ""}`}>
                          {m.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <div className="flex items-center justify-between border-t border-[rgba(10,10,10,0.07)] pt-3.5">
                  <button type="button" className="bk-reset" onClick={() => { setStatus("all"); setManagerId("all"); }}>Reset</button>
                  <div className="flex gap-2">
                    <button type="button" className="bk-quiet" onClick={cancelFilters}>Cancel</button>
                    <button type="button" className="bk-pill is-on h-[38px] px-[22px]" onClick={() => setFiltersOpen(false)}>Done</button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="ml-4 flex shrink-0 flex-col items-end gap-0.5">
          <p className="m-0 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#646464]">
            {isPay ? "Owed to vendors" : isAdmin ? "Owed to you" : "My portfolio"}
            <span aria-hidden="true" className="h-[3px] w-[3px] rounded-full bg-[#A7A7A7]" />
            <span className="flex items-center gap-1 text-[12px] font-medium normal-case tracking-normal">
              <Users size={13} strokeWidth={2} />
              {isTableLoading ? "—" : `${fullAgeing.count} ${noun}`}
            </span>
          </p>
          <p className="m-0 text-[22px] font-bold leading-[26px] tracking-[-0.02em]">
            {isTableLoading ? "—" : safeFormatCurrency(fullAgeing.total)}
          </p>
        </div>
      </div>

      {/* Table */}
      {isPay ? (
        <VendorTable vendors={visibleRows} isLoading={isVendorsLoading} totals={totals} />
      ) : (
        <CustomerTable customers={visibleRows} currentUserRole={userRole} onRefresh={refreshCustomers} isLoading={isCustomersLoading} totals={totals} />
      )}

      {showTdsModal && (
        <ModalWrapper
          title="Export TDS report"
          subtitle="Downloads an Excel file of vendor TDS."
          onClose={() => { if (!isTdsLoading) { setShowTdsModal(false); setTdsDates({ fromDate: "", toDate: "" }); } }}
        >
          <div className="flex flex-col gap-3 rounded-[18px] bg-white/70 p-4 shadow-[inset_0_0_0_1px_rgba(10,10,10,0.07)]">
            <div>
              <p className="bk-group-label">Complete history</p>
              <p className="mt-1 text-[13px] text-[#71717A]">Every TDS entry on record.</p>
            </div>
            <button type="button" className="bk-pill h-10 w-full" onClick={() => handleDownloadTDS(true)} disabled={isTdsLoading}>
              {isTdsLoading && !tdsDates.fromDate ? <Loader2 size={15} className="animate-spin" /> : null}
              Download full report
            </button>
          </div>
          <div className="flex flex-col gap-3 rounded-[18px] bg-white/70 p-4 shadow-[inset_0_0_0_1px_rgba(10,10,10,0.07)]">
            <p className="bk-group-label">Date range</p>
            <div className="grid grid-cols-2 gap-2.5">
              {[["fromDate", "From"], ["toDate", "To"]].map(([key, label]) => (
                <label key={key} className="flex flex-col gap-1.5 text-[12px] font-semibold text-[#3F3F46]">
                  {label}
                  <input
                    type="date"
                    value={tdsDates[key]}
                    onChange={(e) => setTdsDates((p) => ({ ...p, [key]: e.target.value }))}
                    className="h-10 w-full rounded-[10px] border border-[#E4E4E7] bg-white px-2.5 text-[13px] text-[#0A0A0A]"
                  />
                </label>
              ))}
            </div>
            <button
              type="button"
              className={`bk-pill h-10 w-full ${tdsDates.fromDate && tdsDates.toDate ? "is-on" : ""}`}
              onClick={() => handleDownloadTDS(false)}
              disabled={isTdsLoading || !tdsDates.fromDate || !tdsDates.toDate}
            >
              {isTdsLoading && tdsDates.fromDate ? <Loader2 size={15} className="animate-spin" /> : null}
              Download filtered report
            </button>
          </div>
          <button type="button" className="bk-quiet self-center" onClick={() => { setShowTdsModal(false); setTdsDates({ fromDate: "", toDate: "" }); }} disabled={isTdsLoading}>
            Cancel
          </button>
        </ModalWrapper>
      )}

      {/* Add panels */}
      <AddCustomerSheet open={panel === "customer"} onClose={() => setPanel(null)} onCreated={refreshCustomers} isAdmin={isAdmin} />
      <AddVendorSheet open={panel === "vendor"} onClose={() => setPanel(null)} onCreated={() => loadVendors(true)} />
      <AddUserSheet open={panel === "user"} onClose={() => setPanel(null)} />
    </div>
  );
}
