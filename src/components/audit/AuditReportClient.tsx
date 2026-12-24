"use client";

import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  FileCode2,
  FileSpreadsheet,
  FileUp,
  IndianRupee,
  MessageSquareShare,
  OctagonAlert,
  Printer,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { CopyChip } from "@/components/ui/CopyChip";
import { EmptyState } from "@/components/ui/EmptyState";
import { KpiCard } from "@/components/ui/KpiCard";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useToast } from "@/components/ui/ToastProvider";
import { buildVendorDisputeMessage } from "@/lib/audit/disputeTemplates";
import { formatIndianDate, formatINR } from "@/lib/format";
import type { AuditFlag, AuditStatus } from "@/lib/schemas/invoice.zod";
import type {
  MsmeComplianceStatus,
  RcmComplianceStatus,
} from "@/lib/audit/msmeRcm";
import type {
  EInvoiceQrStatus,
  Gstr2bStatus,
  ReconciliationStatus,
} from "@/models/Invoice";

export interface AuditRunDetail {
  id: string;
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
  reconciliationSummary: {
    uploadedSheetName: string | null;
    matchedCount: number;
    mismatchCount: number;
    unmatchedCount: number;
  };
  gstr2bSummary: {
    uploadedSheetName: string | null;
    matchedCount: number;
    mismatchCount: number;
    missingIn2bCount: number;
  };
  createdAt: string;
}

export interface AuditInvoiceRow {
  id: string;
  fileName: string;
  mimeType: string;
  vendorName: string | null;
  vendorGstin: string | null;
  invoiceNumber: string | null;
  invoiceDate: string | null;
  taxableAmount: number;
  cgst: number;
  sgst: number;
  igst: number;
  gstAmount: number;
  totalAmount: number;
  auditStatus: AuditStatus;
  flags: AuditFlag[];
  confidenceScore: number;
  isOverridden: boolean;
  reconciliationStatus: ReconciliationStatus;
  gstr2bStatus: Gstr2bStatus;
  eInvoiceQrStatus?: EInvoiceQrStatus;
  msmeStatus?: MsmeComplianceStatus;
  msmeDaysRemaining?: number | null;
  rcmStatus?: RcmComplianceStatus;
}

type FilterTab = "ALL" | AuditStatus;
type SortColumn = "date" | "taxable" | "total" | "status";
type SortDirection = "ascending" | "descending";

const STATUS_SEVERITY_RANK: Record<AuditStatus, number> = {
  RED: 0,
  YELLOW: 1,
  GREEN: 2,
};

