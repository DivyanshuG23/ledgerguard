import mongoose, { Schema, type HydratedDocument, type Model, type Types } from "mongoose";

export type AuditRunStatus =
  | "draft"
  | "processing"
  | "completed"
  | "completed_with_errors";

export interface IReconciliationSummary {
  uploadedSheetName: string | null;
  matchedCount: number;
  mismatchCount: number;
  unmatchedCount: number;
}

export interface IGstr2bSummary {
  uploadedSheetName: string | null;
  matchedCount: number;
  mismatchCount: number;
  missingIn2bCount: number;
}

export interface IAuditRun {
  userId: Types.ObjectId;
  clientId: Types.ObjectId | null;
  title: string;
  financialPeriod: string | null;
  businessGstinSnapshot: string | null;
  totalInvoices: number;
  verifiedCount: number;
  warningCount: number;
  flaggedCount: number;
  totalTaxableAmount: number;
  totalGstAmount: number;
  totalDiscrepancyAmount: number;
  status: AuditRunStatus;
  reconciliationSummary: IReconciliationSummary;
  gstr2bSummary: IGstr2bSummary;
  createdAt: Date;
  updatedAt: Date;
}

export type AuditRunDocument = HydratedDocument<IAuditRun>;

const ReconciliationSummarySchema = new Schema<IReconciliationSummary>(
  {
    uploadedSheetName: { type: String, default: null },
    matchedCount: { type: Number, default: 0, min: 0 },
    mismatchCount: { type: Number, default: 0, min: 0 },
    unmatchedCount: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const Gstr2bSummarySchema = new Schema<IGstr2bSummary>(
  {
    uploadedSheetName: { type: String, default: null },
    matchedCount: { type: Number, default: 0, min: 0 },
    mismatchCount: { type: Number, default: 0, min: 0 },
    missingIn2bCount: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const AuditRunSchema = new Schema<IAuditRun>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    clientId: {
      type: Schema.Types.ObjectId,
      ref: "Client",
      default: null,
      index: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    financialPeriod: { type: String, default: null, trim: true },
    businessGstinSnapshot: {
      type: String,
      default: null,
      uppercase: true,
      trim: true,
    },
    totalInvoices: { type: Number, default: 0, min: 0 },
    verifiedCount: { type: Number, default: 0, min: 0 },
    warningCount: { type: Number, default: 0, min: 0 },
    flaggedCount: { type: Number, default: 0, min: 0 },
    totalTaxableAmount: { type: Number, default: 0, min: 0 },
    totalGstAmount: { type: Number, default: 0, min: 0 },
    totalDiscrepancyAmount: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ["draft", "processing", "completed", "completed_with_errors"],
      default: "draft",
      required: true,
    },
    reconciliationSummary: {
      type: ReconciliationSummarySchema,
      default: () => ({
        uploadedSheetName: null,
        matchedCount: 0,
        mismatchCount: 0,
        unmatchedCount: 0,
      }),
    },
    gstr2bSummary: {
      type: Gstr2bSummarySchema,
      default: () => ({
        uploadedSheetName: null,
        matchedCount: 0,
        mismatchCount: 0,
        missingIn2bCount: 0,
      }),
    },
  },
  {
    collection: "audit_runs",
    timestamps: true,
  }
);

AuditRunSchema.index({ userId: 1, createdAt: -1 });

export const AuditRunModel: Model<IAuditRun> =
  (mongoose.models.AuditRun as Model<IAuditRun> | undefined) ??
  mongoose.model<IAuditRun>("AuditRun", AuditRunSchema);
