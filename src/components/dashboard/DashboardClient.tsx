"use client";

import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileSpreadsheet,
  FileUp,
  IndianRupee,
  OctagonAlert,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent } from "react";
import type { AppShellUser } from "@/components/layout/AppShell";
import { EmptyState } from "@/components/ui/EmptyState";
import { KpiCard } from "@/components/ui/KpiCard";
import { SpotlightCard } from "@/components/ui/SpotlightCard";
import { useToast } from "@/components/ui/ToastProvider";
import { validateGstin } from "@/lib/audit/gstin";
import { formatIndianDate, formatINR, roundCurrency } from "@/lib/format";

export interface DashboardClientOption {
  id: string;
  name: string;
  gstin: string | null;
}

export interface DashboardRunItem {
  id: string;
  clientId: string | null;
  clientName: string | null;
  title: string;
  financialPeriod: string | null;
  businessGstinSnapshot: string | null;
  totalInvoices: number;
  verifiedCount: number;
  warningCount: number;
  flaggedCount: number;
  totalTaxableAmount: number;
  totalGstAmount: number;
  totalDiscrepancyAmount: number;
  status: string;
  createdAt: string;
}

export interface DashboardKpis {
  totalRuns: number;
  totalInvoices: number;
  verifiedCount: number;
  warningCount: number;
  flaggedCount: number;
  totalDiscrepancyAmount: number;
}

interface DashboardClientProps {
  user: AppShellUser;
  clients?: DashboardClientOption[];
  initialClientId?: string;
  initialRuns: DashboardRunItem[];
  initialKpis: DashboardKpis;
  dbUnavailable?: boolean;
}

