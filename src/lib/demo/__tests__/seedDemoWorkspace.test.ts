import { describe, expect, it } from "vitest";
import { computeGstinCheckDigit } from "@/lib/audit/gstin";
import { evaluateInvoiceAudit } from "@/lib/audit/rulesEngine";
import { buildSampleInvoicePdf } from "@/lib/demo/seedDemoWorkspace";
import { detectSupportedMimeType } from "@/lib/storage/storageProvider";

describe("demo workspace PDF generator", () => {
  it("generates a valid %PDF-1.4 binary recognized by magic-byte validation", () => {
    const buffer = buildSampleInvoicePdf([
      "TAX INVOICE - TEST VENDOR",
      "Total: INR 11,800.00",
    ]);

    expect(detectSupportedMimeType(buffer)).toBe("application/pdf");
    const text = buffer.toString("utf8");
    expect(text).toContain("TAX INVOICE - TEST VENDOR");
    expect(text).toContain("%%EOF");
  });

  it("flags seeded showcase MSME Sec 43B(h) + Advocate RCM scenarios cleanly", () => {
    const vendorGstin = `27AABCU9603R1Z${computeGstinCheckDigit("27AABCU9603R1Z")}`;
    const buyerGstin = `29AAACB2894G1Z${computeGstinCheckDigit("29AAACB2894G1Z")}`;
    const res = evaluateInvoiceAudit({
      fileHash: "d".repeat(64),
      extractedData: {
        vendorName: "Deshmukh Legal & Associates",
        vendorGstin,
        invoiceNumber: "DLA/26/109",
        invoiceDate: new Date("2026-10-15T00:00:00.000Z"),
        placeOfSupplyStateCode: "29",
        taxableAmount: 25000,
        cgst: 0,
        sgst: 0,
        igst: 0,
        totalAmount: 25000,
        gstRate: 18,
        msmeUdyamNumber: "UDYAM-MH-26-0148921",
        msmeCategory: "SMALL",
        reverseChargeApplicable: true,
        lineItems: [{ description: "High Court Litigation Retainership", hsnSac: "998212" }],
      },
      aiMeta: { confidenceScore: 95, fallbackTriggered: false },
      context: {
        businessGstin: buyerGstin,
        referenceDate: new Date("2026-12-21T00:00:00.000Z"),
      },
    });

    expect(res.auditStatus).toBe("RED");
    expect(res.flags.map((f) => f.code)).toContain("MSME_43BH_OVERDUE");
    expect(res.flags.map((f) => f.code)).toContain("RCM_LIABILITY_DUE");
    expect(res.flags.map((f) => f.code)).not.toContain("GST_RATE_DEVIATION");
    expect(res.compliance.msme.status).toBe("OVERDUE");
    expect(res.compliance.rcm.status).toBe("RCM_REQUIRED");

    const resolved = evaluateInvoiceAudit({
      fileHash: "d".repeat(64),
      extractedData: {
        vendorName: "Deshmukh Legal & Associates",
        vendorGstin,
        invoiceNumber: "DLA/26/109",
        invoiceDate: new Date("2026-10-15T00:00:00.000Z"),
        placeOfSupplyStateCode: "29",
        taxableAmount: 25000,
        cgst: 0,
        sgst: 0,
        igst: 0,
        totalAmount: 25000,
        gstRate: 18,
        msmeUdyamNumber: "UDYAM-MH-26-0148921",
        msmeCategory: "SMALL",
        reverseChargeApplicable: true,
        lineItems: [{ description: "High Court Litigation Retainership", hsnSac: "998212" }],
      },
      aiMeta: { confidenceScore: 95, fallbackTriggered: false },
      context: {
        businessGstin: buyerGstin,
        msmePaymentStatus: "PAID",
        rcmStatusOverride: "RCM_PAID",
        referenceDate: new Date("2026-12-21T00:00:00.000Z"),
      },
    });
    expect(resolved.auditStatus).toBe("GREEN");
    expect(resolved.flags).toHaveLength(0);
  });
});
