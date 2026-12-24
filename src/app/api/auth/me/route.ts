import { apiError, apiOk } from "@/lib/api/errors";
import { validateGstin } from "@/lib/audit/gstin";
import { AuthError, requireSessionUser } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { UpdateProfileSchema } from "@/lib/schemas/api.zod";
import { UserModel } from "@/models/User";

export async function GET() {
  try {
    const session = await requireSessionUser();
    await connectToDatabase();

    const user = await UserModel.findById(session.userId).select("-passwordHash").lean();
    if (!user) {
      return apiError(401, "UNAUTHORIZED", "User session is no longer valid.");
    }

    return apiOk({
      user: {
        id: user._id.toString(),
        name: user.name,
        email: user.email,
        role: user.role,
        businessName: user.businessName,
        businessGstin: user.businessGstin,
      },
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return apiError(error.statusCode, error.code, error.message);
    }
    console.error("GET /api/auth/me failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to load profile.");
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await requireSessionUser();
    const body = await request.json().catch(() => null);
    const parsed = UpdateProfileSchema.safeParse(body);

    if (!parsed.success) {
      return apiError(400, "BAD_REQUEST", "Invalid profile update payload.", parsed.error.flatten());
    }

    if (parsed.data.businessGstin) {
      const gstinCheck = validateGstin(parsed.data.businessGstin);
      if (!gstinCheck.isValid) {
        return apiError(
          422,
          "UNPROCESSABLE_ENTITY",
          `Invalid business GSTIN (${gstinCheck.reason ?? "INVALID_FORMAT"}).`
        );
      }
    }

    await connectToDatabase();

    const updateFields: Record<string, unknown> = {};
    if (parsed.data.name !== undefined) updateFields.name = parsed.data.name;
    if (parsed.data.businessName !== undefined) updateFields.businessName = parsed.data.businessName;
    if (parsed.data.businessGstin !== undefined) updateFields.businessGstin = parsed.data.businessGstin;

    const updated = await UserModel.findByIdAndUpdate(
      session.userId,
      { $set: updateFields },
      { new: true }
    )
      .select("-passwordHash")
      .lean();

    if (!updated) {
      return apiError(404, "NOT_FOUND", "User account not found.");
    }

    return apiOk({
      user: {
        id: updated._id.toString(),
        name: updated.name,
        email: updated.email,
        role: updated.role,
        businessName: updated.businessName,
        businessGstin: updated.businessGstin,
      },
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return apiError(error.statusCode, error.code, error.message);
    }
    console.error("PATCH /api/auth/me failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to update profile.");
  }
}
