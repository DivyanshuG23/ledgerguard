import { isValidObjectId } from "mongoose";
import { apiError, apiOk } from "@/lib/api/errors";
import { escapeRegex } from "@/lib/audit/runService";
import { AuthError, requireSessionUser } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { AuditStatusSchema } from "@/lib/schemas/invoice.zod";
import { getStorageProvider } from "@/lib/storage/storageProvider";
import { AuditRunModel } from "@/models/AuditRun";
import { InvoiceModel } from "@/models/Invoice";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSessionUser();
    const { id } = await context.params;

    if (!isValidObjectId(id)) {
      return apiError(400, "BAD_REQUEST", "Invalid audit run ID.");
    }

    await connectToDatabase();
    const run = await AuditRunModel.findById(id).lean();

    if (!run) {
      return apiError(404, "NOT_FOUND", "Audit run not found.");
    }
    if (run.userId.toString() !== session.userId) {
      return apiError(403, "FORBIDDEN", "You do not have access to this audit run.");
    }

    const url = new URL(request.url);
    const statusParam = url.searchParams.get("status");
    const searchQuery = url.searchParams.get("q")?.trim() ?? "";

    const filter: Record<string, unknown> = {
      auditRunId: run._id,
      userId: session.userId,
    };

    if (statusParam && statusParam !== "ALL") {
      const parsedStatus = AuditStatusSchema.safeParse(statusParam);
      if (!parsedStatus.success) {
        return apiError(400, "BAD_REQUEST", "Invalid status filter.");
      }
      filter.auditStatus = parsedStatus.data;
    }

    if (searchQuery) {
      const safeRegex = new RegExp(escapeRegex(searchQuery), "i");
      filter.$or = [
        { fileName: safeRegex },
        { "extractedData.vendorName": safeRegex },
        { "extractedData.vendorGstin": safeRegex },
        { "extractedData.invoiceNumber": safeRegex },
      ];
    }

    const invoices = await InvoiceModel.find(filter)
      .sort({ createdAt: -1 })
      .lean();

    return apiOk({
      run: {
        id: run._id.toString(),
        title: run.title,
        financialPeriod: run.financialPeriod,
        businessGstinSnapshot: run.businessGstinSnapshot,
        totalInvoices: run.totalInvoices,
        verifiedCount: run.verifiedCount,
        warningCount: run.warningCount,
        flaggedCount: run.flaggedCount,
        totalTaxableAmount: run.totalTaxableAmount,
        totalGstAmount: run.totalGstAmount,
        totalDiscrepancyAmount: run.totalDiscrepancyAmount,
        status: run.status,
        reconciliationSummary: run.reconciliationSummary,
        createdAt: run.createdAt,
        updatedAt: run.updatedAt,
      },
      invoices: invoices.map((inv) => ({
        id: inv._id.toString(),
        fileName: inv.fileName,
        mimeType: inv.mimeType,
        fileSizeBytes: inv.fileSizeBytes,
        fileHash: inv.fileHash,
        extractedData: inv.extractedData,
        aiMeta: {
          model: inv.aiMeta.model,
          confidenceScore: inv.aiMeta.confidenceScore,
          extractionWarnings: inv.aiMeta.extractionWarnings,
          retryCount: inv.aiMeta.retryCount,
          fallbackTriggered: inv.aiMeta.fallbackTriggered,
        },
        auditStatus: inv.auditStatus,
        flags: inv.flags,
        reconciliation: inv.reconciliation,
        manualOverride: inv.manualOverride,
        createdAt: inv.createdAt,
        updatedAt: inv.updatedAt,
      })),
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return apiError(error.statusCode, error.code, error.message);
    }
    console.error("GET /api/audit-runs/[id] failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to load audit run details.");
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSessionUser();
    const { id } = await context.params;

    if (!isValidObjectId(id)) {
      return apiError(400, "BAD_REQUEST", "Invalid audit run ID.");
    }

    await connectToDatabase();
    const run = await AuditRunModel.findById(id).select("userId").lean();

    if (!run) {
      return apiError(404, "NOT_FOUND", "Audit run not found.");
    }
    if (run.userId.toString() !== session.userId) {
      return apiError(403, "FORBIDDEN", "You do not have access to this audit run.");
    }

    const invoices = await InvoiceModel.find({
      auditRunId: run._id,
      userId: session.userId,
    })
      .select("storageKey")
      .lean();

    const storage = getStorageProvider();
    await Promise.allSettled(invoices.map((inv) => storage.delete(inv.storageKey)));

    await InvoiceModel.deleteMany({ auditRunId: run._id, userId: session.userId });
    await AuditRunModel.deleteOne({ _id: run._id, userId: session.userId });

    return apiOk({ deleted: true });
  } catch (error) {
    if (error instanceof AuthError) {
      return apiError(error.statusCode, error.code, error.message);
    }
    console.error("DELETE /api/audit-runs/[id] failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to delete audit run.");
  }
}
