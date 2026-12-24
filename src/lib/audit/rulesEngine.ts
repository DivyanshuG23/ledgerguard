import {
  compareInvoiceWithEInvoiceQr,
  type EInvoiceQrStatus,
} from "@/lib/audit/eInvoiceQr";
import { validateGstin } from "@/lib/audit/gstin";
import {
  evaluateMsme43bh,
  evaluateRcmCompliance,
  type MsmeCategory,
  type MsmeComplianceStatus,
  type MsmePaymentStatus,
  type RcmComplianceStatus,
  type RcmLineItemInput,
  type RcmStatusOverride,
} from "@/lib/audit/msmeRcm";
import { parseIndianDate, roundCurrency } from "@/lib/format";
import type { AuditFlag, AuditStatus } from "@/lib/schemas/invoice.zod";
import type { Gstr2bStatus, ReconciliationStatus } from "@/models/Invoice";

export const TAX_MATH_TOLERANCE_INR = 1.0;
export const CGST_SGST_EQUALITY_TOLERANCE_INR = 0.5;
export const GST_RATE_DEVIATION_TOLERANCE_INR = 2.0;
export const LOW_CONFIDENCE_THRESHOLD = 75;
export const MAX_ITC_AGE_DAYS = 548; // ~18 months

export interface AuditEngineInvoiceData {
  vendorName: string | null;
  vendorGstin: string | null;
  invoiceNumber: string | null;
  invoiceDate: Date | string | null;
  placeOfSupplyStateCode?: string | null;
  taxableAmount: number;
  cgst: number;
  sgst: number;
  igst: number;
  cess?: number;
  roundOff?: number;
  totalAmount: number;
  gstRate?: number | null;
  msmeUdyamNumber?: string | null;
  msmeCategory?: MsmeCategory | null;
  reverseChargeApplicable?: boolean | null;
  lineItems?: ReadonlyArray<RcmLineItemInput>;
}

export interface AuditEngineAiMeta {
  confidenceScore: number;
  fallbackTriggered?: boolean;
  extractionWarnings?: string[];
}

export interface AuditEngineContext {
  businessGstin?: string | null;
  duplicateFileMatch?: {
    invoiceId: string;
    fileName?: string;
  } | null;
  duplicateInvoiceMatch?: {
    invoiceId: string;
    invoiceNumber?: string | null;
  } | null;
  reconciliation?: {
    status: ReconciliationStatus;
    sheetAmount: number | null;
    sheetReference?: string | null;
  } | null;
  gstr2b?: {
    status: Gstr2bStatus;
    totalTaxIn2b: number | null;
    supplierGstinIn2b?: string | null;
  } | null;
  eInvoiceQr?: {
    status: EInvoiceQrStatus;
    sellerGstin: string | null;
    buyerGstin: string | null;
    docNo: string | null;
    totalValue: number | null;
  } | null;
  msmePaymentStatus?: MsmePaymentStatus | null;
  msmeCreditPeriodDays?: number | null;
  msmePaidAt?: Date | null;
  rcmStatusOverride?: RcmStatusOverride | null;
  /** Skips extraction-dependent rules when a file hash duplicate short-circuited before AI extraction. */
  skipExtractionChecks?: boolean;
  /** Injectable reference timestamp for deterministic date anomaly checks in tests. */
  referenceDate?: Date;
}

export interface AuditEngineInput {
  fileHash: string;
  extractedData: AuditEngineInvoiceData;
  aiMeta: AuditEngineAiMeta;
  context?: AuditEngineContext;
}

