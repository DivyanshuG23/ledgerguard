import mongoose, { Schema, type HydratedDocument, type Model, type Types } from "mongoose";

export interface IClient {
  userId: Types.ObjectId;
  name: string;
  gstin: string | null;
  stateCode: string | null;
  contactPerson: string | null;
  email: string | null;
  notes: string;
  portalTokenHash: string | null;
  portalTokenEnabled: boolean;
  portalDefaultRunId: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

export type ClientDocument = HydratedDocument<IClient>;

const ClientSchema = new Schema<IClient>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    gstin: { type: String, default: null, uppercase: true, trim: true },
    stateCode: { type: String, default: null },
    contactPerson: { type: String, default: null, trim: true, maxlength: 100 },
    email: { type: String, default: null, lowercase: true, trim: true },
    notes: { type: String, default: "", maxlength: 1000 },
    portalTokenHash: { type: String, default: null },
    portalTokenEnabled: { type: Boolean, default: false },
    portalDefaultRunId: { type: Schema.Types.ObjectId, ref: "AuditRun", default: null },
  },
  {
    collection: "clients",
    timestamps: true,
  }
);

ClientSchema.index({ userId: 1, name: 1 });
ClientSchema.index({ userId: 1, gstin: 1 });
ClientSchema.index({ portalTokenHash: 1 }, { sparse: true });

export const ClientModel: Model<IClient> =
  (mongoose.models.Client as Model<IClient> | undefined) ??
  mongoose.model<IClient>("Client", ClientSchema);
