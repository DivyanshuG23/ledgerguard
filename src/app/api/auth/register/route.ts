import { apiError, apiOk } from "@/lib/api/errors";
import { validateGstin } from "@/lib/audit/gstin";
import { attachSessionCookie, hashPassword, signSessionToken } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { RegisterSchema } from "@/lib/schemas/api.zod";
import { enforceRateLimit } from "@/lib/security/rateLimiter";
import { UserModel } from "@/models/User";

export async function POST(request: Request) {
  try {
    const rateLimited = enforceRateLimit({
      request,
      bucket: "auth-register",
      maxRequests: 10,
      windowMs: 60_000,
    });
    if (rateLimited) return rateLimited;
    const body = await request.json().catch(() => null);
    const parsed = RegisterSchema.safeParse(body);
    if (!parsed.success) {
      return apiError(400, "BAD_REQUEST", "Invalid registration payload.", parsed.error.flatten());
    }

    const { name, email, password, businessName, businessGstin } = parsed.data;

    if (businessGstin) {
      const gstinCheck = validateGstin(businessGstin);
      if (!gstinCheck.isValid) {
        return apiError(
          422,
          "UNPROCESSABLE_ENTITY",
          `Invalid business GSTIN (${gstinCheck.reason ?? "INVALID_FORMAT"}).`
        );
      }
    }

    await connectToDatabase();

    const existing = await UserModel.findOne({ email }).select("_id").lean();
    if (existing) {
      return apiError(409, "CONFLICT", "An account with this email already exists.");
    }

    const passwordHash = await hashPassword(password);
    const user = await UserModel.create({
      name,
      email,
      passwordHash,
      role: "accountant",
      businessName,
      businessGstin: businessGstin ?? null,
    });

    const token = await signSessionToken({
      userId: user._id.toString(),
      email: user.email,
      role: user.role,
    });

    const response = apiOk(
      {
        user: {
          id: user._id.toString(),
          name: user.name,
          email: user.email,
          role: user.role,
          businessName: user.businessName,
          businessGstin: user.businessGstin,
        },
      },
      201
    );

    return attachSessionCookie(response, token);
  } catch (error) {
    console.error("POST /api/auth/register failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to register user right now.");
  }
}
