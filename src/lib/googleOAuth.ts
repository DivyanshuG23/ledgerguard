import { createHash, randomBytes } from "node:crypto";
import { createRemoteJWKSet, jwtVerify, SignJWT, type JWTVerifyGetKey } from "jose";
import { requireEnvVar } from "@/lib/env";

export const GOOGLE_OAUTH_COOKIE_NAME = "lg_google_oauth";
const OAUTH_STATE_TTL_SECONDS = 60 * 10; // 10 minutes
const GOOGLE_AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";

let cachedRemoteJwks: JWTVerifyGetKey | null = null;
function getGoogleJwks(): JWTVerifyGetKey {
  if (!cachedRemoteJwks) {
    cachedRemoteJwks = createRemoteJWKSet(new URL(GOOGLE_JWKS_URL));
  }
  return cachedRemoteJwks;
}

export class GoogleOAuthError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "GoogleOAuthError";
    this.code = code;
  }
}

export function sanitizeOAuthNextPath(raw: string | null | undefined): string {
  if (!raw) return "/dashboard";
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) {
    return "/dashboard";
  }
  return trimmed;
}

/**
 * Resolves the canonical request origin behind Vercel/reverse proxies or local dev.
 */
export function resolveOAuthOrigin(request: Request, fallbackAppUrl: string): string {
  const fwdHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const fwdProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "https";
  if (fwdHost && !/[\s/@]/.test(fwdHost)) {
    return `${fwdProto}://${fwdHost}`;
  }

  try {
    return new URL(request.url).origin;
  } catch {
    return fallbackAppUrl.replace(/\/+$/, "");
  }
}

export function createPkceChallengePair(): {
  state: string;
  codeVerifier: string;
  codeChallenge: string;
} {
  const state = randomBytes(24).toString("base64url");
  const codeVerifier = randomBytes(32).toString("base64url");
  const codeChallenge = createHash("sha256").update(codeVerifier).digest("base64url");
  return { state, codeVerifier, codeChallenge };
}

export interface GoogleOAuthStatePayload {
  state: string;
  codeVerifier: string;
  nextPath: string;
}

export async function signGoogleOAuthCookie(
  payload: GoogleOAuthStatePayload,
  secretOverride?: string
): Promise<string> {
  const secret = secretOverride ?? requireEnvVar("JWT_SECRET");
  const key = new TextEncoder().encode(secret);
  return new SignJWT({
    state: payload.state,
    codeVerifier: payload.codeVerifier,
    nextPath: payload.nextPath,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${OAUTH_STATE_TTL_SECONDS}s`)
    .sign(key);
}

export async function verifyGoogleOAuthCookie(
  token: string,
  secretOverride?: string
): Promise<GoogleOAuthStatePayload | null> {
  if (!token) return null;
  try {
    const secret = secretOverride ?? requireEnvVar("JWT_SECRET");
    const key = new TextEncoder().encode(secret);
    const { payload } = await jwtVerify(token, key, { algorithms: ["HS256"] });
    if (
      typeof payload.state !== "string" ||
      typeof payload.codeVerifier !== "string" ||
      typeof payload.nextPath !== "string"
    ) {
      return null;
    }
    return {
      state: payload.state,
      codeVerifier: payload.codeVerifier,
      nextPath: sanitizeOAuthNextPath(payload.nextPath),
    };
  } catch {
    return null;
  }
}

export function buildGoogleAuthorizeUrl(params: {
  clientId: string;
  redirectUri: string;
  state: string;
  codeChallenge: string;
}): string {
  const url = new URL(GOOGLE_AUTH_ENDPOINT);
  url.searchParams.set("client_id", params.clientId);
  url.searchParams.set("redirect_uri", params.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", params.state);
  url.searchParams.set("code_challenge", params.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("prompt", "select_account");
  return url.toString();
}

export interface VerifiedGoogleProfile {
  googleId: string;
  email: string;
  name: string;
  avatarUrl: string | null;
}

/**
 * Exchanges an authorization code + PKCE verifier for Google OIDC tokens
 * and cryptographically verifies the `id_token` against Google's JWKS.
 */
export async function exchangeGoogleCodeAndVerifyIdToken(params: {
  code: string;
  codeVerifier: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  fetchImpl?: typeof fetch;
  jwksOverride?: JWTVerifyGetKey;
}): Promise<VerifiedGoogleProfile> {
  const fetchFn = params.fetchImpl ?? fetch;

  const formBody = new URLSearchParams({
    client_id: params.clientId,
    client_secret: params.clientSecret,
    code: params.code,
    code_verifier: params.codeVerifier,
    redirect_uri: params.redirectUri,
    grant_type: "authorization_code",
  });

  let tokenRes: Response;
  try {
    tokenRes = await fetchFn(GOOGLE_TOKEN_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: formBody.toString(),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new GoogleOAuthError(
      "google_token_network",
      "Unable to reach Google authentication servers."
    );
  }

  const tokenJson = (await tokenRes.json().catch(() => null)) as {
    id_token?: string;
    error?: string;
    error_description?: string;
  } | null;

  if (!tokenRes.ok || !tokenJson?.id_token) {
    throw new GoogleOAuthError(
      "google_token_exchange",
      tokenJson?.error_description ?? "Failed to exchange Google authorization code."
    );
  }

  const jwks = params.jwksOverride ?? getGoogleJwks();
  let idPayload: Record<string, unknown>;
  try {
    const verified = await jwtVerify(tokenJson.id_token, jwks, {
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      audience: params.clientId,
    });
    idPayload = verified.payload as Record<string, unknown>;
  } catch {
    throw new GoogleOAuthError(
      "google_id_token_invalid",
      "Google ID token signature or audience verification failed."
    );
  }

  const googleId = typeof idPayload.sub === "string" ? idPayload.sub.trim() : "";
  const email =
    typeof idPayload.email === "string" ? idPayload.email.trim().toLowerCase() : "";
  const emailVerified = idPayload.email_verified === true;
  const rawName = typeof idPayload.name === "string" ? idPayload.name.trim() : "";
  const avatarUrl =
    typeof idPayload.picture === "string" && idPayload.picture.startsWith("https://")
      ? idPayload.picture
      : null;

  if (!googleId || !email || !emailVerified) {
    throw new GoogleOAuthError(
      "google_email_unverified",
      "Your Google account email must be verified before signing in."
    );
  }

  return {
    googleId,
    email,
    name: (rawName || email.split("@")[0] || "Google User").slice(0, 80),
    avatarUrl,
  };
}
