"use client";

import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  ExternalLink,
  GripVertical,
  MessageSquareShare,
  OctagonAlert,
  QrCode,
  RotateCcw,
  RotateCw,
  Save,
  Scale,
  ShieldCheck,
  Sparkles,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { CopyChip } from "@/components/ui/CopyChip";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useToast } from "@/components/ui/ToastProvider";
import { buildVendorDisputeMessage } from "@/lib/audit/disputeTemplates";
import { buildSampleEInvoiceQrToken } from "@/lib/audit/eInvoiceQr";
import { validateGstin } from "@/lib/audit/gstin";
import {
  validateUdyamNumber,
  type MsmeCategory,
  type MsmeComplianceStatus,
  type MsmePaymentStatus,
  type RcmComplianceStatus,
  type RcmStatusOverride,
} from "@/lib/audit/msmeRcm";
import { formatIndianDate, formatINR, roundCurrency } from "@/lib/format";
import { scanQrFromImageFile } from "@/lib/qr/browserQrScanner";
import type { AuditFlag, AuditStatus, InvoiceLineItem } from "@/lib/schemas/invoice.zod";
import type { EInvoiceQrStatus } from "@/models/Invoice";

export interface InspectorNeighborNav {
  prevInvoiceId: string | null;
  nextInvoiceId: string | null;
  position: number;
  totalCount: number;
}

export interface InspectorInvoiceData {
  id: string;
  auditRunId: string;
  auditRunTitle: string;
  fileName: string;
  mimeType: string;
  fileHash: string;
  extractedData: {
    vendorName: string | null;
    vendorGstin: string | null;
    invoiceNumber: string | null;
    invoiceDate: string | null;
    placeOfSupplyStateCode: string | null;
    taxableAmount: number;
    cgst: number;
    sgst: number;
    igst: number;
    cess: number;
    roundOff: number;
    totalAmount: number;
    gstRate: number | null;
    msmeUdyamNumber?: string | null;
    msmeCategory?: MsmeCategory | null;
    reverseChargeApplicable?: boolean | null;
    lineItems: InvoiceLineItem[];
  };
  aiMeta: {
    model: string;
    confidenceScore: number;
    extractionWarnings: string[];
    fallbackTriggered: boolean;
  };
  auditStatus: AuditStatus;
  flags: AuditFlag[];
  eInvoiceQr?: {
    status: EInvoiceQrStatus;
    irn: string | null;
    sellerGstin: string | null;
    buyerGstin: string | null;
    docNo: string | null;
    docDate: string | null;
    totalValue: number | null;
    mainHsnCode: string | null;
  };
  compliance?: {
    msme: {
      status: MsmeComplianceStatus;
      udyamNumber: string | null;
      category: MsmeCategory;
      creditPeriodDays: number;
      paymentStatus: MsmePaymentStatus;
      paidAt: string | null;
      dueDate: string | null;
      daysElapsed: number | null;
      daysRemaining: number | null;
    };
    rcm: {
      status: RcmComplianceStatus;
      category: string | null;
      matchedRuleLabel: string | null;
      taxRatePct: number | null;
      estimatedRcmTax: number;
      rcmStatusOverride: RcmStatusOverride;
    };
  };
  manualOverride: {
    isOverridden: boolean;
    overriddenAt: string | null;
    notes: string;
  };
}

function toDateInputValue(isoString: string | null): string {
  if (!isoString) return "";
  return isoString.slice(0, 10);
}

