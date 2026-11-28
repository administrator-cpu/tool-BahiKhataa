"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { prefetchVendorLedger } from "@/app/common/lib/ledgerPrefetch";
import AgeingTable from "@/app/common/components/AgeingTable";
import { buildAgeing, vendorAgeing, ageingTotals } from "@/app/common/lib/ageing";

/** Payables table. `vendors` arrive already filtered; `totals` come from the dashboard. */
export default function VendorTable({ vendors = [], isLoading = false, totals, compact = false }) {
  const router = useRouter();
  const [openingId, setOpeningId] = useState(null);

  const rows = useMemo(
    () =>
      (Array.isArray(vendors) ? vendors : []).map((v, index) => ({
        id: v?.id ?? index,
        name: String(v?.name || "Unknown"),
        total: v?.aging?.total,
        current: v?.aging?.current,
        d30: v?.aging?.thirtyPlus,
        d60: v?.aging?.sixtyPlus,
        d90: v?.aging?.ninetyPlus,
        advance: v?.availableAdvance,
      })),
    [vendors]
  );

  const ownTotals = useMemo(
    () => ageingTotals(buildAgeing(vendors || [], vendorAgeing), "All vendors", { isLoading }),
    [vendors, isLoading]
  );

  return (
    <AgeingTable
      rows={rows}
      isLoading={isLoading}
      entityLabel="Vendor / supplier"
      totalLabel="Payable"
      openingId={openingId}
      compact={compact}
      totals={totals || ownTotals}
      emptyTitle="No vendors match"
      emptyHint="Clear the search, or add your first supplier."
      onPrefetch={(r) => prefetchVendorLedger(router, r.id)}
      onOpen={(r) => {
        setOpeningId(r.id);
        router.push(`/dashboard/purchase-ledger/${r.id}`);
      }}
    />
  );
}
