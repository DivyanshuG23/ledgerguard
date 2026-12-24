import { validateGstin } from "@/lib/audit/gstin";
import { roundCurrency } from "@/lib/format";
import type { AuditFlag, AuditStatus } from "@/lib/schemas/invoice.zod";

export interface AnalyticsInvoiceInput {
  id: string;
  auditStatus: AuditStatus;
  flags: AuditFlag[];
  createdAt: Date;
  extractedData: {
    vendorName: string | null;
    vendorGstin: string | null;
    invoiceDate: Date | null;
    taxableAmount: number;
    cgst: number;
    sgst: number;
    igst: number;
    cess: number;
    totalAmount: number;
  };
}

export type VendorRiskLevel = "HIGH" | "MEDIUM" | "LOW";

export interface VendorComplianceSummary {
  vendorKey: string;
  vendorName: string;
  vendorGstin: string | null;
  gstinValid: boolean | null;
  stateName: string | null;
  invoiceCount: number;
  verifiedCount: number;
  warningCount: number;
  flaggedCount: number;
  totalSpend: number;
  totalGst: number;
  discrepancyExposure: number;
  riskLevel: VendorRiskLevel;
  topFlagCode: string | null;
  lastBilledAt: string;
}

export interface MonthlyGstPoint {
  month: string;
  invoiceCount: number;
  taxableAmount: number;
  gstAmount: number;
  discrepancyAmount: number;
}

export interface RuleFrequencyItem {
  code: string;
  severity: "ERROR" | "WARNING";
  count: number;
  discrepancyAmount: number;
}

export interface GstAnalyticsSummary {
  totalInvoices: number;
  eligibleItcGst: number;
  reviewItcGst: number;
  blockedRiskItcGst: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  cessTotal: number;
  monthlyTrend: MonthlyGstPoint[];
  topRules: RuleFrequencyItem[];
}

function getInvoiceMaxDiscrepancy(flags: ReadonlyArray<AuditFlag>): number {
  return roundCurrency(
    flags.reduce((maxVal, flag) => {
      const value = flag.discrepancyAmount ?? 0;
      return value > maxVal ? value : maxVal;
    }, 0)
  );
}

/**
 * Aggregates all audited invoices into a Vendor Compliance & Risk Directory.
 */
export function computeVendorDirectory(
  invoices: ReadonlyArray<AnalyticsInvoiceInput>
): VendorComplianceSummary[] {
  const map = new Map<
    string,
    {
      vendorKey: string;
      vendorName: string;
      vendorGstin: string | null;
      gstinValid: boolean | null;
      stateName: string | null;
      invoiceCount: number;
      verifiedCount: number;
      warningCount: number;
      flaggedCount: number;
      totalSpend: number;
      totalGst: number;
      discrepancyExposure: number;
      flagCounts: Map<string, number>;
      lastBilledAt: Date;
    }
  >();

  for (const inv of invoices) {
    const gstin = inv.extractedData.vendorGstin?.trim().toUpperCase() || null;
    const rawName = inv.extractedData.vendorName?.trim() || "Unknown Vendor";
    const vendorKey = gstin ?? `NAME:${rawName.toLowerCase()}`;

    let entry = map.get(vendorKey);
    if (!entry) {
      const gstinCheck = gstin ? validateGstin(gstin) : null;
      entry = {
        vendorKey,
        vendorName: rawName,
        vendorGstin: gstin,
        gstinValid: gstinCheck ? gstinCheck.isValid : null,
        stateName: gstinCheck?.stateName ?? null,
        invoiceCount: 0,
        verifiedCount: 0,
        warningCount: 0,
        flaggedCount: 0,
        totalSpend: 0,
        totalGst: 0,
        discrepancyExposure: 0,
        flagCounts: new Map<string, number>(),
        lastBilledAt: inv.extractedData.invoiceDate ?? inv.createdAt,
      };
      map.set(vendorKey, entry);
    } else if (entry.vendorName === "Unknown Vendor" && rawName !== "Unknown Vendor") {
      entry.vendorName = rawName;
    }

    entry.invoiceCount += 1;
    if (inv.auditStatus === "GREEN") entry.verifiedCount += 1;
    else if (inv.auditStatus === "YELLOW") entry.warningCount += 1;
    else entry.flaggedCount += 1;

    entry.totalSpend += inv.extractedData.totalAmount;
    entry.totalGst +=
      inv.extractedData.cgst +
      inv.extractedData.sgst +
      inv.extractedData.igst +
      inv.extractedData.cess;
    entry.discrepancyExposure += getInvoiceMaxDiscrepancy(inv.flags);

    for (const flag of inv.flags) {
      entry.flagCounts.set(flag.code, (entry.flagCounts.get(flag.code) ?? 0) + 1);
    }

    const candidateDate = inv.extractedData.invoiceDate ?? inv.createdAt;
    if (candidateDate.getTime() > entry.lastBilledAt.getTime()) {
      entry.lastBilledAt = candidateDate;
    }
  }

  const summaries: VendorComplianceSummary[] = [];
  for (const entry of map.values()) {
    let topFlagCode: string | null = null;
    let topFlagCount = 0;
    for (const [code, count] of entry.flagCounts.entries()) {
      if (count > topFlagCount) {
        topFlagCount = count;
        topFlagCode = code;
      }
    }

    const riskLevel: VendorRiskLevel =
      entry.flaggedCount > 0 || entry.gstinValid === false
        ? "HIGH"
        : entry.warningCount > 0 || entry.gstinValid === null
          ? "MEDIUM"
          : "LOW";

    summaries.push({
      vendorKey: entry.vendorKey,
      vendorName: entry.vendorName,
      vendorGstin: entry.vendorGstin,
      gstinValid: entry.gstinValid,
      stateName: entry.stateName,
      invoiceCount: entry.invoiceCount,
      verifiedCount: entry.verifiedCount,
      warningCount: entry.warningCount,
      flaggedCount: entry.flaggedCount,
      totalSpend: roundCurrency(entry.totalSpend),
      totalGst: roundCurrency(entry.totalGst),
      discrepancyExposure: roundCurrency(entry.discrepancyExposure),
      riskLevel,
      topFlagCode,
      lastBilledAt: entry.lastBilledAt.toISOString(),
    });
  }

  const riskOrder: Record<VendorRiskLevel, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };
  return summaries.sort((a, b) => {
    const riskDiff = riskOrder[a.riskLevel] - riskOrder[b.riskLevel];
    if (riskDiff !== 0) return riskDiff;
    return b.totalSpend - a.totalSpend;
  });
}

