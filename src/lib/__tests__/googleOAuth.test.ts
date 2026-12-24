import { generateKeyPairSync } from "node:crypto";
import { createLocalJWKSet, exportJWK, SignJWT } from "jose";
import { describe, expect, it, vi } from "vitest";
import {
  buildGoogleAuthorizeUrl,
  createPkceChallengePair,
  exchangeGoogleCodeAndVerifyIdToken,
  GoogleOAuthError,
  resolveOAuthOrigin,
  sanitizeOAuthNextPath,
  signGoogleOAuthCookie,
  verifyGoogleOAuthCookie,
} from "@/lib/googleOAuth";

const TEST_SECRET = "unit-test-secret-key-with-at-least-32-chars";

describe("Google OAuth 2.0 + PKCE helpers", () => {
  it("generates valid S256 PKCE pairs and signs/verifies state cookies", async () => {
    const pkce = createPkceChallengePair();
    expect(pkce.state.length).toBeGreaterThan(20);
    expect(pkce.codeVerifier.length).toBeGreaterThan(30);
    expect(pkce.codeChallenge.length).toBeGreaterThan(30);

    const token = await signGoogleOAuthCookie(
      {
        state: pkce.state,
        codeVerifier: pkce.codeVerifier,
        nextPath: "/audit/123",
      },
      TEST_SECRET
    );
    const verified = await verifyGoogleOAuthCookie(token, TEST_SECRET);
    expect(verified).toEqual({
      state: pkce.state,
      codeVerifier: pkce.codeVerifier,
      nextPath: "/audit/123",
    });

    expect(await verifyGoogleOAuthCookie(`${token}tampered`, TEST_SECRET)).toBeNull();
  });

  it("blocks open-redirect paths and resolves proxy origins cleanly", () => {
    expect(sanitizeOAuthNextPath("//evil.com")).toBe("/dashboard");
    expect(sanitizeOAuthNextPath("https://evil.com")).toBe("/dashboard");
    expect(sanitizeOAuthNextPath("/upload")).toBe("/upload");

    const req = new Request("http://127.0.0.1:3000/api/auth/google", {
      headers: {
        "x-forwarded-host": "ledgerguard.vercel.app",
        "x-forwarded-proto": "https",
      },
    });
    expect(resolveOAuthOrigin(req, "http://localhost:3000")).toBe(
      "https://ledgerguard.vercel.app"
    );

    const authUrl = buildGoogleAuthorizeUrl({
      clientId: "client-id-123",
      redirectUri: "https://ledgerguard.vercel.app/api/auth/google/callback",
      state: "st1",
      codeChallenge: "cc1",
    });
    expect(authUrl).toContain("code_challenge_method=S256");
    expect(authUrl).toContain("client_id=client-id-123");
  });

  it("exchanges code and cryptographically verifies Google OIDC id_token via JWKS", async () => {
    const { publicKey, privateKey } = generateKeyPairSync("rsa", {
      modulusLength: 2048,
    });
    const publicJwk = await exportJWK(publicKey);
    publicJwk.kid = "google-test-kid";
    publicJwk.alg = "RS256";
    publicJwk.use = "sig";
    const localJwks = createLocalJWKSet({ keys: [publicJwk] });

    const signedIdToken = await new SignJWT({
      email: "Divya.CA@firm.in",
      email_verified: true,
      name: "Divya Sharma",
      picture: "https://lh3.googleusercontent.com/a/avatar",
    })
      .setProtectedHeader({ alg: "RS256", kid: "google-test-kid" })
      .setIssuer("https://accounts.google.com")
      .setAudience("google-client-abc")
      .setSubject("google-sub-999")
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(privateKey);

    const mockFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id_token: signedIdToken }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    ) as unknown as typeof fetch;

    const profile = await exchangeGoogleCodeAndVerifyIdToken({
      code: "auth-code-1",
      codeVerifier: "verifier-1",
      clientId: "google-client-abc",
      clientSecret: "google-secret",
      redirectUri: "http://localhost:3000/api/auth/google/callback",
      fetchImpl: mockFetch,
      jwksOverride: localJwks,
    });

    expect(profile).toEqual({
      googleId: "google-sub-999",
      email: "divya.ca@firm.in",
      name: "Divya Sharma",
      avatarUrl: "https://lh3.googleusercontent.com/a/avatar",
    });

    // Wrong audience must fail verification
    await expect(
      exchangeGoogleCodeAndVerifyIdToken({
        code: "auth-code-1",
        codeVerifier: "verifier-1",
        clientId: "wrong-client-id",
        clientSecret: "google-secret",
        redirectUri: "http://localhost:3000/api/auth/google/callback",
        fetchImpl: mockFetch,
        jwksOverride: localJwks,
      })
    ).rejects.toThrow(GoogleOAuthError);
  });
});
