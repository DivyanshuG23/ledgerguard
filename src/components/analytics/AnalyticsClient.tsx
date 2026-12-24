"use client";

import { useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  OctagonAlert,
  ShieldAlert,
} from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { KpiCard } from "@/components/ui/KpiCard";
import { SpotlightCard } from "@/components/ui/SpotlightCard";
import type { GstAnalyticsSummary } from "@/lib/audit/analyticsService";
import { formatINR, roundCurrency } from "@/lib/format";

export function AnalyticsClient({
  summary,
}: {
  summary: GstAnalyticsSummary;
}) {
  const [hoveredMonth, setHoveredMonth] = useState<string | null>(null);
  const totalGst = roundCurrency(
    summary.cgstTotal + summary.sgstTotal + summary.igstTotal + summary.cessTotal
  );

  const cgstPct = totalGst > 0 ? Math.round((summary.cgstTotal / totalGst) * 100) : 0;
  const sgstPct = totalGst > 0 ? Math.round((summary.sgstTotal / totalGst) * 100) : 0;
  const igstPct = totalGst > 0 ? Math.max(0, 100 - cgstPct - sgstPct) : 0;

  const maxMonthlyGst = Math.max(
    1,
    ...summary.monthlyTrend.map((m) => Math.max(m.gstAmount, m.taxableAmount * 0.25))
  );

  const maxRuleCount = Math.max(1, ...summary.topRules.map((r) => r.count));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          GST &amp; Input Tax Credit (ITC) Analytics
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Track claimable Input Tax Credit, CGST/SGST/IGST composition, and recurring compliance
          leakages across all audited invoices.
        </p>
      </div>

      {summary.totalInvoices === 0 ? (
        <EmptyState
          icon={<BarChart3 className="h-5 w-5" />}
          title="No analytics data available yet"
          description="Run your first bulk invoice audit to unlock ITC eligibility charts, tax mix breakdowns, and rule trend analysis."
          actionLabel="Start Bulk Audit"
          actionHref="/upload"
        />
      ) : (
        <>
          {/* ITC Eligibility KPIs */}
          <section aria-label="Input Tax Credit summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              label="Total Input GST Audited"
              value={formatINR(totalGst)}
              helper={`Across ${summary.totalInvoices} audited bills`}
              icon={<BarChart3 className="h-4 w-4 text-slate-400" />}
            />
            <KpiCard
              label="Claimable ITC (Green)"
              value={formatINR(summary.eligibleItcGst)}
              tone="green"
              helper="Passed all deterministic rules"
              icon={<CheckCircle2 className="h-4 w-4 text-emerald-600" />}
            />
            <KpiCard
              label="ITC on Hold (Yellow)"
              value={formatINR(summary.reviewItcGst)}
              tone="yellow"
              helper="Needs missing field or date check"
              icon={<AlertTriangle className="h-4 w-4 text-amber-600" />}
            />
            <KpiCard
              label="At-Risk / Blocked ITC (Red)"
              value={formatINR(summary.blockedRiskItcGst)}
              tone={summary.blockedRiskItcGst > 0 ? "red" : "default"}
              helper="Invalid GSTIN, duplicate, or math error"
              icon={<OctagonAlert className="h-4 w-4 text-rose-600" />}
            />
          </section>

          <div className="grid gap-6 lg:grid-cols-12">
            {/* Monthly GST & Discrepancy Trend */}
            <SpotlightCard
              as="section"
              className="rounded-2xl p-6 lg:col-span-7"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2
                    id="monthly-trend-heading"
                    className="text-sm font-semibold text-slate-900 dark:text-slate-100"
                  >
                    Monthly Input GST &amp; Variance Trend
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Last {summary.monthlyTrend.length} active billing month(s) — hover any month for details
                  </p>
                </div>
                <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm bg-blue-700 dark:bg-indigo-500" aria-hidden="true" />
                    GST Billed
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm bg-rose-500" aria-hidden="true" />
                    Discrepancy
                  </span>
                </div>
              </div>

              <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-6">
                {summary.monthlyTrend.map((point) => {
                  const gstHeight = Math.max(
                    8,
                    Math.round((point.gstAmount / maxMonthlyGst) * 140)
                  );
                  const discHeight =
                    point.discrepancyAmount > 0
                      ? Math.max(6, Math.round((point.discrepancyAmount / maxMonthlyGst) * 140))
                      : 0;
                  const isHovered = hoveredMonth === point.month;

                  return (
                    <div
                      key={point.month}
                      onMouseEnter={() => setHoveredMonth(point.month)}
                      onMouseLeave={() => setHoveredMonth(null)}
                      className={`flex flex-col items-center rounded-lg border p-3 transition-colors ${
                        isHovered
                          ? "border-indigo-300 bg-indigo-50/60 dark:border-indigo-700 dark:bg-indigo-950/40"
                          : "border-slate-100 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-800/50"
                      }`}
                    >
                      <div className="flex h-36 items-end gap-1.5">
                        <div
                          title={`GST: ${formatINR(point.gstAmount)}`}
                          style={{ height: `${gstHeight}px` }}
                          className="w-5 rounded-t bg-blue-700 transition-all dark:bg-indigo-500"
                        />
                        {discHeight > 0 ? (
                          <div
                            title={`Discrepancy: ${formatINR(point.discrepancyAmount)}`}
                            style={{ height: `${discHeight}px` }}
                            className="w-4 rounded-t bg-rose-500 transition-all"
                          />
                        ) : null}
                      </div>
                      <span className="mt-2 font-mono text-xs font-semibold text-slate-800 dark:text-slate-200">
                        {point.month}
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-300">
                        {isHovered && point.discrepancyAmount > 0
                          ? `Var: ${formatINR(point.discrepancyAmount, { decimals: 0 })}`
                          : formatINR(point.gstAmount, { decimals: 0 })}
                      </span>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400">
                        {point.invoiceCount} bill{point.invoiceCount === 1 ? "" : "s"}
                      </span>
                    </div>
                  );
                })}
              </div>
            </SpotlightCard>

            {/* CGST / SGST / IGST Tax Mix */}
            <SpotlightCard
              as="section"
              className="flex flex-col justify-between rounded-2xl p-6 lg:col-span-5"
            >
              <div>
                <h2
                  id="tax-mix-heading"
                  className="text-sm font-semibold text-slate-900 dark:text-slate-100"
                >
                  GST Tax Component Mix
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Intra-state (CGST + SGST) vs Inter-state (IGST) distribution
                </p>

                <div className="mt-5 flex h-3.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  {cgstPct > 0 ? (
                    <div style={{ width: `${cgstPct}%` }} className="bg-blue-700 dark:bg-indigo-500" />
                  ) : null}
                  {sgstPct > 0 ? (
                    <div style={{ width: `${sgstPct}%` }} className="bg-sky-500" />
                  ) : null}
                  {igstPct > 0 ? (
                    <div style={{ width: `${igstPct}%` }} className="bg-emerald-600" />
                  ) : null}
                </div>

                <dl className="mt-5 space-y-3 text-xs">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
                    <dt className="flex items-center gap-2 font-medium text-slate-700 dark:text-slate-300">
                      <span className="h-2.5 w-2.5 rounded-full bg-blue-700 dark:bg-indigo-500" aria-hidden="true" />
                      CGST (Central)
                    </dt>
                    <dd className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {formatINR(summary.cgstTotal)} ({cgstPct}%)
                    </dd>
                  </div>
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
                    <dt className="flex items-center gap-2 font-medium text-slate-700 dark:text-slate-300">
                      <span className="h-2.5 w-2.5 rounded-full bg-sky-500" aria-hidden="true" />
                      SGST (State)
                    </dt>
                    <dd className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {formatINR(summary.sgstTotal)} ({sgstPct}%)
                    </dd>
                  </div>
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
                    <dt className="flex items-center gap-2 font-medium text-slate-700 dark:text-slate-300">
                      <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" aria-hidden="true" />
                      IGST (Integrated)
                    </dt>
                    <dd className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {formatINR(summary.igstTotal)} ({igstPct}%)
                    </dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="font-medium text-slate-700 dark:text-slate-300">Cess</dt>
                    <dd className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {formatINR(summary.cessTotal)}
                    </dd>
                  </div>
                </dl>
              </div>
            </SpotlightCard>
          </div>

          {/* Top Discrepancy Rules Breakdown */}
          <SpotlightCard
            as="section"
            className="rounded-2xl p-6"
          >
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-slate-500 dark:text-slate-400" aria-hidden="true" />
              <h2
                id="top-rules-heading"
                className="text-sm font-semibold text-slate-900 dark:text-slate-100"
              >
                Most Frequent Compliance Flags
              </h2>
            </div>

            {summary.topRules.length === 0 ? (
              <p className="mt-3 text-xs text-emerald-700 dark:text-emerald-400">
                Zero compliance flags triggered across all audited bills.
              </p>
            ) : (
              <ul className="mt-4 space-y-3">
                {summary.topRules.map((rule) => {
                  const pct = Math.round((rule.count / maxRuleCount) * 100);
                  return (
                    <li key={rule.code} className="space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="inline-flex items-center gap-2 font-mono font-semibold text-slate-800 dark:text-slate-200">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] ${
                              rule.severity === "ERROR"
                                ? "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
                                : "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                            }`}
                          >
                            {rule.severity}
                          </span>
                          <span>{rule.code}</span>
                        </span>
                        <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                          {rule.count} bill{rule.count === 1 ? "" : "s"}
                          {rule.discrepancyAmount > 0
                            ? ` • ${formatINR(rule.discrepancyAmount)} variance`
                            : ""}
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          style={{ width: `${pct}%` }}
                          className={`h-full rounded-full ${
                            rule.severity === "ERROR" ? "bg-rose-500" : "bg-amber-400"
                          }`}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </SpotlightCard>
        </>
      )}
    </div>
  );
}
