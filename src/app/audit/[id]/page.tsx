import { isValidObjectId } from "mongoose";
import { notFound } from "next/navigation";
import {
  AuditReportClient,
  type AuditInvoiceRow,
  type AuditRunDetail,
} from "@/components/audit/AuditReportClient";
import { AppShell } from "@/components/layout/AppShell";
import { connectToDatabase } from "@/lib/db";
import { roundCurrency } from "@/lib/format";
import { getAuthenticatedAppUser } from "@/lib/serverUser";
import { AuditRunModel } from "@/models/AuditRun";
import { ClientModel } from "@/models/Client";
import { InvoiceModel } from "@/models/Invoice";

export const dynamic = "force-dynamic";

export default async function AuditReportPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await getAuthenticatedAppUser();
  const { id } = await params;

  if (!isValidObjectId(id)) {
    notFound();
  }

  await connectToDatabase();
  const runDoc = await AuditRunModel.findOne({ _id: id, userId: user.id }).lean();
  if (!runDoc) {
    notFound();
  }

  const [invoiceDocs, clientDoc] = await Promise.all([
    InvoiceModel.find({
      auditRunId: runDoc._id,
      userId: user.id,
    })
      .sort({ createdAt: -1 })
      .lean(),
    runDoc.clientId
      ? ClientModel.findById(runDoc.clientId).select("name").lean()
      : Promise.resolve(null),
  ]);

  const run: AuditRunDetail = {
    id: runDoc._id.toString(),
    clientName: clientDoc?.name ?? null,
    title: runDoc.title,
    financialPeriod: runDoc.financialPeriod,
    businessGstinSnapshot: runDoc.businessGstinSnapshot,
    totalInvoices: runDoc.totalInvoices,
    verifiedCount: runDoc.verifiedCount,
    warningCount: runDoc.warningCount,
    flaggedCount: runDoc.flaggedCount,
    totalTaxableAmount: runDoc.totalTaxableAmount,
    totalGstAmount: runDoc.totalGstAmount,
    totalDiscrepancyAmount: runDoc.totalDiscrepancyAmount,
    reconciliationSummary: {
      uploadedSheetName: runDoc.reconciliationSummary?.uploadedSheetName ?? null,
      matchedCount: runDoc.reconciliationSummary?.matchedCount ?? 0,
      mismatchCount: runDoc.reconciliationSummary?.mismatchCount ?? 0,
      unmatchedCount: runDoc.reconciliationSummary?.unmatchedCount ?? 0,
    },
    gstr2bSummary: {
      uploadedSheetName: runDoc.gstr2bSummary?.uploadedSheetName ?? null,
      matchedCount: runDoc.gstr2bSummary?.matchedCount ?? 0,
      mismatchCount: runDoc.gstr2bSummary?.mismatchCount ?? 0,
      missingIn2bCount: runDoc.gstr2bSummary?.missingIn2bCount ?? 0,
    },
    createdAt: runDoc.createdAt.toISOString(),
  };

  const invoices: AuditInvoiceRow[] = invoiceDocs.map((inv) => ({
    id: inv._id.toString(),
    fileName: inv.fileName,
    mimeType: inv.mimeType,
    vendorName: inv.extractedData.vendorName,
    vendorGstin: inv.extractedData.vendorGstin,
    invoiceNumber: inv.extractedData.invoiceNumber,
    invoiceDate: inv.extractedData.invoiceDate
      ? inv.extractedData.invoiceDate.toISOString()
      : null,
    taxableAmount: inv.extractedData.taxableAmount,
    cgst: inv.extractedData.cgst,
    sgst: inv.extractedData.sgst,
    igst: inv.extractedData.igst,
    gstAmount: roundCurrency(
      inv.extractedData.cgst +
        inv.extractedData.sgst +
        inv.extractedData.igst +
        inv.extractedData.cess
    ),
    totalAmount: inv.extractedData.totalAmount,
    auditStatus: inv.auditStatus,
    flags: inv.flags,
    confidenceScore: inv.aiMeta.confidenceScore,
    isOverridden: inv.manualOverride.isOverridden,
    reconciliationStatus: inv.reconciliation.status,
    gstr2bStatus: inv.gstr2b?.status ?? "UNCHECKED",
    eInvoiceQrStatus: inv.eInvoiceQr?.status ?? "UNCHECKED",
    msmeStatus: inv.compliance?.msme?.status ?? "NOT_MSME",
    msmeDaysRemaining: inv.compliance?.msme?.daysRemaining ?? null,
    rcmStatus: inv.compliance?.rcm?.status ?? "NOT_APPLICABLE",
  }));

  return (
    <AppShell user={user}>
      <AuditReportClient run={run} invoices={invoices} />
    </AppShell>
  );
}
