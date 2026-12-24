import { isValidObjectId } from "mongoose";
import { apiError, apiOk } from "@/lib/api/errors";
import { recordAuditLog } from "@/lib/audit/activityLogger";
import { evaluateInvoiceAudit } from "@/lib/audit/rulesEngine";
import { recalculateAuditRunStats } from "@/lib/audit/runService";
import { AuthError, requireSessionUser } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { parseIndianDate } from "@/lib/format";
import { ManualOverrideInvoiceSchema } from "@/lib/schemas/api.zod";
import { normalizeInvoiceNumber } from "@/lib/schemas/invoice.zod";
import { AuditRunModel } from "@/models/AuditRun";
import { InvoiceModel } from "@/models/Invoice";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSessionUser();
    const { id } = await context.params;

    if (!isValidObjectId(id)) {
      return apiError(400, "BAD_REQUEST", "Invalid invoice ID.");
    }

    await connectToDatabase();
    const invoice = await InvoiceModel.findById(id).lean();

    if (!invoice) {
      return apiError(404, "NOT_FOUND", "Invoice not found.");
    }
    if (invoice.userId.toString() !== session.userId) {
      return apiError(403, "FORBIDDEN", "You do not have access to this invoice.");
    }

    const run = await AuditRunModel.findById(invoice.auditRunId)
      .select("title businessGstinSnapshot financialPeriod")
      .lean();

    return apiOk({
      invoice: {
        id: invoice._id.toString(),
        auditRunId: invoice.auditRunId.toString(),
        fileName: invoice.fileName,
        mimeType: invoice.mimeType,
        fileSizeBytes: invoice.fileSizeBytes,
        fileHash: invoice.fileHash,
        extractedData: invoice.extractedData,
        aiMeta: invoice.aiMeta,
        auditStatus: invoice.auditStatus,
        flags: invoice.flags,
        reconciliation: invoice.reconciliation,
        gstr2b: invoice.gstr2b,
        eInvoiceQr: invoice.eInvoiceQr,
        compliance: invoice.compliance,
        manualOverride: invoice.manualOverride,
        createdAt: invoice.createdAt,
        updatedAt: invoice.updatedAt,
      },
      auditRun: run
        ? {
            id: run._id.toString(),
            title: run.title,
            financialPeriod: run.financialPeriod,
            businessGstinSnapshot: run.businessGstinSnapshot,
          }
        : null,
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return apiError(error.statusCode, error.code, error.message);
    }
    console.error("GET /api/invoices/[id] failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to load invoice details.");
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSessionUser();
    const { id } = await context.params;

    if (!isValidObjectId(id)) {
      return apiError(400, "BAD_REQUEST", "Invalid invoice ID.");
    }

    const body = await request.json().catch(() => null);
    const parsed = ManualOverrideInvoiceSchema.safeParse(body);
    if (!parsed.success) {
      return apiError(
        400,
        "BAD_REQUEST",
        "Invalid invoice update payload.",
        parsed.error.flatten()
      );
    }

    if (parsed.data.manualStatusOverride && !parsed.data.notes.trim()) {
      return apiError(
        400,
        "BAD_REQUEST",
        "Audit compliance requires a note explaining why the status was manually overridden."
      );
    }

    await connectToDatabase();
    const invoice = await InvoiceModel.findById(id);

    if (!invoice) {
      return apiError(404, "NOT_FOUND", "Invoice not found.");
    }
    if (invoice.userId.toString() !== session.userId) {
      return apiError(403, "FORBIDDEN", "You do not have access to this invoice.");
    }

    const run = await AuditRunModel.findById(invoice.auditRunId)
      .select("businessGstinSnapshot")
      .lean();

    const input = parsed.data;
    const nextExtracted = {
      vendorName:
        input.vendorName !== undefined ? input.vendorName : invoice.extractedData.vendorName,
      vendorGstin:
        input.vendorGstin !== undefined
          ? input.vendorGstin
          : invoice.extractedData.vendorGstin,
      invoiceNumber:
        input.invoiceNumber !== undefined
          ? input.invoiceNumber
          : invoice.extractedData.invoiceNumber,
      invoiceDate:
        input.invoiceDate !== undefined
          ? parseIndianDate(input.invoiceDate)
          : invoice.extractedData.invoiceDate,
      placeOfSupplyStateCode:
        input.placeOfSupplyStateCode !== undefined
          ? input.placeOfSupplyStateCode
          : invoice.extractedData.placeOfSupplyStateCode,
      taxableAmount:
        input.taxableAmount !== undefined
          ? input.taxableAmount
          : invoice.extractedData.taxableAmount,
      cgst: input.cgst !== undefined ? input.cgst : invoice.extractedData.cgst,
      sgst: input.sgst !== undefined ? input.sgst : invoice.extractedData.sgst,
      igst: input.igst !== undefined ? input.igst : invoice.extractedData.igst,
      cess: input.cess !== undefined ? input.cess : invoice.extractedData.cess,
      roundOff:
        input.roundOff !== undefined ? input.roundOff : invoice.extractedData.roundOff,
      totalAmount:
        input.totalAmount !== undefined
          ? input.totalAmount
          : invoice.extractedData.totalAmount,
      gstRate: input.gstRate !== undefined ? input.gstRate : invoice.extractedData.gstRate,
      msmeUdyamNumber:
        input.msmeUdyamNumber !== undefined
          ? input.msmeUdyamNumber
          : invoice.extractedData.msmeUdyamNumber ?? null,
      msmeCategory:
        input.msmeCategory !== undefined
          ? input.msmeCategory
          : invoice.extractedData.msmeCategory ?? invoice.compliance?.msme?.category ?? null,
      reverseChargeApplicable:
        input.reverseChargeApplicable !== undefined
          ? input.reverseChargeApplicable
          : invoice.extractedData.reverseChargeApplicable ?? null,
    };

    const normalizedInvoiceNumber = normalizeInvoiceNumber(nextExtracted.invoiceNumber);

    const existingFileDup = await InvoiceModel.findOne({
      _id: { $ne: invoice._id },
      userId: session.userId,
      fileHash: invoice.fileHash,
    })
      .select("_id fileName")
      .lean();

    let duplicateInvoiceMatch: { invoiceId: string; invoiceNumber?: string | null } | null =
      null;
    if (nextExtracted.vendorGstin && normalizedInvoiceNumber) {
      const logicalDup = await InvoiceModel.findOne({
        _id: { $ne: invoice._id },
        userId: session.userId,
        "extractedData.vendorGstin": nextExtracted.vendorGstin,
        "extractedData.normalizedInvoiceNumber": normalizedInvoiceNumber,
      })
        .select("_id extractedData.invoiceNumber")
        .lean();

      if (logicalDup) {
        duplicateInvoiceMatch = {
          invoiceId: logicalDup._id.toString(),
          invoiceNumber: logicalDup.extractedData.invoiceNumber,
        };
      }
    }

    const nextPaymentStatus =
      input.msmePaymentStatus ?? invoice.compliance?.msme?.paymentStatus ?? "UNPAID";
    const nextCreditDays =
      input.msmeCreditPeriodDays ?? invoice.compliance?.msme?.creditPeriodDays ?? 45;
    const nextPaidAt =
      nextPaymentStatus === "PAID"
        ? invoice.compliance?.msme?.paidAt ?? new Date()
        : null;
    const nextRcmOverride =
      input.rcmStatusOverride ?? invoice.compliance?.rcm?.rcmStatusOverride ?? "AUTO";

    // Re-evaluate deterministic rules after accountant edits; manual edits resolve fallback uncertainty
    const reAudit = evaluateInvoiceAudit({
      fileHash: invoice.fileHash,
      extractedData: {
        ...nextExtracted,
        lineItems: invoice.extractedData.lineItems,
      },
      aiMeta: {
        confidenceScore: 100,
        fallbackTriggered: false,
      },
      context: {
        businessGstin: run?.businessGstinSnapshot ?? null,
        duplicateFileMatch: existingFileDup
          ? { invoiceId: existingFileDup._id.toString(), fileName: existingFileDup.fileName }
          : null,
        duplicateInvoiceMatch,
        reconciliation: invoice.reconciliation,
        gstr2b: invoice.gstr2b,
        eInvoiceQr: invoice.eInvoiceQr,
        msmePaymentStatus: nextPaymentStatus,
        msmeCreditPeriodDays: nextCreditDays,
        msmePaidAt: nextPaidAt,
        rcmStatusOverride: nextRcmOverride,
      },
    });

    invoice.extractedData = {
      ...nextExtracted,
      normalizedInvoiceNumber,
      lineItems: invoice.extractedData.lineItems,
    };
    invoice.flags = reAudit.flags;
    invoice.compliance = reAudit.compliance;
    invoice.auditStatus = input.manualStatusOverride ?? reAudit.auditStatus;
    invoice.manualOverride = {
      isOverridden: true,
      overriddenBy: invoice.userId,
      overriddenAt: new Date(),
      notes: input.notes,
    };

    await invoice.save();
    const updatedRun = await recalculateAuditRunStats(invoice.auditRunId.toString());

    await recordAuditLog({
      userId: session.userId,
      clientId: invoice.clientId ? invoice.clientId.toString() : null,
      entityType: "INVOICE",
      entityId: invoice._id.toString(),
      action: "INVOICE_OVERRIDDEN",
      summary: `Updated ${invoice.extractedData.vendorName ?? invoice.fileName} (${invoice.auditStatus})${
        input.notes.trim() ? `: ${input.notes.trim()}` : ""
      }`,
      metadata: {
        auditStatus: invoice.auditStatus,
        manualStatusOverride: input.manualStatusOverride ?? null,
      },
    });

    return apiOk({
      invoice: {
        id: invoice._id.toString(),
        auditRunId: invoice.auditRunId.toString(),
        fileName: invoice.fileName,
        extractedData: invoice.extractedData,
        auditStatus: invoice.auditStatus,
        flags: invoice.flags,
        reconciliation: invoice.reconciliation,
        gstr2b: invoice.gstr2b,
        eInvoiceQr: invoice.eInvoiceQr,
        compliance: invoice.compliance,
        manualOverride: invoice.manualOverride,
        updatedAt: invoice.updatedAt,
      },
      runSummary: updatedRun,
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return apiError(error.statusCode, error.code, error.message);
    }
    console.error("PATCH /api/invoices/[id] failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to update invoice.");
  }
}
