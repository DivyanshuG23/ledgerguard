import { apiError, apiOk } from "@/lib/api/errors";
import { AuthError, requireSessionUser } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { AuditLogModel } from "@/models/AuditLog";

export async function GET() {
  try {
    const session = await requireSessionUser();
    await connectToDatabase();

    const logs = await AuditLogModel.find({ userId: session.userId })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    return apiOk({
      logs: logs.map((log) => ({
        id: log._id.toString(),
        clientId: log.clientId ? log.clientId.toString() : null,
        entityType: log.entityType,
        entityId: log.entityId,
        action: log.action,
        summary: log.summary,
        createdAt: log.createdAt,
      })),
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return apiError(error.statusCode, error.code, error.message);
    }
    console.error("GET /api/activity failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to load activity log.");
  }
}
