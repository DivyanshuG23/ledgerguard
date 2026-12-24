import { beforeEach, describe, expect, it, vi } from "vitest";
import { computeGstinCheckDigit } from "@/lib/audit/gstin";
import { AuthError } from "@/lib/auth";

const VALID_VENDOR_GSTIN = `27AABCU9603R1Z${computeGstinCheckDigit("27AABCU9603R1Z")}`;
const VALID_BUYER_GSTIN = `27AAACB2894G1Z${computeGstinCheckDigit("27AAACB2894G1Z")}`;

const mockRequireSessionUser = vi.fn();
const mockConnectToDatabase = vi.fn();
const mockAuditRunFindById = vi.fn();
const mockInvoiceFindOne = vi.fn();
const mockInvoiceCreate = vi.fn();
const mockRecalculateStats = vi.fn();
const mockStorageSave = vi.fn();
const mockStorageDelete = vi.fn();
const mockExtractGemini = vi.fn();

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

vi.mock("@/lib/storage/storageProvider", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/storage/storageProvider")>();
  return {
    ...actual,
    getStorageProvider: () => ({
      save: (args: unknown) => mockStorageSave(args),
      delete: (key: string) => mockStorageDelete(key),
    }),
  };
});

vi.mock("@/lib/ai/extractor", () => ({
  extractInvoiceWithGemini: (args: unknown) => mockExtractGemini(args),
}));

vi.mock("@/lib/audit/runService", () => ({
  recalculateAuditRunStats: (id: string) => mockRecalculateStats(id),
}));

vi.mock("@/models/AuditRun", () => ({
  AuditRunModel: {
    findById: (id: string) => ({
      lean: () => mockAuditRunFindById(id),
    }),
  },
}));

vi.mock("@/models/Invoice", () => ({
  InvoiceModel: {
    findOne: (query: unknown) => ({
      select: () => ({
        lean: () => mockInvoiceFindOne(query),
      }),
    }),
    create: (doc: unknown) => mockInvoiceCreate(doc),
  },
}));

import { POST } from "@/app/api/audit-runs/[id]/invoices/route";

function createUploadRequest(file: File): Request {
  const formData = new FormData();
  formData.append("file", file);
  return new Request("http://localhost/api/audit-runs/676500000000000000000010/invoices", {
    method: "POST",
    body: formData,
  });
}

describe("POST /api/audit-runs/[id]/invoices pipeline", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockConnectToDatabase.mockResolvedValue({});
    mockStorageSave.mockResolvedValue("user_1/saved-bill.pdf");
    mockStorageDelete.mockResolvedValue(undefined);
    mockRecalculateStats.mockResolvedValue({ totalInvoices: 1, flaggedCount: 0 });
  });

  it("blocks unauthenticated uploads with 401", async () => {
    mockRequireSessionUser.mockRejectedValue(
      new AuthError("Authentication required.", 401, "UNAUTHORIZED")
    );

    const file = new File([Buffer.from("%PDF-1.7\n")], "bill.pdf", {
      type: "application/pdf",
    });
    const res = await POST(createUploadRequest(file), {
      params: Promise.resolve({ id: "676500000000000000000010" }),
    });

    expect(res.status).toBe(401);
  });

  it("blocks cross-user audit run upload with 403 FORBIDDEN", async () => {
    mockRequireSessionUser.mockResolvedValue({
      userId: "676500000000000000000001",
      email: "user@firm.in",
      role: "accountant",
    });
    mockAuditRunFindById.mockResolvedValue({
      _id: "676500000000000000000010",
      userId: { toString: () => "676500000000000000000999" },
    });

    const file = new File([Buffer.from("%PDF-1.7\n")], "bill.pdf", {
      type: "application/pdf",
    });
    const res = await POST(createUploadRequest(file), {
      params: Promise.resolve({ id: "676500000000000000000010" }),
    });

    expect(res.status).toBe(403);
    expect(mockExtractGemini).not.toHaveBeenCalled();
  });

  it("short-circuits exact SHA-256 DUPLICATE_FILE before calling Gemini", async () => {
    mockRequireSessionUser.mockResolvedValue({
      userId: "676500000000000000000001",
      email: "user@firm.in",
      role: "accountant",
    });
    mockAuditRunFindById.mockResolvedValue({
      _id: "676500000000000000000010",
      userId: { toString: () => "676500000000000000000001" },
      businessGstinSnapshot: VALID_BUYER_GSTIN,
    });
    // First findOne (by fileHash) returns an existing invoice
    mockInvoiceFindOne.mockResolvedValueOnce({
      _id: { toString: () => "676500000000000000000088" },
      fileName: "original-bill.pdf",
    });
    mockInvoiceCreate.mockImplementation(async (doc: Record<string, unknown>) => ({
      _id: { toString: () => "676500000000000000000099" },
      ...doc,
    }));

    const file = new File([Buffer.from("%PDF-1.7\n")], "duplicate.pdf", {
      type: "application/pdf",
    });
    const res = await POST(createUploadRequest(file), {
      params: Promise.resolve({ id: "676500000000000000000010" }),
    });

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.shortCircuitedDuplicate).toBe(true);
    expect(body.invoice.auditStatus).toBe("RED");
    expect(body.invoice.flags[0].code).toBe("DUPLICATE_FILE");
    expect(mockExtractGemini).not.toHaveBeenCalled();
    expect(mockRecalculateStats).toHaveBeenCalledWith("676500000000000000000010");
  });

  it("extracts via Gemini, runs deterministic rules, and marks GREEN invoice on clean bill", async () => {
    mockRequireSessionUser.mockResolvedValue({
      userId: "676500000000000000000001",
      email: "user@firm.in",
      role: "accountant",
    });
    mockAuditRunFindById.mockResolvedValue({
      _id: "676500000000000000000010",
      userId: { toString: () => "676500000000000000000001" },
      businessGstinSnapshot: VALID_BUYER_GSTIN,
    });
    // No fileHash duplicate, no logical duplicate
    mockInvoiceFindOne.mockResolvedValue(null);
    mockExtractGemini.mockResolvedValue({
      extracted: {
        vendorName: "Shree Ganesh Enterprises",
        vendorGstin: VALID_VENDOR_GSTIN,
        invoiceNumber: "SG-2026-09",
        invoiceDate: "2026-12-15",
        placeOfSupplyStateCode: "27",
        taxableAmount: 10000,
        cgst: 900,
        sgst: 900,
        igst: 0,
        cess: 0,
        roundOff: 0,
        totalAmount: 11800,
        gstRate: 18,
        confidenceScore: 98,
        extractionWarnings: [],
        lineItems: [],
      },
      aiMeta: {
        model: "gemini-2.5-flash",
        confidenceScore: 98,
        extractionWarnings: [],
        retryCount: 0,
        fallbackTriggered: false,
        rawResponse: {},
      },
    });
    mockInvoiceCreate.mockImplementation(async (doc: Record<string, unknown>) => ({
      _id: { toString: () => "676500000000000000000101" },
      ...doc,
    }));

    const file = new File([Buffer.from("%PDF-1.7\nclean")], "clean.pdf", {
      type: "application/pdf",
    });
    const res = await POST(createUploadRequest(file), {
      params: Promise.resolve({ id: "676500000000000000000010" }),
    });

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.shortCircuitedDuplicate).toBe(false);
    expect(body.invoice.auditStatus).toBe("GREEN");
    expect(body.invoice.flags).toHaveLength(0);
    expect(mockExtractGemini).toHaveBeenCalledTimes(1);
    expect(mockRecalculateStats).toHaveBeenCalledTimes(1);
  });
});