export interface AuditEngineComplianceSummary {
  msme: {
    status: MsmeComplianceStatus;
    udyamNumber: string | null;
    category: MsmeCategory;
    creditPeriodDays: number;
    paymentStatus: MsmePaymentStatus;
    paidAt: Date | null;
    dueDate: Date | null;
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
}

export interface AuditEngineResult {
  auditStatus: AuditStatus;
  flags: AuditFlag[];
  /**
   * Maximum monetary discrepancy across triggered flags on this invoice
   * (prevents double-counting overlapping math/payment flags on the same bill).
   */
  discrepancyAmount: number;
  compliance: AuditEngineComplianceSummary;
}

const NEUTRAL_COMPLIANCE: AuditEngineComplianceSummary = {
  msme: {
    status: "NOT_MSME",
    udyamNumber: null,
    category: "UNKNOWN",
    creditPeriodDays: 45,
    paymentStatus: "UNPAID",
    paidAt: null,
    dueDate: null,
    daysElapsed: null,
    daysRemaining: null,
  },
  rcm: {
    status: "NOT_APPLICABLE",
    category: null,
    matchedRuleLabel: null,
    taxRatePct: null,
    estimatedRcmTax: 0,
    rcmStatusOverride: "AUTO",
  },
};

/**
 * Pure deterministic GST & invoice compliance rules engine.
 * Side-effect free and decoupled from database/AI layers for exact testability.
 */
export function evaluateInvoiceAudit(input: AuditEngineInput): AuditEngineResult {
  const flags: AuditFlag[] = [];
  const ctx = input.context ?? {};
  const data = input.extractedData;

  // 1. Exact binary file duplicate (SHA-256)
  if (ctx.duplicateFileMatch) {
    const refFile = ctx.duplicateFileMatch.fileName
      ? ` (${ctx.duplicateFileMatch.fileName})`
      : "";
    flags.push({
      code: "DUPLICATE_FILE",
      severity: "ERROR",
      field: "fileHash",
      message: `Exact duplicate file detected matching previously audited invoice ${ctx.duplicateFileMatch.invoiceId}${refFile}.`,
    });
  }

  // If duplicate file short-circuited before AI extraction, avoid noisy missing-field flags.
  if (ctx.skipExtractionChecks) {
    return finalizeAuditResult(flags, NEUTRAL_COMPLIANCE);
  }

  // 2. Logical invoice duplicate (Vendor GSTIN + Normalized Invoice Number)
  if (ctx.duplicateInvoiceMatch) {
    flags.push({
      code: "DUPLICATE_INVOICE",
      severity: "ERROR",
      field: "invoiceNumber",
      message: `Duplicate invoice detected for vendor GSTIN ${data.vendorGstin ?? "UNKNOWN"} and invoice #${data.invoiceNumber ?? "UNKNOWN"} (matches record ${ctx.duplicateInvoiceMatch.invoiceId}).`,
    });
  }

  // 3. GSTIN structural + state code + Mod-36 checksum validation
  const vendorGstinCheck = data.vendorGstin ? validateGstin(data.vendorGstin) : null;
  if (vendorGstinCheck && !vendorGstinCheck.isValid) {
    let reasonDetail = "Invalid GSTIN format (expected 15-character Indian GSTIN).";
    if (vendorGstinCheck.reason === "INVALID_STATE_CODE") {
      reasonDetail = `Invalid GST state code '${vendorGstinCheck.stateCode}' in GSTIN.`;
    } else if (vendorGstinCheck.reason === "INVALID_CHECKSUM") {
      reasonDetail = `GSTIN checksum mismatch (expected check digit '${vendorGstinCheck.expectedCheckDigit}', found '${vendorGstinCheck.normalized?.charAt(14)}').`;
    }

    flags.push({
      code: "INVALID_GSTIN",
      severity: "ERROR",
      field: "vendorGstin",
      actualValue: data.vendorGstin ?? undefined,
      expectedValue: vendorGstinCheck.expectedCheckDigit
        ? `${vendorGstinCheck.normalized?.slice(0, 14)}${vendorGstinCheck.expectedCheckDigit}`
        : undefined,
      message: reasonDetail,
    });
  }

  // 4. Tax arithmetic verification (with ±₹1 rounding tolerance)
  const cess = data.cess ?? 0;
  const roundOff = data.roundOff ?? 0;
  const expectedTotal = roundCurrency(
    data.taxableAmount + data.cgst + data.sgst + data.igst + cess + roundOff
  );
  const actualTotal = roundCurrency(data.totalAmount);
  const mathDiff = roundCurrency(Math.abs(expectedTotal - actualTotal));

  if (mathDiff > TAX_MATH_TOLERANCE_INR) {
    flags.push({
      code: "TAX_MATH_MISMATCH",
      severity: "ERROR",
      field: "totalAmount",
      expectedValue: expectedTotal,
      actualValue: actualTotal,
      discrepancyAmount: mathDiff,
      message: `Invoice total mismatch: taxable + taxes + round-off equals ₹${expectedTotal.toFixed(2)}, but bill total is ₹${actualTotal.toFixed(2)} (diff ₹${mathDiff.toFixed(2)}).`,
    });
  }

  // 5. Tax type mutual exclusivity & CGST=SGST parity
  const hasIntraTax = data.cgst > 0 || data.sgst > 0;
  const hasInterTax = data.igst > 0;

  if (hasIntraTax && hasInterTax) {
    const conflictAmount = roundCurrency(Math.min(data.cgst + data.sgst, data.igst));
    flags.push({
      code: "TAX_TYPE_CONFLICT",
      severity: "ERROR",
      field: "igst",
      discrepancyAmount: conflictAmount,
      message:
        "Both CGST/SGST and IGST are non-zero on the same invoice; standard GST invoices must use either intra-state or inter-state tax.",
    });
  } else if (hasIntraTax) {
    const cgstSgstDiff = roundCurrency(Math.abs(data.cgst - data.sgst));
    if (cgstSgstDiff > CGST_SGST_EQUALITY_TOLERANCE_INR) {
      flags.push({
        code: "TAX_TYPE_CONFLICT",
        severity: "ERROR",
        field: "cgst",
        expectedValue: data.cgst,
        actualValue: data.sgst,
        discrepancyAmount: cgstSgstDiff,
        message: `CGST (₹${data.cgst.toFixed(2)}) and SGST (₹${data.sgst.toFixed(2)}) must be equal on intra-state invoices.`,
      });
    }
  }

  // 6. Intra-state vs Inter-state GST sanity check (when buyer GSTIN is configured)
  const buyerGstinCheck = ctx.businessGstin ? validateGstin(ctx.businessGstin) : null;
  if (vendorGstinCheck?.isValid && vendorGstinCheck.stateCode) {
    const supplyStateCode =
      data.placeOfSupplyStateCode ??
      (buyerGstinCheck?.isValid ? buyerGstinCheck.stateCode : null);

    if (supplyStateCode) {
      const isIntraState = vendorGstinCheck.stateCode === supplyStateCode;
      if (isIntraState && hasInterTax && !hasIntraTax) {
        flags.push({
          code: "STATE_TAX_CONFLICT",
          severity: "WARNING",
          field: "igst",
          message: `Vendor state (${vendorGstinCheck.stateCode}) matches supply state (${supplyStateCode}), yet IGST was charged instead of CGST+SGST. Verify Place of Supply.`,
        });
      } else if (!isIntraState && hasIntraTax && !hasInterTax) {
        flags.push({
          code: "STATE_TAX_CONFLICT",
          severity: "WARNING",
          field: "cgst",
          message: `Vendor state (${vendorGstinCheck.stateCode}) differs from supply state (${supplyStateCode}), yet CGST/SGST was charged instead of IGST. Verify Place of Supply.`,
        });
      }
    }
  }

  // Evaluate GST Section 9(3) RCM early so valid 0% forward-tax RCM bills do not trigger GST_RATE_DEVIATION
  const rcmCheck = evaluateRcmCompliance({
    reverseChargePrinted: data.reverseChargeApplicable,
    vendorName: data.vendorName,
    lineItems: data.lineItems,
    taxableAmount: data.taxableAmount,
    cgst: data.cgst,
    sgst: data.sgst,
    igst: data.igst,
    gstRate: data.gstRate,
    rcmStatusOverride: ctx.rcmStatusOverride,
  });

  // 7. Single-rate GST tax percentage sanity check (skip on valid 0% forward-tax RCM bills)
  const actualTax = roundCurrency(data.cgst + data.sgst + data.igst);
  const isZeroTaxRcmBill =
    actualTax <= TAX_MATH_TOLERANCE_INR &&
    (rcmCheck.status === "RCM_REQUIRED" ||
      rcmCheck.status === "RCM_PAID" ||
      data.reverseChargeApplicable === true);

  if (
    !isZeroTaxRcmBill &&
    data.gstRate !== null &&
    data.gstRate !== undefined &&
    data.taxableAmount > 0
  ) {
    const expectedTax = roundCurrency((data.taxableAmount * data.gstRate) / 100);
    const rateDiff = roundCurrency(Math.abs(actualTax - expectedTax));
    if (rateDiff > GST_RATE_DEVIATION_TOLERANCE_INR) {
      flags.push({
        code: "GST_RATE_DEVIATION",
        severity: "WARNING",
        field: "gstRate",
        expectedValue: expectedTax,
        actualValue: actualTax,
        message: `At ${data.gstRate}% GST on ₹${data.taxableAmount.toFixed(2)}, expected tax is ₹${expectedTax.toFixed(2)} vs ₹${actualTax.toFixed(2)} extracted (check for multi-rate items or OCR error).`,
      });
    }
  }

  // 8. Missing critical compliance fields
  const parsedDate = parseIndianDate(data.invoiceDate);
  const missingFields: string[] = [];
  if (!data.vendorName?.trim()) missingFields.push("vendorName");
  if (!data.vendorGstin?.trim()) missingFields.push("vendorGstin");
  if (!data.invoiceNumber?.trim()) missingFields.push("invoiceNumber");
  if (!parsedDate) missingFields.push("invoiceDate");

  if (missingFields.length > 0) {
    flags.push({
      code: "MISSING_CRITICAL_FIELD",
      severity: "WARNING",
      field: missingFields[0],
      message: `Missing or unparsed critical field(s): ${missingFields.join(", ")}.`,
    });
  }

  // 9. Invoice date anomaly check (future date or >18 months old ITC risk)
  if (parsedDate) {
    const refNow = ctx.referenceDate ?? new Date();
    const oneDayFutureMs = refNow.getTime() + 24 * 60 * 60 * 1000;
    const maxAgeMs = MAX_ITC_AGE_DAYS * 24 * 60 * 60 * 1000;

    if (parsedDate.getTime() > oneDayFutureMs) {
      flags.push({
        code: "DATE_ANOMALY",
        severity: "WARNING",
        field: "invoiceDate",
        message: "Invoice date is in the future; verify billing date before claiming ITC.",
      });
    } else if (refNow.getTime() - parsedDate.getTime() > maxAgeMs) {
      flags.push({
        code: "DATE_ANOMALY",
        severity: "WARNING",
        field: "invoiceDate",
        message:
          "Invoice is older than 18 months; Input Tax Credit (ITC) may be time-barred under GST Section 16(4).",
      });
    }
  }

  // 10. Low AI confidence or schema fallback
  if (input.aiMeta.fallbackTriggered) {
    flags.push({
      code: "LOW_AI_CONFIDENCE",
      severity: "WARNING",
      message:
        "AI output failed strict schema validation after retry; manual review required.",
    });
  } else if (input.aiMeta.confidenceScore < LOW_CONFIDENCE_THRESHOLD) {
    flags.push({
      code: "LOW_AI_CONFIDENCE",
      severity: "WARNING",
      actualValue: input.aiMeta.confidenceScore,
      message: `Low extraction confidence (${input.aiMeta.confidenceScore}/100); verify amounts and GSTIN against original document.`,
    });
  }

  // 11. Bank / Tally payment reconciliation mismatch
  if (
    ctx.reconciliation?.status === "AMOUNT_MISMATCH" &&
    ctx.reconciliation.sheetAmount !== null
  ) {
    const bankDiff = roundCurrency(
      Math.abs(actualTotal - ctx.reconciliation.sheetAmount)
    );
    if (bankDiff > TAX_MATH_TOLERANCE_INR) {
      flags.push({
        code: "PAYMENT_MISMATCH",
        severity: "ERROR",
        field: "totalAmount",
        expectedValue: ctx.reconciliation.sheetAmount,
        actualValue: actualTotal,
        discrepancyAmount: bankDiff,
        message: `Bank/Tally sheet amount ₹${ctx.reconciliation.sheetAmount.toFixed(2)} does not match invoice total ₹${actualTotal.toFixed(2)} (diff ₹${bankDiff.toFixed(2)}).`,
      });
    }
  }

  // 12. GSTR-2B ITC portal reconciliation checks
  if (ctx.gstr2b?.status === "MISSING_IN_2B") {
    const invoiceTax = roundCurrency(data.cgst + data.sgst + data.igst + cess);
    flags.push({
      code: "ITC_MISSING_IN_GSTR2B",
      severity: "ERROR",
      field: "invoiceNumber",
      discrepancyAmount: invoiceTax,
      message: `Invoice not found in uploaded GSTR-2B return; ₹${invoiceTax.toFixed(2)} ITC cannot be claimed until supplier files GSTR-1.`,
    });
  } else if (
    ctx.gstr2b?.status === "TAX_MISMATCH_2B" &&
    ctx.gstr2b.totalTaxIn2b !== null
  ) {
    const invoiceTax = roundCurrency(data.cgst + data.sgst + data.igst + cess);
    const taxDiff = roundCurrency(Math.abs(invoiceTax - ctx.gstr2b.totalTaxIn2b));
    if (taxDiff > TAX_MATH_TOLERANCE_INR) {
      flags.push({
        code: "ITC_MISMATCH_GSTR2B",
        severity: "ERROR",
        field: "totalAmount",
        expectedValue: ctx.gstr2b.totalTaxIn2b,
        actualValue: invoiceTax,
        discrepancyAmount: taxDiff,
        message: `GSTR-2B tax (₹${ctx.gstr2b.totalTaxIn2b.toFixed(2)}) differs from invoice tax (₹${invoiceTax.toFixed(2)}) by ₹${taxDiff.toFixed(2)}.`,
      });
    }
  }

  // 13. Govt E-Invoice Signed QR Code cryptographic tamper verification
  if (ctx.eInvoiceQr && ctx.eInvoiceQr.status !== "UNCHECKED") {
    if (ctx.eInvoiceQr.status === "INVALID_QR") {
      flags.push({
        code: "INVALID_EINVOICE_QR",
        severity: "WARNING",
        message:
          "Detected QR payload could not be parsed as an official NIC E-Invoice JWT.",
      });
    } else {
      const qrCheck = compareInvoiceWithEInvoiceQr({
        extractedData: {
          vendorGstin: data.vendorGstin,
          invoiceNumber: data.invoiceNumber,
          totalAmount: actualTotal,
        },
        qrClaims: {
          sellerGstin: ctx.eInvoiceQr.sellerGstin,
          buyerGstin: ctx.eInvoiceQr.buyerGstin,
          docNo: ctx.eInvoiceQr.docNo,
          totalValue: ctx.eInvoiceQr.totalValue,
        },
        businessGstin: ctx.businessGstin,
      });
      flags.push(...qrCheck.flags);
    }
  }

  // 14. Income Tax Act Sec 43B(h) MSME 45-Day Payment Trap
  const msmeCheck = evaluateMsme43bh({
    udyamNumber: data.msmeUdyamNumber,
    msmeCategory: data.msmeCategory,
    invoiceDate: parsedDate,
    taxableAmount: data.taxableAmount,
    paymentStatus: ctx.msmePaymentStatus,
    creditPeriodDays: ctx.msmeCreditPeriodDays,
    referenceDate: ctx.referenceDate,
  });
  flags.push(...msmeCheck.flags);

  // 15. Append GST Section 9(3) Reverse Charge Mechanism (RCM) flags
  flags.push(...rcmCheck.flags);

  return finalizeAuditResult(flags, {
    msme: {
      status: msmeCheck.status,
      udyamNumber: msmeCheck.udyamNumber,
      category: msmeCheck.category,
      creditPeriodDays: msmeCheck.creditPeriodDays,
      paymentStatus: msmeCheck.paymentStatus,
      paidAt: msmeCheck.paymentStatus === "PAID" ? ctx.msmePaidAt ?? null : null,
      dueDate: msmeCheck.dueDate,
      daysElapsed: msmeCheck.daysElapsed,
      daysRemaining: msmeCheck.daysRemaining,
    },
    rcm: {
      status: rcmCheck.status,
      category: rcmCheck.category,
      matchedRuleLabel: rcmCheck.matchedRuleLabel,
      taxRatePct: rcmCheck.taxRatePct,
      estimatedRcmTax: rcmCheck.estimatedRcmTax,
      rcmStatusOverride: rcmCheck.rcmStatusOverride,
    },
  });
}

function finalizeAuditResult(
  flags: AuditFlag[],
  compliance: AuditEngineComplianceSummary
): AuditEngineResult {
  const hasError = flags.some((flag) => flag.severity === "ERROR");
  const hasWarning = flags.some((flag) => flag.severity === "WARNING");

  const auditStatus: AuditStatus = hasError
    ? "RED"
    : hasWarning
      ? "YELLOW"
      : "GREEN";

  const discrepancyAmount = roundCurrency(
    flags.reduce((maxDiff, flag) => {
      const value = flag.discrepancyAmount ?? 0;
      return value > maxDiff ? value : maxDiff;
    }, 0)
  );

  return {
    auditStatus,
    flags,
    discrepancyAmount,
    compliance,
  };
}
