import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import {
  matchInvoiceWithPaymentSheet,
  parsePaymentSheetBuffer,
} from "@/lib/audit/reconcile";

describe("Bank / Tally payment sheet reconciliation", () => {
  it("parses CSV payment sheets including Indian currency formatting", async () => {
    const csv = [
      "Invoice No,Party Name,GSTIN,Paid Amount,UTR Ref",
      'INV-2026-01,"Apex Supplies, Pvt Ltd",27AABCU9603R1Z5,"₹11,800.00",NEFT-1001',
      "INV-2026-02,Metro Steel,27AAACB2894G1Z2,5900,NEFT-1002",
    ].join("\n");

    const rows = await parsePaymentSheetBuffer(Buffer.from(csv, "utf8"), "bank-dec.csv");
    expect(rows).toHaveLength(2);
    expect(rows[0]?.normalizedInvoiceNumber).toBe("INV-2026-01");
    expect(rows[0]?.amount).toBe(11800);
    expect(rows[0]?.paymentRef).toBe("NEFT-1001");
  });

  it("parses XLSX payment sheets cleanly", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Payments");
    ws.addRow(["Bill No", "Vendor", "Bill Amount", "Reference"]);
    ws.addRow(["BL/26/99", "Bharat Logistics", 23600, "RTGS-889"]);
    const buffer = Buffer.from(await wb.xlsx.writeBuffer());

    const rows = await parsePaymentSheetBuffer(buffer, "tally-export.xlsx");
    expect(rows).toHaveLength(1);
    expect(rows[0]?.normalizedInvoiceNumber).toBe("BL/26/99");
    expect(rows[0]?.amount).toBe(23600);
  });

  it("matches exact invoices, detects AMOUNT_MISMATCH, and marks missing bills", () => {
    const sheetRows = [
      {
        rowNumber: 2,
        invoiceNumber: "INV-101",
        normalizedInvoiceNumber: "INV-101",
        vendorName: "Apex Supplies",
        vendorGstin: "27AABCU9603R1Z5",
        amount: 11800,
        paymentRef: "UTR-01",
      },
      {
        rowNumber: 3,
        invoiceNumber: "INV-102",
        normalizedInvoiceNumber: "INV-102",
        vendorName: "Metro Steel",
        vendorGstin: null,
        amount: 5000,
        paymentRef: "UTR-02",
      },
    ];

    const matched = matchInvoiceWithPaymentSheet(
      {
        normalizedInvoiceNumber: "INV-101",
        vendorGstin: "27AABCU9603R1Z5",
        vendorName: "Apex Supplies",
        totalAmount: 11800.5, // within ±₹1 tolerance
      },
      sheetRows
    );
    expect(matched.status).toBe("MATCHED");
    expect(matched.sheetReference).toBe("UTR-01");

    const mismatched = matchInvoiceWithPaymentSheet(
      {
        normalizedInvoiceNumber: "INV-102",
        vendorGstin: null,
        vendorName: "Metro Steel",
        totalAmount: 5900, // ₹900 difference
      },
      sheetRows
    );
    expect(mismatched.status).toBe("AMOUNT_MISMATCH");
    expect(mismatched.differenceAmount).toBe(900);

    const missing = matchInvoiceWithPaymentSheet(
      {
        normalizedInvoiceNumber: "INV-999",
        vendorGstin: null,
        vendorName: "Unknown Co",
        totalAmount: 1000,
      },
      sheetRows
    );
    expect(missing.status).toBe("NOT_FOUND_IN_SHEET");
  });
});
