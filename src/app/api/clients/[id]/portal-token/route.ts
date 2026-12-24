import { isValidObjectId } from "mongoose";
import { apiError, apiOk } from "@/lib/api/errors";
import { recordAuditLog } from "@/lib/audit/activityLogger";
import { AuthError, requireSessionUser } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import {
  ensureClientPortalAuditRun,
  generatePortalToken,
} from "@/lib/portal/portalHelper";
import { ClientModel } from "@/models/Client";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSessionUser();
    const { id } = await context.params;

    if (!isValidObjectId(id)) {
      return apiError(400, "BAD_REQUEST", "Invalid client ID.");
    }

    await connectToDatabase();
    const client = await ClientModel.findById(id);
    if (!client) {
      return apiError(404, "NOT_FOUND", "Client not found.");
    }
    if (client.userId.toString() !== session.userId) {
      return apiError(403, "FORBIDDEN", "You do not have access to this client.");
    }

    const { rawToken, tokenHash } = generatePortalToken();
    client.portalTokenHash = tokenHash;
    client.portalTokenEnabled = true;
    await client.save();

    const targetRun = await ensureClientPortalAuditRun(client);

    const origin =
      request.headers.get("origin") ??
      `${request.headers.get("x-forwarded-proto") ?? "http"}://${
        request.headers.get("host") ?? "localhost:3000"
      }`;
    const portalPath = `/portal/${rawToken}`;

    await recordAuditLog({
      userId: session.userId,
      clientId: client._id.toString(),
      entityType: "CLIENT",
      entityId: client._id.toString(),
      action: "PORTAL_LINK_GENERATED",
      summary: `Generated scoped Magic Upload Portal link for "${client.name}".`,
    });

    return apiOk({
      portalPath,
      portalUrl: `${origin}${portalPath}`,
      runId: targetRun._id.toString(),
      portalTokenEnabled: true,
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return apiError(error.statusCode, error.code, error.message);
    }
    console.error("POST /api/clients/[id]/portal-token failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to generate portal link.");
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
      return apiError(400, "BAD_REQUEST", "Invalid client ID.");
    }

    await connectToDatabase();
    const client = await ClientModel.findById(id);
    if (!client) {
      return apiError(404, "NOT_FOUND", "Client not found.");
    }
    if (client.userId.toString() !== session.userId) {
      return apiError(403, "FORBIDDEN", "You do not have access to this client.");
    }

    client.portalTokenHash = null;
    client.portalTokenEnabled = false;
    await client.save();

    await recordAuditLog({
      userId: session.userId,
      clientId: client._id.toString(),
      entityType: "CLIENT",
      entityId: client._id.toString(),
      action: "PORTAL_LINK_REVOKED",
      summary: `Revoked Magic Upload Portal link for "${client.name}".`,
    });

    return apiOk({ revoked: true, portalTokenEnabled: false });
  } catch (error) {
    if (error instanceof AuthError) {
      return apiError(error.statusCode, error.code, error.message);
    }
    console.error("DELETE /api/clients/[id]/portal-token failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to revoke portal link.");
  }
}
