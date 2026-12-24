import { describe, expect, it } from "vitest";
import { computeAuditRunStatsFromInvoices, escapeRegex } from "@/lib/audit/runService";

describe("runService aggregation helpers", () => {
  it("computes accurate KPI totals and status counts across invoices", () => {
    const stats = computeAuditRunStatsFromInvoices([
      {
        auditStatus: "GREEN",
        extractedData: { taxableAmount: 10000, cgst: 900, sgst: 900, igst: 0, cess: 0 },
        flags: [],
      },
      {
        auditStatus: "YELLOW",
        extractedData: { taxableAmount: 5000, cgst: 0, sgst: 0, igst: 900, cess: 0 },
        flags: [{ code: "MISSING_CRITICAL_FIELD", severity: "WARNING", message: "Missing date" }],
      },
      {
        auditStatus: "RED",
        extractedData: { taxableAmount: 2000, cgst: 180, sgst: 180, igst: 0, cess: 0 },
        flags: [
          {
            code: "TAX_MATH_MISMATCH",
            severity: "ERROR",
            message: "Mismatch",
            discrepancyAmount: 240,
          },
          {
            code: "PAYMENT_MISMATCH",
            severity: "ERROR",
            message: "Payment mismatch",
            discrepancyAmount: 500,
          },
        ],
      },
    ]);

    expect(stats).toEqual({
      totalInvoices: 3,
      verifiedCount: 1,
      warningCount: 1,
      flaggedCount: 1,
      totalTaxableAmount: 17000,
      totalGstAmount: 3060,
      totalDiscrepancyAmount: 500,
      status: "completed",
    });
  });

  it("returns draft status when an audit run has zero invoices", () => {
    const stats = computeAuditRunStatsFromInvoices([]);
    expect(stats.totalInvoices).toBe(0);
    expect(stats.status).toBe("draft");
  });

  it("escapes special regex characters in search queries", () => {
    expect(escapeRegex("INV(2026)+A.1?")).toBe("INV\\(2026\\)\\+A\\.1\\?");
  });
});
