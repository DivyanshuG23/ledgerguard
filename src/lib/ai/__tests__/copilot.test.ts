import { describe, expect, it } from "vitest";
import {
  parseRouteEntityIds,
  type CopilotWorkspaceSnapshot,
} from "@/lib/ai/copilotContext";
import { buildDeterministicCopilotFallback } from "@/lib/ai/copilotService";

const BASE_SNAPSHOT: CopilotWorkspaceSnapshot = {
  pathname: "/dashboard",
  userProfile: {
    name: "CA Divya Sharma",
    businessName: "Sharma & Associates",
    businessGstin: "27AAACB2894G1Z9",
    role: "admin",
  },
  summary: {
    clientCount: 2,
    totalRuns: 2,
    totalInvoices: 4,
    verifiedCount: 2,
    warningCount: 1,
    flaggedCount: 1,
    totalTaxableInr: "₹45,000.00",
    totalGstInr: "₹8,100.00",
    totalDiscrepancyInr: "₹600.00",
  },
  clients: [
    { id: "c1", name: "Horizon Retail", gstin: "27AABCU9603R1Z5", portalEnabled: true },
  ],
  recentRuns: [
    {
      id: "r1",
      title: "Dec 2026 Vendor Bills",
      period: "2026-12",
      totalInvoices: 4,
      verifiedCount: 2,
      warningCount: 1,
      flaggedCount: 1,
      discrepancyInr: "₹600.00",
      gstr2bMatched: 2,
      gstr2bMissing: 1,
    },
  ],
  attentionInvoices: [
    {
      id: "inv1",
      auditRunId: "r1",
      fileName: "bharat_freight.pdf",
      vendorName: "Bharat Freight Carriers",
      vendorGstin: "07AABCU9603R1Z9",
      invoiceNumber: "BFC/882",
      totalInr: "₹11,200.00",
      auditStatus: "RED",
      flagCodes: ["TAX_MATH_MISMATCH"],
      gstr2bStatus: "MISSING_IN_2B",
    },
  ],
  recentActivity: [
    {
      action: "GSTR2B_RECONCILED",
      summary: "Reconciled 4 invoices against GSTR-2B JSON",
      when: "21 Dec 2026",
    },
  ],
  activeRun: null,
  activeInvoice: null,
};

describe("copilotContext & deterministic fallback", () => {
  it("parses AuditRun and Invoice ObjectIds cleanly from paths", () => {
    const runParsed = parseRouteEntityIds("/audit/676500000000000000000010");
    expect(runParsed.auditRunId).toBe("676500000000000000000010");
    expect(runParsed.invoiceId).toBeNull();

    const invParsed = parseRouteEntityIds("/invoices/676500000000000000000022?foo=bar");
    expect(invParsed.invoiceId).toBe("676500000000000000000022");
    expect(invParsed.auditRunId).toBeNull();
  });

  it("summarizes active invoice flags when inspecting a bill", () => {
    const snap: CopilotWorkspaceSnapshot = {
      ...BASE_SNAPSHOT,
      pathname: "/invoices/inv1",
      activeInvoice: {
        id: "inv1",
        auditRunId: "r1",
        fileName: "bharat_freight.pdf",
        vendorName: "Bharat Freight Carriers",
        vendorGstin: "07AABCU9603R1Z9",
        invoiceNumber: "BFC/882",
        invoiceDate: "14 Dec 2026",
        taxableInr: "₹10,000.00",
        cgstInr: "₹900.00",
        sgstInr: "₹900.00",
        igstInr: "₹0.00",
        totalInr: "₹11,200.00",
        auditStatus: "RED",
        gstr2bStatus: "MISSING_IN_2B",
        reconciliationStatus: "UNCHECKED",
        isOverridden: false,
        flags: [
          {
            code: "TAX_MATH_MISMATCH",
            severity: "ERROR",
            message: "Printed total ₹11,200 differs by ₹600.",
            discrepancyInr: "₹600.00",
          },
        ],
      },
    };

    const reply = buildDeterministicCopilotFallback("Why is this flagged?", snap);
    expect(reply.answerMarkdown).toContain("BFC/882");
    expect(reply.answerMarkdown).toContain("TAX_MATH_MISMATCH");
    expect(reply.suggestedActions[0]?.href).toBe("/audit/r1");
  });

  it("recalls recent activity when user asks what they did recently", () => {
    const reply = buildDeterministicCopilotFallback("Maine abhi tak kya kiya?", BASE_SNAPSHOT);
    expect(reply.answerMarkdown).toContain("GSTR2B_RECONCILED");
    expect(reply.suggestedActions[0]?.href).toBe("/activity");
  });
});
