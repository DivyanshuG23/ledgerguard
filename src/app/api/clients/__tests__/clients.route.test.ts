import { beforeEach, describe, expect, it, vi } from "vitest";
import { computeGstinCheckDigit } from "@/lib/audit/gstin";
import { AuthError } from "@/lib/auth";

const VALID_GSTIN = `27AABCU9603R1Z${computeGstinCheckDigit("27AABCU9603R1Z")}`;

const mockRequireSessionUser = vi.fn();
const mockConnectToDatabase = vi.fn();
const mockClientCreate = vi.fn();
const mockRecordAuditLog = vi.fn();

vi.mock("@/lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth")>();
  return {
    ...actual,
    requireSessionUser: () => mockRequireSessionUser(),
  };
});

vi.mock("@/lib/db", () => ({
  connectToDatabase: () => mockConnectToDatabase(),
}));

vi.mock("@/lib/audit/activityLogger", () => ({
  recordAuditLog: (args: unknown) => mockRecordAuditLog(args),
}));

vi.mock("@/models/Client", () => ({
  ClientModel: {
    find: () => ({
      sort: () => ({
        lean: async () => [],
      }),
    }),
    create: (doc: unknown) => mockClientCreate(doc),
  },
}));

vi.mock("@/models/AuditRun", () => ({
  AuditRunModel: {
    find: () => ({
      select: () => ({
        lean: async () => [],
      }),
    }),
  },
}));

import { GET, POST } from "@/app/api/clients/route";

describe("/api/clients route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockConnectToDatabase.mockResolvedValue({});
  });

  it("blocks unauthenticated GET with 401", async () => {
    mockRequireSessionUser.mockRejectedValue(
      new AuthError("Auth required", 401, "UNAUTHORIZED")
    );
    const res = await GET();
    expect(res.status).toBe(401);
  });

  it("rejects invalid GSTIN checksum on client creation with 422", async () => {
    mockRequireSessionUser.mockResolvedValue({
      userId: "676500000000000000000001",
      email: "ca@firm.in",
      role: "accountant",
    });

    const badGstin = `${VALID_GSTIN.slice(0, 14)}${VALID_GSTIN.charAt(14) === "A" ? "B" : "A"}`;
    const req = new Request("http://localhost/api/clients", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Sharma Hardware",
        gstin: badGstin,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(422);
    expect(mockClientCreate).not.toHaveBeenCalled();
  });

  it("creates client with valid Mod-36 GSTIN and extracts stateCode", async () => {
    mockRequireSessionUser.mockResolvedValue({
      userId: "676500000000000000000001",
      email: "ca@firm.in",
      role: "accountant",
    });
    mockClientCreate.mockImplementation(async (doc: Record<string, unknown>) => ({
      _id: { toString: () => "676500000000000000000777" },
      createdAt: new Date("2026-12-21T00:00:00.000Z"),
      ...doc,
    }));

    const req = new Request("http://localhost/api/clients", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Apex Retail Pvt Ltd",
        gstin: VALID_GSTIN,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.client.stateCode).toBe("27");
    expect(mockRecordAuditLog).toHaveBeenCalledTimes(1);
  });
});
