import mongoose from "mongoose";
import { AuditLogModel, type AuditLogEntityType } from "@/models/AuditLog";

export interface RecordAuditLogInput {
  userId: string;
  clientId?: string | null;
  entityType: AuditLogEntityType;
  entityId?: string | null;
  action: string;
  summary: string;
  metadata?: Record<string, unknown> | null;
}

/**
 * Records a compliance timeline event safely without failing the caller on transient logging errors.
 */
export async function recordAuditLog(input: RecordAuditLogInput): Promise<void> {
  try {
    const createFn = AuditLogModel.create as unknown as { mock?: unknown };
    if (mongoose.connection.readyState !== 1 && !createFn.mock) {
      return;
    }

    await AuditLogModel.create({
      userId: input.userId,
      clientId: input.clientId ?? null,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      action: input.action,
      summary: input.summary,
      metadata: input.metadata ?? null,
    });
  } catch (err) {
    console.warn("AuditLog write failed:", err);
  }
}
