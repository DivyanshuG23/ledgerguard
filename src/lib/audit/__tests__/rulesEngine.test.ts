import { describe, expect, it } from "vitest";
import { computeGstinCheckDigit } from "@/lib/audit/gstin";
import { evaluateInvoiceAudit, type AuditEngineInput } from "@/lib/audit/rulesEngine";

function makeValidGstin(prefix14: string): string {
  return `${prefix14}${computeGstinCheckDigit(prefix14)}`;
}

const VALID_VENDOR_MH = makeValidGstin("27AABCU9603R1Z");
const VALID_BUYER_MH = makeValidGstin("27AAACB2894G1Z");
const VALID_BUYER_DL = makeValidGstin("07AAACB2894G1Z");
const FIXED_NOW = new Date("2026-12-20T00:00:00.000Z");

function buildGreenInvoice(overrides?: Partial<AuditEngineInput>): AuditEngineInput {
  return {
    fileHash: "a".repeat(64),
    extractedData: {
      vendorName: "Apex Industrial Supplies",
      vendorGstin: VALID_VENDOR_MH,
      invoiceNumber: "INV-2026-001",
      invoiceDate: "2026-12-10",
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
    aiMeta: {
      confidenceScore: 95,
      fallbackTriggered: false,
    },
    context: {
      businessGstin: VALID_BUYER_MH,
      referenceDate: FIXED_NOW,
    },
    ...overrides,
  };
}

describe("evaluateInvoiceAudit (deterministic rulesEngine)", () => {
  it("marks a compliant intra-state invoice as GREEN with zero flags", () => {
    const result = evaluateInvoiceAudit(buildGreenInvoice());

    expect(result.auditStatus).toBe("GREEN");
    expect(result.flags).toHaveLength(0);
    expect(result.discrepancyAmount).toBe(0);
  });

  it("handles ±₹1 rounding tolerance cleanly without false positives", () => {
    const base = buildGreenInvoice();
    const withinTolerance = evaluateInvoiceAudit({
      ...base,
      extractedData: {
        ...base.extractedData,
        totalAmount: 11801, // +₹1.00 difference
      },
    });
    expect(withinTolerance.auditStatus).toBe("GREEN");

    const outsideTolerance = evaluateInvoiceAudit({
      ...base,
      extractedData: {
        ...base.extractedData,
        totalAmount: 11801.01, // ₹1.01 difference -> RED
      },
    });
    expect(outsideTolerance.auditStatus).toBe("RED");
    expect(outsideTolerance.flags.some((f) => f.code === "TAX_MATH_MISMATCH")).toBe(true);
    expect(outsideTolerance.discrepancyAmount).toBe(1.01);
  });

  it("supports negative and positive roundOff adjustments in total calculation", () => {
    const base = buildGreenInvoice();
    const result = evaluateInvoiceAudit({
      ...base,
      extractedData: {
        ...base.extractedData,
        taxableAmount: 1000.3,
        cgst: 90.03,
        sgst: 90.03,
        roundOff: -0.36,
        totalAmount: 1180,
        gstRate: 18,
      },
    });

    expect(result.auditStatus).toBe("GREEN");
  });

  it("flags DUPLICATE_FILE fast-path as RED without noisy missing-field warnings", () => {
    const result = evaluateInvoiceAudit({
      fileHash: "b".repeat(64),
      extractedData: {
        vendorName: null,
        vendorGstin: null,
        invoiceNumber: null,
        invoiceDate: null,
        taxableAmount: 0,
        cgst: 0,
        sgst: 0,
        igst: 0,
        totalAmount: 0,
      },
      aiMeta: { confidenceScore: 0 },
      context: {
        duplicateFileMatch: { invoiceId: "inv_100", fileName: "dec-bill.pdf" },
        skipExtractionChecks: true,
      },
    });

    expect(result.auditStatus).toBe("RED");
    expect(result.flags).toHaveLength(1);
    expect(result.flags[0]?.code).toBe("DUPLICATE_FILE");
  });

  it("flags DUPLICATE_INVOICE and INVALID_GSTIN checksum failure as RED", () => {
    const base = buildGreenInvoice();
    const corruptedGstin = `${VALID_VENDOR_MH.slice(0, 14)}${
      VALID_VENDOR_MH.charAt(14) === "A" ? "B" : "A"
    }`;

    const result = evaluateInvoiceAudit({
      ...base,
      extractedData: {
        ...base.extractedData,
        vendorGstin: corruptedGstin,
      },
      context: {
        ...base.context,
        duplicateInvoiceMatch: { invoiceId: "inv_prev_01", invoiceNumber: "INV-2026-001" },
      },
    });

    expect(result.auditStatus).toBe("RED");
    const codes = result.flags.map((f) => f.code);
    expect(codes).toContain("DUPLICATE_INVOICE");
    expect(codes).toContain("INVALID_GSTIN");
  });

  it("flags TAX_TYPE_CONFLICT when CGST/SGST and IGST coexist or CGST != SGST", () => {
    const base = buildGreenInvoice();
    const mixedTax = evaluateInvoiceAudit({
      ...base,
      extractedData: {
        ...base.extractedData,
        cgst: 450,
        sgst: 450,
        igst: 900,
      },
    });
    expect(mixedTax.auditStatus).toBe("RED");
    expect(mixedTax.flags.some((f) => f.code === "TAX_TYPE_CONFLICT")).toBe(true);

    const unequalSplit = evaluateInvoiceAudit({
      ...base,
      extractedData: {
        ...base.extractedData,
        cgst: 950,
        sgst: 850,
      },
    });
    expect(unequalSplit.auditStatus).toBe("RED");
    expect(unequalSplit.flags.some((f) => f.code === "TAX_TYPE_CONFLICT")).toBe(true);
    expect(unequalSplit.discrepancyAmount).toBe(100);
  });

  it("flags STATE_TAX_CONFLICT as YELLOW when inter-state vendor charges CGST/SGST", () => {
    const base = buildGreenInvoice();
    const result = evaluateInvoiceAudit({
      ...base,
      extractedData: {
        ...base.extractedData,
        placeOfSupplyStateCode: null, // falls back to buyer GSTIN state (Delhi 07)
      },
      context: {
        businessGstin: VALID_BUYER_DL,
        referenceDate: FIXED_NOW,
      },
    });

    expect(result.auditStatus).toBe("YELLOW");
    expect(result.flags.some((f) => f.code === "STATE_TAX_CONFLICT")).toBe(true);
  });

  it("flags GST_RATE_DEVIATION, MISSING_CRITICAL_FIELD, DATE_ANOMALY, and LOW_AI_CONFIDENCE as YELLOW", () => {
    const result = evaluateInvoiceAudit({
      fileHash: "c".repeat(64),
      extractedData: {
        vendorName: null,
        vendorGstin: VALID_VENDOR_MH,
        invoiceNumber: "INV-OLD",
        invoiceDate: "15/01/2024", // > 18 months before Dec 2026
        placeOfSupplyStateCode: "27",
        taxableAmount: 10000,
        cgst: 600,
        sgst: 600,
        igst: 0,
        totalAmount: 11200,
        gstRate: 18, // extracted 12% tax (1200) vs 18% expected (1800)
      },
      aiMeta: {
        confidenceScore: 62,
        fallbackTriggered: false,
      },
      context: {
        businessGstin: VALID_BUYER_MH,
        referenceDate: FIXED_NOW,
      },
    });

    expect(result.auditStatus).toBe("YELLOW");
    const codes = result.flags.map((f) => f.code);
    expect(codes).toContain("GST_RATE_DEVIATION");
    expect(codes).toContain("MISSING_CRITICAL_FIELD");
    expect(codes).toContain("DATE_ANOMALY");
    expect(codes).toContain("LOW_AI_CONFIDENCE");
  });

  it("flags future invoice dates as DATE_ANOMALY (YELLOW)", () => {
    const base = buildGreenInvoice();
    const result = evaluateInvoiceAudit({
      ...base,
      extractedData: {
        ...base.extractedData,
        invoiceDate: "2027-01-15",
      },
    });

    expect(result.auditStatus).toBe("YELLOW");
    expect(result.flags.some((f) => f.code === "DATE_ANOMALY")).toBe(true);
  });

  it("flags PAYMENT_MISMATCH as RED when reconciled bank sheet differs by more than ₹1", () => {
    const base = buildGreenInvoice();
    const result = evaluateInvoiceAudit({
      ...base,
      context: {
        ...base.context,
        reconciliation: {
          status: "AMOUNT_MISMATCH",
          sheetAmount: 11200,
          sheetReference: "NEFT-88412",
        },
      },
    });

    expect(result.auditStatus).toBe("RED");
    const flag = result.flags.find((f) => f.code === "PAYMENT_MISMATCH");
    expect(flag).toBeDefined();
    expect(flag?.discrepancyAmount).toBe(600);
    expect(result.discrepancyAmount).toBe(600);
  });

  it("ensures RED takes precedence when both ERROR and WARNING flags are present", () => {
    const base = buildGreenInvoice();
    const result = evaluateInvoiceAudit({
      ...base,
      extractedData: {
        ...base.extractedData,
        vendorName: null, // WARNING
        totalAmount: 15000, // ERROR
      },
      aiMeta: {
        confidenceScore: 55, // WARNING
      },
    });

    expect(result.auditStatus).toBe("RED");
    expect(result.flags.some((f) => f.severity === "WARNING")).toBe(true);
    expect(result.flags.some((f) => f.severity === "ERROR")).toBe(true);
  });

  it("evaluates MSME Sec 43B(h) overdue trap & RCM Sec 9(3) rules deterministically inside rulesEngine", () => {
    const base = buildGreenInvoice();
    const res = evaluateInvoiceAudit({
      ...base,
      extractedData: {
        ...base.extractedData,
        invoiceDate: "2026-10-15", // 66 days before FIXED_NOW (2026-12-20)
        msmeUdyamNumber: "UDYAM-MH-26-0123456",
        msmeCategory: "SMALL",
        reverseChargeApplicable: true, // conflict because vendor charged CGST+SGST
      },
      context: {
        ...base.context,
        msmePaymentStatus: "UNPAID",
      },
    });

    expect(res.auditStatus).toBe("RED");
    const codes = res.flags.map((f) => f.code);
    expect(codes).toContain("MSME_43BH_OVERDUE");
    expect(codes).toContain("RCM_TAX_CHARGED_BY_VENDOR");
    expect(res.compliance.msme.status).toBe("OVERDUE");
    expect(res.compliance.rcm.status).toBe("TAX_CONFLICT");

    const settled = evaluateInvoiceAudit({
      ...base,
      extractedData: {
        ...base.extractedData,
        invoiceDate: "2026-10-15",
        msmeUdyamNumber: "UDYAM-MH-26-0123456",
        msmeCategory: "SMALL",
        reverseChargeApplicable: true,
      },
      context: {
        ...base.context,
        msmePaymentStatus: "PAID",
        rcmStatusOverride: "RCM_PAID",
      },
    });

    expect(settled.auditStatus).toBe("GREEN");
    expect(settled.compliance.msme.status).toBe("PAID_SETTLED");
    expect(settled.compliance.rcm.status).toBe("RCM_PAID");
  });
});
