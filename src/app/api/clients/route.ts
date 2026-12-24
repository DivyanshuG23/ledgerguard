import { apiError, apiOk } from "@/lib/api/errors";
import { recordAuditLog } from "@/lib/audit/activityLogger";
import { validateGstin } from "@/lib/audit/gstin";
import { AuthError, requireSessionUser } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { CreateClientSchema } from "@/lib/schemas/api.zod";
import { AuditRunModel } from "@/models/AuditRun";
import { ClientModel } from "@/models/Client";

export async function GET() {
  try {
    const session = await requireSessionUser();
    await connectToDatabase();

    const [clients, runs] = await Promise.all([
      ClientModel.find({ userId: session.userId }).sort({ name: 1 }).lean(),
      AuditRunModel.find({ userId: session.userId, clientId: { $ne: null } })
        .select("clientId totalInvoices flaggedCount totalDiscrepancyAmount")
        .lean(),
    ]);

    const statsByClient = new Map<
      string,
      { runCount: number; invoiceCount: number; flaggedCount: number }
    >();

    for (const run of runs) {
      const cid = run.clientId?.toString();
      if (!cid) continue;
      const prev = statsByClient.get(cid) ?? {
        runCount: 0,
        invoiceCount: 0,
        flaggedCount: 0,
      };
      prev.runCount += 1;
      prev.invoiceCount += run.totalInvoices;
      prev.flaggedCount += run.flaggedCount;
      statsByClient.set(cid, prev);
    }

    return apiOk({
      clients: clients.map((c) => {
        const id = c._id.toString();
        const stats = statsByClient.get(id) ?? {
          runCount: 0,
          invoiceCount: 0,
          flaggedCount: 0,
        };
        return {
          id,
          name: c.name,
          gstin: c.gstin,
          stateCode: c.stateCode,
          contactPerson: c.contactPerson,
          email: c.email,
          notes: c.notes,
          portalTokenEnabled: Boolean(c.portalTokenEnabled),
          runCount: stats.runCount,
          invoiceCount: stats.invoiceCount,
          flaggedCount: stats.flaggedCount,
          createdAt: c.createdAt,
        };
      }),
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return apiError(error.statusCode, error.code, error.message);
    }
    console.error("GET /api/clients failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to load client profiles.");
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireSessionUser();
    const body = await request.json().catch(() => null);
    const parsed = CreateClientSchema.safeParse(body);

    if (!parsed.success) {
      return apiError(400, "BAD_REQUEST", "Invalid client payload.", parsed.error.flatten());
    }

    let normalizedGstin: string | null = null;
    let stateCode: string | null = null;

    if (parsed.data.gstin) {
      const check = validateGstin(parsed.data.gstin);
      if (!check.isValid) {
        return apiError(
          422,
          "UNPROCESSABLE_ENTITY",
          `Invalid client GSTIN (${check.reason ?? "INVALID_FORMAT"}).`
        );
      }
      normalizedGstin = check.normalized;
      stateCode = check.stateCode;
    }

    await connectToDatabase();

    const created = await ClientModel.create({
      userId: session.userId,
      name: parsed.data.name,
      gstin: normalizedGstin,
      stateCode,
      contactPerson: parsed.data.contactPerson,
      email: parsed.data.email,
      notes: parsed.data.notes,
    });

    await recordAuditLog({
      userId: session.userId,
      clientId: created._id.toString(),
      entityType: "CLIENT",
      entityId: created._id.toString(),
      action: "CLIENT_CREATED",
      summary: `Created client workspace "${created.name}"${normalizedGstin ? ` (${normalizedGstin})` : ""}.`,
    });

    return apiOk(
      {
        client: {
          id: created._id.toString(),
          name: created.name,
          gstin: created.gstin,
          stateCode: created.stateCode,
          contactPerson: created.contactPerson,
          email: created.email,
          notes: created.notes,
          runCount: 0,
          invoiceCount: 0,
          flaggedCount: 0,
          createdAt: created.createdAt,
        },
      },
      201
    );
  } catch (error) {
    if (error instanceof AuthError) {
      return apiError(error.statusCode, error.code, error.message);
    }
    console.error("POST /api/clients failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to create client.");
  }
}
