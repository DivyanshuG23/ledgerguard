import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import {
  buildAuditCsvBuffer,
  buildAuditExcelBuffer,
  sanitizeSpreadsheetCell,
  type ExportInvoiceInput,
  type ExportRunInput,
} from "@/lib/export/excel";

const SAMPLE_RUN: ExportRunInput = {
  title: "Dec 2026 Vendor Bills",
  financialPeriod: "2026-12",
  businessGstinSnapshot: "27AAACB2894G1Z5",
  totalInvoices: 2,
  verifiedCount: 1,
  warningCount: 0,
  flaggedCount: 1,
  totalTaxableAmount: 15000,
  totalGstAmount: 2700,
  totalDiscrepancyAmount: 500,
  reconciliationSummary: {
    uploadedSheetName: "bank.csv",
    matchedCount: 1,
    mismatchCount: 1,
    unmatchedCount: 0,
  },
  createdAt: new Date("2026-12-20T00:00:00.000Z"),
};

const SAMPLE_INVOICES: ExportInvoiceInput[] = [
  {
    fileName: "clean.pdf",
    fileHash: "a".repeat(64),
    auditStatus: "GREEN",
    flags: [],
    extractedData: {
      vendorName: "Apex Supplies",
      vendorGstin: "27AABCU9603R1Z5",
      invoiceNumber: "INV-01",
      invoiceDate: new Date("2026-12-10T00:00:00.000Z"),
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
      sheetReference: "UTR-1",
      sheetAmount: 11800,
      differenceAmount: 0,
    },
    manualOverride: { isOverridden: false, notes: "" },
  },
  {
    fileName: "flagged.pdf",
    fileHash: "b".repeat(64),
    auditStatus: "RED",
    flags: [
      {
        code: "TAX_MATH_MISMATCH",
        severity: "ERROR",
        message: "Math mismatch",
        discrepancyAmount: 500,
      },
    ],
    extractedData: {
      vendorName: "=CMD|'/C calc'!A0", // Formula injection attempt
      vendorGstin: "27AABCU9603R1Z5",
      invoiceNumber: "INV-02",
      invoiceDate: new Date("2026-12-12T00:00:00.000Z"),
      placeOfSupplyStateCode: "27",
      taxableAmount: 5000,
      cgst: 450,
      sgst: 450,
      igst: 0,
      cess: 0,
      roundOff: 0,
      totalAmount: 6400,
      gstRate: 18,
    },
    reconciliation: {
      status: "AMOUNT_MISMATCH",
      sheetReference: "UTR-2",
      sheetAmount: 5900,
      differenceAmount: 500,
    },
    manualOverride: { isOverridden: false, notes: "" },
  },
];

describe("CA Excel & CSV Export", () => {
  it("generates a 4-sheet .xlsx workbook with accurate filtered rows", async () => {
    const buffer = await buildAuditExcelBuffer(SAMPLE_RUN, SAMPLE_INVOICES);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);

    expect(wb.worksheets.map((ws) => ws.name)).toEqual([
      "Summary",
      "All Invoices",
      "Flagged Action Items",
      "Tally Ready (Verified)",
    ]);

    expect(wb.getWorksheet("All Invoices")?.rowCount).toBe(3); // header + 2 rows
    expect(wb.getWorksheet("Flagged Action Items")?.rowCount).toBe(2); // header + 1 RED
    expect(wb.getWorksheet("Tally Ready (Verified)")?.rowCount).toBe(2); // header + 1 GREEN
  });

  it("neutralizes spreadsheet formula injection in CSV and Excel cells", () => {
    expect(sanitizeSpreadsheetCell("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
    expect(sanitizeSpreadsheetCell("+1234")).toBe("'+1234");
    expect(sanitizeSpreadsheetCell("Apex Supplies")).toBe("Apex Supplies");

    const csv = buildAuditCsvBuffer(SAMPLE_INVOICES).toString("utf8");
    expect(csv).toContain("'=CMD|'/C calc'!A0");
  });
});
