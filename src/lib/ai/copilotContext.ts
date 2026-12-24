import { isValidObjectId } from "mongoose";
import { formatIndianDate, formatINR, roundCurrency } from "@/lib/format";
import { AuditLogModel } from "@/models/AuditLog";
import { AuditRunModel } from "@/models/AuditRun";
import { ClientModel } from "@/models/Client";
import { InvoiceModel } from "@/models/Invoice";
import { UserModel } from "@/models/User";

export interface RouteEntityIds {
  auditRunId: string | null;
  invoiceId: string | null;
}

export interface CopilotWorkspaceSnapshot {
  pathname: string;
  userProfile: {
    name: string;
    businessName: string;
    businessGstin: string | null;
    role: string;
  };
  summary: {
    clientCount: number;
    totalRuns: number;
    totalInvoices: number;
    verifiedCount: number;
    warningCount: number;
    flaggedCount: number;
    totalTaxableInr: string;
    totalGstInr: string;
    totalDiscrepancyInr: string;
  };
  clients: Array<{
    id: string;
    name: string;
    gstin: string | null;
    portalEnabled: boolean;
  }>;
  recentRuns: Array<{
    id: string;
    title: string;
    period: string | null;
    totalInvoices: number;
    verifiedCount: number;
    warningCount: number;
    flaggedCount: number;
    discrepancyInr: string;
    gstr2bMatched: number;
    gstr2bMissing: number;
  }>;
  attentionInvoices: Array<{
    id: string;
    auditRunId: string;
    fileName: string;
    vendorName: string | null;
    vendorGstin: string | null;
    invoiceNumber: string | null;
    totalInr: string;
    auditStatus: string;
    flagCodes: string[];
    gstr2bStatus: string;
  }>;
  recentActivity: Array<{
    action: string;
    summary: string;
    when: string;
  }>;
  activeRun: {
    id: string;
    title: string;
    totalInvoices: number;
    verifiedCount: number;
    warningCount: number;
    flaggedCount: number;
    discrepancyInr: string;
    gstr2bSheet: string | null;
    bankSheet: string | null;
  } | null;
  activeInvoice: {
    id: string;
    auditRunId: string;
    fileName: string;
    vendorName: string | null;
    vendorGstin: string | null;
    invoiceNumber: string | null;
    invoiceDate: string;
    taxableInr: string;
    cgstInr: string;
    sgstInr: string;
    igstInr: string;
    totalInr: string;
    auditStatus: string;
    gstr2bStatus: string;
    reconciliationStatus: string;
    msmeStatus?: string;
    rcmStatus?: string;
    isOverridden: boolean;
    flags: Array<{
      code: string;
      severity: string;
      message: string;
      expected?: string | number;
      actual?: string | number;
      discrepancyInr?: string;
    }>;
  } | null;
}

