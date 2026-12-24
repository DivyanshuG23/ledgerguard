import { isValidObjectId } from "mongoose";
import { NextResponse } from "next/server";
import { apiError } from "@/lib/api/errors";
import { recordAuditLog } from "@/lib/audit/activityLogger";
import { AuthError, requireSessionUser } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { buildAuditCsvBuffer, buildAuditExcelBuffer } from "@/lib/export/excel";
import { buildTallyPurchaseXmlBuffer } from "@/lib/export/tallyXml";
import { sanitizeDownloadFilename } from "@/lib/storage/storageProvider";
import { AuditRunModel } from "@/models/AuditRun";
import { InvoiceModel } from "@/models/Invoice";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSessionUser();
    const { id: auditRunId } = await context.params;

    if (!isValidObjectId(auditRunId)) {
      return apiError(400, "BAD_REQUEST", "Invalid audit run ID.");
    }

    const url = new URL(request.url);
    const format = (url.searchParams.get("format") ?? "xlsx").toLowerCase();
    if (format !== "xlsx" && format !== "csv" && format !== "tally-xml") {
      return apiError(
        400,
        "BAD_REQUEST",
        "Export format must be 'xlsx', 'csv', or 'tally-xml'."
      );
    }

    await connectToDatabase();
    const run = await AuditRunModel.findById(auditRunId).lean();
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
      .sort({ createdAt: 1 })
      .lean();

    const safeTitle = sanitizeDownloadFilename(run.title).replace(/\s+/g, "_");

    if (format === "tally-xml") {
      const xmlBuffer = buildTallyPurchaseXmlBuffer(run.title, invoices);
      await recordAuditLog({
        userId: session.userId,
        clientId: run.clientId ? run.clientId.toString() : null,
        entityType: "EXPORT",
        entityId: auditRunId,
        action: "REPORT_EXPORTED",
        summary: `Exported Tally Prime XML vouchers for "${run.title}" (${invoices.length} invoices)`,
        metadata: { format: "tally-xml", invoiceCount: invoices.length },
      });
      return new NextResponse(new Uint8Array(xmlBuffer), {
        status: 200,
        headers: {
          "Content-Type": "application/xml; charset=utf-8",
          "Content-Length": String(xmlBuffer.byteLength),
          "Content-Disposition": `attachment; filename="${safeTitle}_Tally_Vouchers.xml"`,
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "private, no-store",
        },
      });
    }

    if (format === "csv") {
      const csvBuffer = buildAuditCsvBuffer(invoices);
      await recordAuditLog({
        userId: session.userId,
        clientId: run.clientId ? run.clientId.toString() : null,
        entityType: "EXPORT",
        entityId: auditRunId,
        action: "REPORT_EXPORTED",
        summary: `Exported CSV report for "${run.title}" (${invoices.length} invoices)`,
        metadata: { format: "csv", invoiceCount: invoices.length },
      });
      return new NextResponse(new Uint8Array(csvBuffer), {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Length": String(csvBuffer.byteLength),
          "Content-Disposition": `attachment; filename="${safeTitle}_Audit_Report.csv"`,
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "private, no-store",
        },
      });
    }

    const xlsxBuffer = await buildAuditExcelBuffer(run, invoices);
    await recordAuditLog({
      userId: session.userId,
      clientId: run.clientId ? run.clientId.toString() : null,
      entityType: "EXPORT",
      entityId: auditRunId,
      action: "REPORT_EXPORTED",
      summary: `Exported CA Excel workbook for "${run.title}" (${invoices.length} invoices)`,
      metadata: { format: "xlsx", invoiceCount: invoices.length },
    });
    return new NextResponse(new Uint8Array(xlsxBuffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Length": String(xlsxBuffer.byteLength),
        "Content-Disposition": `attachment; filename="${safeTitle}_Audit_Report.xlsx"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return apiError(error.statusCode, error.code, error.message);
    }
    console.error("GET /api/audit-runs/[id]/export failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to generate export file.");
  }
}
