import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { recordAuditLog } from "@/lib/audit/activityLogger";
import { attachSessionCookie, signSessionToken } from "@/lib/auth";
import { connectToDatabase } from "@/lib/db";
import { getEnv } from "@/lib/env";
import {
  exchangeGoogleCodeAndVerifyIdToken,
  GOOGLE_OAUTH_COOKIE_NAME,
  GoogleOAuthError,
  resolveOAuthOrigin,
  verifyGoogleOAuthCookie,
} from "@/lib/googleOAuth";
import { enforceRateLimit } from "@/lib/security/rateLimiter";
import { UserModel } from "@/models/User";

function redirectWithOAuthError(origin: string, code: string): NextResponse {
  const target = new URL(`/login?error=${encodeURIComponent(code)}`, origin);
  const res = NextResponse.redirect(target);
  res.cookies.delete(GOOGLE_OAUTH_COOKIE_NAME);
  return res;
}

export async function GET(request: Request) {
  const env = getEnv();
  const origin = resolveOAuthOrigin(request, env.APP_URL);

  const rateLimited = enforceRateLimit({
    request,
    bucket: "auth-google-callback",
    maxRequests: 30,
    windowMs: 60_000,
  });
  if (rateLimited) return rateLimited;

  const url = new URL(request.url);
  const oauthError = url.searchParams.get("error");
  if (oauthError) {
    return redirectWithOAuthError(
      origin,
      oauthError === "access_denied" ? "google_cancelled" : "google_oauth_failed"
    );
  }

  const code = url.searchParams.get("code")?.trim();
  const state = url.searchParams.get("state")?.trim();
  if (!code || !state) {
    return redirectWithOAuthError(origin, "google_invalid_callback");
  }

  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    return redirectWithOAuthError(origin, "google_not_configured");
  }

  const cookieStore = await cookies();
  const rawStateCookie = cookieStore.get(GOOGLE_OAUTH_COOKIE_NAME)?.value ?? "";
  const verifiedCookie = await verifyGoogleOAuthCookie(rawStateCookie);

  if (!verifiedCookie || verifiedCookie.state !== state) {
    return redirectWithOAuthError(origin, "google_state_mismatch");
  }

  try {
    const profile = await exchangeGoogleCodeAndVerifyIdToken({
      code,
      codeVerifier: verifiedCookie.codeVerifier,
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
      redirectUri: `${origin}/api/auth/google/callback`,
    });

    await connectToDatabase();

    let user = await UserModel.findOne({ email: profile.email });
    let isNewAccount = false;

    if (!user) {
      isNewAccount = true;
      const firstName = profile.name.split(/\s+/)[0] || "Audit";
      user = await UserModel.create({
        name: profile.name,
        email: profile.email,
        passwordHash: null,
        authProvider: "google",
        googleId: profile.googleId,
        avatarUrl: profile.avatarUrl,
        role: "admin",
        businessName: `${firstName}'s GST Workspace`.slice(0, 120),
        businessGstin: null,
      });
    } else if (!user.googleId || (profile.avatarUrl && !user.avatarUrl)) {
      user.googleId = user.googleId ?? profile.googleId;
      if (profile.avatarUrl && !user.avatarUrl) {
        user.avatarUrl = profile.avatarUrl;
      }
      await user.save();
    }

    const sessionToken = await signSessionToken({
      userId: user._id.toString(),
      email: user.email,
      role: user.role,
    });

    await recordAuditLog({
      userId: user._id.toString(),
      entityType: "AUTH",
      entityId: user._id.toString(),
      action: isNewAccount ? "GOOGLE_WORKSPACE_CREATED" : "GOOGLE_SIGN_IN",
      summary: isNewAccount
        ? `Created workspace for ${user.email} via Continue with Google.`
        : `Signed in ${user.email} via Continue with Google.`,
    });

    const response = NextResponse.redirect(new URL(verifiedCookie.nextPath, origin));
    response.cookies.delete(GOOGLE_OAUTH_COOKIE_NAME);
    return attachSessionCookie(response, sessionToken);
  } catch (err) {
    if (err instanceof GoogleOAuthError) {
      return redirectWithOAuthError(origin, err.code);
    }
    console.error("GET /api/auth/google/callback failed:", err);
    return redirectWithOAuthError(origin, "google_oauth_failed");
  }
}
