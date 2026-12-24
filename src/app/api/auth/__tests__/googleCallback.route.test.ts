import { beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_COOKIE_NAME } from "@/lib/auth";
import { GOOGLE_OAUTH_COOKIE_NAME, signGoogleOAuthCookie } from "@/lib/googleOAuth";

const mockConnectToDatabase = vi.fn();
const mockUserFindOne = vi.fn();
const mockUserCreate = vi.fn();
const mockExchangeGoogle = vi.fn();
const mockCookiesGet = vi.fn();

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => mockCookiesGet(name),
  }),
}));

vi.mock("@/lib/db", () => ({
  connectToDatabase: () => mockConnectToDatabase(),
}));

vi.mock("@/models/User", () => ({
  UserModel: {
    findOne: (query: unknown) => mockUserFindOne(query),
    create: (doc: unknown) => mockUserCreate(doc),
  },
}));

vi.mock("@/models/AuditLog", () => ({
  AuditLogModel: {
    create: vi.fn().mockResolvedValue({}),
  },
}));

vi.mock("@/lib/googleOAuth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/googleOAuth")>();
  return {
    ...actual,
    exchangeGoogleCodeAndVerifyIdToken: (args: unknown) => mockExchangeGoogle(args),
  };
});

import { GET } from "@/app/api/auth/google/callback/route";

describe("GET /api/auth/google/callback", () => {
  const envBackup = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = {
      ...envBackup,
      NODE_ENV: "test",
      JWT_SECRET: "unit-test-secret-key-with-at-least-32-chars",
      GOOGLE_CLIENT_ID: "google-client-test",
      GOOGLE_CLIENT_SECRET: "google-secret-test",
      APP_URL: "http://localhost:3000",
    };
    mockConnectToDatabase.mockResolvedValue({});
  });

  it("rejects CSRF state mismatches with redirect to /login?error=google_state_mismatch", async () => {
    const cookieJwt = await signGoogleOAuthCookie({
      state: "expected-state",
      codeVerifier: "verifier-1",
      nextPath: "/dashboard",
    });
    mockCookiesGet.mockImplementation((name: string) =>
      name === GOOGLE_OAUTH_COOKIE_NAME ? { value: cookieJwt } : undefined
    );

    const res = await GET(
      new Request("http://localhost:3000/api/auth/google/callback?code=abc&state=forged-state")
    );

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toContain("/login?error=google_state_mismatch");
    expect(mockExchangeGoogle).not.toHaveBeenCalled();
  });

  it("creates a Google user workspace, attaches HttpOnly lg_session cookie, and redirects", async () => {
    const cookieJwt = await signGoogleOAuthCookie({
      state: "valid-state-xyz",
      codeVerifier: "verifier-xyz",
      nextPath: "/dashboard",
    });
    mockCookiesGet.mockImplementation((name: string) =>
      name === GOOGLE_OAUTH_COOKIE_NAME ? { value: cookieJwt } : undefined
    );
    mockExchangeGoogle.mockResolvedValue({
      googleId: "sub-123",
      email: "ca.mehta@firm.in",
      name: "Mehta CA",
      avatarUrl: "https://lh3.googleusercontent.com/a/mehta",
    });
    mockUserFindOne.mockResolvedValue(null);
    mockUserCreate.mockResolvedValue({
      _id: { toString: () => "676500000000000000000777" },
      email: "ca.mehta@firm.in",
      role: "admin",
      businessName: "Mehta's GST Workspace",
    });

    const res = await GET(
      new Request(
        "http://localhost:3000/api/auth/google/callback?code=ok-code&state=valid-state-xyz"
      )
    );

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/dashboard");
    const setCookieHeader = res.headers.get("set-cookie") ?? "";
    expect(setCookieHeader).toContain(`${SESSION_COOKIE_NAME}=`);
    expect(mockUserCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        email: "ca.mehta@firm.in",
        authProvider: "google",
        googleId: "sub-123",
        passwordHash: null,
      })
    );
  });
});
