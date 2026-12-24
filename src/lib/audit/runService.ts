import { roundCurrency } from "@/lib/format";
import type { AuditFlag, AuditStatus } from "@/lib/schemas/invoice.zod";
import { AuditRunModel, type AuditRunStatus } from "@/models/AuditRun";
import { InvoiceModel } from "@/models/Invoice";

export interface InvoiceStatsProjection {
  auditStatus: AuditStatus;
  extractedData: {
    taxableAmount: number;
    cgst: number;
    sgst: number;
    igst: number;
    cess: number;
  };
  flags: AuditFlag[];
}

export interface ComputedAuditRunStats {
  totalInvoices: number;
  verifiedCount: number;
  warningCount: number;
  flaggedCount: number;
  totalTaxableAmount: number;
  totalGstAmount: number;
  totalDiscrepancyAmount: number;
  status: AuditRunStatus;
}

/**
 * Pure aggregation helper for AuditRun summary KPIs.
 */
export function computeAuditRunStatsFromInvoices(
  invoices: ReadonlyArray<InvoiceStatsProjection>
): ComputedAuditRunStats {
  let verifiedCount = 0;
  let warningCount = 0;
  let flaggedCount = 0;
  let totalTaxableAmount = 0;
  let totalGstAmount = 0;
  let totalDiscrepancyAmount = 0;

  for (const inv of invoices) {
    if (inv.auditStatus === "GREEN") verifiedCount += 1;
    else if (inv.auditStatus === "YELLOW") warningCount += 1;
    else if (inv.auditStatus === "RED") flaggedCount += 1;

    totalTaxableAmount += inv.extractedData.taxableAmount ?? 0;
    totalGstAmount +=
      (inv.extractedData.cgst ?? 0) +
      (inv.extractedData.sgst ?? 0) +
      (inv.extractedData.igst ?? 0) +
      (inv.extractedData.cess ?? 0);

    const invoiceMaxDiscrepancy = inv.flags.reduce((maxVal, flag) => {
      const value = flag.discrepancyAmount ?? 0;
      return value > maxVal ? value : maxVal;
    }, 0);
    totalDiscrepancyAmount += invoiceMaxDiscrepancy;
  }

  return {
    totalInvoices: invoices.length,
    verifiedCount,
    warningCount,
    flaggedCount,
    totalTaxableAmount: roundCurrency(totalTaxableAmount),
    totalGstAmount: roundCurrency(totalGstAmount),
    totalDiscrepancyAmount: roundCurrency(totalDiscrepancyAmount),
    status: invoices.length === 0 ? "draft" : "completed",
  };
}

/**
 * Recomputes and persists exact summary counters on an AuditRun from its invoices.
 */
export async function recalculateAuditRunStats(auditRunId: string) {
  const invoices = await InvoiceModel.find({ auditRunId })
    .select(
      "auditStatus extractedData.taxableAmount extractedData.cgst extractedData.sgst extractedData.igst extractedData.cess flags"
    )
    .lean();

  const stats = computeAuditRunStatsFromInvoices(invoices);

  return AuditRunModel.findByIdAndUpdate(
    auditRunId,
    { $set: stats },
    { new: true }
  ).lean();
}

/**
 * Escapes user-provided search strings before building a safe case-insensitive RegExp.
 */
export function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
