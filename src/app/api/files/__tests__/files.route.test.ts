import { describe, expect, it, vi, beforeEach } from "vitest";
import { AuthError } from "@/lib/auth";

const mockRequireSessionUser = vi.fn();
const mockConnectToDatabase = vi.fn();
const mockFindById = vi.fn();
const mockStorageRead = vi.fn();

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

vi.mock("@/models/Invoice", () => ({
  InvoiceModel: {
    findById: (id: string) => ({
      select: () => ({
        lean: () => mockFindById(id),
      }),
    }),
  },
}));

vi.mock("@/lib/storage/storageProvider", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/storage/storageProvider")>();
  return {
    ...actual,
    getStorageProvider: () => ({
      read: (key: string) => mockStorageRead(key),
    }),
  };
});

import { GET } from "@/app/api/files/[invoiceId]/route";

describe("GET /api/files/[invoiceId] ownership & security", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockConnectToDatabase.mockResolvedValue({});
  });

  it("returns 401 when unauthenticated", async () => {
    mockRequireSessionUser.mockRejectedValue(
      new AuthError("Authentication required.", 401, "UNAUTHORIZED")
    );

    const res = await GET(new Request("http://localhost/api/files/123"), {
      params: Promise.resolve({ invoiceId: "676500000000000000000001" }),
    });

    expect(res.status).toBe(401);
  });

  it("returns 400 for malformed invoice ObjectId", async () => {
    mockRequireSessionUser.mockResolvedValue({
      userId: "676500000000000000000001",
      email: "a@b.in",
      role: "accountant",
    });

    const res = await GET(new Request("http://localhost/api/files/not-an-id"), {
      params: Promise.resolve({ invoiceId: "not-an-id" }),
    });

    expect(res.status).toBe(400);
  });

  it("blocks cross-user file access with 403 FORBIDDEN", async () => {
    mockRequireSessionUser.mockResolvedValue({
      userId: "676500000000000000000001",
      email: "attacker@b.in",
      role: "accountant",
    });
    mockFindById.mockResolvedValue({
      userId: { toString: () => "676500000000000000000999" },
      fileName: "secret-bill.pdf",
      mimeType: "application/pdf",
      storageKey: "676500000000000000000999/abc.pdf",
    });

    const res = await GET(new Request("http://localhost/api/files/676500000000000000000011"), {
      params: Promise.resolve({ invoiceId: "676500000000000000000011" }),
    });

    expect(res.status).toBe(403);
    expect(mockStorageRead).not.toHaveBeenCalled();
  });

  it("streams file with nosniff and private no-store headers to its owner", async () => {
    mockRequireSessionUser.mockResolvedValue({
      userId: "676500000000000000000001",
      email: "owner@b.in",
      role: "accountant",
    });
    mockFindById.mockResolvedValue({
      userId: { toString: () => "676500000000000000000001" },
      fileName: "vendor-bill.pdf",
      mimeType: "application/pdf",
      storageKey: "676500000000000000000001/abc.pdf",
    });
    mockStorageRead.mockResolvedValue(Buffer.from("%PDF-1.7\n"));

    const res = await GET(new Request("http://localhost/api/files/676500000000000000000011"), {
      params: Promise.resolve({ invoiceId: "676500000000000000000011" }),
    });

    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/pdf");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  });
});