export function InvoiceInspectorClient({
  initialInvoice,
  navigation,
}: {
  initialInvoice: InspectorInvoiceData;
  navigation: InspectorNeighborNav;
}) {
  const router = useRouter();
  const { pushToast } = useToast();
  const splitContainerRef = useRef<HTMLDivElement>(null);
  const [invoice, setInvoice] = useState(initialInvoice);

  // Draggable split width (percentage for left pane on lg+)
  const [leftPanePct, setLeftPanePct] = useState(50);
  const [isResizing, setIsResizing] = useState(false);

  // Image viewer state
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);

  // Editable form state
  const [vendorName, setVendorName] = useState(initialInvoice.extractedData.vendorName ?? "");
  const [vendorGstin, setVendorGstin] = useState(
    initialInvoice.extractedData.vendorGstin ?? ""
  );
  const [invoiceNumber, setInvoiceNumber] = useState(
    initialInvoice.extractedData.invoiceNumber ?? ""
  );
  const [invoiceDate, setInvoiceDate] = useState(
    toDateInputValue(initialInvoice.extractedData.invoiceDate)
  );
  const [placeOfSupply, setPlaceOfSupply] = useState(
    initialInvoice.extractedData.placeOfSupplyStateCode ?? ""
  );
  const [taxableAmount, setTaxableAmount] = useState(
    String(initialInvoice.extractedData.taxableAmount)
  );
  const [cgst, setCgst] = useState(String(initialInvoice.extractedData.cgst));
  const [sgst, setSgst] = useState(String(initialInvoice.extractedData.sgst));
  const [igst, setIgst] = useState(String(initialInvoice.extractedData.igst));
  const [cess, setCess] = useState(String(initialInvoice.extractedData.cess));
  const [roundOff, setRoundOff] = useState(String(initialInvoice.extractedData.roundOff));
  const [totalAmount, setTotalAmount] = useState(
    String(initialInvoice.extractedData.totalAmount)
  );
  const [gstRate, setGstRate] = useState(
    initialInvoice.extractedData.gstRate !== null
      ? String(initialInvoice.extractedData.gstRate)
      : ""
  );
  const [msmeUdyamNumber, setMsmeUdyamNumber] = useState(
    initialInvoice.extractedData.msmeUdyamNumber ??
      initialInvoice.compliance?.msme?.udyamNumber ??
      ""
  );
  const [msmeCategory, setMsmeCategory] = useState<MsmeCategory>(
    initialInvoice.extractedData.msmeCategory ??
      initialInvoice.compliance?.msme?.category ??
      "UNKNOWN"
  );
  const [msmeCreditPeriodDays, setMsmeCreditPeriodDays] = useState<number>(
    initialInvoice.compliance?.msme?.creditPeriodDays ?? 45
  );
  const [msmePaymentStatus, setMsmePaymentStatus] = useState<MsmePaymentStatus>(
    initialInvoice.compliance?.msme?.paymentStatus ?? "UNPAID"
  );
  const [reverseChargeMode, setReverseChargeMode] = useState<"auto" | "true" | "false">(
    initialInvoice.extractedData.reverseChargeApplicable === true
      ? "true"
      : initialInvoice.extractedData.reverseChargeApplicable === false
        ? "false"
        : "auto"
  );
  const [rcmStatusOverride, setRcmStatusOverride] = useState<RcmStatusOverride>(
    initialInvoice.compliance?.rcm?.rcmStatusOverride ?? "AUTO"
  );
  const [updatingCompliance, setUpdatingCompliance] = useState(false);

  const [overrideMode, setOverrideMode] = useState<"recalculate" | "force">("recalculate");
  const [forcedStatus, setForcedStatus] = useState<AuditStatus>(initialInvoice.auditStatus);
  const [notes, setNotes] = useState(initialInvoice.manualOverride.notes ?? "");

  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );
  const [qrInput, setQrInput] = useState("");
  const [verifyingQr, setVerifyingQr] = useState(false);

  const liveVendorGstinCheck = useMemo(() => {
    const trimmed = vendorGstin.trim();
    if (!trimmed) return null;
    return validateGstin(trimmed);
  }, [vendorGstin]);

  const liveUdyamCheck = useMemo(() => {
    const trimmed = msmeUdyamNumber.trim();
    if (!trimmed) return null;
    return validateUdyamNumber(trimmed);
  }, [msmeUdyamNumber]);

  const liveComputedTotal = roundCurrency(
    (Number(taxableAmount) || 0) +
      (Number(cgst) || 0) +
      (Number(sgst) || 0) +
      (Number(igst) || 0) +
      (Number(cess) || 0) +
      (Number(roundOff) || 0)
  );
  const liveTotalInput = roundCurrency(Number(totalAmount) || 0);
  const liveVariance = roundCurrency(Math.abs(liveComputedTotal - liveTotalInput));

  const fileUrl = `/api/files/${invoice.id}`;
  const isPdf = invoice.mimeType === "application/pdf";

  // Keyboard navigation: J = next bill, K = previous bill
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key.toLowerCase() === "j" && navigation.nextInvoiceId) {
        e.preventDefault();
        router.push(`/invoices/${navigation.nextInvoiceId}`);
      } else if (e.key.toLowerCase() === "k" && navigation.prevInvoiceId) {
        e.preventDefault();
        router.push(`/invoices/${navigation.prevInvoiceId}`);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [navigation.nextInvoiceId, navigation.prevInvoiceId, router]);

  // Draggable divider mouse tracking
  useEffect(() => {
    if (!isResizing) return;
    function onMove(e: PointerEvent) {
      const rect = splitContainerRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setLeftPanePct(Math.min(68, Math.max(32, Math.round(pct))));
    }
    function onUp() {
      setIsResizing(false);
    }
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [isResizing]);

  function applySmartFix(flag: AuditFlag) {
    if (flag.code === "TAX_MATH_MISMATCH") {
      setTotalAmount(String(liveComputedTotal));
      if (!notes.trim()) {
        setNotes(`Applied computed sum ${formatINR(liveComputedTotal)} via Smart Fix`);
      }
      pushToast({ tone: "info", title: `Updated Total to ${formatINR(liveComputedTotal)}` });
      return;
    }

    if (flag.code === "INVALID_GSTIN" && liveVendorGstinCheck?.expectedCheckDigit) {
      const normalized = vendorGstin.trim().toUpperCase();
      if (normalized.length === 15) {
        const fixed = `${normalized.slice(0, 14)}${liveVendorGstinCheck.expectedCheckDigit}`;
        setVendorGstin(fixed);
        if (!notes.trim()) {
          setNotes(`Corrected GSTIN Mod-36 check digit to ${fixed}`);
        }
        pushToast({ tone: "info", title: `Updated GSTIN to ${fixed}` });
      }
      return;
    }

    if (flag.code === "TAX_TYPE_CONFLICT") {
      const cVal = Number(cgst) || 0;
      const sVal = Number(sgst) || 0;
      const iVal = Number(igst) || 0;
      if (cVal > 0 && sVal > 0 && cVal !== sVal) {
        const half = roundCurrency((cVal + sVal) / 2);
        setCgst(String(half));
        setSgst(String(half));
        pushToast({ tone: "info", title: `Equalized CGST & SGST to ${formatINR(half)}` });
      } else if (iVal > 0 && (cVal > 0 || sVal > 0)) {
        const combined = roundCurrency(iVal + cVal + sVal);
        setCgst("0");
        setSgst("0");
        setIgst(String(combined));
        pushToast({ tone: "info", title: `Consolidated tax into IGST ${formatINR(combined)}` });
      }
    }
  }

  async function handleSaveOverride(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaveMessage(null);
    setSaving(true);

    try {
      const payloadBody: Record<string, unknown> = {
        vendorName: vendorName.trim() || null,
        vendorGstin: vendorGstin.trim() ? vendorGstin.trim().toUpperCase() : null,
        invoiceNumber: invoiceNumber.trim() || null,
        invoiceDate: invoiceDate.trim() || null,
        placeOfSupplyStateCode: placeOfSupply.trim() || null,
        taxableAmount: Number(taxableAmount) || 0,
        cgst: Number(cgst) || 0,
        sgst: Number(sgst) || 0,
        igst: Number(igst) || 0,
        cess: Number(cess) || 0,
        roundOff: Number(roundOff) || 0,
        totalAmount: Number(totalAmount) || 0,
        gstRate: gstRate.trim() !== "" ? Number(gstRate) : null,
        msmeUdyamNumber: msmeUdyamNumber.trim() ? msmeUdyamNumber.trim().toUpperCase() : null,
        msmeCategory,
        msmeCreditPeriodDays,
        msmePaymentStatus,
        reverseChargeApplicable:
          reverseChargeMode === "true" ? true : reverseChargeMode === "false" ? false : null,
        rcmStatusOverride,
        notes: notes.trim(),
      };

      if (overrideMode === "force") {
        payloadBody.manualStatusOverride = forcedStatus;
      }

      const res = await fetch(`/api/invoices/${invoice.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payloadBody),
      });
      const json = await res.json().catch(() => null);

      if (!res.ok) {
        setSaveMessage({
          type: "err",
          text: json?.error?.message ?? "Could not save invoice changes.",
        });
        return;
      }

      setInvoice((prev) => ({
        ...prev,
        auditStatus: json.invoice.auditStatus,
        flags: json.invoice.flags,
        extractedData: {
          ...prev.extractedData,
          ...json.invoice.extractedData,
        },
        compliance: json.invoice.compliance ?? prev.compliance,
        manualOverride: json.invoice.manualOverride,
      }));
      setSaveMessage({
        type: "ok",
        text: `Saved and re-audited. Current status: ${json.invoice.auditStatus}.`,
      });
      pushToast({
        tone: "success",
        title: "Invoice Saved & Re-Audited",
        description: `Updated status: ${json.invoice.auditStatus}`,
      });
      router.refresh();
    } catch {
      setSaveMessage({ type: "err", text: "Network error while updating invoice." });
    } finally {
      setSaving(false);
    }
  }

  const disputeDraft = useMemo(
    () =>
      buildVendorDisputeMessage({
        vendorName: invoice.extractedData.vendorName,
        vendorGstin: invoice.extractedData.vendorGstin,
        invoiceNumber: invoice.extractedData.invoiceNumber,
        invoiceDate: invoice.extractedData.invoiceDate,
        totalAmount: invoice.extractedData.totalAmount,
        auditStatus: invoice.auditStatus,
        flags: invoice.flags,
      }),
    [invoice]
  );

  async function handleCopyDispute() {
    try {
      await navigator.clipboard.writeText(disputeDraft.body);
      pushToast({
        tone: "success",
        title: "Vendor Dispute Notice Copied",
        description: "Paste into WhatsApp or email to request a corrected tax invoice.",
      });
    } catch {
      pushToast({ tone: "error", title: "Clipboard access denied." });
    }
  }

  async function submitQrVerification(rawPayload: string) {
    const trimmed = rawPayload.trim();
    if (!trimmed) {
      pushToast({ tone: "error", title: "Paste an E-Invoice QR JWT or scan a QR image." });
      return;
    }

    setVerifyingQr(true);
    try {
      const res = await fetch(`/api/invoices/${invoice.id}/verify-qr`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ qrPayload: trimmed }),
      });
      const json = (await res.json().catch(() => null)) as {
        invoice?: {
          auditStatus: AuditStatus;
          flags: AuditFlag[];
          eInvoiceQr: NonNullable<InspectorInvoiceData["eInvoiceQr"]>;
        };
        parseError?: string | null;
        error?: { message?: string };
      } | null;

      if (!res.ok || !json?.invoice) {
        pushToast({
          tone: "error",
          title: "QR Verification Failed",
          description: json?.error?.message ?? "Could not verify QR.",
        });
        return;
      }

      setInvoice((prev) => ({
        ...prev,
        auditStatus: json.invoice!.auditStatus,
        flags: json.invoice!.flags,
        eInvoiceQr: json.invoice!.eInvoiceQr,
      }));
      pushToast({
        tone: json.invoice.eInvoiceQr.status === "VERIFIED" ? "success" : "error",
        title: `E-Invoice QR: ${json.invoice.eInvoiceQr.status}`,
        description:
          json.parseError ??
          (json.invoice.eInvoiceQr.status === "VERIFIED"
            ? "Printed fields match Govt NIC signed IRN payload."
            : "Discrepancy detected against Govt signed E-Invoice QR!"),
      });
      router.refresh();
    } catch {
      pushToast({ tone: "error", title: "Network error verifying E-Invoice QR." });
    } finally {
      setVerifyingQr(false);
    }
  }

  function applyFieldsFromVerifiedQr() {
    const qr = invoice.eInvoiceQr;
    if (!qr || qr.status === "UNCHECKED" || qr.status === "INVALID_QR") return;
    if (qr.sellerGstin) setVendorGstin(qr.sellerGstin);
    if (qr.docNo) setInvoiceNumber(qr.docNo);
    if (qr.totalValue !== null) setTotalAmount(String(qr.totalValue));
    if (!notes.trim()) {
      setNotes(`Synced fields from NIC Signed E-Invoice QR (IRN: ${qr.irn ?? "verified"})`);
    }
    pushToast({
      tone: "info",
      title: "Fields Populated From Signed QR",
      description: "Click 'Save Changes & Update Run' to persist corrected values.",
    });
  }

  async function quickUpdateCompliance(
    patchFields: Record<string, unknown>,
    successTitle: string
  ) {
    setUpdatingCompliance(true);
    try {
      const res = await fetch(`/api/invoices/${invoice.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...patchFields,
          notes: notes.trim() || `${successTitle} via Inspector`,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.invoice) {
        pushToast({
          tone: "error",
          title: "Compliance Update Failed",
          description: json?.error?.message ?? "Could not update MSME/RCM status.",
        });
        return;
      }
      setInvoice((prev) => ({
        ...prev,
        auditStatus: json.invoice.auditStatus,
        flags: json.invoice.flags,
        extractedData: {
          ...prev.extractedData,
          ...json.invoice.extractedData,
        },
        compliance: json.invoice.compliance ?? prev.compliance,
        manualOverride: json.invoice.manualOverride,
      }));
      if (json.invoice.compliance?.msme) {
        setMsmePaymentStatus(json.invoice.compliance.msme.paymentStatus);
        setMsmeCreditPeriodDays(json.invoice.compliance.msme.creditPeriodDays);
        setMsmeCategory(json.invoice.compliance.msme.category);
      }
      if (json.invoice.compliance?.rcm) {
        setRcmStatusOverride(json.invoice.compliance.rcm.rcmStatusOverride);
      }
      pushToast({
        tone: "success",
        title: successTitle,
        description: `Re-audited status: ${json.invoice.auditStatus}`,
      });
      router.refresh();
    } catch {
      pushToast({ tone: "error", title: "Network error updating compliance." });
    } finally {
      setUpdatingCompliance(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header + Sequential Bill Navigation */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <Link
            href={`/audit/${invoice.auditRunId}`}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to {invoice.auditRunTitle}</span>
          </Link>
          <div className="mt-1.5 flex flex-wrap items-center gap-3">
            <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              {invoice.extractedData.invoiceNumber ?? invoice.fileName}
            </h1>
            <StatusBadge status={invoice.auditStatus} />
            {invoice.manualOverride.isOverridden ? (
              <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
                Manually Reviewed
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span className="hidden rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] text-slate-500 lg:inline-block dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
            J Next / K Prev
          </span>
          {/* Prev / Next Invoice Navigation */}
          <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1 shadow-2xs dark:border-slate-700 dark:bg-slate-900">
            {navigation.prevInvoiceId ? (
              <Link
                href={`/invoices/${navigation.prevInvoiceId}`}
                aria-label="Previous invoice in audit run"
                className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Prev</span>
              </Link>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-1 text-xs text-slate-300 dark:text-slate-600">
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Prev</span>
              </span>
            )}

            <span className="border-x border-slate-200 px-2.5 font-mono text-xs text-slate-600 tabular-nums dark:border-slate-700 dark:text-slate-400">
              {navigation.position} / {navigation.totalCount}
            </span>

            {navigation.nextInvoiceId ? (
              <Link
                href={`/invoices/${navigation.nextInvoiceId}`}
                aria-label="Next invoice in audit run"
                className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <span>Next</span>
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-1 text-xs text-slate-300 dark:text-slate-600">
                <span>Next</span>
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
            <span>SHA-256:</span>
            <CopyChip
              value={`${invoice.fileHash.slice(0, 12)}...`}
              labelPrefix="Copy truncated SHA-256"
            />
          </div>
        </div>
      </div>

      {/* Draggable Split-Screen Workspace */}
      <div
        ref={splitContainerRef}
        className="flex flex-col gap-5 lg:flex-row lg:items-start lg:gap-0"
      >
        {/* Left Pane: Sticky Source Document Preview */}
        <section
          aria-label="Original invoice document preview"
          style={{ width: undefined }}
          className="lg-card flex w-full flex-col rounded-2xl p-4 lg:sticky lg:top-16"
          data-left-pane="true"
        >
          <style>{`@media (min-width: 1024px) { [data-left-pane="true"] { width: ${leftPanePct}% !important; flex: none; } [data-right-pane="true"] { width: calc(${100 - leftPanePct}% - 12px) !important; flex: none; } }`}</style>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                {invoice.fileName}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Model: <span className="font-mono">{invoice.aiMeta.model}</span> • Confidence:{" "}
                <span className="font-mono">{invoice.aiMeta.confidenceScore}%</span>
              </p>
            </div>

            <div className="flex items-center gap-1.5">
              {!isPdf ? (
                <>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                    aria-label="Zoom out invoice image"
                    className="inline-flex h-8 w-8 items-center justify-center rounded border border-slate-200 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <ZoomOut className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <span className="min-w-11 text-center font-mono text-xs text-slate-600 tabular-nums dark:text-slate-300">
                    {Math.round(zoom * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
                    aria-label="Zoom in invoice image"
                    className="inline-flex h-8 w-8 items-center justify-center rounded border border-slate-200 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <ZoomIn className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setRotation((r) => (r + 90) % 360)}
                    aria-label="Rotate invoice image 90 degrees"
                    className="inline-flex h-8 w-8 items-center justify-center rounded border border-slate-200 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <RotateCw className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setZoom(1);
                      setRotation(0);
                    }}
                    aria-label="Reset zoom and rotation"
                    className="inline-flex h-8 w-8 items-center justify-center rounded border border-slate-200 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </>
              ) : null}

              <a
                href={fileUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center gap-1 rounded border border-slate-200 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <span>Open</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>
          </div>

          {isPdf ? (
            <iframe
              title={`Original PDF preview for ${invoice.fileName}`}
              src={fileUrl}
              className="h-[680px] w-full rounded-lg border border-slate-200 bg-slate-100 lg:h-[calc(100vh-14rem)] dark:border-slate-700 dark:bg-slate-950"
            />
          ) : (
            <div className="flex h-[680px] items-center justify-center overflow-auto rounded-lg border border-slate-200 bg-slate-100 p-4 lg:h-[calc(100vh-14rem)] dark:border-slate-700 dark:bg-slate-950">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={fileUrl}
                alt={`Original scanned invoice ${invoice.fileName}`}
                style={{
                  transform: `scale(${zoom}) rotate(${rotation}deg)`,
                  transformOrigin: "center center",
                }}
                className="max-h-full max-w-full rounded shadow-sm transition-transform duration-150"
              />
            </div>
          )}
        </section>

        {/* Draggable Split Handle (Desktop lg+) */}
        <button
          type="button"
          aria-label="Drag to resize preview and audit form panes (double-click to reset)"
          onPointerDown={() => setIsResizing(true)}
          onDoubleClick={() => setLeftPanePct(50)}
          className="hidden h-[calc(100vh-10rem)] w-3 shrink-0 cursor-col-resize items-center justify-center rounded text-slate-300 transition-colors hover:text-indigo-500 lg:sticky lg:top-6 lg:flex dark:text-slate-700 dark:hover:text-indigo-400"
        >
          <GripVertical className="h-4 w-4" aria-hidden="true" />
        </button>

        {/* Right Pane: Deterministic Audit Findings + Line Items + Override Form */}
        <div data-right-pane="true" className="w-full space-y-5">
          {/* Flags Panel */}
          <section
            aria-labelledby="flags-heading"
            className="lg-card rounded-2xl p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2
                id="flags-heading"
                className="text-sm font-semibold text-slate-900 dark:text-slate-100"
              >
                Deterministic Audit Findings ({invoice.flags.length})
              </h2>
              {invoice.flags.length > 0 ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleCopyDispute}
                    className="lg-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold"
                  >
                    <Copy className="h-3 w-3" aria-hidden="true" />
                    <span>Copy Dispute</span>
                  </button>
                  <a
                    href={disputeDraft.whatsappHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
                  >
                    <MessageSquareShare className="h-3 w-3" aria-hidden="true" />
                    <span>WhatsApp</span>
                  </a>
                </div>
              ) : null}
            </div>

            {invoice.flags.length === 0 ? (
              <div className="mt-3 flex items-center gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-900 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-200">
                <CheckCircle2 className="h-4.5 w-4.5 shrink-0 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                <span>All deterministic GSTIN, tax math, and duplicate rules passed.</span>
              </div>
            ) : (
              <ul className="mt-3 space-y-2.5">
                {invoice.flags.map((flag, idx) => {
                  const isError = flag.severity === "ERROR";
                  const canFixMath = flag.code === "TAX_MATH_MISMATCH" && liveVariance > 0;
                  const canFixGstin =
                    flag.code === "INVALID_GSTIN" &&
                    Boolean(liveVendorGstinCheck?.expectedCheckDigit);
                  const canFixTaxType = flag.code === "TAX_TYPE_CONFLICT";

                  return (
                    <li
                      key={`${flag.code}-${idx}`}
                      className={`rounded-lg border p-3.5 text-sm ${
                        isError
                          ? "border-rose-200 bg-rose-50/80 text-rose-950 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-200"
                          : "border-amber-200 bg-amber-50/80 text-amber-950 dark:border-amber-900/70 dark:bg-amber-950/40 dark:text-amber-200"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold">
                          {isError ? (
                            <OctagonAlert className="h-3.5 w-3.5 text-rose-700 dark:text-rose-400" aria-hidden="true" />
                          ) : (
                            <AlertTriangle className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400" aria-hidden="true" />
                          )}
                          <span>{flag.code}</span>
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          {flag.discrepancyAmount !== undefined ? (
                            <span className="rounded bg-white/80 px-2 py-0.5 font-mono text-xs font-semibold tabular-nums dark:bg-slate-900/80">
                              Variance: {formatINR(flag.discrepancyAmount)}
                            </span>
                          ) : null}
                          {(canFixMath || canFixGstin || canFixTaxType) ? (
                            <button
                              type="button"
                              onClick={() => applySmartFix(flag)}
                              className="inline-flex items-center gap-1 rounded bg-indigo-600 px-2 py-0.5 text-[11px] font-semibold text-white transition-colors hover:bg-indigo-500"
                            >
                              <Sparkles className="h-3 w-3" aria-hidden="true" />
                              {canFixMath
                                ? `Apply Sum ${formatINR(liveComputedTotal)}`
                                : canFixGstin
                                  ? `Fix Digit '${liveVendorGstinCheck?.expectedCheckDigit}'`
                                  : "Auto-Align GST"}
                            </button>
                          ) : null}
                        </div>
                      </div>
                      <p className="mt-1.5 text-xs leading-5">{flag.message}</p>

                      {flag.expectedValue !== undefined || flag.actualValue !== undefined ? (
                        <div className="mt-2 flex flex-wrap gap-3 rounded bg-white/70 px-2.5 py-1.5 font-mono text-xs">
                          {flag.expectedValue !== undefined ? (
                            <span>
                              Expected:{" "}
                              <strong>
                                {typeof flag.expectedValue === "number"
                                  ? formatINR(flag.expectedValue)
                                  : flag.expectedValue}
                              </strong>
                            </span>
                          ) : null}
                          {flag.actualValue !== undefined ? (
                            <span>
                              Actual:{" "}
                              <strong>
                                {typeof flag.actualValue === "number"
                                  ? formatINR(flag.actualValue)
                                  : flag.actualValue}
                              </strong>
                            </span>
                          ) : null}
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Extracted Line Items Breakdown (when available) */}
          {invoice.extractedData.lineItems.length > 0 ? (
            <section
              aria-labelledby="line-items-heading"
              className="lg-card rounded-2xl p-5"
            >
              <h2
                id="line-items-heading"
                className="text-sm font-semibold text-slate-900 dark:text-slate-100"
              >
                Extracted Line Items ({invoice.extractedData.lineItems.length})
              </h2>
              <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                <table className="w-full min-w-[480px] border-collapse text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 font-semibold uppercase tracking-wide text-slate-600 dark:border-slate-800 dark:bg-slate-800/80 dark:text-slate-300">
                    <tr>
                      <th scope="col" className="px-3 py-2">
                        Description
                      </th>
                      <th scope="col" className="px-3 py-2">
                        HSN/SAC
                      </th>
                      <th scope="col" className="px-3 py-2 text-right">
                        Qty
                      </th>
                      <th scope="col" className="px-3 py-2 text-right">
                        Taxable
                      </th>
                      <th scope="col" className="px-3 py-2 text-right">
                        Rate
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {invoice.extractedData.lineItems.map((item, idx) => (
                      <tr key={idx}>
                        <td className="px-3 py-2 font-medium text-slate-800">
                          {item.description}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-600">
                          {item.hsnSac ?? "—"}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">
                          {item.quantity ?? "—"}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-900">
                          {formatINR(item.taxableValue)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600">
                          {item.gstRate !== null && item.gstRate !== undefined
                            ? `${item.gstRate}%`
                            : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}

          {/* Editable Extracted Data & Manual Override */}
          <section
            aria-labelledby="override-heading"
            className="lg-card rounded-2xl p-5"
          >
            <h2
              id="override-heading"
              className="text-sm font-semibold text-slate-900 dark:text-slate-100"
            >
              Verified Fields &amp; Accountant Override
            </h2>

            {invoice.manualOverride.isOverridden ? (
              <div className="mt-3 rounded-lg border border-blue-200 bg-blue-50/60 px-3.5 py-2.5 text-xs text-blue-950">
                <p className="font-semibold">
                  Last manual review: {formatIndianDate(invoice.manualOverride.overriddenAt)}
                </p>
                {invoice.manualOverride.notes ? (
                  <p className="mt-0.5 text-blue-900">Note: {invoice.manualOverride.notes}</p>
                ) : null}
              </div>
            ) : null}

            {saveMessage ? (
              <div
                role={saveMessage.type === "err" ? "alert" : "status"}
                className={`mt-3 rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
                  saveMessage.type === "err"
                    ? "border-rose-200 bg-rose-50 text-rose-800"
                    : "border-emerald-200 bg-emerald-50 text-emerald-800"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>{saveMessage.text}</span>
                  {saveMessage.type === "ok" && navigation.nextInvoiceId ? (
                    <Link
                      href={`/invoices/${navigation.nextInvoiceId}`}
                      className="inline-flex items-center gap-1 font-semibold underline"
                    >
                      <span>Next Bill</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  ) : null}
                </div>
              </div>
            ) : null}

            <form onSubmit={handleSaveOverride} className="mt-4 space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="inv-vendor" className="block text-xs font-medium text-slate-700">
                    Vendor Name
                  </label>
                  <input
                    id="inv-vendor"
                    type="text"
                    value={vendorName}
                    onChange={(e) => setVendorName(e.target.value)}
                    className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="inv-gstin" className="block text-xs font-medium text-slate-700">
                    Vendor GSTIN
                  </label>
                  <input
                    id="inv-gstin"
                    type="text"
                    maxLength={15}
                    autoCorrect="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    value={vendorGstin}
                    onChange={(e) => setVendorGstin(e.target.value.toUpperCase())}
                    className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-sm uppercase"
                  />
                  {liveVendorGstinCheck ? (
                    <p
                      className={`mt-1 inline-flex items-center gap-1 text-[11px] font-medium ${
                        liveVendorGstinCheck.isValid ? "text-emerald-700" : "text-rose-700"
                      }`}
                    >
                      {liveVendorGstinCheck.isValid ? (
                        <>
                          <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                          <span>
                            {liveVendorGstinCheck.stateName} ({liveVendorGstinCheck.stateCode})
                          </span>
                        </>
                      ) : (
                        <>
                          <OctagonAlert className="h-3 w-3" aria-hidden="true" />
                          <span>
                            {liveVendorGstinCheck.reason === "INVALID_CHECKSUM"
                              ? `Checksum mismatch (expected '${liveVendorGstinCheck.expectedCheckDigit}')`
                              : liveVendorGstinCheck.reason}
                          </span>
                        </>
                      )}
                    </p>
                  ) : null}
                </div>
                <div>
                  <label htmlFor="inv-number" className="block text-xs font-medium text-slate-700">
                    Invoice Number
                  </label>
                  <input
                    id="inv-number"
                    type="text"
                    value={invoiceNumber}
                    onChange={(e) => setInvoiceNumber(e.target.value)}
                    className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="inv-date" className="block text-xs font-medium text-slate-700">
                    Invoice Date (YYYY-MM-DD)
                  </label>
                  <input
                    id="inv-date"
                    type="date"
                    value={invoiceDate}
                    onChange={(e) => setInvoiceDate(e.target.value)}
                    className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-sm"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="inv-taxable" className="block text-xs font-medium text-slate-700">
                    Taxable (₹)
                  </label>
                  <input
                    id="inv-taxable"
                    type="number"
                    step="0.01"
                    min="0"
                    value={taxableAmount}
                    onChange={(e) => setTaxableAmount(e.target.value)}
                    className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="inv-cgst" className="block text-xs font-medium text-slate-700">
                    CGST (₹)
                  </label>
                  <input
                    id="inv-cgst"
                    type="number"
                    step="0.01"
                    min="0"
                    value={cgst}
                    onChange={(e) => setCgst(e.target.value)}
                    className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="inv-sgst" className="block text-xs font-medium text-slate-700">
                    SGST (₹)
                  </label>
                  <input
                    id="inv-sgst"
                    type="number"
                    step="0.01"
                    min="0"
                    value={sgst}
                    onChange={(e) => setSgst(e.target.value)}
                    className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="inv-igst" className="block text-xs font-medium text-slate-700">
                    IGST (₹)
                  </label>
                  <input
                    id="inv-igst"
                    type="number"
                    step="0.01"
                    min="0"
                    value={igst}
                    onChange={(e) => setIgst(e.target.value)}
                    className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="inv-roundoff" className="block text-xs font-medium text-slate-700">
                    Round Off (₹)
                  </label>
                  <input
                    id="inv-roundoff"
                    type="number"
                    step="0.01"
                    min="-100"
                    max="100"
                    value={roundOff}
                    onChange={(e) => setRoundOff(e.target.value)}
                    className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="inv-total" className="block text-xs font-medium text-slate-700">
                    Invoice Total (₹)
                  </label>
                  <input
                    id="inv-total"
                    type="number"
                    step="0.01"
                    min="0"
                    value={totalAmount}
                    onChange={(e) => setTotalAmount(e.target.value)}
                    className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-sm font-semibold tabular-nums"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="inv-cess" className="block text-xs font-medium text-slate-700">
                    Cess (₹)
                  </label>
                  <input
                    id="inv-cess"
                    type="number"
                    step="0.01"
                    min="0"
                    value={cess}
                    onChange={(e) => setCess(e.target.value)}
                    className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="inv-pos" className="block text-xs font-medium text-slate-700">
                    Place of Supply Code
                  </label>
                  <input
                    id="inv-pos"
                    type="text"
                    maxLength={2}
                    value={placeOfSupply}
                    onChange={(e) => setPlaceOfSupply(e.target.value)}
                    placeholder="27"
                    className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="inv-rate" className="block text-xs font-medium text-slate-700">
                    GST Rate (%)
                  </label>
                  <input
                    id="inv-rate"
                    type="number"
                    step="0.5"
                    min="0"
                    max="28"
                    value={gstRate}
                    onChange={(e) => setGstRate(e.target.value)}
                    placeholder="Multi-rate"
                    className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-sm tabular-nums"
                  />
                </div>
              </div>

              {/* MSME Udyam & Reverse Charge Quick Inputs */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="inv-udyam" className="block text-xs font-medium text-slate-700">
                    Vendor MSME Udyam No
                  </label>
                  <input
                    id="inv-udyam"
                    type="text"
                    maxLength={22}
                    spellCheck={false}
                    value={msmeUdyamNumber}
                    onChange={(e) => setMsmeUdyamNumber(e.target.value.toUpperCase())}
                    placeholder="UDYAM-MH-26-0123456"
                    className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-sm uppercase"
                  />
                  {liveUdyamCheck ? (
                    <p
                      className={`mt-1 text-[11px] font-medium ${
                        liveUdyamCheck.isValid ? "text-emerald-700" : "text-amber-700"
                      }`}
                    >
                      {liveUdyamCheck.isValid
                        ? "Valid Udyam Registration format"
                        : "Expected format: UDYAM-XX-00-0000000"}
                    </p>
                  ) : null}
                </div>
                <div>
                  <label htmlFor="inv-rcm" className="block text-xs font-medium text-slate-700">
                    Reverse Charge (RCM) Printed on Bill
                  </label>
                  <select
                    id="inv-rcm"
                    value={reverseChargeMode}
                    onChange={(e) =>
                      setReverseChargeMode(e.target.value as "auto" | "true" | "false")
                    }
                    className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="auto">Auto-detect from HSN/SAC &amp; lines</option>
                    <option value="true">Yes — Reverse Charge Applicable</option>
                    <option value="false">No — Forward Charge Bill</option>
                  </select>
                </div>
              </div>

              {/* Live Math Check Bar */}
              <div
                className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                  liveVariance > 1
                    ? "border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900/70 dark:bg-rose-950/50 dark:text-rose-200"
                    : "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                }`}
              >
                <span>
                  Computed Sum:{" "}
                  <strong className="font-mono tabular-nums">
                    {formatINR(liveComputedTotal)}
                  </strong>
                </span>
                <span>
                  Variance:{" "}
                  <strong className="font-mono tabular-nums">
                    {formatINR(liveVariance)}
                  </strong>{" "}
                  (±₹1.00 tolerance)
                </span>
              </div>

              {/* Override Mode Radio */}
              <fieldset className="space-y-2 rounded-lg border border-slate-200 p-3">
                <legend className="px-1 text-xs font-semibold text-slate-700">
                  Audit Status Action
                </legend>
                <div className="flex flex-col gap-2 sm:flex-row sm:gap-5">
                  <label className="flex items-center gap-2 text-xs text-slate-800">
                    <input
                      type="radio"
                      name="overrideMode"
                      value="recalculate"
                      checked={overrideMode === "recalculate"}
                      onChange={() => setOverrideMode("recalculate")}
                      className="accent-blue-700"
                    />
                    <span>Re-run deterministic GST rules (recommended)</span>
                  </label>

                  <label className="flex items-center gap-2 text-xs text-slate-800">
                    <input
                      type="radio"
                      name="overrideMode"
                      value="force"
                      checked={overrideMode === "force"}
                      onChange={() => setOverrideMode("force")}
                      className="accent-blue-700"
                    />
                    <span>Force manual status override</span>
                  </label>
                </div>

                {overrideMode === "force" ? (
                  <div className="pt-1">
                    <label
                      htmlFor="forced-status"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Forced Audit Status
                    </label>
                    <select
                      id="forced-status"
                      value={forcedStatus}
                      onChange={(e) => setForcedStatus(e.target.value as AuditStatus)}
                      className="mt-1 block min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm sm:w-56"
                    >
                      <option value="GREEN">GREEN (Verified)</option>
                      <option value="YELLOW">YELLOW (Review Needed)</option>
                      <option value="RED">RED (Flagged)</option>
                    </select>
                  </div>
                ) : null}
              </fieldset>

              <div>
                <label htmlFor="inv-notes" className="block text-xs font-medium text-slate-700">
                  Accountant Audit Notes{" "}
                  {overrideMode === "force" ? (
                    <span className="text-rose-600">* (required for manual override)</span>
                  ) : null}
                </label>
                <textarea
                  id="inv-notes"
                  rows={2}
                  required={overrideMode === "force"}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Document correction reason or CA sign-off remarks..."
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-60 dark:bg-indigo-600 dark:hover:bg-indigo-500"
              >
                <Save className="h-4 w-4" aria-hidden="true" />
                <span>{saving ? "Saving & Re-Auditing..." : "Save Changes & Update Run"}</span>
              </button>
            </form>
          </section>

          {/* Govt E-Invoice Signed QR Cryptographic Verification Card */}
          <section
            aria-labelledby="einvoice-qr-heading"
            className="lg-card rounded-2xl p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <QrCode className="h-4 w-4 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                <h2
                  id="einvoice-qr-heading"
                  className="text-sm font-semibold text-slate-900 dark:text-slate-100"
                >
                  Govt E-Invoice QR Anti-Tamper Check
                </h2>
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
                  invoice.eInvoiceQr?.status === "VERIFIED"
                    ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300"
                    : invoice.eInvoiceQr?.status === "TAMPERED"
                      ? "bg-rose-50 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300"
                      : invoice.eInvoiceQr?.status === "INVALID_QR"
                        ? "bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300"
                        : "bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-slate-400"
                }`}
              >
                {invoice.eInvoiceQr?.status ?? "UNCHECKED"}
              </span>
            </div>

            {invoice.eInvoiceQr && invoice.eInvoiceQr.status !== "UNCHECKED" && invoice.eInvoiceQr.irn ? (
              <div className="mt-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 text-xs dark:border-white/10 dark:bg-white/[0.03]">
                <dl className="grid gap-2 sm:grid-cols-2">
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400">NIC IRN (64-char)</dt>
                    <dd className="mt-0.5 truncate font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {invoice.eInvoiceQr.irn}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400">Signed Total</dt>
                    <dd className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {invoice.eInvoiceQr.totalValue !== null
                        ? formatINR(invoice.eInvoiceQr.totalValue)
                        : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400">QR Seller GSTIN</dt>
                    <dd className="mt-0.5 font-mono text-slate-800 dark:text-slate-200">
                      {invoice.eInvoiceQr.sellerGstin ?? "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400">QR Doc No</dt>
                    <dd className="mt-0.5 font-mono text-slate-800 dark:text-slate-200">
                      {invoice.eInvoiceQr.docNo ?? "—"}
                    </dd>
                  </div>
                </dl>
                {invoice.eInvoiceQr.status === "TAMPERED" ? (
                  <button
                    type="button"
                    onClick={applyFieldsFromVerifiedQr}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Sync Form Fields From Govt QR</span>
                  </button>
                ) : null}
              </div>
            ) : null}

            <div className="mt-3 space-y-2.5">
              <textarea
                rows={2}
                value={qrInput}
                onChange={(e) => setQrInput(e.target.value)}
                placeholder="Paste NIC E-Invoice QR JWT payload (eyJ...) or upload a cropped QR image..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 font-mono text-xs text-slate-900 focus:border-indigo-500 focus:bg-white dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-100 dark:focus:bg-[#0B101B]"
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={verifyingQr || !qrInput.trim()}
                  onClick={() => void submitQrVerification(qrInput)}
                  className="lg-btn-primary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                >
                  <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{verifyingQr ? "Verifying..." : "Verify Against Govt QR"}</span>
                </button>

                <label className="lg-btn-secondary inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium">
                  <span>Scan QR Image</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg"
                    className="visually-hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (!file) return;
                      const decoded = await scanQrFromImageFile(file);
                      if (!decoded) {
                        pushToast({
                          tone: "error",
                          title: "No QR Code Found",
                          description: "Ensure QR block is sharp and well-lit.",
                        });
                        return;
                      }
                      setQrInput(decoded);
                      await submitQrVerification(decoded);
                    }}
                  />
                </label>

                <button
                  type="button"
                  onClick={() => {
                    const demoToken = buildSampleEInvoiceQrToken({
                      sellerGstin: vendorGstin || "27AABCU9603R1Z1",
                      docNo: invoiceNumber || "DEMO-INV-01",
                      totalValue: Number(totalAmount) || 0,
                    });
                    setQrInput(demoToken);
                    void submitQrVerification(demoToken);
                  }}
                  className="lg-btn-secondary rounded-lg px-2.5 py-1.5 text-[11px] font-medium"
                >
                  Demo Match QR
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const tamperedToken = buildSampleEInvoiceQrToken({
                      sellerGstin: vendorGstin || "27AABCU9603R1Z1",
                      docNo: invoiceNumber || "DEMO-INV-01",
                      totalValue: Math.max(100, (Number(totalAmount) || 1000) - 500),
                    });
                    setQrInput(tamperedToken);
                    void submitQrVerification(tamperedToken);
                  }}
                  className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-medium text-rose-700 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300"
                >
                  Demo ₹500 Tamper QR
                </button>
              </div>
            </div>
          </section>

          {/* MSME Sec 43B(h) 45-Day Trap & GST Section 9(3) RCM Card */}
          <section
            aria-labelledby="msme-rcm-heading"
            className="lg-card rounded-2xl p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Scale className="h-4 w-4 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                <h2
                  id="msme-rcm-heading"
                  className="text-sm font-semibold text-slate-900 dark:text-slate-100"
                >
                  MSME Sec 43B(h) &amp; RCM Section 9(3) Guard
                </h2>
              </div>
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                Direct Tax &amp; Reverse Charge
              </span>
            </div>

            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {/* MSME 43B(h) Box */}
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-white/10 dark:bg-white/[0.03]">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                    <Clock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                    <span>MSME 45-Day Tracker</span>
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                      invoice.compliance?.msme.status === "OVERDUE"
                        ? "bg-rose-50 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300"
                        : invoice.compliance?.msme.status === "DUE_SOON" ||
                            invoice.compliance?.msme.status === "INVALID_UDYAM"
                          ? "bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300"
                          : invoice.compliance?.msme.status === "PAID_SETTLED" ||
                              invoice.compliance?.msme.status === "WITHIN_LIMIT"
                            ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300"
                            : "bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-slate-400"
                    }`}
                  >
                    {invoice.compliance?.msme.status ?? "NOT_MSME"}
                  </span>
                </div>

                {invoice.compliance?.msme.daysElapsed !== null &&
                invoice.compliance?.msme.daysElapsed !== undefined ? (
                  <div className="mt-2.5 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between font-mono text-[11px] text-slate-600 dark:text-slate-300">
                      <span>
                        Elapsed: <strong>{invoice.compliance.msme.daysElapsed}d</strong> /{" "}
                        {invoice.compliance.msme.creditPeriodDays}d
                      </span>
                      <span>Due: {formatIndianDate(invoice.compliance.msme.dueDate)}</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                      <div
                        style={{
                          width: `${Math.min(
                            100,
                            Math.max(
                              6,
                              Math.round(
                                (invoice.compliance.msme.daysElapsed /
                                  Math.max(1, invoice.compliance.msme.creditPeriodDays)) *
                                  100
                              )
                            )
                          )}%`,
                        }}
                        className={`h-full transition-all ${
                          invoice.compliance.msme.status === "OVERDUE"
                            ? "bg-rose-500"
                            : invoice.compliance.msme.status === "DUE_SOON"
                              ? "bg-amber-500"
                              : "bg-emerald-500"
                        }`}
                      />
                    </div>
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    Add a valid Udyam number above or choose Micro/Small category to activate the 45-day Sec 43B(h) clock.
                  </p>
                )}

                <div className="mt-3 grid grid-cols-2 gap-2">
                  <select
                    aria-label="MSME category"
                    value={msmeCategory}
                    onChange={(e) => {
                      const nextCat = e.target.value as MsmeCategory;
                      setMsmeCategory(nextCat);
                      void quickUpdateCompliance(
                        {
                          msmeUdyamNumber: msmeUdyamNumber.trim() || null,
                          msmeCategory: nextCat,
                        },
                        `MSME Category: ${nextCat}`
                      );
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="UNKNOWN">Category: Auto</option>
                    <option value="MICRO">Micro (43B(h))</option>
                    <option value="SMALL">Small (43B(h))</option>
                    <option value="MEDIUM">Medium (Exempt)</option>
                  </select>

                  <select
                    aria-label="MSME credit limit days"
                    value={msmeCreditPeriodDays}
                    onChange={(e) => {
                      const nextDays = Number(e.target.value);
                      setMsmeCreditPeriodDays(nextDays);
                      void quickUpdateCompliance(
                        { msmeCreditPeriodDays: nextDays },
                        `MSME Limit: ${nextDays} days`
                      );
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value={15}>15 days (No Agreement)</option>
                    <option value={30}>30 days (Written)</option>
                    <option value={45}>45 days (Max Statutory)</option>
                  </select>
                </div>

                <div className="mt-2.5 flex flex-wrap gap-2">
                  {msmePaymentStatus !== "PAID" ? (
                    <button
                      type="button"
                      disabled={updatingCompliance}
                      onClick={() =>
                        void quickUpdateCompliance(
                          {
                            msmePaymentStatus: "PAID",
                            msmeUdyamNumber: msmeUdyamNumber.trim() || null,
                            msmeCategory,
                          },
                          "Marked MSME Bill Paid"
                        )
                      }
                      className="lg-btn-primary inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Mark Paid &amp; Clear Trap</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={updatingCompliance}
                      onClick={() =>
                        void quickUpdateCompliance(
                          { msmePaymentStatus: "UNPAID" },
                          "Reopened MSME Unpaid Tracker"
                        )
                      }
                      className="lg-btn-secondary rounded-lg px-2.5 py-1.5 text-[11px] font-medium disabled:opacity-50"
                    >
                      Revert to Unpaid
                    </button>
                  )}
                </div>
              </div>

              {/* RCM Section 9(3) Box */}
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-white/10 dark:bg-white/[0.03]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Reverse Charge (RCM)
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                      invoice.compliance?.rcm.status === "TAX_CONFLICT"
                        ? "bg-rose-50 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300"
                        : invoice.compliance?.rcm.status === "RCM_REQUIRED"
                          ? "bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300"
                          : invoice.compliance?.rcm.status === "RCM_PAID" ||
                              invoice.compliance?.rcm.status === "FORWARD_CHARGE_EXEMPT"
                            ? "bg-indigo-50 text-indigo-800 dark:bg-indigo-500/15 dark:text-indigo-300"
                            : "bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-slate-400"
                    }`}
                  >
                    {invoice.compliance?.rcm.status ?? "NOT_APPLICABLE"}
                  </span>
                </div>

                <dl className="mt-2.5 space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-slate-500 dark:text-slate-400">Matched Supply:</dt>
                    <dd className="truncate font-medium text-slate-800 dark:text-slate-200">
                      {invoice.compliance?.rcm.matchedRuleLabel ?? "Standard Forward Charge"}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-slate-500 dark:text-slate-400">Buyer RCM Tax Due:</dt>
                    <dd className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {formatINR(invoice.compliance?.rcm.estimatedRcmTax ?? 0)}
                      {invoice.compliance?.rcm.taxRatePct
                        ? ` (${invoice.compliance.rcm.taxRatePct}%)`
                        : ""}
                    </dd>
                  </div>
                </dl>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={updatingCompliance || rcmStatusOverride === "RCM_PAID"}
                    onClick={() =>
                      void quickUpdateCompliance(
                        { rcmStatusOverride: "RCM_PAID" },
                        "Confirmed RCM Paid in GSTR-3B"
                      )
                    }
                    className="lg-btn-primary rounded-lg px-2.5 py-1.5 text-[11px] font-semibold disabled:opacity-50"
                  >
                    Mark RCM Paid
                  </button>
                  <button
                    type="button"
                    disabled={
                      updatingCompliance || rcmStatusOverride === "FORWARD_CHARGE_EXEMPT"
                    }
                    onClick={() =>
                      void quickUpdateCompliance(
                        { rcmStatusOverride: "FORWARD_CHARGE_EXEMPT" },
                        "Marked GTA/Forward Charge Exempt"
                      )
                    }
                    className="lg-btn-secondary rounded-lg px-2.5 py-1.5 text-[11px] font-medium disabled:opacity-50"
                  >
                    FCM Exempt
                  </button>
                  {rcmStatusOverride !== "AUTO" ? (
                    <button
                      type="button"
                      disabled={updatingCompliance}
                      onClick={() =>
                        void quickUpdateCompliance(
                          { rcmStatusOverride: "AUTO" },
                          "Reset RCM to Auto-Detect"
                        )
                      }
                      className="rounded-lg px-2 py-1.5 text-[11px] text-slate-500 hover:underline dark:text-slate-400"
                    >
                      Reset Auto
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
