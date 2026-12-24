import { describe, expect, it } from "vitest";
import { buildVendorDisputeMessage } from "@/lib/audit/disputeTemplates";

describe("buildVendorDisputeMessage", () => {
  it("formats crisp WhatsApp and email dispute drafts listing flagged variances", () => {
    const draft = buildVendorDisputeMessage({
      vendorName: "Bharat Freight Carriers",
      vendorGstin: "07AAACB2894G1Z9",
      invoiceNumber: "BFC/26-27/882",
      invoiceDate: "2026-12-14",
      totalAmount: 11200,
      auditStatus: "RED",
      buyerFirmName: "Sharma & Associates CA",
      flags: [
        {
          code: "TAX_MATH_MISMATCH",
          severity: "ERROR",
          message: "Printed total ₹11,200 does not match computed sum ₹11,800.",
          discrepancyAmount: 600,
        },
      ],
    });

    expect(draft.subject).toContain("BFC/26-27/882");
    expect(draft.body).toContain("Sharma & Associates CA");
    expect(draft.body).toContain("TAX_MATH_MISMATCH");
    expect(draft.body).toContain("₹600.00");
    expect(draft.whatsappHref).toContain("https://wa.me/?text=");
    expect(draft.mailtoHref).toContain("mailto:?subject=");
  });
});
