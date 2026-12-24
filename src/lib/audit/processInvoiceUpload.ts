import type { Types } from "mongoose";
import { extractInvoiceWithGemini } from "@/lib/ai/extractor";
import { recordAuditLog } from "@/lib/audit/activityLogger";
import {
  compareInvoiceWithEInvoiceQr,
  parseEInvoiceQrJwt,
} from "@/lib/audit/eInvoiceQr";
import { verifyEInvoiceQrJwtSignature } from "@/lib/audit/eInvoiceQrCrypto";
import { getEnv } from "@/lib/env";
import { computeSha256 } from "@/lib/audit/hasher";
import { evaluateInvoiceAudit } from "@/lib/audit/rulesEngine";
import { recalculateAuditRunStats } from "@/lib/audit/runService";
import { parseIndianDate } from "@/lib/format";
import { normalizeInvoiceNumber } from "@/lib/schemas/invoice.zod";
import {
  getStorageProvider,
  validateInvoiceBinary,
} from "@/lib/storage/storageProvider";
import { InvoiceModel } from "@/models/Invoice";

export interface ProcessInvoiceUploadInput {
  userId: string;
  auditRun: {
    _id: Types.ObjectId | string;
    clientId?: Types.ObjectId | string | null;
    businessGstinSnapshot?: string | null;
    title: string;
  };
  fileName: string;
  mimeTypeHint: string;
  buffer: Buffer;
  source?: "WORKSPACE" | "CLIENT_PORTAL";
  eInvoiceQrPayload?: string | null;
}

export interface ProcessInvoiceUploadResult {
  invoice: {
    id: string;
    fileName: string;
    auditStatus: "GREEN" | "YELLOW" | "RED";
    flags: Array<{
      code: string;
      severity: "WARNING" | "ERROR";
      message: string;
      expectedValue?: string | number;
      actualValue?: string | number;
      discrepancyAmount?: number;
    }>;
    extractedData: unknown;
    aiMeta: {
      model: string;
      confidenceScore: number;
      extractionWarnings: string[];
      retryCount: number;
      fallbackTriggered: boolean;
    };
  };
  runSummary: Awaited<ReturnType<typeof recalculateAuditRunStats>>;
  shortCircuitedDuplicate: boolean;
}

/**
 * Shared ingestion pipeline: magic-byte check -> SHA-256 pre-hash dedup -> storage -> Gemini OCR -> deterministic audit.
 */
