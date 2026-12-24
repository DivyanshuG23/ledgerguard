import { describe, expect, it } from "vitest";
import {
  computeGstAnalytics,
  computeVendorDirectory,
  type AnalyticsInvoiceInput,
} from "@/lib/audit/analyticsService";
import { computeGstinCheckDigit } from "@/lib/audit/gstin";

const VALID_MH_GSTIN = `27AABCU9603R1Z${computeGstinCheckDigit("27AABCU9603R1Z")}`;
const VALID_DL_GSTIN = `07AAACB2894G1Z${computeGstinCheckDigit("07AAACB2894G1Z")}`;

const SAMPLE_INVOICES: AnalyticsInvoiceInput[] = [
  {
    id: "1",
    auditStatus: "GREEN",
    flags: [],
    createdAt: new Date("2026-11-10T00:00:00.000Z"),
    extractedData: {
      vendorName: "Apex Supplies",
      vendorGstin: VALID_MH_GSTIN,
      invoiceDate: new Date("2026-11-05T00:00:00.000Z"),
      taxableAmount: 10000,
      cgst: 900,
      sgst: 900,
      igst: 0,
      cess: 0,
      totalAmount: 11800,
    },
  },
  {
    id: "2",
    auditStatus: "RED",
    flags: [
      {
        code: "TAX_MATH_MISMATCH",
        severity: "ERROR",
        message: "Mismatch",
        discrepancyAmount: 500,
      },
    ],
    createdAt: new Date("2026-12-10T00:00:00.000Z"),
    extractedData: {
      vendorName: "Delhi Freight",
      vendorGstin: VALID_DL_GSTIN,
      invoiceDate: new Date("2026-12-08T00:00:00.000Z"),
      taxableAmount: 20000,
      cgst: 0,
      sgst: 0,
      igst: 3600,
      cess: 0,
      totalAmount: 24100,
    },
  },
];

describe("analyticsService", () => {
  it("groups vendor compliance risk and spend accurately", () => {
    const vendors = computeVendorDirectory(SAMPLE_INVOICES);
    expect(vendors).toHaveLength(2);
    expect(vendors[0]?.vendorName).toBe("Delhi Freight");
    expect(vendors[0]?.riskLevel).toBe("HIGH");
    expect(vendors[0]?.discrepancyExposure).toBe(500);
    expect(vendors[1]?.riskLevel).toBe("LOW");
    expect(vendors[1]?.stateName).toBe("Maharashtra");
  });

  it("computes ITC eligibility split, tax mix, and monthly trend", () => {
    const summary = computeGstAnalytics(SAMPLE_INVOICES);
    expect(summary.eligibleItcGst).toBe(1800);
    expect(summary.blockedRiskItcGst).toBe(3600);
    expect(summary.cgstTotal).toBe(900);
    expect(summary.sgstTotal).toBe(900);
    expect(summary.igstTotal).toBe(3600);
    expect(summary.monthlyTrend.map((m) => m.month)).toEqual(["2026-11", "2026-12"]);
    expect(summary.topRules[0]?.code).toBe("TAX_MATH_MISMATCH");
  });
});
