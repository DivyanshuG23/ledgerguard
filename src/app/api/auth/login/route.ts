import { apiError, apiOk } from "@/lib/api/errors";
import { attachSessionCookie, signSessionToken, verifyPassword } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { LoginSchema } from "@/lib/schemas/api.zod";
import { enforceRateLimit } from "@/lib/security/rateLimiter";
import { UserModel } from "@/models/User";

export async function POST(request: Request) {
  try {
    const rateLimited = enforceRateLimit({
      request,
      bucket: "auth-login",
      maxRequests: 20,
      windowMs: 60_000,
    });
    if (rateLimited) return rateLimited;
    const body = await request.json().catch(() => null);
    const parsed = LoginSchema.safeParse(body);
    if (!parsed.success) {
      return apiError(400, "BAD_REQUEST", "Invalid login credentials format.", parsed.error.flatten());
    }

    const { email, password } = parsed.data;
    await connectToDatabase();

    const user = await UserModel.findOne({ email });
    if (!user) {
      return apiError(401, "UNAUTHORIZED", "Invalid email or password.");
    }

    if (!user.passwordHash) {
      return apiError(
        401,
        "UNAUTHORIZED",
        "This workspace uses Google Sign-In. Please click Continue with Google."
      );
    }

    const isPasswordValid = await verifyPassword(password, user.passwordHash);
    if (!isPasswordValid) {
      return apiError(401, "UNAUTHORIZED", "Invalid email or password.");
    }

    const token = await signSessionToken({
      userId: user._id.toString(),
      email: user.email,
      role: user.role,
    });

    const response = apiOk({
      user: {
        id: user._id.toString(),
        name: user.name,
        email: user.email,
        role: user.role,
        businessName: user.businessName,
        businessGstin: user.businessGstin,
      },
    });

    return attachSessionCookie(response, token);
  } catch (error) {
    console.error("POST /api/auth/login failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to authenticate right now.");
  }
}
