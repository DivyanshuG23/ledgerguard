"use client";

import {
  ArrowRight,
  CheckCircle2,
  FileText,
  FileUp,
  Loader2,
  OctagonAlert,
  Scissors,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useRef, useState, type DragEvent, type FormEvent } from "react";
import type { AppShellUser } from "@/components/layout/AppShell";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useToast } from "@/components/ui/ToastProvider";
import { splitPdfFileIfMultiPage } from "@/lib/pdf/pdfSplitter";
import { scanQrFromImageFile } from "@/lib/qr/browserQrScanner";
import type { AuditStatus } from "@/lib/schemas/invoice.zod";

const MAX_BYTES = 10 * 1024 * 1024;
const CONCURRENCY = 2;

type QueueItemState = "queued" | "processing" | "done" | "error";

interface QueueItem {
  localId: string;
  file: File;
  state: QueueItemState;
  invoiceId?: string;
  auditStatus?: AuditStatus;
  shortCircuitedDuplicate?: boolean;
  errorMessage?: string;
}

export interface UploadClientOption {
  id: string;
  name: string;
  gstin: string | null;
}

interface BulkUploadClientProps {
  user: AppShellUser;
  clients?: UploadClientOption[];
  initialClientId?: string;
  initialRunId?: string;
  initialRunTitle?: string;
}

function isAllowedFile(file: File): boolean {
  const allowedMime = ["application/pdf", "image/jpeg", "image/jpg", "image/png"];
  if (allowedMime.includes(file.type)) return true;
  return /\.(pdf|jpe?g|png)$/i.test(file.name);
}

