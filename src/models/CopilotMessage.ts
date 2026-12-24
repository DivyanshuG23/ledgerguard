import mongoose, { Schema, type HydratedDocument, type Model, type Types } from "mongoose";

export interface ICopilotSuggestedAction {
  label: string;
  href: string;
}

export interface ICopilotMessage {
  userId: Types.ObjectId;
  role: "user" | "assistant";
  content: string;
  routePath: string;
  suggestedActions: ICopilotSuggestedAction[];
  createdAt: Date;
  updatedAt: Date;
}

export type CopilotMessageDocument = HydratedDocument<ICopilotMessage>;

const SuggestedActionSchema = new Schema<ICopilotSuggestedAction>(
  {
    label: { type: String, required: true, maxlength: 60 },
    href: { type: String, required: true, maxlength: 300 },
  },
  { _id: false }
);

const CopilotMessageSchema = new Schema<ICopilotMessage>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    role: { type: String, enum: ["user", "assistant"], required: true },
    content: { type: String, required: true, maxlength: 6000 },
    routePath: { type: String, default: "/dashboard", maxlength: 300 },
    suggestedActions: { type: [SuggestedActionSchema], default: [] },
  },
  {
    collection: "copilot_messages",
    timestamps: true,
  }
);

CopilotMessageSchema.index({ userId: 1, createdAt: -1 });

export const CopilotMessageModel: Model<ICopilotMessage> =
  (mongoose.models.CopilotMessage as Model<ICopilotMessage> | undefined) ??
  mongoose.model<ICopilotMessage>("CopilotMessage", CopilotMessageSchema);
