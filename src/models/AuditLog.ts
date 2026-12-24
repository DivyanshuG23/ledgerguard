import mongoose, { Schema, type HydratedDocument, type Model, type Types } from "mongoose";

export type AuditLogEntityType =
  | "CLIENT"
  | "AUDIT_RUN"
  | "INVOICE"
  | "EXPORT"
  | "AUTH";

export interface IAuditLog {
  userId: Types.ObjectId;
  clientId: Types.ObjectId | null;
  entityType: AuditLogEntityType;
  entityId: string | null;
  action: string;
  summary: string;
  metadata: Record<string, unknown> | null;
  createdAt: Date;
  updatedAt: Date;
}

export type AuditLogDocument = HydratedDocument<IAuditLog>;

const AuditLogSchema = new Schema<IAuditLog>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    clientId: { type: Schema.Types.ObjectId, ref: "Client", default: null },
    entityType: {
      type: String,
      enum: ["CLIENT", "AUDIT_RUN", "INVOICE", "EXPORT", "AUTH"],
      required: true,
    },
    entityId: { type: String, default: null },
    action: { type: String, required: true, trim: true, maxlength: 80 },
    summary: { type: String, required: true, trim: true, maxlength: 400 },
    metadata: { type: Schema.Types.Mixed, default: null },
  },
  {
    collection: "audit_logs",
    timestamps: true,
  }
);

AuditLogSchema.index({ userId: 1, createdAt: -1 });

export const AuditLogModel: Model<IAuditLog> =
  (mongoose.models.AuditLog as Model<IAuditLog> | undefined) ??
  mongoose.model<IAuditLog>("AuditLog", AuditLogSchema);
