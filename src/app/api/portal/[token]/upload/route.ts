import { apiError, apiOk } from "@/lib/api/errors";
import { processSingleInvoiceUpload } from "@/lib/audit/processInvoiceUpload";
import { connectToDatabase } from "@/lib/db";
import {
  ensureClientPortalAuditRun,
  hashPortalToken,
  resolvePortalClientByToken,
} from "@/lib/portal/portalHelper";
import { enforceRateLimit } from "@/lib/security/rateLimiter";
import { StorageValidationError } from "@/lib/storage/storageProvider";

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const rateLimited = enforceRateLimit({
      request,
      bucket: "portal-upload",
      subjectId: hashPortalToken(token).slice(0, 16),
      maxRequests: 25,
      windowMs: 60_000,
    });
    if (rateLimited) return rateLimited;

    await connectToDatabase();
    const resolved = await resolvePortalClientByToken(token);
    if (!resolved) {
      return apiError(404, "NOT_FOUND", "This client upload link is invalid or has been revoked.");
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
    const run = await ensureClientPortalAuditRun(resolved.client);
    const qrRaw = formData.get("eInvoiceQrPayload");
    const eInvoiceQrPayload = typeof qrRaw === "string" ? qrRaw : null;

    const result = await processSingleInvoiceUpload({
      userId: resolved.client.userId.toString(),
      auditRun: run,
      fileName: fileEntry.name,
      mimeTypeHint: fileEntry.type,
      buffer,
      source: "CLIENT_PORTAL",
      eInvoiceQrPayload,
    });

    // Return sanitized instant verification verdict without exposing other firm records
    return apiOk(
      {
        uploaded: true,
        fileName: result.invoice.fileName,
        auditStatus: result.invoice.auditStatus,
        shortCircuitedDuplicate: result.shortCircuitedDuplicate,
        issueSummary:
          result.invoice.flags.length === 0
            ? "Verified cleanly — received by your CA team."
            : result.invoice.flags.map((f) => f.code).join(", "),
      },
      201
    );
  } catch (error) {
    if (error instanceof StorageValidationError) {
      const code = error.statusCode === 413 ? "PAYLOAD_TOO_LARGE" : "UNPROCESSABLE_ENTITY";
      return apiError(error.statusCode, code, error.message);
    }
    console.error("POST /api/portal/[token]/upload failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Failed to process uploaded bill.");
  }
}
