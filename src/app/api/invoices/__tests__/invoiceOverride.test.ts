import { beforeEach, describe, expect, it, vi } from "vitest";
import { computeGstinCheckDigit } from "@/lib/audit/gstin";

const VALID_VENDOR_GSTIN = `27AABCU9603R1Z${computeGstinCheckDigit("27AABCU9603R1Z")}`;
const VALID_BUYER_GSTIN = `27AAACB2894G1Z${computeGstinCheckDigit("27AAACB2894G1Z")}`;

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

import { PATCH } from "@/app/api/invoices/[id]/route";

describe("PATCH /api/invoices/[id] manual override & re-audit", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockConnectToDatabase.mockResolvedValue({});
    mockRequireSessionUser.mockResolvedValue({
      userId: "676500000000000000000001",
      email: "ca@firm.in",
      role: "accountant",
    });
    mockAuditRunFindById.mockResolvedValue({
      businessGstinSnapshot: VALID_BUYER_GSTIN,
    });
    mockInvoiceFindOne.mockResolvedValue(null);
    mockRecalculateStats.mockResolvedValue({ verifiedCount: 1, flaggedCount: 0 });
  });

  it("requires an audit explanation note when forcing manualStatusOverride", async () => {
    const req = new Request("http://localhost/api/invoices/676500000000000000000050", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        manualStatusOverride: "GREEN",
        notes: "   ",
      }),
    });

    const res = await PATCH(req, {
      params: Promise.resolve({ id: "676500000000000000000050" }),
    });

    expect(res.status).toBe(400);
  });

  it("re-evaluates deterministic rules after field correction and updates RED -> GREEN", async () => {
    const saveMock = vi.fn().mockResolvedValue(undefined);
    const invoiceDoc = {
      _id: "676500000000000000000050",
      userId: { toString: () => "676500000000000000000001" },
      auditRunId: { toString: () => "676500000000000000000010" },
      fileName: "typo-total.pdf",
      fileHash: "f".repeat(64),
      extractedData: {
        vendorName: "Metro Steel Co",
        vendorGstin: VALID_VENDOR_GSTIN,
        invoiceNumber: "MS-11",
        normalizedInvoiceNumber: "MS-11",
        invoiceDate: new Date("2026-12-10T00:00:00.000Z"),
        placeOfSupplyStateCode: "27",
        taxableAmount: 1000,
        cgst: 90,
        sgst: 90,
        igst: 0,
        cess: 0,
        roundOff: 0,
        totalAmount: 9999, // OCR typo caused RED
        gstRate: 18,
        lineItems: [],
      },
      auditStatus: "RED",
      flags: [{ code: "TAX_MATH_MISMATCH", severity: "ERROR", message: "Wrong total" }],
      reconciliation: {
        status: "UNCHECKED",
        sheetReference: null,
        sheetAmount: null,
        differenceAmount: 0,
      },
      manualOverride: {
        isOverridden: false,
        overriddenBy: null,
        overriddenAt: null,
        notes: "",
      },
      updatedAt: new Date(),
      save: saveMock,
    };

    mockInvoiceFindById.mockResolvedValue(invoiceDoc);

    const req = new Request("http://localhost/api/invoices/676500000000000000000050", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        totalAmount: 1180, // Corrected from 9999 to 1180
        notes: "Corrected OCR total typo after checking original PDF.",
      }),
    });

    const res = await PATCH(req, {
      params: Promise.resolve({ id: "676500000000000000000050" }),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.invoice.auditStatus).toBe("GREEN");
    expect(body.invoice.flags).toHaveLength(0);
    expect(body.invoice.manualOverride.isOverridden).toBe(true);
    expect(saveMock).toHaveBeenCalledTimes(1);
    expect(mockRecalculateStats).toHaveBeenCalledWith("676500000000000000000010");
  });

  it("updates MSME payment status & RCM override via PATCH and recomputes compliance", async () => {
    const saveMock = vi.fn().mockResolvedValue(undefined);
    const oldDate = new Date("2025-10-01T00:00:00.000Z");
    const invoiceDoc = {
      _id: "676500000000000000000051",
      userId: { toString: () => "676500000000000000000001" },
      auditRunId: { toString: () => "676500000000000000000010" },
      fileName: "msme-legal-rcm.pdf",
      fileHash: "e".repeat(64),
      extractedData: {
        vendorName: "Deshmukh Legal & Associates",
        vendorGstin: VALID_VENDOR_GSTIN,
        invoiceNumber: "DL-42",
        normalizedInvoiceNumber: "DL-42",
        invoiceDate: oldDate,
        placeOfSupplyStateCode: "27",
        taxableAmount: 20000,
        cgst: 0,
        sgst: 0,
        igst: 0,
        cess: 0,
        roundOff: 0,
        totalAmount: 20000,
        gstRate: 18,
        msmeUdyamNumber: "UDYAM-MH-26-0123456",
        msmeCategory: "SMALL",
        reverseChargeApplicable: true,
        lineItems: [{ description: "Advocate legal service", hsnSac: "998212", taxableValue: 20000 }],
      },
      auditStatus: "RED",
      flags: [],
      reconciliation: {
        status: "UNCHECKED",
        sheetReference: null,
        sheetAmount: null,
        differenceAmount: 0,
      },
      compliance: {
        msme: {
          status: "OVERDUE",
          udyamNumber: "UDYAM-MH-26-0123456",
          category: "SMALL",
          creditPeriodDays: 45,
          paymentStatus: "UNPAID",
          paidAt: null,
          dueDate: null,
          daysElapsed: 400,
          daysRemaining: -355,
        },
        rcm: {
          status: "RCM_REQUIRED",
          category: "LEGAL_ADVOCATE",
          matchedRuleLabel: "Legal / Advocate Services (Sec 9(3))",
          taxRatePct: 18,
          estimatedRcmTax: 3600,
          rcmStatusOverride: "AUTO",
        },
      },
      manualOverride: {
        isOverridden: false,
        overriddenBy: null,
        overriddenAt: null,
        notes: "",
      },
      updatedAt: new Date(),
      save: saveMock,
    };

    mockInvoiceFindById.mockResolvedValue(invoiceDoc);

    const req = new Request("http://localhost/api/invoices/676500000000000000000051", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        msmePaymentStatus: "PAID",
        rcmStatusOverride: "RCM_PAID",
        notes: "Paid MSME within timeline & deposited 18% RCM via GSTR-3B cash ledger.",
      }),
    });

    const res = await PATCH(req, {
      params: Promise.resolve({ id: "676500000000000000000051" }),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.invoice.compliance.msme.status).toBe("PAID_SETTLED");
    expect(body.invoice.compliance.rcm.status).toBe("RCM_PAID");
    expect(body.invoice.flags.some((f: { code: string }) => f.code === "MSME_43BH_OVERDUE")).toBe(false);
    expect(body.invoice.flags.some((f: { code: string }) => f.code === "RCM_LIABILITY_DUE")).toBe(false);
    expect(saveMock).toHaveBeenCalledTimes(1);
  });
});
