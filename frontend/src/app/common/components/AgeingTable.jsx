"use client";

import React from "react";
import { ArrowDown, CheckCircle2, Link as LinkIcon, Loader2 } from "lucide-react";
import { useProgressiveList } from "@/app/common/lib/useProgressiveList";
import { useInfiniteScroll } from "@/app/common/lib/useInfiniteScroll";
import { safeFormatCurrency } from "@/app/common/lib/utils";
import { hoverPrefetch } from "@/app/common/lib/ledgerPrefetch";

/**
 * Edge-to-edge ageing table shared by Receivables and Payables.
 * Rows are normalised: { id, name, manager, managerId, total, current, d30, d60, d90, crmLinked, advance }.
 * The Overdue column appears from 1360px, the status tag from 1600px.
 */
const GRID =
  "grid gap-x-5 grid-cols-[minmax(260px,1fr)_150px_130px_130px_130px_130px] " +
  "min-[1360px]:grid-cols-[minmax(260px,1fr)_150px_150px_130px_130px_130px_130px]";
const PAD = "px-[clamp(16px,3vw,40px)]";
const WIDE_ONLY = "hidden min-[1360px]:flex";
const MUTED = "text-[#737373]";

const overdueOf = (r) => (Number(r.d30) || 0) + (Number(r.d60) || 0) + (Number(r.d90) || 0);
const money = (v) => (Number(v) ? safeFormatCurrency(v) : "—");

function statusOf(r) {
  if (Number(r.d90) > 0) return { label: "90+ days overdue", cls: "bg-[#FDECEC] text-[#B42318]", dot: "#C10801" };
  if (Number(r.d60) > 0) return { label: "60+ days overdue", cls: "bg-[#FFF1E6] text-[#B54708]", dot: "#F16001" };
  if (Number(r.d30) > 0) return { label: "30+ days overdue", cls: "bg-[#F8F1E7] text-[#7A5C38]", dot: "#C9AE8E" };
  if (Number(r.total) < 0) return { label: `Credit ${safeFormatCurrency(-r.total)}`, cls: "bg-[#E8F1FB] text-[#24507A]", dot: "#4A86C5" };
  if (!Number(r.total)) return { label: "Settled", cls: "bg-[#F4F4F5] text-[#71717A]", dot: "#A1A1AA" };
  return { label: "Within terms", cls: "bg-[#EEF7EE] text-[#2E6B3A]", dot: "#3E9B55" };
}

function initials(name = "") {
  return name.split(" ").filter(Boolean).map((w) => w[0]).join("").slice(0, 2).toUpperCase() || "—";
}

function Cell({ value, tone, weight = "font-semibold" }) {
  const n = Number(value) || 0;
  return <span className={`text-right text-[14px] ${n ? `${weight} ${tone}` : `font-medium ${MUTED}`}`}>{money(value)}</span>;
}

function TotalCell({ value, sub, tone = "text-[#0A0A0A]", big = false, className = "flex" }) {
  return (
    <div className={`${className} flex-col items-end gap-1`}>
      <span className={`${big ? "text-[16px] font-bold" : "text-[14px] font-semibold"} ${tone}`}>{value}</span>
      {sub ? <span className="text-[12px] text-[#646464]">{sub}</span> : null}
    </div>
  );
}

function SkeletonRow() {
  return (
    <div className={`${GRID} ${PAD} items-center border-b border-[#E8E8E8] py-5`}>
      <div className="flex flex-col gap-2">
        <span className="bk-skeleton h-3.5 w-[58%]" />
        <span className="bk-skeleton w-[30%]" />
      </div>
      <span className="bk-skeleton" />
      <span className={WIDE_ONLY}><span className="bk-skeleton w-full" /></span>
      <span className="bk-skeleton" />
      <span className="bk-skeleton" />
      <span className="bk-skeleton" />
      <span className="bk-skeleton" />
    </div>
  );
}

