import { describe, expect, it } from "vitest";
import {
  AuthError,
  hashPassword,
  requireRole,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from "@/lib/auth";

const TEST_SECRET = "unit-test-secret-key-with-at-least-32-chars";

describe("auth utilities", () => {
  it("hashes and verifies passwords securely with bcrypt", async () => {
    const hash = await hashPassword("LedgerPass#2026");
    expect(hash).not.toBe("LedgerPass#2026");
    expect(await verifyPassword("LedgerPass#2026", hash)).toBe(true);
    expect(await verifyPassword("WrongPassword", hash)).toBe(false);
  });

  it("signs and verifies HS256 JWT session tokens", async () => {
    const token = await signSessionToken(
      { userId: "676500000000000000000001", email: "ca@firm.in", role: "accountant" },
      TEST_SECRET
    );

    const decoded = await verifySessionToken(token, TEST_SECRET);
    expect(decoded).toEqual({
      userId: "676500000000000000000001",
      email: "ca@firm.in",
      role: "accountant",
    });
  });

  it("rejects tampered or wrong-secret JWT tokens", async () => {
    const token = await signSessionToken(
      { userId: "676500000000000000000001", email: "ca@firm.in", role: "admin" },
      TEST_SECRET
    );

    expect(
      await verifySessionToken(token, "another-secret-key-that-is-also-32-chars-long")
    ).toBeNull();
    expect(await verifySessionToken(`${token}tamper`, TEST_SECRET)).toBeNull();
  });

  it("enforces role-based access control", () => {
    const accountant = {
      userId: "u1",
      email: "acc@firm.in",
      role: "accountant" as const,
    };

    expect(() => requireRole(accountant, ["admin", "accountant"])).not.toThrow();
    expect(() => requireRole(accountant, ["admin"])).toThrow(AuthError);
  });
});
