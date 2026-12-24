import mongoose, { Schema, type HydratedDocument, type Model } from "mongoose";

export type UserRole = "admin" | "accountant";
export type AuthProvider = "credentials" | "google";

export interface IUser {
  name: string;
  email: string;
  passwordHash: string | null;
  authProvider: AuthProvider;
  googleId: string | null;
  avatarUrl: string | null;
  role: UserRole;
  businessName: string;
  businessGstin: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export type UserDocument = HydratedDocument<IUser>;

const UserSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    passwordHash: { type: String, default: null },
    authProvider: {
      type: String,
      enum: ["credentials", "google"],
      default: "credentials",
      required: true,
    },
    googleId: { type: String, default: null, index: true },
    avatarUrl: { type: String, default: null },
    role: {
      type: String,
      enum: ["admin", "accountant"],
      default: "accountant",
      required: true,
    },
    businessName: { type: String, required: true, trim: true, maxlength: 120 },
    businessGstin: {
      type: String,
      default: null,
      uppercase: true,
      trim: true,
    },
  },
  {
    collection: "users",
    timestamps: true,
  }
);

export const UserModel: Model<IUser> =
  (mongoose.models.User as Model<IUser> | undefined) ??
  mongoose.model<IUser>("User", UserSchema);
