import { describe, expect, it } from "vitest";
import type { ExportInvoiceInput } from "@/lib/export/excel";
import { buildTallyPurchaseXmlBuffer, escapeXml } from "@/lib/export/tallyXml";

const INVOICES: ExportInvoiceInput[] = [
  {
    fileName: "clean.pdf",
    fileHash: "a".repeat(64),
    auditStatus: "GREEN",
    flags: [],
    extractedData: {
      vendorName: "Apex & Sons <Pvt>",
      vendorGstin: "27AABCU9603R1Z5",
      invoiceNumber: "APX-01",
      invoiceDate: new Date("2026-12-15T00:00:00.000Z"),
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
    reconciliation: {
      status: "MATCHED",
      sheetReference: null,
      sheetAmount: null,
      differenceAmount: 0,
    },
    manualOverride: { isOverridden: false, notes: "" },
  },
  {
    fileName: "bad.pdf",
    fileHash: "b".repeat(64),
    auditStatus: "RED",
    flags: [],
    extractedData: {
      vendorName: "Flagged Supplier",
      vendorGstin: null,
      invoiceNumber: "BAD-01",
      invoiceDate: null,
      placeOfSupplyStateCode: null,
      taxableAmount: 5000,
      cgst: 0,
      sgst: 0,
      igst: 900,
      cess: 0,
      roundOff: 0,
      totalAmount: 5900,
      gstRate: 18,
    },
    reconciliation: {
      status: "UNCHECKED",
      sheetReference: null,
      sheetAmount: null,
      differenceAmount: 0,
    },
    manualOverride: { isOverridden: false, notes: "" },
  },
];

describe("Tally Prime XML export", () => {
  it("escapes XML special characters cleanly", () => {
    expect(escapeXml(`Apex & "Sons" <Ltd>`)).toBe("Apex &amp; &quot;Sons&quot; &lt;Ltd&gt;");
  });

  it("includes only verified GREEN invoices inside valid Tally ENVELOPE XML", () => {
    const xml = buildTallyPurchaseXmlBuffer("Dec 2026 Run", INVOICES).toString("utf8");
    expect(xml).toContain("<TALLYREQUEST>Import Data</TALLYREQUEST>");
    expect(xml).toContain("<PARTYLEDGERNAME>Apex &amp; Sons &lt;Pvt&gt;</PARTYLEDGERNAME>");
    expect(xml).toContain("<DATE>20261215</DATE>");
    expect(xml).toContain("<LEDGERNAME>Input CGST</LEDGERNAME>");
    expect(xml).not.toContain("Flagged Supplier");
  });
});