export default function AgeingTable({
  rows = [],
  isLoading = false,
  entityLabel = "Customer",
  totalLabel = "Outstanding",
  showManager = false,
  showCrm = false,
  openingId = null,
  onOpen,
  onPrefetch,
  onSync,
  onManager,
  totals,
  emptyTitle = "Nothing matches",
  emptyHint = "Clear the search or change the filters.",
  compact = false,
}) {
  const list = Array.isArray(rows) ? rows : [];
  // Draw rows in chunks as the user scrolls; totals still cover the full list
  const progressive = useProgressiveList(list);
  const moreRowsRef = useInfiniteScroll(progressive.showMore, progressive.hasMore);
  const rowPad = compact ? "py-2.5" : "py-4";

  return (
    <section aria-label={`${entityLabel} ageing`} className="bg-white">
      <div className="customScroller max-h-[calc(100vh-128px)] min-h-[360px] overflow-auto overscroll-contain">
        <div className="min-w-[1040px]">
          {/* Header — pinned */}
          <div className={`${GRID} ${PAD} sticky top-0 z-[3] items-center border-b border-[#E8E8E8] bg-[#F3F3F3] py-3 text-[12px] font-semibold text-[#646464]`}>
            <span>{entityLabel}</span>
            <span className="text-right">{totalLabel}</span>
            <span className={`${WIDE_ONLY} justify-end`}>Overdue</span>
            <span className="text-right">Current</span>
            <span className="text-right text-[#8A6A45]">30+ days</span>
            <span className="text-right text-[#C24A00]">60+ days</span>
            <span className="flex items-center justify-end gap-1 text-[#C10801]">
              90+ days <ArrowDown size={12} strokeWidth={2.4} aria-label="Sorted descending" />
            </span>
          </div>

          {isLoading ? (
            Array.from({ length: 7 }).map((_, i) => <SkeletonRow key={i} />)
          ) : list.length ? (
            <>
              {progressive.visible.map((r) => {
                const status = statusOf(r);
                const od = overdueOf(r);
                const share = Number(r.total) > 0 ? Math.round((od / r.total) * 100) : 0;
                const settled = !Number(r.total);
                return (
                  <div
                    key={r.id}
                    {...(onPrefetch ? hoverPrefetch(() => onPrefetch(r)) : {})}
                    className={`${GRID} ${PAD} ${rowPad} relative items-center border-b border-[#E8E8E8] transition-colors hover:bg-[#F5F5F5] has-[.bk-rowbtn:focus-visible]:outline-2 has-[.bk-rowbtn:focus-visible]:-outline-offset-2 has-[.bk-rowbtn:focus-visible]:outline-[#E85002]`}
                  >
                    <div className="flex min-w-0 items-center justify-between gap-4">
                      <div className="flex min-w-0 flex-col gap-1.5">
                        <div className="flex min-w-0 items-center gap-2">
                          <button
                            type="button"
                            title={r.name}
                            aria-label={`Open ${r.name}`}
                            onClick={() => onOpen && onOpen(r)}
                            disabled={openingId === r.id}
                            className={`bk-rowbtn min-w-0 truncate text-left text-[15px] font-semibold leading-5 outline-none after:absolute after:inset-0 after:content-[''] disabled:cursor-progress ${settled ? "text-[#646464]" : "text-[#0A0A0A]"}`}
                          >
                            {r.name}
                          </button>
                          {openingId === r.id && <Loader2 size={14} className="shrink-0 animate-spin text-[#646464]" />}
                          {showCrm && r.crmLinked === true && (
                            <CheckCircle2 size={14} aria-label="Linked to Central CRM" className="shrink-0 text-[#A1A1AA]" />
                          )}
                          {showCrm && r.crmLinked === false && (
                            <button
                              type="button"
                              title="Link to Central CRM"
                              aria-label={`Link ${r.name} to Central CRM`}
                              onClick={() => onSync && onSync(r)}
                              className="relative z-[2] inline-flex h-[22px] shrink-0 items-center gap-[5px] rounded-full bg-[#FEF3C7] px-2 text-[11px] font-semibold text-[#92400E] transition-colors hover:bg-[#FDE68A]"
                            >
                              <LinkIcon size={12} strokeWidth={2.2} /> Link CRM
                            </button>
                          )}
                          {Number(r.advance) > 0 && (
                            <span title="Advance paid" className="shrink-0 rounded-md bg-[#EEF7EE] px-[7px] py-[2px] text-[11px] font-semibold text-[#2E6B3A]">
                              {safeFormatCurrency(r.advance)} adv
                            </span>
                          )}
                        </div>
                        {showManager && (
                          <div className="flex items-center gap-2">
                            <span aria-hidden="true" className="grid h-5 w-5 place-items-center rounded-full bg-[#E6E0F2] text-[10px] font-bold text-[#4B3A7A]">
                              {initials(r.manager)}
                            </span>
                            <button
                              type="button"
                              title={`Open ${r.manager || "Unassigned"}’s portfolio`}
                              onClick={() => onManager && onManager(r)}
                              className="relative z-[2] text-[13px] text-[#646464] underline decoration-transparent underline-offset-[3px] transition-colors hover:text-[#0A0A0A] hover:decoration-[#E85002]"
                            >
                              {r.manager || "Unassigned"}
                            </button>
                          </div>
                        )}
                      </div>
                      <span className={`hidden h-[26px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[12px] font-semibold min-[1600px]:inline-flex ${status.cls}`}>
                        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full" style={{ background: status.dot }} />
                        {status.label}
                      </span>
                    </div>

                    <span className={`text-right text-[16px] font-bold ${Number(r.total) < 0 ? "text-[#24507A]" : settled ? MUTED : "text-[#0A0A0A]"}`}>
                      {safeFormatCurrency(r.total)}
                    </span>
                    <div className={`${WIDE_ONLY} flex-col items-end gap-[3px]`}>
                      <span className={`text-[14px] font-semibold ${!od ? MUTED : share >= 50 ? "text-[#C10801]" : "text-[#C24A00]"}`}>{money(od)}</span>
                      {od > 0 && Number(r.total) > 0 ? <span className="text-[12px] text-[#737373]">{share}% of balance</span> : null}
                    </div>
                    <Cell value={r.current} tone="text-[#0A0A0A]" weight="font-medium" />
                    <Cell value={r.d30} tone="text-[#8A6A45]" />
                    <Cell value={r.d60} tone="text-[#C24A00]" />
                    <Cell value={r.d90} tone="text-[#C10801]" weight="font-bold" />
                  </div>
                );
              })}
              {progressive.hasMore && <div ref={moreRowsRef} className="h-10" aria-hidden="true" />}
            </>
          ) : (
            <div className="px-6 py-14 text-center">
              <p className="m-0 text-[15px] font-semibold text-[#0A0A0A]">{emptyTitle}</p>
              <p className="mt-1.5 text-[14px] text-[#646464]">{emptyHint}</p>
            </div>
          )}

          {/* Totals — pinned to the bottom of the scroller */}
          {totals && (
            <div className={`${GRID} ${PAD} sticky bottom-0 z-[3] items-start bg-[#F3F3F3] py-[18px] shadow-[0_-1px_0_#E8E8E8]`}>
              <div className="flex flex-col gap-1">
                <span className="text-[13px] font-semibold text-[#333333]">{totals.label}</span>
                {totals.sub ? <span className="text-[12px] text-[#646464]">{totals.sub}</span> : null}
              </div>
              <TotalCell value={totals.total} sub={totals.totalSub} big />
              <TotalCell value={totals.overdue} sub={totals.overdueSub} tone="text-[#C10801] font-bold" className={WIDE_ONLY} />
              <TotalCell value={totals.current} sub={totals.currentSub} />
              <TotalCell value={totals.d30} sub={totals.d30Sub} tone="text-[#8A6A45]" />
              <TotalCell value={totals.d60} sub={totals.d60Sub} tone="text-[#C24A00]" />
              <TotalCell value={totals.d90} sub={totals.d90Sub} tone="text-[#C10801] font-bold" />
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
