"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { prefetchCustomerLedger } from "@/app/common/lib/ledgerPrefetch";
import AgeingTable from "@/app/common/components/AgeingTable";
import { buildAgeing, customerAgeing, ageingTotals } from "@/app/common/lib/ageing";
import CompareAndSyncModal from "./CompareAndSyncModal";

/**
 * Receivables table. `customers` arrive already filtered by the dashboard;
 * `totals` are the dashboard's ageing figures for the same rows.
 */
export default function CustomerTable({
  customers = [],
  currentUserRole,
  onRefresh,
  isLoading = false,
  totals,
  compact = false,
}) {
  const router = useRouter();
  const isAdmin = currentUserRole === "admin";
  const [syncModal, setSyncModal] = useState({ isOpen: false, customerId: null, customerName: "" });
  const [openingId, setOpeningId] = useState(null);

  const rows = useMemo(
    () =>
      (Array.isArray(customers) ? customers : []).map((c, index) => ({
        id: c?.id ?? index,
        name: String(c?.company || c?.companyName || "Unknown"),
        manager: c?.manager,
        managerId: c?.managerId,
        total: c?.outstanding,
        current: c?.current,
        d30: c?.d30,
        d60: c?.d60,
        d90: c?.d90,
        crmLinked: !!c?.isCrmLinked,
      })),
    [customers]
  );

  // Pages that don't pass totals (e.g. a manager's portfolio) get them computed here
  const ownTotals = useMemo(
    () => ageingTotals(buildAgeing(customers || [], customerAgeing), isAdmin ? "All customers" : "Portfolio", { isLoading }),
    [customers, isAdmin, isLoading]
  );

  return (
    <>
      <AgeingTable
        rows={rows}
        isLoading={isLoading}
        entityLabel="Customer"
        totalLabel="Outstanding"
        showManager={isAdmin}
        showCrm={isAdmin}
        openingId={openingId}
        compact={compact}
        totals={totals || ownTotals}
        emptyTitle="No customers match"
        emptyHint="Clear the search or change the filters."
        onPrefetch={(r) => prefetchCustomerLedger(router, r.id)}
        onOpen={(r) => {
          setOpeningId(r.id);
          router.push(`/dashboard/ledger/${r.id}`);
        }}
        onManager={(r) => r.managerId && r.managerId !== "none" && router.push(`/dashboard/sales/${r.managerId}`)}
        onSync={(r) => setSyncModal({ isOpen: true, customerId: r.id, customerName: r.name })}
      />

      <CompareAndSyncModal
        isOpen={syncModal.isOpen}
        onClose={() => setSyncModal({ isOpen: false, customerId: null, customerName: "" })}
        customerId={syncModal.customerId}
        customerName={syncModal.customerName}
        onSuccess={() => onRefresh && onRefresh()}
      />
    </>
  );
}
