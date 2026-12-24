import { isValidObjectId } from "mongoose";
import { apiError, apiOk } from "@/lib/api/errors";
import { recordAuditLog } from "@/lib/audit/activityLogger";
import {
  matchInvoiceWithPaymentSheet,
  parsePaymentSheetBuffer,
} from "@/lib/audit/reconcile";
import { evaluateInvoiceAudit } from "@/lib/audit/rulesEngine";
import { recalculateAuditRunStats } from "@/lib/audit/runService";
import { AuthError, requireSessionUser } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { AuditRunModel } from "@/models/AuditRun";
import { InvoiceModel } from "@/models/Invoice";

const MAX_SHEET_BYTES = 5 * 1024 * 1024; // 5 MB

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSessionUser();
    const { id: auditRunId } = await context.params;

    if (!isValidObjectId(auditRunId)) {
      return apiError(400, "BAD_REQUEST", "Invalid audit run ID.");
    }

    await connectToDatabase();
    const run = await AuditRunModel.findById(auditRunId);
    if (!run) {
      return apiError(404, "NOT_FOUND", "Audit run not found.");
    }
    if (run.userId.toString() !== session.userId) {
      return apiError(403, "FORBIDDEN", "You do not have access to this audit run.");
    }

    const formData = await request.formData().catch(() => null);
    if (!formData) {
      return apiError(400, "BAD_REQUEST", "Expected multipart/form-data upload.");
    }

    const sheetEntry = formData.get("file");
    if (!(sheetEntry instanceof File)) {
      return apiError(400, "BAD_REQUEST", "Missing 'file' field for payment sheet.");
    }

    const buffer = Buffer.from(await sheetEntry.arrayBuffer());
    if (buffer.length === 0) {
      return apiError(400, "BAD_REQUEST", "Uploaded sheet is empty.");
    }
    if (buffer.length > MAX_SHEET_BYTES) {
      return apiError(413, "PAYLOAD_TOO_LARGE", "Sheet exceeds 5 MB limit.");
    }

    let sheetRows;
    try {
      sheetRows = await parsePaymentSheetBuffer(buffer, sheetEntry.name);
    } catch (err) {
      return apiError(
        422,
        "UNPROCESSABLE_ENTITY",
        err instanceof Error ? err.message : "Could not parse payment sheet."
      );
    }

    const invoices = await InvoiceModel.find({
      auditRunId: run._id,
      userId: session.userId,
    });

    let matchedCount = 0;
    let mismatchCount = 0;
    let unmatchedCount = 0;

    for (const invoice of invoices) {
      const match = matchInvoiceWithPaymentSheet(
        {
          normalizedInvoiceNumber: invoice.extractedData.normalizedInvoiceNumber,
          vendorGstin: invoice.extractedData.vendorGstin,
          vendorName: invoice.extractedData.vendorName,
          totalAmount: invoice.extractedData.totalAmount,
        },
        sheetRows
      );

      if (match.status === "MATCHED") matchedCount += 1;
      else if (match.status === "AMOUNT_MISMATCH") mismatchCount += 1;
      else unmatchedCount += 1;

      invoice.reconciliation = match;

      // Re-run deterministic audit rules with updated reconciliation context
      if (!invoice.manualOverride.isOverridden) {
        const existingFileDup = await InvoiceModel.findOne({
          _id: { $ne: invoice._id },
          userId: session.userId,
          fileHash: invoice.fileHash,
        })
          .select("_id fileName")
          .lean();

        let duplicateInvoiceMatch: { invoiceId: string; invoiceNumber?: string | null } | null =
          null;
        if (
          invoice.extractedData.vendorGstin &&
          invoice.extractedData.normalizedInvoiceNumber
        ) {
          const logicalDup = await InvoiceModel.findOne({
            _id: { $ne: invoice._id },
            userId: session.userId,
            "extractedData.vendorGstin": invoice.extractedData.vendorGstin,
            "extractedData.normalizedInvoiceNumber":
              invoice.extractedData.normalizedInvoiceNumber,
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

        const reAudit = evaluateInvoiceAudit({
          fileHash: invoice.fileHash,
          extractedData: {
            vendorName: invoice.extractedData.vendorName,
            vendorGstin: invoice.extractedData.vendorGstin,
            invoiceNumber: invoice.extractedData.invoiceNumber,
            invoiceDate: invoice.extractedData.invoiceDate,
            placeOfSupplyStateCode: invoice.extractedData.placeOfSupplyStateCode,
            taxableAmount: invoice.extractedData.taxableAmount,
            cgst: invoice.extractedData.cgst,
            sgst: invoice.extractedData.sgst,
            igst: invoice.extractedData.igst,
            cess: invoice.extractedData.cess,
            roundOff: invoice.extractedData.roundOff,
            totalAmount: invoice.extractedData.totalAmount,
            gstRate: invoice.extractedData.gstRate,
            msmeUdyamNumber: invoice.extractedData.msmeUdyamNumber ?? null,
            msmeCategory:
              invoice.extractedData.msmeCategory ??
              invoice.compliance?.msme?.category ??
              null,
            reverseChargeApplicable: invoice.extractedData.reverseChargeApplicable ?? null,
            lineItems: invoice.extractedData.lineItems,
          },
          aiMeta: {
            confidenceScore: invoice.aiMeta.confidenceScore,
            fallbackTriggered: invoice.aiMeta.fallbackTriggered,
            extractionWarnings: invoice.aiMeta.extractionWarnings,
          },
          context: {
            businessGstin: run.businessGstinSnapshot,
            duplicateFileMatch: existingFileDup
              ? {
                  invoiceId: existingFileDup._id.toString(),
                  fileName: existingFileDup.fileName,
                }
              : null,
            duplicateInvoiceMatch,
            reconciliation: match,
            gstr2b: invoice.gstr2b,
            eInvoiceQr: invoice.eInvoiceQr,
            msmePaymentStatus:
              invoice.compliance?.msme?.paymentStatus === "PAID" ||
              match.status === "MATCHED"
                ? "PAID"
                : "UNPAID",
            msmeCreditPeriodDays: invoice.compliance?.msme?.creditPeriodDays ?? 45,
            msmePaidAt:
              invoice.compliance?.msme?.paidAt ??
              (match.status === "MATCHED" ? new Date() : null),
            rcmStatusOverride: invoice.compliance?.rcm?.rcmStatusOverride ?? "AUTO",
            skipExtractionChecks: invoice.aiMeta.model === "none",
          },
        });

        invoice.auditStatus = reAudit.auditStatus;
        invoice.flags = reAudit.flags;
        invoice.compliance = reAudit.compliance;
      }

      await invoice.save();
    }

    run.reconciliationSummary = {
      uploadedSheetName: sheetEntry.name,
      matchedCount,
      mismatchCount,
      unmatchedCount,
    };
    await run.save();

    const updatedRun = await recalculateAuditRunStats(auditRunId);

    await recordAuditLog({
      userId: session.userId,
      clientId: run.clientId ? run.clientId.toString() : null,
      entityType: "AUDIT_RUN",
      entityId: auditRunId,
      action: "RECONCILIATION_RAN",
      summary: `Bank reconciliation for "${run.title}": ${matchedCount} matched, ${mismatchCount} mismatched, ${unmatchedCount} unmatched`,
      metadata: {
        uploadedSheetName: sheetEntry.name,
        matchedCount,
        mismatchCount,
        unmatchedCount,
      },
    });

    return apiOk({
      reconciliationSummary: run.reconciliationSummary,
      parsedRows: sheetRows.length,
      runSummary: updatedRun,
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return apiError(error.statusCode, error.code, error.message);
    }
    console.error("POST /api/audit-runs/[id]/reconcile failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Failed to reconcile payment sheet.");
  }
}
