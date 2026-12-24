import { isValidObjectId } from "mongoose";
import { apiError, apiOk } from "@/lib/api/errors";
import { processSingleInvoiceUpload } from "@/lib/audit/processInvoiceUpload";
import { AuthError, requireSessionUser } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { enforceRateLimit } from "@/lib/security/rateLimiter";
import { StorageValidationError } from "@/lib/storage/storageProvider";
import { AuditRunModel } from "@/models/AuditRun";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSessionUser();
    const rateLimited = enforceRateLimit({
      request,
      bucket: "audit-run-upload",
      subjectId: session.userId,
      maxRequests: 45,
      windowMs: 60_000,
    });
    if (rateLimited) return rateLimited;

    const { id: auditRunId } = await context.params;

    if (!isValidObjectId(auditRunId)) {
      return apiError(400, "BAD_REQUEST", "Invalid audit run ID.");
    }

    await connectToDatabase();
    const run = await AuditRunModel.findById(auditRunId).lean();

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

    const fileEntry = formData.get("file");
    if (!(fileEntry instanceof File)) {
      return apiError(400, "BAD_REQUEST", "Missing 'file' field in multipart upload.");
    }

    const arrayBuffer = await fileEntry.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const qrRaw = formData.get("eInvoiceQrPayload");
    const eInvoiceQrPayload = typeof qrRaw === "string" ? qrRaw : null;

    const result = await processSingleInvoiceUpload({
      userId: session.userId,
      auditRun: run,
      fileName: fileEntry.name,
      mimeTypeHint: fileEntry.type,
      buffer,
      source: "WORKSPACE",
      eInvoiceQrPayload,
    });

    return apiOk(result, 201);
  } catch (error) {
    if (error instanceof StorageValidationError) {
      const code = error.statusCode === 413 ? "PAYLOAD_TOO_LARGE" : "UNPROCESSABLE_ENTITY";
      return apiError(error.statusCode, code, error.message);
    }
    if (error instanceof AuthError) {
      return apiError(error.statusCode, error.code, error.message);
    }
    console.error("POST /api/audit-runs/[id]/invoices failed:", error);
    return apiError(
      500,
      "INTERNAL_ERROR",
      error instanceof Error ? error.message : "Failed to process invoice."
    );
  }
}
