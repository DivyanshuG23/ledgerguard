import { isValidObjectId } from "mongoose";
import { apiError, apiOk } from "@/lib/api/errors";
import { recordAuditLog } from "@/lib/audit/activityLogger";
import { validateGstin } from "@/lib/audit/gstin";
import { AuthError, requireSessionUser } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { UpdateClientSchema } from "@/lib/schemas/api.zod";
import { AuditRunModel } from "@/models/AuditRun";
import { ClientModel } from "@/models/Client";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSessionUser();
    const { id } = await context.params;
    if (!isValidObjectId(id)) {
      return apiError(400, "BAD_REQUEST", "Invalid client ID.");
    }

    const body = await request.json().catch(() => null);
    const parsed = UpdateClientSchema.safeParse(body);
    if (!parsed.success) {
      return apiError(400, "BAD_REQUEST", "Invalid client update payload.", parsed.error.flatten());
    }

    await connectToDatabase();
    const client = await ClientModel.findById(id);
    if (!client) {
      return apiError(404, "NOT_FOUND", "Client not found.");
    }
    if (client.userId.toString() !== session.userId) {
      return apiError(403, "FORBIDDEN", "You do not have access to this client.");
    }

    if (parsed.data.gstin !== undefined) {
      if (parsed.data.gstin) {
        const check = validateGstin(parsed.data.gstin);
        if (!check.isValid) {
          return apiError(
            422,
            "UNPROCESSABLE_ENTITY",
            `Invalid client GSTIN (${check.reason ?? "INVALID_FORMAT"}).`
          );
        }
        client.gstin = check.normalized;
        client.stateCode = check.stateCode;
      } else {
        client.gstin = null;
        client.stateCode = null;
      }
    }

    if (parsed.data.name !== undefined) client.name = parsed.data.name;
    if (parsed.data.contactPerson !== undefined) {
      client.contactPerson = parsed.data.contactPerson;
    }
    if (parsed.data.email !== undefined) client.email = parsed.data.email;
    if (parsed.data.notes !== undefined) client.notes = parsed.data.notes;

    await client.save();

    await recordAuditLog({
      userId: session.userId,
      clientId: client._id.toString(),
      entityType: "CLIENT",
      entityId: client._id.toString(),
      action: "CLIENT_UPDATED",
      summary: `Updated client profile "${client.name}".`,
    });

    return apiOk({
      client: {
        id: client._id.toString(),
        name: client.name,
        gstin: client.gstin,
        stateCode: client.stateCode,
        contactPerson: client.contactPerson,
        email: client.email,
        notes: client.notes,
      },
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return apiError(error.statusCode, error.code, error.message);
    }
    console.error("PATCH /api/clients/[id] failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to update client.");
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
    const client = await ClientModel.findById(id).select("userId name").lean();
    if (!client) {
      return apiError(404, "NOT_FOUND", "Client not found.");
    }
    if (client.userId.toString() !== session.userId) {
      return apiError(403, "FORBIDDEN", "You do not have access to this client.");
    }

    // Detach audit runs safely instead of deleting historical compliance records
    await AuditRunModel.updateMany(
      { userId: session.userId, clientId: id },
      { $set: { clientId: null } }
    );
    await ClientModel.deleteOne({ _id: id, userId: session.userId });

    await recordAuditLog({
      userId: session.userId,
      entityType: "CLIENT",
      entityId: id,
      action: "CLIENT_DELETED",
      summary: `Removed client "${client.name}" (audit runs preserved).`,
    });

    return apiOk({ deleted: true });
  } catch (error) {
    if (error instanceof AuthError) {
      return apiError(error.statusCode, error.code, error.message);
    }
    console.error("DELETE /api/clients/[id] failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to delete client.");
  }
}
