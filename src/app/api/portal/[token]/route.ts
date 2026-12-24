import { apiError, apiOk } from "@/lib/api/errors";
import { connectToDatabase } from "@/lib/db";
import { resolvePortalClientByToken } from "@/lib/portal/portalHelper";
import { enforceRateLimit } from "@/lib/security/rateLimiter";

export async function GET(
  request: Request,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const rateLimited = enforceRateLimit({
      request,
      bucket: "portal-meta",
      maxRequests: 60,
      windowMs: 60_000,
    });
    if (rateLimited) return rateLimited;

    const { token } = await context.params;
    await connectToDatabase();

    const resolved = await resolvePortalClientByToken(token);
    if (!resolved) {
      return apiError(404, "NOT_FOUND", "This client upload portal link is invalid or revoked.");
    }

    // Strict Principle of Least Privilege: only return display names, zero financial records.
    return apiOk({
      clientName: resolved.client.name,
      firmName: resolved.firmName,
      portalEnabled: true,
    });
  } catch (error) {
    console.error("GET /api/portal/[token] failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to verify portal link.");
  }
}