export function BulkUploadClient({
  user,
  clients = [],
  initialClientId,
  initialRunId,
  initialRunTitle,
}: BulkUploadClientProps) {
  const { pushToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const defaultClient = initialClientId
    ? clients.find((c) => c.id === initialClientId) ?? null
    : null;

  const [selectedClientId, setSelectedClientId] = useState<string>(initialClientId ?? "");
  const [title, setTitle] = useState(
    initialRunTitle ??
      `Vendor Bills - ${new Intl.DateTimeFormat("en-IN", {
        month: "short",
        year: "numeric",
      }).format(new Date())}`
  );
  const [financialPeriod, setFinancialPeriod] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  });
  const [businessGstin, setBusinessGstin] = useState(
    defaultClient?.gstin ?? user.businessGstin ?? ""
  );
  const [items, setItems] = useState<QueueItem[]>([]);
  const [splitMultiPagePdf, setSplitMultiPagePdf] = useState(true);
  const [splittingPdf, setSplittingPdf] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [running, setRunning] = useState(false);
  const [activeRunId, setActiveRunId] = useState<string | null>(initialRunId ?? null);
  const [formError, setFormError] = useState<string | null>(null);

  async function enqueueFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;

    const rawFiles = Array.from(fileList);
    let expandedFiles: File[] = rawFiles;

    if (splitMultiPagePdf) {
      setSplittingPdf(true);
      try {
        const chunks = await Promise.all(
          rawFiles.map(async (f) => {
            if (!isAllowedFile(f) || f.size > MAX_BYTES || f.size === 0) return [f];
            try {
              const parts = await splitPdfFileIfMultiPage(f);
              if (parts.length > 1) {
                pushToast({
                  tone: "info",
                  title: `Split "${f.name}" into ${parts.length} bills`,
                  description: "Each PDF page queued as its own invoice.",
                });
              }
              return parts;
            } catch {
              return [f];
            }
          })
        );
        expandedFiles = chunks.flat();
      } finally {
        setSplittingPdf(false);
      }
    }

    const incoming: QueueItem[] = expandedFiles.map((file, idx) => {
      const localId = `${file.name}-${file.size}-${Date.now()}-${idx}`;
      if (!isAllowedFile(file)) {
        return {
          localId,
          file,
          state: "error",
          errorMessage: "Unsupported format. Upload PDF, JPEG, or PNG only.",
        };
      }
      if (file.size > MAX_BYTES) {
        return {
          localId,
          file,
          state: "error",
          errorMessage: "Exceeds 10 MB limit.",
        };
      }
      if (file.size === 0) {
        return {
          localId,
          file,
          state: "error",
          errorMessage: "File is empty (0 bytes).",
        };
      }
      return { localId, file, state: "queued" };
    });

    setItems((prev) => [...prev, ...incoming]);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(false);
    if (running || splittingPdf) return;
    void enqueueFiles(e.dataTransfer.files);
  }

  function removeItem(localId: string) {
    if (running) return;
    setItems((prev) => prev.filter((item) => item.localId !== localId));
  }

  async function processSingleFile(runId: string, item: QueueItem) {
    setItems((prev) =>
      prev.map((curr) =>
        curr.localId === item.localId ? { ...curr, state: "processing" } : curr
      )
    );

    const formData = new FormData();
    formData.append("file", item.file);

    const detectedQr = await scanQrFromImageFile(item.file);
    if (detectedQr) {
      formData.append("eInvoiceQrPayload", detectedQr);
    }

    try {
      const res = await fetch(`/api/audit-runs/${runId}/invoices`, {
        method: "POST",
        body: formData,
      });
      const payload = await res.json().catch(() => null);

      if (!res.ok) {
        setItems((prev) =>
          prev.map((curr) =>
            curr.localId === item.localId
              ? {
                  ...curr,
                  state: "error",
                  errorMessage: payload?.error?.message ?? `Upload failed (${res.status})`,
                }
              : curr
          )
        );
        return;
      }

      setItems((prev) =>
        prev.map((curr) =>
          curr.localId === item.localId
            ? {
                ...curr,
                state: "done",
                invoiceId: payload.invoice.id,
                auditStatus: payload.invoice.auditStatus,
                shortCircuitedDuplicate: Boolean(payload.shortCircuitedDuplicate),
              }
            : curr
        )
      );
    } catch {
      setItems((prev) =>
        prev.map((curr) =>
          curr.localId === item.localId
            ? { ...curr, state: "error", errorMessage: "Network failure during audit." }
            : curr
        )
      );
    }
  }

  async function handleStartAudit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);

    const queuedItems = items.filter((i) => i.state === "queued");
    if (queuedItems.length === 0) {
      setFormError("Please add at least one valid PDF, JPEG, or PNG invoice.");
      return;
    }

    setRunning(true);

    try {
      let runId = activeRunId;
      if (!runId) {
        const createRes = await fetch("/api/audit-runs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: title.trim(),
            financialPeriod: financialPeriod || undefined,
            clientId: selectedClientId || undefined,
            businessGstinSnapshot: businessGstin.trim()
              ? businessGstin.trim().toUpperCase()
              : null,
          }),
        });
        const createPayload = await createRes.json().catch(() => null);
        if (!createRes.ok) {
          setFormError(createPayload?.error?.message ?? "Could not create audit run.");
          setRunning(false);
          return;
        }
        runId = createPayload.run.id as string;
        setActiveRunId(runId);
      }

      const cursor = [...queuedItems];
      const worker = async () => {
        while (cursor.length > 0) {
          const next = cursor.shift();
          if (!next || !runId) break;
          await processSingleFile(runId, next);
        }
      };

      const workerCount = Math.min(CONCURRENCY, queuedItems.length);
      await Promise.all(Array.from({ length: workerCount }, () => worker()));
      pushToast({
        tone: "success",
        title: `Completed audit for ${queuedItems.length} invoice${
          queuedItems.length === 1 ? "" : "s"
        }`,
        description: "Open the Audit Report to inspect GST flags or export Excel/Tally XML.",
      });
    } finally {
      setRunning(false);
    }
  }

  const finishedCount = items.filter((i) => i.state === "done" || i.state === "error").length;
  const validTotalCount = items.length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Bulk Invoice Upload &amp; Audit
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Files are hashed with SHA-256 first, extracted via Gemini, and audited with pure
            deterministic TypeScript GST rules.
          </p>
        </div>

        {activeRunId ? (
          <Link
            href={`/audit/${activeRunId}`}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-800"
          >
            <span>Open Audit Report</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        ) : null}
      </div>

      {formError ? (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          {formError}
        </div>
      ) : null}

      <form onSubmit={handleStartAudit} className="space-y-6">
        {/* Session Configuration */}
        <section
          aria-labelledby="session-config-heading"
          className="lg-card rounded-2xl p-6"
        >
          <h2
            id="session-config-heading"
            className="text-sm font-semibold text-slate-900 dark:text-slate-100"
          >
            1. Audit Session Details
          </h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {clients.length > 0 ? (
              <div>
                <label
                  htmlFor="run-client"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Client Entity (Optional)
                </label>
                <select
                  id="run-client"
                  disabled={Boolean(activeRunId) || running}
                  value={selectedClientId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSelectedClientId(nextId);
                    const matched = clients.find((c) => c.id === nextId);
                    if (matched?.gstin) {
                      setBusinessGstin(matched.gstin);
                    }
                  }}
                  className="mt-1.5 block min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 disabled:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="">Workspace Default</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.gstin ? `(${c.gstin.slice(0, 2)})` : ""}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            <div className={clients.length > 0 ? "" : "lg:col-span-2"}>
              <label
                htmlFor="run-title"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Audit Run Title
              </label>
              <input
                id="run-title"
                name="title"
                type="text"
                required
                minLength={2}
                disabled={Boolean(activeRunId) || running}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="mt-1.5 block min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 disabled:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:disabled:bg-slate-800/50"
              />
            </div>

            <div>
              <label
                htmlFor="run-period"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Financial Period (YYYY-MM)
              </label>
              <input
                id="run-period"
                name="financialPeriod"
                type="month"
                disabled={Boolean(activeRunId) || running}
                value={financialPeriod}
                onChange={(e) => setFinancialPeriod(e.target.value)}
                className="mt-1.5 block min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm text-slate-900 disabled:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="run-gstin"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Buyer / Client GSTIN (optional)
              </label>
              <input
                id="run-gstin"
                name="businessGstinSnapshot"
                type="text"
                maxLength={15}
                autoCorrect="off"
                autoCapitalize="characters"
                spellCheck={false}
                disabled={Boolean(activeRunId) || running}
                value={businessGstin}
                onChange={(e) => setBusinessGstin(e.target.value.toUpperCase())}
                placeholder="27AAACB2894G1Z..."
                className="mt-1.5 block min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm text-slate-900 uppercase disabled:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          </div>
        </section>

        {/* Dropzone */}
        <section
          aria-labelledby="dropzone-heading"
          className="lg-card rounded-2xl p-6"
        >
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
            <h2
              id="dropzone-heading"
              className="text-sm font-semibold text-slate-900 dark:text-slate-100"
            >
              2. Select Vendor Invoices (PDF, JPG, PNG — max 10 MB each)
            </h2>

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300">
              <input
                type="checkbox"
                checked={splitMultiPagePdf}
                disabled={running}
                onChange={(e) => setSplitMultiPagePdf(e.target.checked)}
                className="accent-indigo-600"
              />
              <Scissors className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
              <span>Auto-split multi-page PDFs (1 page = 1 bill)</span>
            </label>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              if (!running) setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`mt-3 flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
              isDragging
                ? "border-blue-600 bg-blue-50/70 dark:border-indigo-500 dark:bg-indigo-950/40"
                : "border-slate-300 bg-slate-50/60 hover:border-slate-400 dark:border-slate-700 dark:bg-slate-800/40 dark:hover:border-slate-600"
            }`}
          >
            <FileUp className="h-8 w-8 text-slate-500 dark:text-slate-400" aria-hidden="true" />
            <p className="mt-3 text-sm font-medium text-slate-900 dark:text-slate-100">
              Drag &amp; drop bulk invoices here
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Supports multi-page PDFs, scanned bills, and WhatsApp receipt photos
            </p>

            <input
              ref={fileInputRef}
              id="invoice-files-input"
              type="file"
              multiple
              accept=".pdf,application/pdf,image/jpeg,image/png"
              disabled={running}
              onChange={(e) => {
                void enqueueFiles(e.target.files);
                e.target.value = "";
              }}
              className="visually-hidden"
            />
            <button
              type="button"
              disabled={running || splittingPdf}
              onClick={() => fileInputRef.current?.click()}
              className="mt-4 inline-flex min-h-10 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 shadow-2xs hover:bg-slate-50 disabled:opacity-60 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
            >
              {splittingPdf ? "Splitting PDF pages..." : "Choose Files"}
            </button>
          </div>

          {/* Queue & Progress */}
          {items.length > 0 ? (
            <div className="mt-6 space-y-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex-1 space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300">
                    <span>
                      Queue progress: {finishedCount} / {validTotalCount} processed
                    </span>
                    <span className="font-mono tabular-nums">
                      {validTotalCount > 0
                        ? Math.round((finishedCount / validTotalCount) * 100)
                        : 0}
                      %
                    </span>
                  </div>
                  <progress
                    className="lg-progress block h-2.5 w-full"
                    value={finishedCount}
                    max={validTotalCount}
                    aria-label="Invoice upload and audit progress"
                  />
                </div>

                <button
                  type="submit"
                  disabled={running || items.every((i) => i.state !== "queued")}
                  className="lg-btn-primary inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl px-5 py-2 text-sm font-semibold disabled:opacity-50"
                >
                  {running ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Auditing Queue...</span>
                    </>
                  ) : (
                    <span>Run GST Audit ({items.filter((i) => i.state === "queued").length})</span>
                  )}
                </button>
              </div>

              <ul className="divide-y divide-slate-200/80 overflow-hidden rounded-xl border border-slate-200/80 dark:divide-white/[0.06] dark:border-white/[0.08]">
                {items.map((item) => (
                  <li
                    key={item.localId}
                    className="lg-table-row flex flex-col justify-between gap-3 px-4 py-3 sm:flex-row sm:items-center"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <FileText className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                          {item.file.name}
                        </p>
                        <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
                          {(item.file.size / 1024).toFixed(1)} KB
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      {item.state === "queued" ? (
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                          Queued
                        </span>
                      ) : null}

                      {item.state === "processing" ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-800">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          <span>Hashing → Extracting → Auditing</span>
                        </span>
                      ) : null}

                      {item.state === "done" && item.auditStatus ? (
                        <div className="flex items-center gap-2">
                          <StatusBadge status={item.auditStatus} />
                          {item.shortCircuitedDuplicate ? (
                            <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                              Zero-AI Duplicate Catch
                            </span>
                          ) : null}
                          {item.invoiceId ? (
                            <Link
                              href={`/invoices/${item.invoiceId}`}
                              className="text-xs font-medium text-blue-700 hover:underline"
                            >
                              Inspect
                            </Link>
                          ) : null}
                        </div>
                      ) : null}

                      {item.state === "error" ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-rose-700">
                          <OctagonAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>{item.errorMessage}</span>
                        </span>
                      ) : null}

                      {!running && item.state !== "done" ? (
                        <button
                          type="button"
                          onClick={() => removeItem(item.localId)}
                          aria-label={`Remove ${item.file.name}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      </form>
    </div>
  );
}