function sanitizeUntrustedText(value: string | null | undefined, maxLen = 200): string {
  if (!value) return "";
  return value
    .replace(/<\/?untrusted_workspace_data>/gi, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

/**
 * Extracts active AuditRun or Invoice ObjectId from the current browser pathname when present.
 */
export function parseRouteEntityIds(pathname: string): RouteEntityIds {
  const clean = pathname.split("?")[0] ?? "/";
  const runMatch = /^\/audit\/([a-fA-F0-9]{24})(?:\/|$)/.exec(clean);
  const invMatch = /^\/invoices\/([a-fA-F0-9]{24})(?:\/|$)/.exec(clean);
  return {
    auditRunId: runMatch?.[1] ?? null,
    invoiceId: invMatch?.[1] ?? null,
  };
}

/**
 * Builds a strict userId-scoped, token-budgeted operational snapshot for LedgerGuard Copilot.
 */
export async function buildCopilotContext(params: {
  userId: string;
  pathname: string;
  auditRunId?: string;
  invoiceId?: string;
}): Promise<CopilotWorkspaceSnapshot> {
  const routeIds = parseRouteEntityIds(params.pathname);
  const targetRunId =
    params.auditRunId && isValidObjectId(params.auditRunId)
      ? params.auditRunId
      : routeIds.auditRunId;
  const targetInvoiceId =
    params.invoiceId && isValidObjectId(params.invoiceId)
      ? params.invoiceId
      : routeIds.invoiceId;

  const [userDoc, clientDocs, runDocs, attentionDocs, activityDocs, activeRunDoc, activeInvDoc] =
    await Promise.all([
      UserModel.findById(params.userId)
        .select("name businessName businessGstin role")
        .lean(),
      ClientModel.find({ userId: params.userId })
        .sort({ name: 1 })
        .limit(15)
        .select("name gstin portalTokenEnabled")
        .lean(),
      AuditRunModel.find({ userId: params.userId })
        .sort({ createdAt: -1 })
        .limit(8)
        .lean(),
      InvoiceModel.find({
        userId: params.userId,
        auditStatus: { $in: ["RED", "YELLOW"] },
      })
        .sort({ updatedAt: -1 })
        .limit(10)
        .select(
          "auditRunId fileName extractedData.vendorName extractedData.vendorGstin extractedData.invoiceNumber extractedData.totalAmount auditStatus flags gstr2b.status"
        )
        .lean(),
      AuditLogModel.find({ userId: params.userId })
        .sort({ createdAt: -1 })
        .limit(15)
        .select("action summary createdAt")
        .lean(),
      targetRunId
        ? AuditRunModel.findOne({ _id: targetRunId, userId: params.userId }).lean()
        : Promise.resolve(null),
      targetInvoiceId
        ? InvoiceModel.findOne({ _id: targetInvoiceId, userId: params.userId }).lean()
        : Promise.resolve(null),
    ]);

  const totalInvoices = runDocs.reduce((s, r) => s + r.totalInvoices, 0);
  const verifiedCount = runDocs.reduce((s, r) => s + r.verifiedCount, 0);
  const warningCount = runDocs.reduce((s, r) => s + r.warningCount, 0);
  const flaggedCount = runDocs.reduce((s, r) => s + r.flaggedCount, 0);
  const totalTaxable = roundCurrency(
    runDocs.reduce((s, r) => s + r.totalTaxableAmount, 0)
  );
  const totalGst = roundCurrency(runDocs.reduce((s, r) => s + r.totalGstAmount, 0));
  const totalDiscrepancy = roundCurrency(
    runDocs.reduce((s, r) => s + r.totalDiscrepancyAmount, 0)
  );

  return {
    pathname: params.pathname,
    userProfile: {
      name: sanitizeUntrustedText(userDoc?.name ?? "Accountant", 80),
      businessName: sanitizeUntrustedText(userDoc?.businessName ?? "Workspace", 120),
      businessGstin: userDoc?.businessGstin ?? null,
      role: userDoc?.role ?? "accountant",
    },
    summary: {
      clientCount: clientDocs.length,
      totalRuns: runDocs.length,
      totalInvoices,
      verifiedCount,
      warningCount,
      flaggedCount,
      totalTaxableInr: formatINR(totalTaxable),
      totalGstInr: formatINR(totalGst),
      totalDiscrepancyInr: formatINR(totalDiscrepancy),
    },
    clients: clientDocs.map((c) => ({
      id: c._id.toString(),
      name: sanitizeUntrustedText(c.name, 80),
      gstin: c.gstin,
      portalEnabled: Boolean(c.portalTokenEnabled),
    })),
    recentRuns: runDocs.slice(0, 6).map((r) => ({
      id: r._id.toString(),
      title: sanitizeUntrustedText(r.title, 100),
      period: r.financialPeriod,
      totalInvoices: r.totalInvoices,
      verifiedCount: r.verifiedCount,
      warningCount: r.warningCount,
      flaggedCount: r.flaggedCount,
      discrepancyInr: formatINR(r.totalDiscrepancyAmount),
      gstr2bMatched: r.gstr2bSummary?.matchedCount ?? 0,
      gstr2bMissing: r.gstr2bSummary?.missingIn2bCount ?? 0,
    })),
    attentionInvoices: attentionDocs.map((inv) => ({
      id: inv._id.toString(),
      auditRunId: inv.auditRunId.toString(),
      fileName: sanitizeUntrustedText(inv.fileName, 80),
      vendorName: inv.extractedData.vendorName
        ? sanitizeUntrustedText(inv.extractedData.vendorName, 80)
        : null,
      vendorGstin: inv.extractedData.vendorGstin,
      invoiceNumber: inv.extractedData.invoiceNumber
        ? sanitizeUntrustedText(inv.extractedData.invoiceNumber, 50)
        : null,
      totalInr: formatINR(inv.extractedData.totalAmount),
      auditStatus: inv.auditStatus,
      flagCodes: inv.flags.map((f) => f.code),
      gstr2bStatus: inv.gstr2b?.status ?? "UNCHECKED",
    })),
    recentActivity: activityDocs.map((log) => ({
      action: log.action,
      summary: sanitizeUntrustedText(log.summary, 180),
      when: formatIndianDate(log.createdAt),
    })),
    activeRun: activeRunDoc
      ? {
          id: activeRunDoc._id.toString(),
          title: sanitizeUntrustedText(activeRunDoc.title, 100),
          totalInvoices: activeRunDoc.totalInvoices,
          verifiedCount: activeRunDoc.verifiedCount,
          warningCount: activeRunDoc.warningCount,
          flaggedCount: activeRunDoc.flaggedCount,
          discrepancyInr: formatINR(activeRunDoc.totalDiscrepancyAmount),
          gstr2bSheet: activeRunDoc.gstr2bSummary?.uploadedSheetName ?? null,
          bankSheet: activeRunDoc.reconciliationSummary?.uploadedSheetName ?? null,
        }
      : null,
    activeInvoice: activeInvDoc
      ? {
          id: activeInvDoc._id.toString(),
          auditRunId: activeInvDoc.auditRunId.toString(),
          fileName: sanitizeUntrustedText(activeInvDoc.fileName, 80),
          vendorName: activeInvDoc.extractedData.vendorName
            ? sanitizeUntrustedText(activeInvDoc.extractedData.vendorName, 80)
            : null,
          vendorGstin: activeInvDoc.extractedData.vendorGstin,
          invoiceNumber: activeInvDoc.extractedData.invoiceNumber
            ? sanitizeUntrustedText(activeInvDoc.extractedData.invoiceNumber, 50)
            : null,
          invoiceDate: formatIndianDate(activeInvDoc.extractedData.invoiceDate),
          taxableInr: formatINR(activeInvDoc.extractedData.taxableAmount),
          cgstInr: formatINR(activeInvDoc.extractedData.cgst),
          sgstInr: formatINR(activeInvDoc.extractedData.sgst),
          igstInr: formatINR(activeInvDoc.extractedData.igst),
          totalInr: formatINR(activeInvDoc.extractedData.totalAmount),
          auditStatus: activeInvDoc.auditStatus,
          gstr2bStatus: activeInvDoc.gstr2b?.status ?? "UNCHECKED",
          reconciliationStatus: activeInvDoc.reconciliation.status,
          msmeStatus: activeInvDoc.compliance?.msme?.status ?? "NOT_MSME",
          rcmStatus: activeInvDoc.compliance?.rcm?.status ?? "NOT_APPLICABLE",
          isOverridden: activeInvDoc.manualOverride.isOverridden,
          flags: activeInvDoc.flags.map((f) => ({
            code: f.code,
            severity: f.severity,
            message: sanitizeUntrustedText(f.message, 220),
            expected: f.expectedValue,
            actual: f.actualValue,
            discrepancyInr:
              typeof f.discrepancyAmount === "number"
                ? formatINR(f.discrepancyAmount)
                : undefined,
          })),
        }
      : null,
  };
}
