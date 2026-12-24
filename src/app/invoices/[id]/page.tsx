import { isValidObjectId } from "mongoose";
import { notFound } from "next/navigation";
import {
  InvoiceInspectorClient,
  type InspectorInvoiceData,
  type InspectorNeighborNav,
} from "@/components/inspector/InvoiceInspectorClient";
import { AppShell } from "@/components/layout/AppShell";
import { connectToDatabase } from "@/lib/db";
import { getAuthenticatedAppUser } from "@/lib/serverUser";
import { AuditRunModel } from "@/models/AuditRun";
import { InvoiceModel } from "@/models/Invoice";

export const dynamic = "force-dynamic";

export default async function InvoiceInspectorPage({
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
  const inv = await InvoiceModel.findOne({ _id: id, userId: user.id }).lean();
  if (!inv) {
    notFound();
  }

  const [run, siblingDocs] = await Promise.all([
    AuditRunModel.findById(inv.auditRunId).select("title").lean(),
    InvoiceModel.find({ auditRunId: inv.auditRunId, userId: user.id })
      .sort({ createdAt: -1 })
      .select("_id")
      .lean(),
  ]);

  const siblingIds = siblingDocs.map((doc) => doc._id.toString());
  const currentIndex = siblingIds.indexOf(inv._id.toString());
  const navigation: InspectorNeighborNav = {
    prevInvoiceId: currentIndex > 0 ? (siblingIds[currentIndex - 1] ?? null) : null,
    nextInvoiceId:
      currentIndex !== -1 && currentIndex < siblingIds.length - 1
        ? (siblingIds[currentIndex + 1] ?? null)
        : null,
    position: currentIndex !== -1 ? currentIndex + 1 : 1,
    totalCount: siblingIds.length || 1,
  };

  const initialInvoice: InspectorInvoiceData = {
    id: inv._id.toString(),
    auditRunId: inv.auditRunId.toString(),
    auditRunTitle: run?.title ?? "Audit Run",
    fileName: inv.fileName,
    mimeType: inv.mimeType,
    fileHash: inv.fileHash,
    extractedData: {
      vendorName: inv.extractedData.vendorName,
      vendorGstin: inv.extractedData.vendorGstin,
      invoiceNumber: inv.extractedData.invoiceNumber,
      invoiceDate: inv.extractedData.invoiceDate
        ? inv.extractedData.invoiceDate.toISOString()
        : null,
      placeOfSupplyStateCode: inv.extractedData.placeOfSupplyStateCode,
      taxableAmount: inv.extractedData.taxableAmount,
      cgst: inv.extractedData.cgst,
      sgst: inv.extractedData.sgst,
      igst: inv.extractedData.igst,
      cess: inv.extractedData.cess,
      roundOff: inv.extractedData.roundOff,
      totalAmount: inv.extractedData.totalAmount,
      gstRate: inv.extractedData.gstRate,
      msmeUdyamNumber: inv.extractedData.msmeUdyamNumber ?? null,
      msmeCategory: inv.extractedData.msmeCategory ?? null,
      reverseChargeApplicable: inv.extractedData.reverseChargeApplicable ?? null,
      lineItems: (inv.extractedData.lineItems ?? []).map((item) => ({
        description: item.description,
        hsnSac: item.hsnSac ?? null,
        quantity: item.quantity ?? null,
        taxableValue: item.taxableValue,
        gstRate: item.gstRate ?? null,
        taxAmount: item.taxAmount ?? null,
      })),
    },
    aiMeta: {
      model: inv.aiMeta.model,
      confidenceScore: inv.aiMeta.confidenceScore,
      extractionWarnings: inv.aiMeta.extractionWarnings,
      fallbackTriggered: inv.aiMeta.fallbackTriggered,
    },
    auditStatus: inv.auditStatus,
    flags: inv.flags,
    eInvoiceQr: {
      status: inv.eInvoiceQr?.status ?? "UNCHECKED",
      irn: inv.eInvoiceQr?.irn ?? null,
      sellerGstin: inv.eInvoiceQr?.sellerGstin ?? null,
      buyerGstin: inv.eInvoiceQr?.buyerGstin ?? null,
      docNo: inv.eInvoiceQr?.docNo ?? null,
      docDate: inv.eInvoiceQr?.docDate ?? null,
      totalValue: inv.eInvoiceQr?.totalValue ?? null,
      mainHsnCode: inv.eInvoiceQr?.mainHsnCode ?? null,
    },
    compliance: {
      msme: {
        status: inv.compliance?.msme?.status ?? "NOT_MSME",
        udyamNumber: inv.compliance?.msme?.udyamNumber ?? null,
        category: inv.compliance?.msme?.category ?? "UNKNOWN",
        creditPeriodDays: inv.compliance?.msme?.creditPeriodDays ?? 45,
        paymentStatus: inv.compliance?.msme?.paymentStatus ?? "UNPAID",
        paidAt: inv.compliance?.msme?.paidAt
          ? inv.compliance.msme.paidAt.toISOString()
          : null,
        dueDate: inv.compliance?.msme?.dueDate
          ? inv.compliance.msme.dueDate.toISOString()
          : null,
        daysElapsed: inv.compliance?.msme?.daysElapsed ?? null,
        daysRemaining: inv.compliance?.msme?.daysRemaining ?? null,
      },
      rcm: {
        status: inv.compliance?.rcm?.status ?? "NOT_APPLICABLE",
        category: inv.compliance?.rcm?.category ?? null,
        matchedRuleLabel: inv.compliance?.rcm?.matchedRuleLabel ?? null,
        taxRatePct: inv.compliance?.rcm?.taxRatePct ?? null,
        estimatedRcmTax: inv.compliance?.rcm?.estimatedRcmTax ?? 0,
        rcmStatusOverride: inv.compliance?.rcm?.rcmStatusOverride ?? "AUTO",
      },
    },
    manualOverride: {
      isOverridden: inv.manualOverride.isOverridden,
      overriddenAt: inv.manualOverride.overriddenAt
        ? inv.manualOverride.overriddenAt.toISOString()
        : null,
      notes: inv.manualOverride.notes,
    },
  };

  return (
    <AppShell user={user}>
      <InvoiceInspectorClient
        initialInvoice={initialInvoice}
        navigation={navigation}
      />
    </AppShell>
  );
}
