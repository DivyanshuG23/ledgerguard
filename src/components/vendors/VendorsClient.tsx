"use client";

import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  OctagonAlert,
  Search,
  ShieldCheck,
} from "lucide-react";
import { useMemo, useState } from "react";
import { CopyChip } from "@/components/ui/CopyChip";
import { EmptyState } from "@/components/ui/EmptyState";
import { KpiCard } from "@/components/ui/KpiCard";
import type {
  VendorComplianceSummary,
  VendorRiskLevel,
} from "@/lib/audit/analyticsService";
import { formatIndianDate, formatINR, roundCurrency } from "@/lib/format";

type RiskFilter = "ALL" | VendorRiskLevel;

const RISK_BADGES: Record<
  VendorRiskLevel,
  { label: string; classes: string }
> = {
  HIGH: {
    label: "High Risk",
    classes:
      "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900/70 dark:bg-rose-950/60 dark:text-rose-300",
  },
  MEDIUM: {
    label: "Needs Review",
    classes:
      "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/60 dark:text-amber-300",
  },
  LOW: {
    label: "Compliant",
    classes:
      "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/60 dark:text-emerald-300",
  },
};

export function VendorsClient({
  vendors,
}: {
  vendors: VendorComplianceSummary[];
}) {
  const [riskFilter, setRiskFilter] = useState<RiskFilter>("ALL");
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return vendors.filter((v) => {
      if (riskFilter !== "ALL" && v.riskLevel !== riskFilter) return false;
      if (!q) return true;
      return (
        v.vendorName.toLowerCase().includes(q) ||
        (v.vendorGstin?.toLowerCase().includes(q) ?? false) ||
        (v.stateName?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [vendors, riskFilter, query]);

  const highRiskCount = vendors.filter((v) => v.riskLevel === "HIGH").length;
  const validGstinCount = vendors.filter((v) => v.gstinValid === true).length;
  const totalVendorSpend = roundCurrency(
    vendors.reduce((sum, v) => sum + v.totalSpend, 0)
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Vendor Compliance Directory
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Supplier risk scorecards aggregated across all audit runs — monitor GSTIN validity,
          total spend, and recurring compliance flags.
        </p>
      </div>

      <section aria-label="Vendor summary metrics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Unique Vendors"
          value={vendors.length}
          helper="Grouped by GSTIN / party name"
          icon={<Building2 className="h-4 w-4 text-slate-400" />}
        />
        <KpiCard
          label="High-Risk Vendors"
          value={highRiskCount}
          tone={highRiskCount > 0 ? "red" : "green"}
          helper="Flagged bills or invalid GSTIN"
          icon={<OctagonAlert className="h-4 w-4 text-rose-600" />}
        />
        <KpiCard
          label="Mod-36 Verified GSTINs"
          value={validGstinCount}
          tone="green"
          helper={`Out of ${vendors.length} suppliers`}
          icon={<ShieldCheck className="h-4 w-4 text-emerald-600" />}
        />
        <KpiCard
          label="Total Audited Spend"
          value={formatINR(totalVendorSpend)}
          helper="Gross billed value across vendors"
        />
      </section>

      <div className="lg-card flex flex-col gap-3 rounded-2xl p-4 lg:flex-row lg:items-center lg:justify-between">
        <div
          role="tablist"
          aria-label="Filter vendors by compliance risk"
          className="flex flex-wrap gap-1.5"
        >
          {(["ALL", "HIGH", "MEDIUM", "LOW"] as const).map((level) => {
            const selected = riskFilter === level;
            const label =
              level === "ALL"
                ? `All (${vendors.length})`
                : level === "HIGH"
                  ? `High Risk (${highRiskCount})`
                  : level === "MEDIUM"
                    ? `Needs Review (${vendors.filter((v) => v.riskLevel === "MEDIUM").length})`
                    : `Compliant (${vendors.filter((v) => v.riskLevel === "LOW").length})`;

            return (
              <button
                key={level}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setRiskFilter(level)}
                className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                  selected
                    ? "bg-slate-900 text-white dark:bg-indigo-600"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        <search className="w-full lg:w-80">
          <label htmlFor="vendor-search" className="visually-hidden">
            Search vendor name, GSTIN, or state
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              id="vendor-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search vendor, GSTIN, or state..."
              className="block min-h-10 w-full rounded-lg border border-slate-300 bg-white py-1.5 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
        </search>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Building2 className="h-5 w-5" />}
          title={vendors.length === 0 ? "No vendor records yet" : "No matching vendors"}
          description={
            vendors.length === 0
              ? "Upload vendor invoices in Bulk Upload Audit to build your supplier compliance directory automatically."
              : "Clear your search or switch risk filter tabs."
          }
          actionLabel={vendors.length === 0 ? "Upload Invoices" : undefined}
          actionHref={vendors.length === 0 ? "/upload" : undefined}
        />
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-label="Vendor compliance ledger"
          className="lg-card overflow-auto rounded-2xl"
        >
          <table className="w-full min-w-[920px] border-collapse text-left text-sm">
            <caption className="visually-hidden">
              Aggregated vendor compliance and spend directory
            </caption>
            <thead className="sticky top-0 z-10 border-b border-slate-200/80 bg-slate-50/90 text-xs font-semibold uppercase tracking-wide text-slate-600 backdrop-blur-xs dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-slate-300">
              <tr>
                <th scope="col" className="px-4 py-3">
                  Supplier &amp; GSTIN
                </th>
                <th scope="col" className="px-4 py-3">
                  State
                </th>
                <th scope="col" className="px-4 py-3">
                  Risk Level
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Bills
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Total Spend
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Variance
                </th>
                <th scope="col" className="px-4 py-3">
                  Top Issue / Last Billed
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 dark:divide-white/[0.06]">
              {filtered.map((vendor) => {
                const riskMeta = RISK_BADGES[vendor.riskLevel];
                return (
                  <tr key={vendor.vendorKey} className="lg-table-row">
                    <td className="px-4 py-3.5 align-top">
                      <p className="font-medium text-slate-900 dark:text-slate-100">
                        {vendor.vendorName}
                      </p>
                      <div className="mt-1 flex items-center gap-2">
                        <CopyChip value={vendor.vendorGstin} placeholder="Missing GSTIN" />
                        {vendor.gstinValid === false ? (
                          <span className="text-[11px] font-semibold text-rose-700 dark:text-rose-400">
                            Invalid Mod-36
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 align-top text-xs text-slate-600 dark:text-slate-400">
                      {vendor.stateName ?? "—"}
                    </td>
                    <td className="px-4 py-3.5 align-top">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${riskMeta.classes}`}
                      >
                        {vendor.riskLevel === "HIGH" ? (
                          <OctagonAlert className="h-3 w-3" aria-hidden="true" />
                        ) : vendor.riskLevel === "MEDIUM" ? (
                          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        )}
                        <span>{riskMeta.label}</span>
                      </span>
                    </td>
                    <td className="px-4 py-3.5 align-top text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                      {vendor.invoiceCount}
                      <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                        {vendor.verifiedCount}G / {vendor.warningCount}Y / {vendor.flaggedCount}R
                      </span>
                    </td>
                    <td className="px-4 py-3.5 align-top text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {formatINR(vendor.totalSpend)}
                    </td>
                    <td
                      className={`px-4 py-3.5 align-top text-right font-mono tabular-nums font-medium ${
                        vendor.discrepancyExposure > 0
                          ? "text-rose-700 dark:text-rose-400"
                          : "text-slate-600 dark:text-slate-400"
                      }`}
                    >
                      {formatINR(vendor.discrepancyExposure)}
                    </td>
                    <td className="px-4 py-3.5 align-top text-xs text-slate-600 dark:text-slate-400">
                      <p className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                        {vendor.topFlagCode ?? "All checks passed"}
                      </p>
                      <p className="mt-0.5 text-slate-500 dark:text-slate-400">
                        Last: {formatIndianDate(vendor.lastBilledAt)}
                      </p>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
