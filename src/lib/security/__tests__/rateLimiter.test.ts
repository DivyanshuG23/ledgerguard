import { beforeEach, describe, expect, it } from "vitest";
import {
  checkRateLimit,
  enforceRateLimit,
  resetRateLimiterForTests,
} from "@/lib/security/rateLimiter";

describe("sliding-window rateLimiter", () => {
  beforeEach(() => {
    resetRateLimiterForTests();
  });

  it("permits requests within limit and blocks once exceeded until window expires", () => {
    const windowMs = 60_000;
    const base = 1_700_000_000_000;

    expect(
      checkRateLimit({
        bucket: "login",
        identifier: "1.2.3.4",
        maxRequests: 2,
        windowMs,
        nowMs: base,
      }).allowed
    ).toBe(true);

    expect(
      checkRateLimit({
        bucket: "login",
        identifier: "1.2.3.4",
        maxRequests: 2,
        windowMs,
        nowMs: base + 1000,
      }).allowed
    ).toBe(true);

    const blocked = checkRateLimit({
      bucket: "login",
      identifier: "1.2.3.4",
      maxRequests: 2,
      windowMs,
      nowMs: base + 2000,
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSeconds).toBe(58);

    // After sliding window passes oldest timestamp
    const recovered = checkRateLimit({
      bucket: "login",
      identifier: "1.2.3.4",
      maxRequests: 2,
      windowMs,
      nowMs: base + 60_001,
    });
    expect(recovered.allowed).toBe(true);
    expect(recovered.remaining).toBe(0);
  });

  it("returns 429 JSON envelope with Retry-After headers when enforceRateLimit triggers", async () => {
    const makeReq = () =>
      new Request("https://ledgerguard.app/api/auth/login", {
        method: "POST",
        headers: { "x-forwarded-for": "203.0.113.9, 10.0.0.1" },
      });

    expect(
      enforceRateLimit({
        request: makeReq(),
        bucket: "test-auth",
        maxRequests: 1,
        windowMs: 30_000,
      })
    ).toBeNull();

    const blockedResponse = enforceRateLimit({
      request: makeReq(),
      bucket: "test-auth",
      maxRequests: 1,
      windowMs: 30_000,
    });

    expect(blockedResponse).not.toBeNull();
    expect(blockedResponse?.status).toBe(429);
    expect(blockedResponse?.headers.get("Retry-After")).toBeTruthy();
    const json = (await blockedResponse?.json()) as { error: { code: string } };
    expect(json.error.code).toBe("RATE_LIMITED");
  });
});