export async function processSingleInvoiceUpload(
  input: ProcessInvoiceUploadInput
): Promise<ProcessInvoiceUploadResult> {
  const storage = getStorageProvider();
  const auditRunId = input.auditRun._id.toString();
  const clientId = input.auditRun.clientId ? input.auditRun.clientId.toString() : null;
  const sourceLabel = input.source ?? "WORKSPACE";

  const mimeType = validateInvoiceBinary(input.buffer, input.mimeTypeHint);
  const fileHash = computeSha256(input.buffer);

  const existingFileDuplicate = await InvoiceModel.findOne({
    userId: input.userId,
    fileHash,
  })
    .select("_id fileName")
    .lean();

  const savedStorageKey = await storage.save({
    userId: input.userId,
    buffer: input.buffer,
    mimeType,
  });

  try {
    if (existingFileDuplicate) {
      const fastAudit = evaluateInvoiceAudit({
        fileHash,
        extractedData: {
          vendorName: null,
          vendorGstin: null,
          invoiceNumber: null,
          invoiceDate: null,
          taxableAmount: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
          totalAmount: 0,
        },
        aiMeta: { confidenceScore: 0 },
        context: {
          duplicateFileMatch: {
            invoiceId: existingFileDuplicate._id.toString(),
            fileName: existingFileDuplicate.fileName,
          },
          skipExtractionChecks: true,
        },
      });

      const created = await InvoiceModel.create({
        userId: input.userId,
        clientId,
        auditRunId,
        fileName: input.fileName,
        mimeType,
        fileSizeBytes: input.buffer.byteLength,
        storageKey: savedStorageKey,
        fileHash,
        extractedData: {
          vendorName: null,
          vendorGstin: null,
          invoiceNumber: null,
          normalizedInvoiceNumber: null,
          invoiceDate: null,
          placeOfSupplyStateCode: null,
          taxableAmount: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
          cess: 0,
          roundOff: 0,
          totalAmount: 0,
          gstRate: null,
          lineItems: [],
        },
        aiMeta: {
          model: "none",
          confidenceScore: 0,
          extractionWarnings: ["Skipped AI extraction due to exact SHA-256 file duplicate."],
          retryCount: 0,
          fallbackTriggered: false,
          rawResponse: null,
        },
        auditStatus: fastAudit.auditStatus,
        flags: fastAudit.flags,
      });

      const updatedRun = await recalculateAuditRunStats(auditRunId);

      if (sourceLabel === "CLIENT_PORTAL") {
        await recordAuditLog({
          userId: input.userId,
          clientId,
          entityType: "INVOICE",
          entityId: created._id.toString(),
          action: "PORTAL_UPLOAD_DUPLICATE",
          summary: `Client portal bill "${input.fileName}" flagged as DUPLICATE_FILE (zero-AI catch).`,
        });
      }

      return {
        invoice: {
          id: created._id.toString(),
          fileName: created.fileName,
          auditStatus: created.auditStatus,
          flags: created.flags,
          extractedData: created.extractedData,
          aiMeta: created.aiMeta,
        },
        runSummary: updatedRun,
        shortCircuitedDuplicate: true,
      };
    }

    const extraction = await extractInvoiceWithGemini({
      buffer: input.buffer,
      mimeType,
      fileName: input.fileName,
    });

    const normalizedInvoiceNumber = normalizeInvoiceNumber(
      extraction.extracted.invoiceNumber
    );
    const parsedInvoiceDate = parseIndianDate(extraction.extracted.invoiceDate);

    let duplicateInvoiceMatch: { invoiceId: string; invoiceNumber?: string | null } | null =
      null;

    if (extraction.extracted.vendorGstin && normalizedInvoiceNumber) {
      const logicalDup = await InvoiceModel.findOne({
        userId: input.userId,
        "extractedData.vendorGstin": extraction.extracted.vendorGstin,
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

    let eInvoiceQrRecord: {
      status: "UNCHECKED" | "VERIFIED" | "TAMPERED" | "INVALID_QR";
      irn: string | null;
      sellerGstin: string | null;
      buyerGstin: string | null;
      docNo: string | null;
      docDate: string | null;
      totalValue: number | null;
      mainHsnCode: string | null;
    } = {
      status: "UNCHECKED",
      irn: null,
      sellerGstin: null,
      buyerGstin: null,
      docNo: null,
      docDate: null,
      totalValue: null,
      mainHsnCode: null,
    };

    if (input.eInvoiceQrPayload?.trim()) {
      const sigCheck = verifyEInvoiceQrJwtSignature(
        input.eInvoiceQrPayload,
        getEnv().NIC_EINVOICE_PUBLIC_KEY
      );
      const parsedQr = parseEInvoiceQrJwt(input.eInvoiceQrPayload);
      if (!sigCheck.valid || !parsedQr.isValid || !parsedQr.claims) {
        eInvoiceQrRecord = {
          ...eInvoiceQrRecord,
          status: "INVALID_QR",
        };
      } else {
        const cmp = compareInvoiceWithEInvoiceQr({
          extractedData: {
            vendorGstin: extraction.extracted.vendorGstin,
            invoiceNumber: extraction.extracted.invoiceNumber,
            totalAmount: extraction.extracted.totalAmount,
          },
          qrClaims: parsedQr.claims,
          businessGstin: input.auditRun.businessGstinSnapshot ?? null,
        });
        eInvoiceQrRecord = {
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
    }

    const auditResult = evaluateInvoiceAudit({
      fileHash,
      extractedData: {
        vendorName: extraction.extracted.vendorName,
        vendorGstin: extraction.extracted.vendorGstin,
        invoiceNumber: extraction.extracted.invoiceNumber,
        invoiceDate: parsedInvoiceDate,
        placeOfSupplyStateCode: extraction.extracted.placeOfSupplyStateCode,
        taxableAmount: extraction.extracted.taxableAmount,
        cgst: extraction.extracted.cgst,
        sgst: extraction.extracted.sgst,
        igst: extraction.extracted.igst,
        cess: extraction.extracted.cess,
        roundOff: extraction.extracted.roundOff,
        totalAmount: extraction.extracted.totalAmount,
        gstRate: extraction.extracted.gstRate,
        msmeUdyamNumber: extraction.extracted.msmeUdyamNumber,
        msmeCategory: extraction.extracted.msmeCategory,
        reverseChargeApplicable: extraction.extracted.reverseChargeApplicable,
        lineItems: extraction.extracted.lineItems,
      },
      aiMeta: {
        confidenceScore: extraction.aiMeta.confidenceScore,
        fallbackTriggered: extraction.aiMeta.fallbackTriggered,
        extractionWarnings: extraction.aiMeta.extractionWarnings,
      },
      context: {
        businessGstin: input.auditRun.businessGstinSnapshot ?? null,
        duplicateInvoiceMatch,
        eInvoiceQr: eInvoiceQrRecord,
      },
    });

    const created = await InvoiceModel.create({
      userId: input.userId,
      clientId,
      auditRunId,
      fileName: input.fileName,
      mimeType,
      fileSizeBytes: input.buffer.byteLength,
      storageKey: savedStorageKey,
      fileHash,
      extractedData: {
        vendorName: extraction.extracted.vendorName,
        vendorGstin: extraction.extracted.vendorGstin,
        invoiceNumber: extraction.extracted.invoiceNumber,
        normalizedInvoiceNumber,
        invoiceDate: parsedInvoiceDate,
        placeOfSupplyStateCode: extraction.extracted.placeOfSupplyStateCode,
        taxableAmount: extraction.extracted.taxableAmount,
        cgst: extraction.extracted.cgst,
        sgst: extraction.extracted.sgst,
        igst: extraction.extracted.igst,
        cess: extraction.extracted.cess,
        roundOff: extraction.extracted.roundOff,
        totalAmount: extraction.extracted.totalAmount,
        gstRate: extraction.extracted.gstRate,
        msmeUdyamNumber: extraction.extracted.msmeUdyamNumber,
        msmeCategory: extraction.extracted.msmeCategory,
        reverseChargeApplicable: extraction.extracted.reverseChargeApplicable,
        lineItems: extraction.extracted.lineItems,
      },
      aiMeta: extraction.aiMeta,
      auditStatus: auditResult.auditStatus,
      flags: auditResult.flags,
      eInvoiceQr: eInvoiceQrRecord,
      compliance: auditResult.compliance,
    });

    const updatedRun = await recalculateAuditRunStats(auditRunId);

    if (sourceLabel === "CLIENT_PORTAL") {
      await recordAuditLog({
        userId: input.userId,
        clientId,
        entityType: "INVOICE",
        entityId: created._id.toString(),
        action: "PORTAL_UPLOAD_AUDITED",
        summary: `Client uploaded "${input.fileName}" via Magic Portal → ${created.auditStatus} (${
          created.extractedData.vendorName ?? "Vendor pending"
        }).`,
      });
    }

    return {
      invoice: {
        id: created._id.toString(),
        fileName: created.fileName,
        auditStatus: created.auditStatus,
        flags: created.flags,
        extractedData: created.extractedData,
        aiMeta: {
          model: created.aiMeta.model,
          confidenceScore: created.aiMeta.confidenceScore,
          extractionWarnings: created.aiMeta.extractionWarnings,
          retryCount: created.aiMeta.retryCount,
          fallbackTriggered: created.aiMeta.fallbackTriggered,
        },
      },
      runSummary: updatedRun,
      shortCircuitedDuplicate: false,
    };
  } catch (err) {
    await storage.delete(savedStorageKey).catch(() => undefined);
    throw err;
  }
}