export function AuditReportClient({
  run,
  invoices,
}: {
  run: AuditRunDetail;
  invoices: AuditInvoiceRow[];
}) {
  const router = useRouter();
  const { pushToast } = useToast();
  const reconcileDialogRef = useRef<HTMLDialogElement>(null);
  const gstr2bDialogRef = useRef<HTMLDialogElement>(null);

  const [statusFilter, setStatusFilter] = useState<FilterTab>("ALL");
  const [query, setQuery] = useState("");
  const [sortCol, setSortCol] = useState<SortColumn | null>(null);
  const [sortDir, setSortDir] = useState<SortDirection>("ascending");
  const [sortAnnouncement, setSortAnnouncement] = useState("");
  const [quickInvoiceId, setQuickInvoiceId] = useState<string | null>(null);

  const [sheetFile, setSheetFile] = useState<File | null>(null);
  const [reconciling, setReconciling] = useState(false);
  const [gstr2bFile, setGstr2bFile] = useState<File | null>(null);
  const [reconciling2b, setReconciling2b] = useState(false);
  const [reconcileMessage, setReconcileMessage] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  // Subscribe to Server-Sent Events stream for live Portal / remote uploads
  useEffect(() => {
    if (typeof window === "undefined" || typeof EventSource === "undefined") {
      return;
    }
    const source = new EventSource(`/api/audit-runs/${run.id}/stream`);
    source.addEventListener("update", () => {
      pushToast({
        tone: "info",
        title: "New Bill Received",
        description: "Audit run updated live via Server-Sent Events.",
      });
      router.refresh();
    });
    return () => {
      source.close();
    };
  }, [run.id, pushToast, router]);

  function toggleSort(column: SortColumn, label: string) {
    const nextDir: SortDirection =
      sortCol === column && sortDir === "ascending" ? "descending" : "ascending";
    setSortCol(column);
    setSortDir(nextDir);
    setSortAnnouncement(`Sorted by ${label}, ${nextDir}`);
  }

  const filteredAndSortedInvoices = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = invoices.filter((inv) => {
      if (statusFilter !== "ALL" && inv.auditStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        inv.fileName.toLowerCase().includes(q) ||
        (inv.vendorName?.toLowerCase().includes(q) ?? false) ||
        (inv.vendorGstin?.toLowerCase().includes(q) ?? false) ||
        (inv.invoiceNumber?.toLowerCase().includes(q) ?? false)
      );
    });

    if (!sortCol) return filtered;

    const factor = sortDir === "ascending" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (sortCol === "taxable") {
        return factor * (a.taxableAmount - b.taxableAmount);
      }
      if (sortCol === "total") {
        return factor * (a.totalAmount - b.totalAmount);
      }
      if (sortCol === "date") {
        const aTime = a.invoiceDate ? Date.parse(a.invoiceDate) : 0;
        const bTime = b.invoiceDate ? Date.parse(b.invoiceDate) : 0;
        return factor * (aTime - bTime);
      }
      return (
        factor *
        (STATUS_SEVERITY_RANK[a.auditStatus] - STATUS_SEVERITY_RANK[b.auditStatus])
      );
    });
  }, [invoices, statusFilter, query, sortCol, sortDir]);

  const nextAttentionInvoice = useMemo(
    () =>
      invoices.find((inv) => inv.auditStatus === "RED") ??
      invoices.find((inv) => inv.auditStatus === "YELLOW") ??
      null,
    [invoices]
  );

  const msmeRiskCount = useMemo(
    () =>
      invoices.filter(
        (inv) => inv.msmeStatus === "OVERDUE" || inv.msmeStatus === "DUE_SOON"
      ).length,
    [invoices]
  );

  const rcmActionCount = useMemo(
    () =>
      invoices.filter(
        (inv) => inv.rcmStatus === "TAX_CONFLICT" || inv.rcmStatus === "RCM_REQUIRED"
      ).length,
    [invoices]
  );

  const greenPct =
    run.totalInvoices > 0 ? Math.round((run.verifiedCount / run.totalInvoices) * 100) : 0;
  const yellowPct =
    run.totalInvoices > 0 ? Math.round((run.warningCount / run.totalInvoices) * 100) : 0;
  const redPct =
    run.totalInvoices > 0 ? Math.max(0, 100 - greenPct - yellowPct) : 0;

  async function handleReconcileSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!sheetFile) return;

    setReconciling(true);
    setReconcileMessage(null);

    const formData = new FormData();
    formData.append("file", sheetFile);

    try {
      const res = await fetch(`/api/audit-runs/${run.id}/reconcile`, {
        method: "POST",
        body: formData,
      });
      const json = await res.json().catch(() => null);

      if (!res.ok) {
        setReconcileMessage({
          type: "err",
          text: json?.error?.message ?? "Reconciliation failed.",
        });
        return;
      }

      const summary = json.reconciliationSummary;
      const msg = `Bank sheet (${json.parsedRows} rows): ${summary.matchedCount} matched, ${summary.mismatchCount} mismatched, ${summary.unmatchedCount} not found.`;
      setReconcileMessage({ type: "ok", text: msg });
      pushToast({ tone: "success", title: "Bank Sheet Reconciled", description: msg });
      setSheetFile(null);
      reconcileDialogRef.current?.close();
      router.refresh();
    } catch {
      setReconcileMessage({
        type: "err",
        text: "Network error while reconciling payment sheet.",
      });
    } finally {
      setReconciling(false);
    }
  }

  async function handleGstr2bSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!gstr2bFile) return;

    setReconciling2b(true);
    setReconcileMessage(null);

    const formData = new FormData();
    formData.append("file", gstr2bFile);

    try {
      const res = await fetch(`/api/audit-runs/${run.id}/reconcile-2b`, {
        method: "POST",
        body: formData,
      });
      const json = await res.json().catch(() => null);

      if (!res.ok) {
        setReconcileMessage({
          type: "err",
          text: json?.error?.message ?? "GSTR-2B reconciliation failed.",
        });
        return;
      }

      const summary = json.gstr2bSummary;
      const msg = `GSTR-2B (${json.parsedEntries} entries): ${summary.matchedCount} matched, ${summary.mismatchCount} tax diff, ${summary.missingIn2bCount} missing in 2B.`;
      setReconcileMessage({ type: "ok", text: msg });
      pushToast({ tone: "success", title: "GSTR-2B ITC Verified", description: msg });
      setGstr2bFile(null);
      gstr2bDialogRef.current?.close();
      router.refresh();
    } catch {
      setReconcileMessage({
        type: "err",
        text: "Network error while verifying GSTR-2B.",
      });
    } finally {
      setReconciling2b(false);
    }
  }

  const quickInvoice = useMemo(
    () => (quickInvoiceId ? invoices.find((inv) => inv.id === quickInvoiceId) ?? null : null),
    [quickInvoiceId, invoices]
  );

  const tabs: Array<{ id: FilterTab; label: string; count: number }> = [
    { id: "ALL", label: "All Bills", count: run.totalInvoices },
    { id: "GREEN", label: "Verified (Green)", count: run.verifiedCount },
    { id: "YELLOW", label: "Review (Yellow)", count: run.warningCount },
    { id: "RED", label: "Flagged (Red)", count: run.flaggedCount },
  ];

  function renderSortIcon(col: SortColumn) {
    if (sortCol !== col) {
      return <ArrowUpDown className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />;
    }
    return sortDir === "ascending" ? (
      <ArrowUp className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
    ) : (
      <ArrowDown className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div>
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Dashboard</span>
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              {run.title}
            </h1>
            {run.clientName ? (
              <span className="rounded-md bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                {run.clientName}
              </span>
            ) : null}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
            <span>Created {formatIndianDate(run.createdAt)}</span>
            {run.financialPeriod ? (
              <span className="rounded bg-slate-100 px-2 py-0.5 font-mono dark:bg-slate-800 dark:text-slate-300">
                Period: {run.financialPeriod}
              </span>
            ) : null}
            {run.businessGstinSnapshot ? (
              <span className="rounded bg-slate-100 px-2 py-0.5 font-mono dark:bg-slate-800 dark:text-slate-300">
                Buyer GSTIN: {run.businessGstinSnapshot}
              </span>
            ) : null}
          </div>
        </div>

        <div className="lg-no-print flex flex-wrap items-center gap-2">
          {nextAttentionInvoice ? (
            <Link
              href={`/invoices/${nextAttentionInvoice.id}`}
              className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-sm font-medium text-rose-900 hover:bg-rose-100 dark:border-rose-900/70 dark:bg-rose-950/50 dark:text-rose-200 dark:hover:bg-rose-900/50"
            >
              <span>Review Flagged Bill</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          ) : null}

          <button
            type="button"
            onClick={() => gstr2bDialogRef.current?.showModal()}
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-sm font-medium text-indigo-800 transition-all hover:bg-indigo-100 active:scale-[0.98] dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200 dark:hover:bg-indigo-500/25"
          >
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            <span>Reconcile GSTR-2B</span>
          </button>

          <button
            type="button"
            onClick={() => reconcileDialogRef.current?.showModal()}
            className="lg-btn-secondary inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium"
          >
            <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
            <span>Bank Sheet</span>
          </button>

          <a
            href={`/api/audit-runs/${run.id}/export?format=xlsx`}
            className="lg-btn-secondary inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>.xlsx</span>
          </a>

          <a
            href={`/api/audit-runs/${run.id}/export?format=tally-xml`}
            className="lg-btn-secondary inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-medium"
          >
            <FileCode2 className="h-4 w-4" aria-hidden="true" />
            <span>Tally XML</span>
          </a>

          <a
            href={`/api/audit-runs/${run.id}/export?format=csv`}
            className="lg-btn-secondary inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium"
          >
            <span>.csv</span>
          </a>

          <button
            type="button"
            onClick={() => window.print()}
            className="lg-btn-secondary inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium"
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            <span>Print / PDF</span>
          </button>

          <Link
            href={`/upload?runId=${run.id}`}
            className="lg-btn-primary inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold"
          >
            <FileUp className="h-4 w-4" aria-hidden="true" />
            <span>Add Bills</span>
          </Link>
        </div>
      </div>

      {reconcileMessage ? (
        <div
          role={reconcileMessage.type === "err" ? "alert" : "status"}
          className={`rounded-xl border px-4 py-3 text-sm ${
            reconcileMessage.type === "err"
              ? "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900/70 dark:bg-rose-950/60 dark:text-rose-200"
              : "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/70 dark:bg-emerald-950/60 dark:text-emerald-200"
          }`}
        >
          {reconcileMessage.text}
        </div>
      ) : null}

      {run.reconciliationSummary.uploadedSheetName || run.gstr2bSummary.uploadedSheetName ? (
        <div className="grid gap-3 md:grid-cols-2">
          {run.gstr2bSummary.uploadedSheetName ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50/40 px-4 py-3 text-xs text-slate-700 shadow-2xs dark:border-indigo-900/60 dark:bg-indigo-950/30 dark:text-slate-300">
              <span>
                GSTR-2B:{" "}
                <strong className="font-mono">{run.gstr2bSummary.uploadedSheetName}</strong>
              </span>
              <div className="flex flex-wrap gap-3 font-mono">
                <span className="text-emerald-700 dark:text-emerald-400">
                  ITC OK: {run.gstr2bSummary.matchedCount}
                </span>
                <span className="text-rose-700 dark:text-rose-400">
                  Tax Diff: {run.gstr2bSummary.mismatchCount}
                </span>
                <span className="text-rose-700 dark:text-rose-400">
                  Missing 2B: {run.gstr2bSummary.missingIn2bCount}
                </span>
              </div>
            </div>
          ) : null}

          {run.reconciliationSummary.uploadedSheetName ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-700 shadow-2xs dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
              <span>
                Bank / Tally:{" "}
                <strong className="font-mono">{run.reconciliationSummary.uploadedSheetName}</strong>
              </span>
              <div className="flex flex-wrap gap-3 font-mono">
                <span className="text-emerald-700 dark:text-emerald-400">
                  Matched: {run.reconciliationSummary.matchedCount}
                </span>
                <span className="text-rose-700 dark:text-rose-400">
                  Mismatch: {run.reconciliationSummary.mismatchCount}
                </span>
                <span className="text-slate-600 dark:text-slate-400">
                  Not in sheet: {run.reconciliationSummary.unmatchedCount}
                </span>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* KPI Summary */}
      <section aria-label="Audit run metrics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Total Taxable Value"
          value={formatINR(run.totalTaxableAmount)}
          helper={`Total GST: ${formatINR(run.totalGstAmount)}`}
        />
        <KpiCard
          label="Verified (Green)"
          value={run.verifiedCount}
          tone="green"
          helper={`${greenPct}% of ${run.totalInvoices} total bills`}
          icon={<CheckCircle2 className="h-4 w-4 text-emerald-600" />}
        />
        <KpiCard
          label="Review Needed (Yellow)"
          value={run.warningCount}
          tone="yellow"
          helper="Missing metadata or low OCR confidence"
          icon={<AlertTriangle className="h-4 w-4 text-amber-600" />}
        />
        <KpiCard
          label="Flagged Discrepancy"
          value={formatINR(run.totalDiscrepancyAmount)}
          tone={run.flaggedCount > 0 ? "red" : "default"}
          helper={`${run.flaggedCount} Red invoice${run.flaggedCount === 1 ? "" : "s"}`}
          icon={
            run.flaggedCount > 0 ? (
              <OctagonAlert className="h-4 w-4 text-rose-600" />
            ) : (
              <IndianRupee className="h-4 w-4 text-slate-400" />
            )
          }
        />
      </section>

      {/* Proportional Run Health Bar */}
      {run.totalInvoices > 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              Batch Compliance Distribution
            </span>
            <span className="font-mono tabular-nums">
              {greenPct}% Verified • {yellowPct}% Review • {redPct}% Flagged
            </span>
          </div>
          <div className="mt-2.5 flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            {greenPct > 0 ? (
              <div
                style={{ width: `${greenPct}%` }}
                className="bg-emerald-500 transition-all"
              />
            ) : null}
            {yellowPct > 0 ? (
              <div
                style={{ width: `${yellowPct}%` }}
                className="bg-amber-400 transition-all"
              />
            ) : null}
            {redPct > 0 ? (
              <div
                style={{ width: `${redPct}%` }}
                className="bg-rose-500 transition-all"
              />
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Compliance Alerts Strip for MSME 43B(h) & RCM */}
      {msmeRiskCount > 0 || rcmActionCount > 0 ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-200/80 bg-amber-50/70 px-4 py-2.5 text-xs text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200">
          {msmeRiskCount > 0 ? (
            <span className="inline-flex items-center gap-1.5 font-medium">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              <span>
                <strong>{msmeRiskCount}</strong> MSME Sec 43B(h) deadline / overdue bill{msmeRiskCount === 1 ? "" : "s"}
              </span>
            </span>
          ) : null}
          {rcmActionCount > 0 ? (
            <span className="inline-flex items-center gap-1.5 font-medium">
              <OctagonAlert className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" aria-hidden="true" />
              <span>
                <strong>{rcmActionCount}</strong> Reverse Charge (RCM Sec 9(3)) action item{rcmActionCount === 1 ? "" : "s"}
              </span>
            </span>
          ) : null}
        </div>
      ) : null}

      {/* Filter Tabs + Search */}
      <div className="lg-no-print lg-card flex flex-col gap-3 rounded-2xl p-4 lg:flex-row lg:items-center lg:justify-between">
        <div
          role="tablist"
          aria-label="Filter invoices by audit status"
          className="flex flex-wrap gap-1.5"
        >
          {tabs.map((tab) => {
            const selected = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setStatusFilter(tab.id)}
                className={`relative rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                  selected
                    ? "bg-slate-900 text-white dark:bg-indigo-600"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`ml-1.5 rounded-full px-1.5 py-0.5 font-mono text-[11px] ${
                    selected
                      ? "bg-slate-700 text-white dark:bg-indigo-700"
                      : "bg-white text-slate-700 dark:bg-slate-900 dark:text-slate-300"
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <search className="w-full lg:w-80">
          <label htmlFor="invoice-search" className="visually-hidden">
            Search vendor, GSTIN, invoice number, or filename
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              id="invoice-search"
              type="search"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search vendor, GSTIN, or invoice #..."
              className="block min-h-10 w-full rounded-lg border border-slate-300 bg-white py-1.5 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
        </search>
      </div>

      {/* Live region & sort hint for accessible table sorting */}
      <span id="audit-sort-hint" className="visually-hidden">
        Sortable
      </span>
      <div role="status" className="visually-hidden">
        {sortAnnouncement}
      </div>

      {/* Invoices Table */}
      {filteredAndSortedInvoices.length === 0 ? (
        <EmptyState
          icon={<Search className="h-5 w-5" />}
          title={
            invoices.length === 0
              ? "No invoices in this audit run yet"
              : "No matching invoices found"
          }
          description={
            invoices.length === 0
              ? "Upload vendor PDFs or photos to generate your GST audit report."
              : "Try clearing the search query or switching to the All Bills tab."
          }
          actionLabel={invoices.length === 0 ? "Upload Invoices" : undefined}
          actionHref={invoices.length === 0 ? `/upload?runId=${run.id}` : undefined}
        />
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-labelledby="audit-table-caption"
          className="lg-card lg-print-table-wrap max-h-[70vh] overflow-auto rounded-2xl"
        >
          <table className="lg-print-table w-full min-w-[980px] border-collapse text-left text-sm">
            <caption id="audit-table-caption" className="visually-hidden">
              Detailed GST invoice audit results for {run.title}
            </caption>
            <thead className="sticky top-0 z-10 border-b border-slate-200/80 bg-slate-50/90 text-xs font-semibold uppercase tracking-wide text-slate-600 backdrop-blur-xs dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-slate-300">
              <tr>
                <th scope="col" className="px-4 py-3">
                  Invoice # / File
                </th>
                <th scope="col" className="px-4 py-3">
                  Vendor &amp; GSTIN
                </th>
                <th
                  scope="col"
                  aria-sort={sortCol === "date" ? sortDir : undefined}
                  className="p-0"
                >
                  <button
                    type="button"
                    aria-describedby="audit-sort-hint"
                    onClick={() => toggleSort("date", "Bill Date")}
                    className="flex min-h-10 w-full items-center gap-1.5 px-4 py-3 text-left font-semibold uppercase tracking-wide text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <span>Bill Date</span>
                    {renderSortIcon("date")}
                  </button>
                </th>
                <th
                  scope="col"
                  aria-sort={sortCol === "taxable" ? sortDir : undefined}
                  className="p-0"
                >
                  <button
                    type="button"
                    aria-describedby="audit-sort-hint"
                    onClick={() => toggleSort("taxable", "Taxable")}
                    className="flex min-h-10 w-full items-center justify-end gap-1.5 px-4 py-3 font-semibold uppercase tracking-wide text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <span>Taxable</span>
                    {renderSortIcon("taxable")}
                  </button>
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Total GST
                </th>
                <th
                  scope="col"
                  aria-sort={sortCol === "total" ? sortDir : undefined}
                  className="p-0"
                >
                  <button
                    type="button"
                    aria-describedby="audit-sort-hint"
                    onClick={() => toggleSort("total", "Invoice Total")}
                    className="flex min-h-10 w-full items-center justify-end gap-1.5 px-4 py-3 font-semibold uppercase tracking-wide text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <span>Invoice Total</span>
                    {renderSortIcon("total")}
                  </button>
                </th>
                <th
                  scope="col"
                  aria-sort={sortCol === "status" ? sortDir : undefined}
                  className="p-0"
                >
                  <button
                    type="button"
                    aria-describedby="audit-sort-hint"
                    onClick={() => toggleSort("status", "Audit Status")}
                    className="flex min-h-10 w-full items-center gap-1.5 px-4 py-3 text-left font-semibold uppercase tracking-wide text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <span>Audit Status &amp; Flags</span>
                    {renderSortIcon("status")}
                  </button>
                </th>
                <th scope="col" className="lg-no-print px-4 py-3 text-right">
                  Inspect
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 dark:divide-white/[0.06]">
              {filteredAndSortedInvoices.map((inv) => {
                const topFlag = inv.flags[0];
                return (
                  <tr key={inv.id} className="lg-table-row">
                    <td className="px-4 py-3.5 align-top">
                      <p className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {inv.invoiceNumber ?? "—"}
                      </p>
                      <p className="mt-0.5 max-w-[180px] truncate text-xs text-slate-500 dark:text-slate-400">
                        {inv.fileName}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 align-top">
                      <p className="max-w-[220px] truncate font-medium text-slate-900 dark:text-slate-100">
                        {inv.vendorName ?? "Unknown Vendor"}
                      </p>
                      <div className="mt-1">
                        <CopyChip value={inv.vendorGstin} placeholder="No GSTIN" />
                      </div>
                    </td>
                    <td className="px-4 py-3.5 align-top text-xs text-slate-600 dark:text-slate-400">
                      {formatIndianDate(inv.invoiceDate)}
                    </td>
                    <td className="px-4 py-3.5 align-top text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                      {formatINR(inv.taxableAmount)}
                    </td>
                    <td className="px-4 py-3.5 align-top text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {formatINR(inv.gstAmount)}
                    </td>
                    <td className="px-4 py-3.5 align-top text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {formatINR(inv.totalAmount)}
                    </td>
                    <td className="px-4 py-3.5 align-top">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusBadge status={inv.auditStatus} />
                        {inv.isOverridden ? (
                          <span className="rounded bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
                            Overridden
                          </span>
                        ) : null}
                        {inv.gstr2bStatus !== "UNCHECKED" ? (
                          <span
                            className={`rounded px-2 py-0.5 font-mono text-[11px] font-medium ${
                              inv.gstr2bStatus === "MATCHED_2B"
                                ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                                : "bg-rose-50 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
                            }`}
                          >
                            2B:{inv.gstr2bStatus}
                          </span>
                        ) : null}
                        {inv.eInvoiceQrStatus && inv.eInvoiceQrStatus !== "UNCHECKED" ? (
                          <span
                            className={`rounded px-2 py-0.5 font-mono text-[11px] font-medium ${
                              inv.eInvoiceQrStatus === "VERIFIED"
                                ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                                : inv.eInvoiceQrStatus === "TAMPERED"
                                  ? "bg-rose-50 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
                                  : "bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                            }`}
                          >
                            {inv.eInvoiceQrStatus === "VERIFIED"
                              ? "IRN OK"
                              : inv.eInvoiceQrStatus === "TAMPERED"
                                ? "QR TAMPER"
                                : "QR INVALID"}
                          </span>
                        ) : null}
                        {inv.reconciliationStatus !== "UNCHECKED" ? (
                          <span
                            className={`rounded px-2 py-0.5 font-mono text-[11px] font-medium ${
                              inv.reconciliationStatus === "MATCHED"
                                ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                                : inv.reconciliationStatus === "AMOUNT_MISMATCH"
                                  ? "bg-rose-50 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
                                  : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                            }`}
                          >
                            {inv.reconciliationStatus}
                          </span>
                        ) : null}
                        {inv.msmeStatus &&
                        inv.msmeStatus !== "NOT_MSME" &&
                        inv.msmeStatus !== "EXEMPT_MEDIUM" ? (
                          <span
                            className={`rounded px-2 py-0.5 font-mono text-[11px] font-medium ${
                              inv.msmeStatus === "OVERDUE"
                                ? "bg-rose-50 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
                                : inv.msmeStatus === "DUE_SOON" || inv.msmeStatus === "INVALID_UDYAM"
                                  ? "bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                                  : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                            }`}
                          >
                            {inv.msmeStatus === "OVERDUE"
                              ? "43B(h) OVERDUE"
                              : inv.msmeStatus === "DUE_SOON"
                                ? `43B(h) ${Math.max(0, inv.msmeDaysRemaining ?? 0)}d`
                                : inv.msmeStatus === "PAID_SETTLED"
                                  ? "MSME PAID"
                                  : inv.msmeStatus === "INVALID_UDYAM"
                                    ? "UDYAM ?"
                                    : "MSME OK"}
                          </span>
                        ) : null}
                        {inv.rcmStatus && inv.rcmStatus !== "NOT_APPLICABLE" ? (
                          <span
                            className={`rounded px-2 py-0.5 font-mono text-[11px] font-medium ${
                              inv.rcmStatus === "TAX_CONFLICT"
                                ? "bg-rose-50 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
                                : inv.rcmStatus === "RCM_REQUIRED"
                                  ? "bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                                  : "bg-indigo-50 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300"
                            }`}
                          >
                            {inv.rcmStatus === "TAX_CONFLICT"
                              ? "RCM ERR"
                              : inv.rcmStatus === "RCM_REQUIRED"
                                ? "RCM DUE"
                                : inv.rcmStatus === "RCM_PAID"
                                  ? "RCM PAID"
                                  : "RCM FCM"}
                          </span>
                        ) : null}
                      </div>
                      {topFlag ? (
                        <p className="mt-1 max-w-[260px] text-xs text-slate-600 dark:text-slate-400">
                          <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                            {topFlag.code}
                          </span>
                          {inv.flags.length > 1 ? ` (+${inv.flags.length - 1} more)` : ""}
                        </p>
                      ) : null}
                    </td>
                    <td className="lg-no-print px-4 py-3.5 align-top text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setQuickInvoiceId(inv.id)}
                          aria-label={`Quick preview ${inv.invoiceNumber ?? inv.fileName}`}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <Link
                          href={`/invoices/${inv.id}`}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                        >
                          <span>Inspect</span>
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Slide-Over Quick Inspector Drawer */}
      {quickInvoice ? (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Quick invoice preview"
        >
          <div className="flex h-full w-full max-w-xl flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="truncate font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {quickInvoice.invoiceNumber ?? quickInvoice.fileName}
                  </h2>
                  <StatusBadge status={quickInvoice.auditStatus} />
                </div>
                <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                  {quickInvoice.vendorName ?? "Unknown Vendor"} • {formatINR(quickInvoice.totalAmount)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQuickInvoiceId(null)}
                aria-label="Close quick preview"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {quickInvoice.mimeType === "application/pdf" ? (
                <iframe
                  title={`Quick preview of ${quickInvoice.fileName}`}
                  src={`/api/files/${quickInvoice.id}`}
                  className="h-80 w-full rounded-lg border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-950"
                />
              ) : (
                <div className="flex h-72 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100 p-2 dark:border-slate-700 dark:bg-slate-950">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`/api/files/${quickInvoice.id}`}
                    alt={quickInvoice.fileName}
                    className="max-h-full max-w-full rounded object-contain"
                  />
                </div>
              )}

              <div className="grid grid-cols-3 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-center text-xs dark:border-slate-800 dark:bg-slate-800/60">
                <div>
                  <p className="text-slate-500 dark:text-slate-400">Taxable</p>
                  <p className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {formatINR(quickInvoice.taxableAmount)}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 dark:text-slate-400">CGST/SGST/IGST</p>
                  <p className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {formatINR(quickInvoice.gstAmount)}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 dark:text-slate-400">Total</p>
                  <p className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {formatINR(quickInvoice.totalAmount)}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Flags ({quickInvoice.flags.length})
                </h3>
                {quickInvoice.flags.length === 0 ? (
                  <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300">
                    All deterministic GST checks passed cleanly.
                  </p>
                ) : (
                  quickInvoice.flags.map((flag, i) => (
                    <div
                      key={`${flag.code}-${i}`}
                      className={`rounded-lg border p-3 text-xs ${
                        flag.severity === "ERROR"
                          ? "border-rose-200 bg-rose-50/70 text-rose-900 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-200"
                          : "border-amber-200 bg-amber-50/70 text-amber-900 dark:border-amber-900/70 dark:bg-amber-950/40 dark:text-amber-200"
                      }`}
                    >
                      <p className="font-mono font-semibold">{flag.code}</p>
                      <p className="mt-1">{flag.message}</p>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setQuickInvoiceId(null)}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Close
                </button>
                {quickInvoice.flags.length > 0 ? (
                  <>
                    <button
                      type="button"
                      onClick={async () => {
                        const draft = buildVendorDisputeMessage({
                          vendorName: quickInvoice.vendorName,
                          vendorGstin: quickInvoice.vendorGstin,
                          invoiceNumber: quickInvoice.invoiceNumber,
                          invoiceDate: quickInvoice.invoiceDate,
                          totalAmount: quickInvoice.totalAmount,
                          auditStatus: quickInvoice.auditStatus,
                          flags: quickInvoice.flags,
                        });
                        await navigator.clipboard.writeText(draft.body).catch(() => undefined);
                        pushToast({ tone: "success", title: "Vendor dispute copied" });
                      }}
                      className="lg-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium"
                    >
                      <Copy className="h-3 w-3" aria-hidden="true" />
                      <span>Copy Dispute</span>
                    </button>
                    <a
                      href={
                        buildVendorDisputeMessage({
                          vendorName: quickInvoice.vendorName,
                          vendorGstin: quickInvoice.vendorGstin,
                          invoiceNumber: quickInvoice.invoiceNumber,
                          invoiceDate: quickInvoice.invoiceDate,
                          totalAmount: quickInvoice.totalAmount,
                          auditStatus: quickInvoice.auditStatus,
                          flags: quickInvoice.flags,
                        }).whatsappHref
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
                    >
                      <MessageSquareShare className="h-3 w-3" aria-hidden="true" />
                      <span>WhatsApp</span>
                    </a>
                  </>
                ) : null}
              </div>
              <Link
                href={`/invoices/${quickInvoice.id}`}
                className="lg-btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold"
              >
                <span>Open Full Editor &amp; Smart Fix</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      ) : null}

      {/* GSTR-2B Reconciliation Modal */}
      <dialog
        ref={gstr2bDialogRef}
        aria-labelledby="gstr2b-dialog-title"
        className="m-auto w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900"
      >
        <h2
          id="gstr2b-dialog-title"
          className="text-base font-semibold text-slate-900 dark:text-slate-100"
        >
          Reconcile Input Tax Credit Against GSTR-2B
        </h2>
        <p className="mt-1.5 text-xs leading-5 text-slate-600 dark:text-slate-400">
          Upload a GST Portal <code className="font-mono">.json</code> export,{" "}
          <code className="font-mono">.csv</code>, or <code className="font-mono">.xlsx</code>{" "}
          GSTR-2B statement. Missing supplier filings are flagged as{" "}
          <code className="font-mono font-semibold text-rose-700 dark:text-rose-400">
            ITC_MISSING_IN_GSTR2B
          </code>
          .
        </p>

        <form onSubmit={handleGstr2bSubmit} className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="gstr2b-file"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              GSTR-2B Return File (.json, .csv, or .xlsx, max 5 MB)
            </label>
            <input
              id="gstr2b-file"
              type="file"
              required
              accept=".json,.csv,.xlsx,application/json,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={(e) => setGstr2bFile(e.target.files?.[0] ?? null)}
              className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => gstr2bDialogRef.current?.close()}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!gstr2bFile || reconciling2b}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {reconciling2b ? "Matching 2B..." : "Verify ITC Against 2B"}
            </button>
          </div>
        </form>
      </dialog>

      {/* Bank / Tally Reconciliation Modal */}
      <dialog
        ref={reconcileDialogRef}
        aria-labelledby="reconcile-dialog-title"
        className="m-auto w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900"
      >
        <h2
          id="reconcile-dialog-title"
          className="text-base font-semibold text-slate-900 dark:text-slate-100"
        >
          Reconcile Against Bank / Tally Sheet
        </h2>
        <p className="mt-1.5 text-xs leading-5 text-slate-600 dark:text-slate-400">
          Upload a <code className="font-mono">.csv</code> or{" "}
          <code className="font-mono">.xlsx</code> sheet containing{" "}
          <strong>Invoice Number</strong> (or Vendor Name) and <strong>Amount</strong> columns.
          Mismatches exceeding ±₹1.00 are deterministically flagged as{" "}
          <code className="font-mono font-semibold text-rose-700 dark:text-rose-400">
            PAYMENT_MISMATCH
          </code>
          .
        </p>

        <form onSubmit={handleReconcileSubmit} className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="reconcile-file"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Payment / Tally Sheet (.csv or .xlsx, max 5 MB)
            </label>
            <input
              id="reconcile-file"
              type="file"
              required
              accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={(e) => setSheetFile(e.target.files?.[0] ?? null)}
              className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => reconcileDialogRef.current?.close()}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!sheetFile || reconciling}
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-indigo-600 dark:hover:bg-indigo-500"
            >
              {reconciling ? "Reconciling..." : "Run Reconciliation"}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
