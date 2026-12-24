import { isValidObjectId } from "mongoose";
import { z } from "zod";
import { apiError, apiOk } from "@/lib/api/errors";
import { recordAuditLog } from "@/lib/audit/activityLogger";
import {
  compareInvoiceWithEInvoiceQr,
  parseEInvoiceQrJwt,
} from "@/lib/audit/eInvoiceQr";
import { verifyEInvoiceQrJwtSignature } from "@/lib/audit/eInvoiceQrCrypto";
import { getEnv } from "@/lib/env";
import { evaluateInvoiceAudit } from "@/lib/audit/rulesEngine";
import { recalculateAuditRunStats } from "@/lib/audit/runService";
import { AuthError, requireSessionUser } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { enforceRateLimit } from "@/lib/security/rateLimiter";
import { AuditRunModel } from "@/models/AuditRun";
import { InvoiceModel } from "@/models/Invoice";

const VerifyQrBodySchema = z.object({
  qrPayload: z.string().trim().min(1, "Please provide an E-Invoice QR string.").max(8000),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSessionUser();
    const rateLimited = enforceRateLimit({
      request,
      bucket: "invoice-verify-qr",
      subjectId: session.userId,
      maxRequests: 30,
      windowMs: 60_000,
    });
    if (rateLimited) return rateLimited;

    const { id } = await context.params;
    if (!isValidObjectId(id)) {
      return apiError(400, "BAD_REQUEST", "Invalid invoice ID.");
    }

    const body = await request.json().catch(() => null);
    const parsedBody = VerifyQrBodySchema.safeParse(body);
    if (!parsedBody.success) {
      return apiError(
        400,
        "BAD_REQUEST",
        "Invalid E-Invoice QR payload.",
        parsedBody.error.flatten()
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

    const sigCheck = verifyEInvoiceQrJwtSignature(
      parsedBody.data.qrPayload,
      getEnv().NIC_EINVOICE_PUBLIC_KEY
    );
    const parsedQr = parseEInvoiceQrJwt(parsedBody.data.qrPayload);
    if (!sigCheck.valid || !parsedQr.isValid || !parsedQr.claims) {
      invoice.eInvoiceQr = {
        status: "INVALID_QR",
        irn: null,
        sellerGstin: null,
        buyerGstin: null,
        docNo: null,
        docDate: null,
        totalValue: null,
        mainHsnCode: null,
      };
    } else {
      const cmp = compareInvoiceWithEInvoiceQr({
        extractedData: {
          vendorGstin: invoice.extractedData.vendorGstin,
          invoiceNumber: invoice.extractedData.invoiceNumber,
          totalAmount: invoice.extractedData.totalAmount,
        },
        qrClaims: parsedQr.claims,
        businessGstin: run?.businessGstinSnapshot ?? null,
      });

      invoice.eInvoiceQr = {
        status: cmp.status,
        irn: parsedQr.claims.irn,
        sellerGstin: parsedQr.claims.sellerGstin,
        buyerGstin: parsedQr.claims.buyerGstin,
        docNo: parsedQr.claims.docNo,
        docDate: parsedQr.claims.docDate,
        totalValue: parsedQr.claims.totalValue,
        mainHsnCode: parsedQr.claims.mainHsnCode,
      };
    }

    // Re-evaluate all deterministic rules while preserving existing reconciliation + GSTR-2B state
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
        businessGstin: run?.businessGstinSnapshot ?? null,
        duplicateFileMatch: existingFileDup
          ? { invoiceId: existingFileDup._id.toString(), fileName: existingFileDup.fileName }
          : null,
        duplicateInvoiceMatch,
        reconciliation: invoice.reconciliation,
        gstr2b: invoice.gstr2b,
        eInvoiceQr: invoice.eInvoiceQr,
        msmePaymentStatus: invoice.compliance?.msme?.paymentStatus ?? "UNPAID",
        msmeCreditPeriodDays: invoice.compliance?.msme?.creditPeriodDays ?? 45,
        msmePaidAt: invoice.compliance?.msme?.paidAt ?? null,
        rcmStatusOverride: invoice.compliance?.rcm?.rcmStatusOverride ?? "AUTO",
        skipExtractionChecks: invoice.aiMeta.model === "none",
      },
    });

    if (!invoice.manualOverride.isOverridden) {
      invoice.auditStatus = reAudit.auditStatus;
    }
    invoice.flags = reAudit.flags;
    invoice.compliance = reAudit.compliance;
    await invoice.save();

    const updatedRun = await recalculateAuditRunStats(invoice.auditRunId.toString());

    await recordAuditLog({
      userId: session.userId,
      clientId: invoice.clientId ? invoice.clientId.toString() : null,
      entityType: "INVOICE",
      entityId: invoice._id.toString(),
      action:
        invoice.eInvoiceQr.status === "VERIFIED"
          ? "EINVOICE_QR_VERIFIED"
          : "EINVOICE_QR_FLAGGED",
      summary: `Govt E-Invoice QR check on ${
        invoice.extractedData.invoiceNumber ?? invoice.fileName
      }: ${invoice.eInvoiceQr.status}`,
      metadata: {
        irn: invoice.eInvoiceQr.irn,
        status: invoice.eInvoiceQr.status,
      },
    });

    return apiOk({
      invoice: {
        id: invoice._id.toString(),
        auditStatus: invoice.auditStatus,
        flags: invoice.flags,
        eInvoiceQr: invoice.eInvoiceQr,
      },
      runSummary: updatedRun,
      parseError: !sigCheck.valid
        ? sigCheck.reason ?? "Cryptographic signature verification failed"
        : parsedQr.isValid
          ? null
          : parsedQr.reason ?? "Invalid E-Invoice QR",
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return apiError(error.statusCode, error.code, error.message);
    }
    console.error("POST /api/invoices/[id]/verify-qr failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to verify E-Invoice QR.");
  }
}
