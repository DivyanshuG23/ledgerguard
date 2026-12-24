import { isValidObjectId } from "mongoose";
import { apiError, apiOk } from "@/lib/api/errors";
import { recordAuditLog } from "@/lib/audit/activityLogger";
import { validateGstin } from "@/lib/audit/gstin";
import { AuthError, requireSessionUser } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { roundCurrency } from "@/lib/format";
import { CreateAuditRunSchema } from "@/lib/schemas/api.zod";
import { AuditRunModel } from "@/models/AuditRun";
import { ClientModel } from "@/models/Client";
import { UserModel } from "@/models/User";

export async function GET(request: Request) {
  try {
    const session = await requireSessionUser();
    await connectToDatabase();

    const url = new URL(request.url);
    const clientIdParam = url.searchParams.get("clientId")?.trim();
    const filter: Record<string, unknown> = { userId: session.userId };
    if (clientIdParam && isValidObjectId(clientIdParam)) {
      filter.clientId = clientIdParam;
    }

    const runs = await AuditRunModel.find(filter)
      .sort({ createdAt: -1 })
      .lean();

    let totalInvoices = 0;
    let verifiedCount = 0;
    let warningCount = 0;
    let flaggedCount = 0;
    let totalDiscrepancyAmount = 0;

    for (const run of runs) {
      totalInvoices += run.totalInvoices;
      verifiedCount += run.verifiedCount;
      warningCount += run.warningCount;
      flaggedCount += run.flaggedCount;
      totalDiscrepancyAmount += run.totalDiscrepancyAmount;
    }

    return apiOk({
      runs: runs.map((run) => ({
        id: run._id.toString(),
        clientId: run.clientId ? run.clientId.toString() : null,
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
      })),
      kpis: {
        totalRuns: runs.length,
        totalInvoices,
        verifiedCount,
        warningCount,
        flaggedCount,
        totalDiscrepancyAmount: roundCurrency(totalDiscrepancyAmount),
      },
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return apiError(error.statusCode, error.code, error.message);
    }
    console.error("GET /api/audit-runs failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to load audit runs.");
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireSessionUser();
    const body = await request.json().catch(() => null);
    const parsed = CreateAuditRunSchema.safeParse(body);

    if (!parsed.success) {
      return apiError(400, "BAD_REQUEST", "Invalid audit run payload.", parsed.error.flatten());
    }

    let businessGstinSnapshot = parsed.data.businessGstinSnapshot ?? null;
    if (businessGstinSnapshot) {
      const check = validateGstin(businessGstinSnapshot);
      if (!check.isValid) {
        return apiError(
          422,
          "UNPROCESSABLE_ENTITY",
          `Invalid business GSTIN (${check.reason ?? "INVALID_FORMAT"}).`
        );
      }
      businessGstinSnapshot = check.normalized;
    }

    await connectToDatabase();

    let resolvedClientId: string | null = null;
    if (parsed.data.clientId) {
      if (!isValidObjectId(parsed.data.clientId)) {
        return apiError(400, "BAD_REQUEST", "Invalid clientId.");
      }
      const client = await ClientModel.findById(parsed.data.clientId)
        .select("userId gstin")
        .lean();
      if (!client) {
        return apiError(404, "NOT_FOUND", "Client workspace not found.");
      }
      if (client.userId.toString() !== session.userId) {
        return apiError(403, "FORBIDDEN", "You do not have access to this client.");
      }
      resolvedClientId = parsed.data.clientId;
      if (!businessGstinSnapshot && client.gstin) {
        businessGstinSnapshot = client.gstin;
      }
    }

    if (!businessGstinSnapshot) {
      const user = await UserModel.findById(session.userId)
        .select("businessGstin")
        .lean();
      businessGstinSnapshot = user?.businessGstin ?? null;
    }

    const run = await AuditRunModel.create({
      userId: session.userId,
      clientId: resolvedClientId,
      title: parsed.data.title,
      financialPeriod: parsed.data.financialPeriod ?? null,
      businessGstinSnapshot,
      status: "draft",
    });

    await recordAuditLog({
      userId: session.userId,
      clientId: resolvedClientId,
      entityType: "AUDIT_RUN",
      entityId: run._id.toString(),
      action: "RUN_CREATED",
      summary: `Created audit run "${run.title}".`,
    });

    return apiOk(
      {
        run: {
          id: run._id.toString(),
          clientId: run.clientId ? run.clientId.toString() : null,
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
      },
      201
    );
  } catch (error) {
    if (error instanceof AuthError) {
      return apiError(error.statusCode, error.code, error.message);
    }
    console.error("POST /api/audit-runs failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to create audit run.");
  }
}
