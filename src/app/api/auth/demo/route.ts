import { apiError, apiOk } from "@/lib/api/errors";
import { attachSessionCookie, signSessionToken } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { createSeededDemoWorkspace } from "@/lib/demo/seedDemoWorkspace";
import { enforceRateLimit } from "@/lib/security/rateLimiter";

export async function POST(request: Request) {
  try {
    const rateLimited = enforceRateLimit({
      request,
      bucket: "auth-demo",
      maxRequests: 8,
      windowMs: 60_000,
    });
    if (rateLimited) return rateLimited;
    await connectToDatabase();
    const demo = await createSeededDemoWorkspace();

    const token = await signSessionToken({
      userId: demo.userId,
      email: demo.email,
      role: demo.role,
    });

    const response = apiOk(
      {
        success: true,
        redirectTo: "/dashboard",
      },
      201
    );

    return attachSessionCookie(response, token);
  } catch (error) {
    console.error("POST /api/auth/demo failed:", error);
    return apiError(
      500,
      "INTERNAL_ERROR",
      "Unable to launch demo workspace. Check MongoDB connection."
    );
  }
}
