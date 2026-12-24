import { describe, expect, it } from "vitest";
import {
  AiExtractedInvoiceSchema,
  normalizeInvoiceNumber,
} from "@/lib/schemas/invoice.zod";

describe("AiExtractedInvoiceSchema", () => {
  it("parses a complete valid Indian GST invoice", () => {
    const parsed = AiExtractedInvoiceSchema.parse({
      vendorName: "  Bharat Logistics Pvt Ltd  ",
      vendorGstin: " 27aabcb1234c1z5 ",
      invoiceNumber: "BL/26-27/0042",
      invoiceDate: "20/12/2026",
      placeOfSupplyStateCode: "27",
      taxableAmount: 10000,
      cgst: 900,
      sgst: 900,
      igst: 0,
      cess: 0,
      roundOff: -0.45,
      totalAmount: 11799.55,
      gstRate: 18,
      confidenceScore: 94,
      extractionWarnings: [],
      lineItems: [
        {
          description: "Freight Services",
          hsnSac: "996511",
          quantity: 1,
          taxableValue: 10000,
          gstRate: 18,
          taxAmount: 1800,
        },
      ],
    });

    expect(parsed.vendorName).toBe("Bharat Logistics Pvt Ltd");
    expect(parsed.vendorGstin).toBe("27AABCB1234C1Z5");
    expect(parsed.roundOff).toBe(-0.45);
    expect(parsed.lineItems).toHaveLength(1);
  });

  it("normalizes empty strings to null and supports multi-rate bills (gstRate: null)", () => {
    const parsed = AiExtractedInvoiceSchema.parse({
      vendorName: "",
      vendorGstin: "   ",
      invoiceNumber: "INV-99",
      invoiceDate: null,
      taxableAmount: 5000.129,
      cgst: 450,
      sgst: 450,
      igst: 0,
      totalAmount: 5900.13,
      gstRate: null,
    });

    expect(parsed.vendorName).toBeNull();
    expect(parsed.vendorGstin).toBeNull();
    expect(parsed.taxableAmount).toBe(5000.13);
    expect(parsed.gstRate).toBeNull();
    expect(parsed.cess).toBe(0);
    expect(parsed.roundOff).toBe(0);
    expect(parsed.confidenceScore).toBe(70);
  });

  it("rejects negative tax amounts and invalid confidence scores", () => {
    expect(() =>
      AiExtractedInvoiceSchema.parse({
        taxableAmount: -100,
        totalAmount: 100,
      })
    ).toThrow();

    expect(() =>
      AiExtractedInvoiceSchema.parse({
        taxableAmount: 100,
        totalAmount: 118,
        confidenceScore: 150,
      })
    ).toThrow();

    expect(() =>
      AiExtractedInvoiceSchema.parse({
        taxableAmount: 100,
        roundOff: 500,
        totalAmount: 600,
      })
    ).toThrow();
  });
});

describe("normalizeInvoiceNumber", () => {
  it("trims, uppercases, and strips internal whitespace", () => {
    expect(normalizeInvoiceNumber("  inv - 0042 / 26 ")).toBe("INV-0042/26");
    expect(normalizeInvoiceNumber("   ")).toBeNull();
    expect(normalizeInvoiceNumber(null)).toBeNull();
  });
});
