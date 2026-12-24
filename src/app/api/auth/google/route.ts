import { NextResponse } from "next/server";
import { getEnv } from "@/lib/env";
import {
  buildGoogleAuthorizeUrl,
  createPkceChallengePair,
  GOOGLE_OAUTH_COOKIE_NAME,
  resolveOAuthOrigin,
  sanitizeOAuthNextPath,
  signGoogleOAuthCookie,
} from "@/lib/googleOAuth";
import { enforceRateLimit } from "@/lib/security/rateLimiter";

export async function GET(request: Request) {
  const rateLimited = enforceRateLimit({
    request,
    bucket: "auth-google-start",
    maxRequests: 30,
    windowMs: 60_000,
  });
  if (rateLimited) return rateLimited;

  const env = getEnv();
  const origin = resolveOAuthOrigin(request, env.APP_URL);
  const url = new URL(request.url);
  const nextPath = sanitizeOAuthNextPath(url.searchParams.get("next"));

  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    return NextResponse.redirect(new URL("/login?error=google_not_configured", origin));
  }

  const { state, codeVerifier, codeChallenge } = createPkceChallengePair();
  const redirectUri = `${origin}/api/auth/google/callback`;

  let signedOAuthToken: string;
  try {
    signedOAuthToken = await signGoogleOAuthCookie({
      state,
      codeVerifier,
      nextPath,
    });
  } catch (err) {
    console.error("Failed to sign Google OAuth state cookie:", err);
    return NextResponse.redirect(new URL("/login?error=google_oauth_failed", origin));
  }

  const authorizeUrl = buildGoogleAuthorizeUrl({
    clientId: env.GOOGLE_CLIENT_ID,
    redirectUri,
    state,
    codeChallenge,
  });

  const response = NextResponse.redirect(authorizeUrl);
  response.cookies.set(GOOGLE_OAUTH_COOKIE_NAME, signedOAuthToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 10,
  });

  return response;
}
