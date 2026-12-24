import { describe, expect, it } from "vitest";
import { computeGstinCheckDigit } from "@/lib/audit/gstin";
import { matchInvoiceWithGstr2b, parseGstr2bBuffer } from "@/lib/audit/gstr2b";
import { evaluateInvoiceAudit } from "@/lib/audit/rulesEngine";

const VENDOR_GSTIN = `27AABCU9603R1Z${computeGstinCheckDigit("27AABCU9603R1Z")}`;
const BUYER_GSTIN = `27AAACB2894G1Z${computeGstinCheckDigit("27AAACB2894G1Z")}`;

describe("GSTR-2B parser, matcher & rulesEngine integration", () => {
  it("parses official GSTN GSTR-2B JSON B2B records", async () => {
    const jsonPayload = JSON.stringify({
      data: {
        docdata: {
          b2b: [
            {
              ctin: VENDOR_GSTIN,
              inv: [
                {
                  inum: "APX/26/01",
                  txval: 10000,
                  cgst: 900,
                  sgst: 900,
                  igst: 0,
                  cess: 0,
                },
              ],
            },
          ],
        },
      },
    });

    const entries = await parseGstr2bBuffer(Buffer.from(jsonPayload, "utf8"), "gstr2b.json");
    expect(entries).toHaveLength(1);
    expect(entries[0]?.supplierGstin).toBe(VENDOR_GSTIN);
    expect(entries[0]?.totalTax).toBe(1800);
  });

  it("matches clean bills, flags TAX_MISMATCH_2B, and flags MISSING_IN_2B", () => {
    const entries = [
      {
        supplierGstin: VENDOR_GSTIN,
        invoiceNumber: "INV-01",
        normalizedInvoiceNumber: "INV-01",
        taxableValue: 10000,
        cgst: 900,
        sgst: 900,
        igst: 0,
        cess: 0,
        totalTax: 1800,
      },
    ];

    const matched = matchInvoiceWithGstr2b(
      {
        vendorGstin: VENDOR_GSTIN,
        normalizedInvoiceNumber: "INV-01",
        cgst: 900,
        sgst: 900,
        igst: 0,
        cess: 0,
      },
      entries
    );
    expect(matched.status).toBe("MATCHED_2B");

    const mismatch = matchInvoiceWithGstr2b(
      {
        vendorGstin: VENDOR_GSTIN,
        normalizedInvoiceNumber: "INV-01",
        cgst: 600,
        sgst: 600,
        igst: 0,
        cess: 0,
      },
      entries
    );
    expect(mismatch.status).toBe("TAX_MISMATCH_2B");
    expect(mismatch.taxDifference).toBe(600);

    const missing = matchInvoiceWithGstr2b(
      {
        vendorGstin: VENDOR_GSTIN,
        normalizedInvoiceNumber: "INV-999",
        cgst: 900,
        sgst: 900,
        igst: 0,
        cess: 0,
      },
      entries
    );
    expect(missing.status).toBe("MISSING_IN_2B");
  });

  it("flags ITC_MISSING_IN_GSTR2B as RED inside evaluateInvoiceAudit", () => {
    const res = evaluateInvoiceAudit({
      fileHash: "a".repeat(64),
      extractedData: {
        vendorName: "Apex Supplies",
        vendorGstin: VENDOR_GSTIN,
        invoiceNumber: "INV-999",
        invoiceDate: "2026-12-10",
        placeOfSupplyStateCode: "27",
        taxableAmount: 10000,
        cgst: 900,
        sgst: 900,
        igst: 0,
        totalAmount: 11800,
      },
      aiMeta: { confidenceScore: 95 },
      context: {
        businessGstin: BUYER_GSTIN,
        referenceDate: new Date("2026-12-20T00:00:00.000Z"),
        gstr2b: { status: "MISSING_IN_2B", totalTaxIn2b: null },
      },
    });

    expect(res.auditStatus).toBe("RED");
    expect(res.flags.some((f) => f.code === "ITC_MISSING_IN_GSTR2B")).toBe(true);
    expect(res.discrepancyAmount).toBe(1800);
  });
});