export function DashboardClient({
  user,
  clients = [],
  initialClientId = "",
  initialRuns,
  initialKpis,
  dbUnavailable = false,
}: DashboardClientProps) {
  const router = useRouter();
  const { pushToast } = useToast();
  const deleteDialogRef = useRef<HTMLDialogElement>(null);

  const [runs, setRuns] = useState(initialRuns);
  const [selectedClientId, setSelectedClientId] = useState(initialClientId);
  const [hoveredSlice, setHoveredSlice] = useState<"GREEN" | "YELLOW" | "RED" | null>(null);
  const [gstinInput, setGstinInput] = useState(user.businessGstin ?? "");
  const [savingGstin, setSavingGstin] = useState(false);
  const [gstinNotice, setGstinNotice] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<DashboardRunItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const liveGstinCheck = useMemo(() => {
    const trimmed = gstinInput.trim();
    if (!trimmed) return null;
    return validateGstin(trimmed);
  }, [gstinInput]);

  const visibleRuns = useMemo(() => {
    if (!selectedClientId) return runs;
    return runs.filter((r) => r.clientId === selectedClientId);
  }, [runs, selectedClientId]);

  const kpis = useMemo<DashboardKpis>(() => {
    if (!selectedClientId && visibleRuns.length === initialRuns.length) {
      return initialKpis;
    }
    return {
      totalRuns: visibleRuns.length,
      totalInvoices: visibleRuns.reduce((s, r) => s + r.totalInvoices, 0),
      verifiedCount: visibleRuns.reduce((s, r) => s + r.verifiedCount, 0),
      warningCount: visibleRuns.reduce((s, r) => s + r.warningCount, 0),
      flaggedCount: visibleRuns.reduce((s, r) => s + r.flaggedCount, 0),
      totalDiscrepancyAmount: roundCurrency(
        visibleRuns.reduce((s, r) => s + r.totalDiscrepancyAmount, 0)
      ),
    };
  }, [visibleRuns, selectedClientId, initialRuns.length, initialKpis]);

  const totalTaxable = useMemo(
    () => roundCurrency(visibleRuns.reduce((s, r) => s + r.totalTaxableAmount, 0)),
    [visibleRuns]
  );
  const totalGst = useMemo(
    () => roundCurrency(visibleRuns.reduce((s, r) => s + r.totalGstAmount, 0)),
    [visibleRuns]
  );

  const verifiedPct =
    kpis.totalInvoices > 0
      ? Math.round((kpis.verifiedCount / kpis.totalInvoices) * 100)
      : 0;
  const warningPct =
    kpis.totalInvoices > 0
      ? Math.round((kpis.warningCount / kpis.totalInvoices) * 100)
      : 0;
  const flaggedPct =
    kpis.totalInvoices > 0
      ? Math.max(0, 100 - verifiedPct - warningPct)
      : 0;

  // SVG Donut math (radius = 38, circumference = 2 * pi * 38 ≈ 238.76)
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const greenLen = (verifiedPct / 100) * circumference;
  const yellowLen = (warningPct / 100) * circumference;
  const redLen = (flaggedPct / 100) * circumference;

  async function handleSaveGstin(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSavingGstin(true);
    setGstinNotice(null);

    try {
      const response = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessGstin: gstinInput.trim() ? gstinInput.trim().toUpperCase() : null,
        }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        setGstinNotice({
          type: "err",
          text: payload?.error?.message ?? "Unable to save GSTIN.",
        });
        return;
      }
      setGstinNotice({ type: "ok", text: "Business GSTIN saved to workspace." });
      pushToast({ tone: "success", title: "Workspace GSTIN updated" });
      router.refresh();
    } catch {
      setGstinNotice({ type: "err", text: "Network error while saving GSTIN." });
    } finally {
      setSavingGstin(false);
    }
  }

  function openDeleteConfirm(run: DashboardRunItem) {
    setPendingDelete(run);
    deleteDialogRef.current?.showModal();
  }

  async function confirmDeleteRun() {
    if (!pendingDelete) return;
    setDeleting(true);

    try {
      const res = await fetch(`/api/audit-runs/${pendingDelete.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        const remaining = runs.filter((r) => r.id !== pendingDelete.id);
        setRuns(remaining);
        pushToast({ tone: "info", title: `Deleted "${pendingDelete.title}"` });
      }
    } finally {
      setDeleting(false);
      setPendingDelete(null);
      deleteDialogRef.current?.close();
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Compliance Audit Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Real-time overview of audited vendor bills, ITC exposure, and audit sessions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {clients.length > 0 ? (
            <select
              aria-label="Filter dashboard by client entity"
              value={selectedClientId}
              onChange={(e) => setSelectedClientId(e.target.value)}
              className="min-h-11 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-800 shadow-2xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <option value="">All Client Entities ({runs.length})</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          ) : null}

          <Link
            href={selectedClientId ? `/upload?clientId=${selectedClientId}` : "/upload"}
            className="lg-btn-primary inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold"
          >
            <FileUp className="h-4 w-4" aria-hidden="true" />
            <span>New Bulk Audit</span>
          </Link>
        </div>
      </div>

      {dbUnavailable ? (
        <div
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
        >
          Database connection is not active yet. Configure <code className="font-mono">MONGODB_URI</code>{" "}
          in <code className="font-mono">.env.local</code> to load and persist audit runs.
        </div>
      ) : null}

      {/* KPI Cards */}
      <section aria-label="Audit summary metrics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Total Bills Audited"
          value={kpis.totalInvoices}
          helper={`Across ${kpis.totalRuns} audit run${kpis.totalRuns === 1 ? "" : "s"}`}
          icon={<FileSpreadsheet className="h-4 w-4 text-slate-400" />}
        />
        <KpiCard
          label="Verified (Green)"
          value={kpis.verifiedCount}
          tone="green"
          helper={`${verifiedPct}% clean • ${kpis.warningCount} need review`}
          icon={<CheckCircle2 className="h-4 w-4 text-emerald-600" />}
        />
        <KpiCard
          label="Flagged (Red)"
          value={kpis.flaggedCount}
          tone="red"
          helper="Duplicates, invalid GSTIN, or math error"
          icon={<OctagonAlert className="h-4 w-4 text-rose-600" />}
        />
        <KpiCard
          label="Discrepancy Exposure"
          value={formatINR(kpis.totalDiscrepancyAmount)}
          tone={kpis.totalDiscrepancyAmount > 0 ? "red" : "default"}
          helper="Flagged tax & payment variance at risk"
          icon={<IndianRupee className="h-4 w-4 text-slate-400" />}
        />
      </section>

      {/* Audit Health & Tax Exposure Analytics */}
      <section
        aria-label="Audit health and financial exposure analytics"
        className="grid gap-4 lg:grid-cols-12"
      >
        {/* Status Distribution Donut */}
        <SpotlightCard as="section" className="flex flex-col justify-between rounded-2xl p-6 lg:col-span-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Audit Status Breakdown
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Hover segments to inspect verified vs review vs flagged distribution
              </p>
            </div>
            <span className="font-mono text-xs font-semibold text-slate-600 dark:text-slate-300">
              {kpis.totalInvoices} bills
            </span>
          </div>

          <div className="mt-4 flex flex-col items-center gap-6 sm:flex-row">
            <div className="relative h-28 w-28 shrink-0">
              <svg
                viewBox="0 0 100 100"
                role="img"
                aria-label={`Invoice status distribution: ${verifiedPct}% verified, ${warningPct}% review needed, ${flaggedPct}% flagged`}
                className="h-28 w-28 -rotate-90"
              >
                <circle
                  cx="50"
                  cy="50"
                  r={radius}
                  fill="none"
                  className="stroke-slate-200 dark:stroke-slate-800"
                  strokeWidth="12"
                />
                {kpis.totalInvoices > 0 ? (
                  <>
                    <circle
                      cx="50"
                      cy="50"
                      r={radius}
                      fill="none"
                      stroke="#059669"
                      strokeWidth={hoveredSlice === "GREEN" ? "14" : "12"}
                      strokeDasharray={`${greenLen} ${circumference}`}
                      strokeDashoffset={0}
                      className="cursor-pointer transition-all"
                      onMouseEnter={() => setHoveredSlice("GREEN")}
                      onMouseLeave={() => setHoveredSlice(null)}
                    />
                    <circle
                      cx="50"
                      cy="50"
                      r={radius}
                      fill="none"
                      stroke="#D97706"
                      strokeWidth={hoveredSlice === "YELLOW" ? "14" : "12"}
                      strokeDasharray={`${yellowLen} ${circumference}`}
                      strokeDashoffset={-greenLen}
                      className="cursor-pointer transition-all"
                      onMouseEnter={() => setHoveredSlice("YELLOW")}
                      onMouseLeave={() => setHoveredSlice(null)}
                    />
                    <circle
                      cx="50"
                      cy="50"
                      r={radius}
                      fill="none"
                      stroke="#DC2626"
                      strokeWidth={hoveredSlice === "RED" ? "14" : "12"}
                      strokeDasharray={`${redLen} ${circumference}`}
                      strokeDashoffset={-(greenLen + yellowLen)}
                      className="cursor-pointer transition-all"
                      onMouseEnter={() => setHoveredSlice("RED")}
                      onMouseLeave={() => setHoveredSlice(null)}
                    />
                  </>
                ) : null}
              </svg>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100">
                  {hoveredSlice === "GREEN"
                    ? `${verifiedPct}%`
                    : hoveredSlice === "YELLOW"
                      ? `${warningPct}%`
                      : hoveredSlice === "RED"
                        ? `${flaggedPct}%`
                        : `${verifiedPct}%`}
                </span>
                <span className="text-[9px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  {hoveredSlice ?? "CLEAN"}
                </span>
              </div>
            </div>

            <figcaption className="w-full space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 font-medium text-slate-700 dark:text-slate-300">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" aria-hidden="true" />
                  Verified (Green)
                </span>
                <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                  {kpis.verifiedCount} ({verifiedPct}%)
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 font-medium text-slate-700 dark:text-slate-300">
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-500" aria-hidden="true" />
                  Review Needed (Yellow)
                </span>
                <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                  {kpis.warningCount} ({warningPct}%)
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 font-medium text-slate-700 dark:text-slate-300">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-600" aria-hidden="true" />
                  Flagged (Red)
                </span>
                <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                  {kpis.flaggedCount} ({flaggedPct}%)
                </span>
              </div>
            </figcaption>
          </div>
        </SpotlightCard>

        {/* Financial Ledger Exposure + Business GSTIN Bar */}
        <SpotlightCard as="section" className="flex flex-col justify-between gap-4 rounded-2xl p-6 lg:col-span-7">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Ledger Volume &amp; Workspace GSTIN
            </h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/60">
                <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Taxable Volume
                </p>
                <p className="mt-1 font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {formatINR(totalTaxable)}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/60">
                <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Total GST Audited
                </p>
                <p className="mt-1 font-mono text-base font-semibold tabular-nums text-blue-800 dark:text-indigo-400">
                  {formatINR(totalGst)}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/60">
                <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  At-Risk Variance
                </p>
                <p
                  className={`mt-1 font-mono text-base font-semibold tabular-nums ${
                    kpis.totalDiscrepancyAmount > 0
                      ? "text-rose-700 dark:text-rose-400"
                      : "text-emerald-700 dark:text-emerald-400"
                  }`}
                >
                  {formatINR(kpis.totalDiscrepancyAmount)}
                </p>
              </div>
            </div>
          </div>

          <form
            onSubmit={handleSaveGstin}
            className="border-t border-slate-200 pt-4 dark:border-slate-800"
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div className="flex-1">
                <label
                  htmlFor="workspace-gstin"
                  className="block text-xs font-semibold text-slate-800 dark:text-slate-200"
                >
                  Active Business / Client GSTIN
                </label>
                <p id="workspace-gstin-help" className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Enables intra-state (CGST+SGST) vs inter-state (IGST) supply compliance checks.
                </p>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <input
                  id="workspace-gstin"
                  name="businessGstin"
                  type="text"
                  maxLength={15}
                  autoCorrect="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  aria-describedby="workspace-gstin-help"
                  value={gstinInput}
                  onChange={(e) => setGstinInput(e.target.value.toUpperCase())}
                  placeholder="27AABCU9603R1Z5"
                  className="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm text-slate-900 uppercase sm:w-52 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
                <button
                  type="submit"
                  disabled={savingGstin || Boolean(liveGstinCheck && !liveGstinCheck.isValid)}
                  className="inline-flex min-h-10 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                >
                  {savingGstin ? "Saving..." : "Save GSTIN"}
                </button>
              </div>
            </div>

            {liveGstinCheck ? (
              <p
                className={`mt-2 inline-flex items-center gap-1.5 text-xs font-medium ${
                  liveGstinCheck.isValid ? "text-emerald-700" : "text-rose-700"
                }`}
              >
                {liveGstinCheck.isValid ? (
                  <>
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      Valid Mod-36 GSTIN • {liveGstinCheck.stateName} ({liveGstinCheck.stateCode})
                    </span>
                  </>
                ) : (
                  <>
                    <OctagonAlert className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {liveGstinCheck.reason === "INVALID_CHECKSUM"
                        ? `Checksum mismatch (expected 15th char '${liveGstinCheck.expectedCheckDigit}')`
                        : liveGstinCheck.reason === "INVALID_STATE_CODE"
                          ? `Unknown GST state code '${liveGstinCheck.stateCode}'`
                          : "Enter full 15-character Indian GSTIN format"}
                    </span>
                  </>
                )}
              </p>
            ) : null}

            {gstinNotice ? (
              <p
                role={gstinNotice.type === "err" ? "alert" : "status"}
                className={`mt-1.5 text-xs font-medium ${
                  gstinNotice.type === "err" ? "text-rose-700" : "text-blue-700"
                }`}
              >
                {gstinNotice.text}
              </p>
            ) : null}
          </form>
        </SpotlightCard>
      </section>

      {/* Recent Audit Runs */}
      <section aria-labelledby="recent-runs-heading" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2
            id="recent-runs-heading"
            className="text-base font-semibold text-slate-900 dark:text-slate-100"
          >
            Recent Audit Runs
          </h2>
        </div>

        {visibleRuns.length === 0 ? (
          <EmptyState
            icon={<FileUp className="h-5 w-5" />}
            title={
              selectedClientId
                ? "No audit runs for this client yet"
                : "No audit runs created yet"
            }
            description="Upload a batch of vendor PDFs or WhatsApp bill photos to run Gemini extraction and deterministic GST compliance checks."
            actionLabel="Start First Audit Run"
            actionHref={selectedClientId ? `/upload?clientId=${selectedClientId}` : "/upload"}
          />
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-labelledby="recent-runs-heading"
            className="lg-card overflow-auto rounded-2xl"
          >
            <table className="w-full min-w-[780px] border-collapse text-left text-sm">
              <caption className="visually-hidden">Recent GST invoice audit sessions</caption>
              <thead className="sticky top-0 z-10 border-b border-slate-200/80 bg-slate-50/90 text-xs font-semibold uppercase tracking-wide text-slate-600 backdrop-blur-xs dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-slate-300">
                <tr>
                  <th scope="col" className="px-4 py-3">
                    Audit Run
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Period
                  </th>
                  <th scope="col" className="px-4 py-3 text-right">
                    Bills
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Breakdown
                  </th>
                  <th scope="col" className="px-4 py-3 text-right">
                    Discrepancy
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Created
                  </th>
                  <th scope="col" className="px-4 py-3 text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-white/[0.06]">
                {visibleRuns.map((run) => (
                  <tr key={run.id} className="lg-table-row">
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/audit/${run.id}`}
                          className="font-medium text-slate-900 hover:text-blue-700 hover:underline dark:text-slate-100 dark:hover:text-indigo-400"
                        >
                          {run.title}
                        </Link>
                        {run.clientName ? (
                          <span className="rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                            {run.clientName}
                          </span>
                        ) : null}
                      </div>
                      {run.businessGstinSnapshot ? (
                        <span className="mt-0.5 block font-mono text-xs text-slate-500 dark:text-slate-400">
                          GSTIN: {run.businessGstinSnapshot}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs text-slate-600 dark:text-slate-400">
                      {run.financialPeriod ?? "—"}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                      {run.totalInvoices}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium">
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          {run.verifiedCount}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-0.5 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                          {run.warningCount}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded bg-rose-50 px-2 py-0.5 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
                          <OctagonAlert className="h-3 w-3" aria-hidden="true" />
                          {run.flaggedCount}
                        </span>
                      </div>
                    </td>
                    <td
                      className={`px-4 py-3.5 text-right font-mono tabular-nums font-medium ${
                        run.totalDiscrepancyAmount > 0
                          ? "text-rose-700 dark:text-rose-400"
                          : "text-slate-600 dark:text-slate-400"
                      }`}
                    >
                      {formatINR(run.totalDiscrepancyAmount)}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600 dark:text-slate-400">
                      {formatIndianDate(run.createdAt)}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <div className="inline-flex items-center justify-end gap-2">
                        <Link
                          href={`/audit/${run.id}`}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                        >
                          <span>Report</span>
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                        <button
                          type="button"
                          onClick={() => openDeleteConfirm(run)}
                          aria-label={`Delete audit run ${run.title}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 dark:border-slate-700 dark:text-slate-400 dark:hover:border-rose-900 dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Native Accessible Delete Confirmation Dialog */}
      <dialog
        ref={deleteDialogRef}
        aria-labelledby="delete-run-title"
        className="m-auto w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900"
      >
        <h2
          id="delete-run-title"
          className="text-base font-semibold text-slate-900 dark:text-slate-100"
        >
          Delete Audit Run?
        </h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          This will permanently delete{" "}
          <span className="font-medium text-slate-900 dark:text-slate-100">
            {pendingDelete?.title}
          </span>{" "}
          and all uploaded invoice records in this session.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              setPendingDelete(null);
              deleteDialogRef.current?.close();
            }}
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={confirmDeleteRun}
            className="rounded-lg bg-rose-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-60"
          >
            {deleting ? "Deleting..." : "Delete Run"}
          </button>
        </div>
      </dialog>
    </div>
  );
}
