import crypto from "node:crypto";
import { computeSha256 } from "@/lib/audit/hasher";
import { AuditRunModel } from "@/models/AuditRun";
import { ClientModel, type ClientDocument } from "@/models/Client";
import { UserModel } from "@/models/User";

export function generatePortalToken(): { rawToken: string; tokenHash: string } {
  const rawToken = crypto.randomBytes(24).toString("base64url");
  const tokenHash = computeSha256(Buffer.from(rawToken, "utf8"));
  return { rawToken, tokenHash };
}

export function hashPortalToken(rawToken: string): string {
  return computeSha256(Buffer.from(rawToken.trim(), "utf8"));
}

export async function resolvePortalClientByToken(rawToken: string): Promise<{
  client: ClientDocument;
  firmName: string;
} | null> {
  const trimmed = rawToken.trim();
  if (trimmed.length < 16 || trimmed.length > 128) {
    return null;
  }

  const tokenHash = hashPortalToken(trimmed);
  const client = await ClientModel.findOne({
    portalTokenHash: tokenHash,
    portalTokenEnabled: true,
  });

  if (!client) {
    return null;
  }

  const owner = await UserModel.findById(client.userId).select("businessName").lean();
  return {
    client,
    firmName: owner?.businessName ?? "LedgerGuard CA Practice",
  };
}

/**
 * Ensures an active monthly AuditRun exists for portal uploads from a client entity.
 */
export async function ensureClientPortalAuditRun(client: ClientDocument) {
  if (client.portalDefaultRunId) {
    const existing = await AuditRunModel.findOne({
      _id: client.portalDefaultRunId,
      userId: client.userId,
    });
    if (existing) {
      return existing;
    }
  }

  const now = new Date();
  const financialPeriod = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const monthLabel = new Intl.DateTimeFormat("en-IN", {
    month: "short",
    year: "numeric",
  }).format(now);

  const run = await AuditRunModel.create({
    userId: client.userId,
    clientId: client._id,
    title: `${client.name} — Portal Inbox (${monthLabel})`,
    financialPeriod,
    businessGstinSnapshot: client.gstin ?? null,
    status: "completed",
  });

  client.portalDefaultRunId = run._id;
  await client.save();

  return run;
}
