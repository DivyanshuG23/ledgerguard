import { isValidObjectId } from "mongoose";
import { NextResponse } from "next/server";
import { apiError } from "@/lib/api/errors";
import { AuthError, requireSessionUser } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import {
  getStorageProvider,
  sanitizeDownloadFilename,
  StorageValidationError,
} from "@/lib/storage/storageProvider";
import { InvoiceModel } from "@/models/Invoice";

export async function GET(
  _request: Request,
  context: { params: Promise<{ invoiceId: string }> }
) {
  try {
    const session = await requireSessionUser();
    const { invoiceId } = await context.params;

    if (!isValidObjectId(invoiceId)) {
      return apiError(400, "BAD_REQUEST", "Invalid invoice identifier.");
    }

    await connectToDatabase();
    const invoice = await InvoiceModel.findById(invoiceId)
      .select("userId fileName mimeType storageKey")
      .lean();

    if (!invoice) {
      return apiError(404, "NOT_FOUND", "Invoice not found.");
    }

    if (invoice.userId.toString() !== session.userId) {
      return apiError(403, "FORBIDDEN", "You do not have access to this invoice file.");
    }

    const storage = getStorageProvider();
    let fileBuffer: Buffer;
    try {
      fileBuffer = await storage.read(invoice.storageKey);
    } catch (err) {
      if (err instanceof StorageValidationError) {
        return apiError(err.statusCode, "BAD_REQUEST", err.message);
      }
      return apiError(404, "NOT_FOUND", "Stored invoice binary could not be located.");
    }

    const safeName = sanitizeDownloadFilename(invoice.fileName);

    return new NextResponse(new Uint8Array(fileBuffer), {
      status: 200,
      headers: {
        "Content-Type": invoice.mimeType,
        "Content-Length": String(fileBuffer.byteLength),
        "Content-Disposition": `inline; filename="${safeName}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return apiError(error.statusCode, error.code, error.message);
    }
    console.error("GET /api/files/[invoiceId] failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to retrieve invoice file.");
  }
}
