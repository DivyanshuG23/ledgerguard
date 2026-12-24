import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetRateLimiterForTests } from "@/lib/security/rateLimiter";

const mockConnectToDatabase = vi.fn();
const mockClientFindOne = vi.fn();
const mockUserFindById = vi.fn();

vi.mock("@/lib/db", () => ({
  connectToDatabase: () => mockConnectToDatabase(),
}));

vi.mock("@/models/Client", () => ({
  ClientModel: {
    findOne: (query: unknown) => mockClientFindOne(query),
  },
}));

vi.mock("@/models/User", () => ({
  UserModel: {
    findById: (id: string) => ({
      select: () => ({
        lean: () => mockUserFindById(id),
      }),
    }),
  },
}));

vi.mock("@/models/AuditRun", () => ({
  AuditRunModel: {
    findOne: vi.fn(),
    create: vi.fn(),
  },
}));

import { GET as getPortalMeta } from "@/app/api/portal/[token]/route";

describe("GET /api/portal/[token] capability check", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimiterForTests();
    mockConnectToDatabase.mockResolvedValue({});
  });

  it("returns 404 for unknown or short revoked tokens", async () => {
    mockClientFindOne.mockResolvedValue(null);
    const res = await getPortalMeta(
      new Request("http://localhost/api/portal/invalid_token_value_12345"),
      { params: Promise.resolve({ token: "invalid_token_value_12345" }) }
    );
    expect(res.status).toBe(404);
  });

  it("returns only safe display metadata when portal token is active", async () => {
    mockClientFindOne.mockResolvedValue({
      _id: "676500000000000000000011",
      userId: "676500000000000000000001",
      name: "Horizon Retail Traders",
      gstin: "27AABCU9603R1Z5",
      portalTokenEnabled: true,
    });
    mockUserFindById.mockResolvedValue({ businessName: "Sharma & Associates CA" });

    const res = await getPortalMeta(
      new Request("http://localhost/api/portal/valid_portal_token_abcdefghijklmnopqrstuvwxyz"),
      {
        params: Promise.resolve({
          token: "valid_portal_token_abcdefghijklmnopqrstuvwxyz",
        }),
      }
    );

    expect(res.status).toBe(200);
    const json = (await res.json()) as Record<string, unknown>;
    expect(json.clientName).toBe("Horizon Retail Traders");
    expect(json.firmName).toBe("Sharma & Associates CA");
    expect(json.portalEnabled).toBe(true);
    // Strict Principle of Least Privilege: never expose internal GSTIN/userId/invoices
    expect(json.gstin).toBeUndefined();
    expect(json.userId).toBeUndefined();
  });
});