/**
 * Computes ITC eligibility, CGST/SGST/IGST mix, monthly trends, and rule frequencies.
 */
export function computeGstAnalytics(
  invoices: ReadonlyArray<AnalyticsInvoiceInput>
): GstAnalyticsSummary {
  let eligibleItcGst = 0;
  let reviewItcGst = 0;
  let blockedRiskItcGst = 0;
  let cgstTotal = 0;
  let sgstTotal = 0;
  let igstTotal = 0;
  let cessTotal = 0;

  const monthMap = new Map<
    string,
    {
      invoiceCount: number;
      taxableAmount: number;
      gstAmount: number;
      discrepancyAmount: number;
    }
  >();

  const ruleMap = new Map<
    string,
    { code: string; severity: "ERROR" | "WARNING"; count: number; discrepancyAmount: number }
  >();

  for (const inv of invoices) {
    const invGst =
      inv.extractedData.cgst +
      inv.extractedData.sgst +
      inv.extractedData.igst +
      inv.extractedData.cess;
    const invDisc = getInvoiceMaxDiscrepancy(inv.flags);

    if (inv.auditStatus === "GREEN") eligibleItcGst += invGst;
    else if (inv.auditStatus === "YELLOW") reviewItcGst += invGst;
    else blockedRiskItcGst += invGst;

    cgstTotal += inv.extractedData.cgst;
    sgstTotal += inv.extractedData.sgst;
    igstTotal += inv.extractedData.igst;
    cessTotal += inv.extractedData.cess;

    const effectiveDate = inv.extractedData.invoiceDate ?? inv.createdAt;
    const monthKey = `${effectiveDate.getUTCFullYear()}-${String(
      effectiveDate.getUTCMonth() + 1
    ).padStart(2, "0")}`;

    const m = monthMap.get(monthKey) ?? {
      invoiceCount: 0,
      taxableAmount: 0,
      gstAmount: 0,
      discrepancyAmount: 0,
    };
    m.invoiceCount += 1;
    m.taxableAmount += inv.extractedData.taxableAmount;
    m.gstAmount += invGst;
    m.discrepancyAmount += invDisc;
    monthMap.set(monthKey, m);

    for (const flag of inv.flags) {
      const existing = ruleMap.get(flag.code) ?? {
        code: flag.code,
        severity: flag.severity,
        count: 0,
        discrepancyAmount: 0,
      };
      existing.count += 1;
      existing.discrepancyAmount += flag.discrepancyAmount ?? 0;
      ruleMap.set(flag.code, existing);
    }
  }

  const monthlyTrend: MonthlyGstPoint[] = Array.from(monthMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-6)
    .map(([month, data]) => ({
      month,
      invoiceCount: data.invoiceCount,
      taxableAmount: roundCurrency(data.taxableAmount),
      gstAmount: roundCurrency(data.gstAmount),
      discrepancyAmount: roundCurrency(data.discrepancyAmount),
    }));

  const topRules: RuleFrequencyItem[] = Array.from(ruleMap.values())
    .map((r) => ({
      ...r,
      discrepancyAmount: roundCurrency(r.discrepancyAmount),
    }))
    .sort((a, b) => b.count - a.count || b.discrepancyAmount - a.discrepancyAmount);

  return {
    totalInvoices: invoices.length,
    eligibleItcGst: roundCurrency(eligibleItcGst),
    reviewItcGst: roundCurrency(reviewItcGst),
    blockedRiskItcGst: roundCurrency(blockedRiskItcGst),
    cgstTotal: roundCurrency(cgstTotal),
    sgstTotal: roundCurrency(sgstTotal),
    igstTotal: roundCurrency(igstTotal),
    cessTotal: roundCurrency(cessTotal),
    monthlyTrend,
    topRules,
  };
}
