"use client";

import {
  CheckCircle2,
  FileText,
  FileUp,
  Loader2,
  Lock,
  OctagonAlert,
  ShieldCheck,
} from "lucide-react";
import { useRef, useState, type DragEvent } from "react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ThemeToggle } from "@/components/ui/ThemeProvider";
import { scanQrFromImageFile } from "@/lib/qr/browserQrScanner";
import type { AuditStatus } from "@/lib/schemas/invoice.zod";

interface PortalUploadItem {
  localId: string;
  file: File;
  state: "uploading" | "done" | "error";
  auditStatus?: AuditStatus;
  issueSummary?: string;
  errorMessage?: string;
}

export function MagicPortalClient({
  token,
  clientName,
  firmName,
}: {
  token: string;
  clientName: string;
  firmName: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [items, setItems] = useState<PortalUploadItem[]>([]);

  async function uploadFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;

    const files = Array.from(fileList);
    const batch: PortalUploadItem[] = files.map((file, idx) => ({
      localId: `${file.name}-${Date.now()}-${idx}`,
      file,
      state: "uploading",
    }));

    setItems((prev) => [...batch, ...prev]);

    for (const entry of batch) {
      const formData = new FormData();
      formData.append("file", entry.file);

      const detectedQr = await scanQrFromImageFile(entry.file);
      if (detectedQr) {
        formData.append("eInvoiceQrPayload", detectedQr);
      }

      try {
        const res = await fetch(`/api/portal/${encodeURIComponent(token)}/upload`, {
          method: "POST",
          body: formData,
        });
        const json = (await res.json().catch(() => null)) as {
          auditStatus?: AuditStatus;
          issueSummary?: string;
          error?: { message?: string };
        } | null;

        if (!res.ok || !json?.auditStatus) {
          setItems((prev) =>
            prev.map((curr) =>
              curr.localId === entry.localId
                ? {
                    ...curr,
                    state: "error",
                    errorMessage: json?.error?.message ?? "Upload failed.",
                  }
                : curr
            )
          );
          continue;
        }

        setItems((prev) =>
          prev.map((curr) =>
            curr.localId === entry.localId
              ? {
                  ...curr,
                  state: "done",
                  auditStatus: json.auditStatus,
                  issueSummary: json.issueSummary,
                }
              : curr
          )
        );
      } catch {
        setItems((prev) =>
          prev.map((curr) =>
            curr.localId === entry.localId
              ? { ...curr, state: "error", errorMessage: "Network failure while uploading." }
              : curr
          )
        );
      }
    }
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    void uploadFiles(e.dataTransfer.files);
  }

  return (
    <div className="lg-dot-grid lg-hero-aura min-h-screen bg-[#F7F8FC] px-4 py-10 text-slate-950 transition-colors dark:bg-[#060911] dark:text-slate-50 sm:px-8">
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-slate-900 to-indigo-950 text-white shadow-sm dark:from-indigo-500 dark:to-indigo-700">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <span className="block text-sm font-semibold tracking-tight">LedgerGuard</span>
              <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                Secure Client Invoice Dropbox
              </span>
            </div>
          </div>
          <ThemeToggle />
        </div>

        <section className="lg-card rounded-2xl p-6 sm:p-8">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-semibold text-emerald-800 dark:border-emerald-500/25 dark:bg-emerald-500/15 dark:text-emerald-300">
            <Lock className="h-3 w-3" aria-hidden="true" />
            <span>Upload-Only Encrypted Link • {firmName}</span>
          </div>

          <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-950 dark:text-white">
            Send GST Bills for {clientName}
          </h1>
          <p className="mt-1.5 text-sm leading-6 text-slate-600 dark:text-slate-400">
            Drop vendor invoice PDFs or WhatsApp receipt photos below. LedgerGuard checks tax
            arithmetic and GSTINs instantly and routes them directly to your CA&apos;s audit folder.
          </p>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            className={`mt-6 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-12 text-center transition-colors ${
              dragging
                ? "border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30"
                : "border-slate-300 bg-slate-50/70 hover:border-indigo-400 dark:border-white/15 dark:bg-white/[0.02]"
            }`}
          >
            <FileUp className="h-9 w-9 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
            <p className="mt-3 text-sm font-semibold text-slate-950 dark:text-white">
              Drag &amp; drop invoice PDFs or photos
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Supports PDF, JPG, PNG up to 10 MB per file • No login needed
            </p>

            <input
              ref={inputRef}
              type="file"
              multiple
              accept=".pdf,application/pdf,image/jpeg,image/png"
              onChange={(e) => {
                void uploadFiles(e.target.files);
                e.target.value = "";
              }}
              className="visually-hidden"
            />
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="lg-btn-primary mt-5 inline-flex min-h-10 items-center justify-center rounded-xl px-5 py-2 text-sm font-semibold"
            >
              Choose Bills to Upload
            </button>
          </div>

          {items.length > 0 ? (
            <ul className="mt-6 divide-y divide-slate-200/80 overflow-hidden rounded-xl border border-slate-200/80 dark:divide-white/[0.06] dark:border-white/[0.08]">
              {items.map((item) => (
                <li
                  key={item.localId}
                  className="lg-table-row flex flex-col justify-between gap-3 px-4 py-3.5 sm:flex-row sm:items-center"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <FileText className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-950 dark:text-slate-100">
                        {item.file.name}
                      </p>
                      <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {item.state === "done"
                          ? item.issueSummary
                          : item.state === "error"
                            ? item.errorMessage
                            : `${(item.file.size / 1024).toFixed(1)} KB • Running GST audit...`}
                      </p>
                    </div>
                  </div>

                  <div className="shrink-0">
                    {item.state === "uploading" ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        Checking...
                      </span>
                    ) : null}
                    {item.state === "done" && item.auditStatus ? (
                      <div className="flex items-center gap-2">
                        <StatusBadge status={item.auditStatus} />
                        <CheckCircle2
                          className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
                          aria-hidden="true"
                        />
                      </div>
                    ) : null}
                    {item.state === "error" ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 dark:text-rose-400">
                        <OctagonAlert className="h-3.5 w-3.5" aria-hidden="true" />
                        Failed
                      </span>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      </div>
    </div>
  );
}
