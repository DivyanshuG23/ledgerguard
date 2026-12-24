import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildSampleEInvoiceQrToken } from "@/lib/audit/eInvoiceQr";
import { computeGstinCheckDigit } from "@/lib/audit/gstin";
import { resetRateLimiterForTests } from "@/lib/security/rateLimiter";

const SELLER_GSTIN = `27AABCU9603R1Z${computeGstinCheckDigit("27AABCU9603R1Z")}`;
const BUYER_GSTIN = `27AAACB2894G1Z${computeGstinCheckDigit("27AAACB2894G1Z")}`;

const mockRequireSessionUser = vi.fn();
const mockConnectToDatabase = vi.fn();
const mockInvoiceFindById = vi.fn();
const mockInvoiceFindOne = vi.fn();
const mockAuditRunFindById = vi.fn();
const mockRecalculateStats = vi.fn();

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

vi.mock("@/lib/audit/runService", () => ({
  recalculateAuditRunStats: (id: string) => mockRecalculateStats(id),
}));

vi.mock("@/models/AuditRun", () => ({
  AuditRunModel: {
    findById: (id: string) => ({
      select: () => ({
        lean: () => mockAuditRunFindById(id),
      }),
    }),
  },
}));

vi.mock("@/models/Invoice", () => ({
  InvoiceModel: {
    findById: (id: string) => mockInvoiceFindById(id),
    findOne: (query: unknown) => ({
      select: () => ({
        lean: () => mockInvoiceFindOne(query),
      }),
    }),
  },
}));

import { POST } from "@/app/api/invoices/[id]/verify-qr/route";

describe("POST /api/invoices/[id]/verify-qr", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimiterForTests();
    mockConnectToDatabase.mockResolvedValue({});
    mockRequireSessionUser.mockResolvedValue({
      userId: "676500000000000000000001",
      email: "ca@firm.in",
      role: "admin",
    });
    mockInvoiceFindOne.mockResolvedValue(null);
    mockAuditRunFindById.mockResolvedValue({ businessGstinSnapshot: BUYER_GSTIN });
    mockRecalculateStats.mockResolvedValue({ totalInvoices: 1, flaggedCount: 1 });
  });

  it("flags EINVOICE_QR_TAMPER_DETECTED RED when signed QR total differs from printed bill", async () => {
    const saveMock = vi.fn().mockResolvedValue(undefined);
    const invoiceDoc = {
      _id: { toString: () => "676500000000000000000020" },
      userId: { toString: () => "676500000000000000000001" },
      clientId: null,
      auditRunId: { toString: () => "676500000000000000000010" },
      fileName: "bill.pdf",
      fileHash: "f".repeat(64),
      extractedData: {
        vendorName: "Apex Supplies",
        vendorGstin: SELLER_GSTIN,
        invoiceNumber: "INV-101",
        normalizedInvoiceNumber: "INV101",
        invoiceDate: new Date("2026-12-10T00:00:00.000Z"),
        placeOfSupplyStateCode: "27",
        taxableAmount: 10000,
        cgst: 900,
        sgst: 900,
        igst: 0,
        cess: 0,
        roundOff: 0,
        totalAmount: 11800,
        gstRate: 18,
      },
      aiMeta: { model: "gemini-3.5-flash-lite", confidenceScore: 95, fallbackTriggered: false },
      reconciliation: { status: "UNCHECKED", sheetAmount: null, differenceAmount: 0 },
      gstr2b: { status: "UNCHECKED", totalTaxIn2b: null, supplierGstinIn2b: null },
      eInvoiceQr: { status: "UNCHECKED" },
      manualOverride: { isOverridden: false },
      auditStatus: "GREEN",
      flags: [],
      save: saveMock,
    };

    mockInvoiceFindById.mockResolvedValue(invoiceDoc);

    const tamperedQr = buildSampleEInvoiceQrToken({
      sellerGstin: SELLER_GSTIN,
      buyerGstin: BUYER_GSTIN,
      docNo: "INV-101",
      totalValue: 9500, // Signed govt total ₹9,500 vs printed ₹11,800
    });

    const req = new Request("http://localhost/api/invoices/676500000000000000000020/verify-qr", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ qrPayload: tamperedQr }),
    });

    const res = await POST(req, {
      params: Promise.resolve({ id: "676500000000000000000020" }),
    });

    expect(res.status).toBe(200);
    expect(invoiceDoc.auditStatus).toBe("RED");
    expect(invoiceDoc.eInvoiceQr.status).toBe("TAMPERED");
    expect(invoiceDoc.flags.some((f: { code: string }) => f.code === "EINVOICE_QR_TAMPER_DETECTED")).toBe(true);
    expect(saveMock).toHaveBeenCalledTimes(1);
  });
});
