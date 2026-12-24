import ExcelJS from "exceljs";
import { formatIndianDate, roundCurrency } from "@/lib/format";
import type { AuditFlag, AuditStatus } from "@/lib/schemas/invoice.zod";
import type { IReconciliationSummary } from "@/models/AuditRun";
import type { IInvoiceCompliance, ReconciliationStatus } from "@/models/Invoice";

export interface ExportRunInput {
  title: string;
  financialPeriod: string | null;
  businessGstinSnapshot: string | null;
  totalInvoices: number;
  verifiedCount: number;
  warningCount: number;
  flaggedCount: number;
  totalTaxableAmount: number;
  totalGstAmount: number;
  totalDiscrepancyAmount: number;
  reconciliationSummary: IReconciliationSummary;
  createdAt: Date;
}

export interface ExportInvoiceInput {
  fileName: string;
  fileHash: string;
  auditStatus: AuditStatus;
  flags: AuditFlag[];
  extractedData: {
    vendorName: string | null;
    vendorGstin: string | null;
    invoiceNumber: string | null;
    invoiceDate: Date | null;
    placeOfSupplyStateCode: string | null;
    taxableAmount: number;
    cgst: number;
    sgst: number;
    igst: number;
    cess: number;
    roundOff: number;
    totalAmount: number;
    gstRate: number | null;
  };
  reconciliation: {
    status: ReconciliationStatus;
    sheetReference: string | null;
    sheetAmount: number | null;
    differenceAmount: number;
  };
  manualOverride: {
    isOverridden: boolean;
    notes: string;
  };
  compliance?: IInvoiceCompliance;
}

/**
 * Prevents spreadsheet formula injection (CSV/Excel macro execution) on untrusted strings.
 */
export function sanitizeSpreadsheetCell(value: string): string {
  if (/^[=+\-@\t\r]/.test(value)) {
    return `'${value}`;
  }
  return value;
}

function getInvoiceDiscrepancy(flags: ReadonlyArray<AuditFlag>): number {
  return roundCurrency(
    flags.reduce((maxVal, f) => {
      const val = f.discrepancyAmount ?? 0;
      return val > maxVal ? val : maxVal;
    }, 0)
  );
}

const INVOICE_COLUMNS: Array<{ header: string; key: string; width: number }> = [
  { header: "Audit Status", key: "auditStatus", width: 14 },
  { header: "Vendor Name", key: "vendorName", width: 28 },
  { header: "Vendor GSTIN", key: "vendorGstin", width: 20 },
  { header: "Invoice Number", key: "invoiceNumber", width: 20 },
  { header: "Invoice Date", key: "invoiceDate", width: 15 },
  { header: "Taxable (INR)", key: "taxableAmount", width: 16 },
  { header: "CGST (INR)", key: "cgst", width: 14 },
  { header: "SGST (INR)", key: "sgst", width: 14 },
  { header: "IGST (INR)", key: "igst", width: 14 },
  { header: "Cess (INR)", key: "cess", width: 12 },
  { header: "Round Off", key: "roundOff", width: 12 },
  { header: "Total (INR)", key: "totalAmount", width: 16 },
  { header: "Discrepancy (INR)", key: "discrepancy", width: 18 },
  { header: "Flag Codes", key: "flagCodes", width: 26 },
  { header: "Audit Remarks", key: "flagMessages", width: 45 },
  { header: "Reconciliation", key: "reconcileStatus", width: 20 },
  { header: "MSME Sec 43B(h)", key: "msmeStatus", width: 20 },
  { header: "RCM Sec 9(3)", key: "rcmStatus", width: 20 },
  { header: "Manual Override", key: "manualOverride", width: 18 },
  { header: "Accountant Notes", key: "notes", width: 30 },
  { header: "Source File", key: "fileName", width: 24 },
];

function mapInvoiceToExportRow(inv: ExportInvoiceInput) {
  return {
    auditStatus: inv.auditStatus,
    vendorName: sanitizeSpreadsheetCell(inv.extractedData.vendorName ?? "Unknown"),
    vendorGstin: inv.extractedData.vendorGstin ?? "",
    invoiceNumber: sanitizeSpreadsheetCell(inv.extractedData.invoiceNumber ?? ""),
    invoiceDate: formatIndianDate(inv.extractedData.invoiceDate),
    taxableAmount: inv.extractedData.taxableAmount,
    cgst: inv.extractedData.cgst,
    sgst: inv.extractedData.sgst,
    igst: inv.extractedData.igst,
    cess: inv.extractedData.cess,
    roundOff: inv.extractedData.roundOff,
    totalAmount: inv.extractedData.totalAmount,
    discrepancy: getInvoiceDiscrepancy(inv.flags),
    flagCodes: inv.flags.map((f) => f.code).join(", "),
    flagMessages: sanitizeSpreadsheetCell(inv.flags.map((f) => f.message).join(" | ")),
    reconcileStatus: inv.reconciliation.status,
    msmeStatus: inv.compliance?.msme?.status ?? "NOT_MSME",
    rcmStatus: inv.compliance?.rcm?.status ?? "NOT_APPLICABLE",
    manualOverride: inv.manualOverride.isOverridden ? "Yes" : "No",
    notes: sanitizeSpreadsheetCell(inv.manualOverride.notes || ""),
    fileName: sanitizeSpreadsheetCell(inv.fileName),
  };
}

function styleHeaderRow(sheet: ExcelJS.Worksheet) {
  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
  headerRow.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF0F172A" },
  };
  headerRow.alignment = { vertical: "middle" };
  headerRow.height = 22;
}

/**
 * Generates a multi-sheet CA-ready Excel (.xlsx) workbook for an audit run.
 */
export async function buildAuditExcelBuffer(
  run: ExportRunInput,
  invoices: ReadonlyArray<ExportInvoiceInput>
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "LedgerGuard GST Audit Copilot";
  workbook.created = new Date();

  // Sheet 1: Executive Summary
  const summarySheet = workbook.addWorksheet("Summary");
  summarySheet.columns = [
    { header: "Metric", key: "metric", width: 32 },
    { header: "Value", key: "value", width: 42 },
  ];
  styleHeaderRow(summarySheet);

  summarySheet.addRows([
    { metric: "Audit Run Title", value: sanitizeSpreadsheetCell(run.title) },
    { metric: "Financial Period", value: run.financialPeriod ?? "Not specified" },
    { metric: "Buyer / Client GSTIN", value: run.businessGstinSnapshot ?? "Not configured" },
    { metric: "Run Created", value: formatIndianDate(run.createdAt) },
    { metric: "Total Invoices Audited", value: run.totalInvoices },
    { metric: "Verified (GREEN)", value: run.verifiedCount },
    { metric: "Review Needed (YELLOW)", value: run.warningCount },
    { metric: "Flagged (RED)", value: run.flaggedCount },
    { metric: "Total Taxable Value (INR)", value: run.totalTaxableAmount },
    { metric: "Total GST Amount (INR)", value: run.totalGstAmount },
    { metric: "Total Discrepancy Exposure (INR)", value: run.totalDiscrepancyAmount },
    {
      metric: "Bank/Tally Reconciliation Sheet",
      value: run.reconciliationSummary.uploadedSheetName ?? "Not reconciled",
    },
    { metric: "Reconciled Matched", value: run.reconciliationSummary.matchedCount },
    { metric: "Reconciled Mismatch", value: run.reconciliationSummary.mismatchCount },
    { metric: "Reconciled Not Found", value: run.reconciliationSummary.unmatchedCount },
    {
      metric: "Compliance Disclaimer",
      value:
        "Automated pre-audit copilot output; final GST/ITC sign-off rests with a qualified CA/accountant.",
    },
  ]);

  // Sheet 2: All Invoices
  const allSheet = workbook.addWorksheet("All Invoices");
  allSheet.columns = INVOICE_COLUMNS;
  styleHeaderRow(allSheet);
  allSheet.addRows(invoices.map(mapInvoiceToExportRow));

  // Sheet 3: Flagged Action Items (RED & YELLOW)
  const flaggedSheet = workbook.addWorksheet("Flagged Action Items");
  flaggedSheet.columns = INVOICE_COLUMNS;
  styleHeaderRow(flaggedSheet);
  flaggedSheet.addRows(
    invoices
      .filter((inv) => inv.auditStatus === "RED" || inv.auditStatus === "YELLOW")
      .map(mapInvoiceToExportRow)
  );

  // Sheet 4: Tally Ready (Verified GREEN)
  const tallySheet = workbook.addWorksheet("Tally Ready (Verified)");
  tallySheet.columns = [
    { header: "Voucher Date", key: "invoiceDate", width: 15 },
    { header: "Invoice Number", key: "invoiceNumber", width: 22 },
    { header: "Party Name", key: "vendorName", width: 30 },
    { header: "Party GSTIN", key: "vendorGstin", width: 20 },
    { header: "Place of Supply", key: "placeOfSupply", width: 16 },
    { header: "GST Rate (%)", key: "gstRate", width: 14 },
    { header: "Taxable Amount", key: "taxableAmount", width: 16 },
    { header: "CGST", key: "cgst", width: 14 },
    { header: "SGST", key: "sgst", width: 14 },
    { header: "IGST", key: "igst", width: 14 },
    { header: "Round Off", key: "roundOff", width: 12 },
    { header: "Gross Total", key: "totalAmount", width: 16 },
  ];
  styleHeaderRow(tallySheet);
  tallySheet.addRows(
    invoices
      .filter((inv) => inv.auditStatus === "GREEN")
      .map((inv) => ({
        invoiceDate: formatIndianDate(inv.extractedData.invoiceDate),
        invoiceNumber: sanitizeSpreadsheetCell(inv.extractedData.invoiceNumber ?? ""),
        vendorName: sanitizeSpreadsheetCell(inv.extractedData.vendorName ?? ""),
        vendorGstin: inv.extractedData.vendorGstin ?? "",
        placeOfSupply: inv.extractedData.placeOfSupplyStateCode ?? "",
        gstRate: inv.extractedData.gstRate ?? "Multi",
        taxableAmount: inv.extractedData.taxableAmount,
        cgst: inv.extractedData.cgst,
        sgst: inv.extractedData.sgst,
        igst: inv.extractedData.igst,
        roundOff: inv.extractedData.roundOff,
        totalAmount: inv.extractedData.totalAmount,
      }))
  );

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

function escapeCsvField(value: string | number): string {
  const str = String(value);
  const safe = sanitizeSpreadsheetCell(str);
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/**
 * Generates a UTF-8 BOM CSV export safe against spreadsheet formula injection.
 */
export function buildAuditCsvBuffer(invoices: ReadonlyArray<ExportInvoiceInput>): Buffer {
  const headers = INVOICE_COLUMNS.map((col) => col.header);
  const lines: string[] = [headers.map(escapeCsvField).join(",")];

  for (const inv of invoices) {
    const row = mapInvoiceToExportRow(inv);
    const values = INVOICE_COLUMNS.map(
      (col) => row[col.key as keyof typeof row] ?? ""
    );
    lines.push(values.map(escapeCsvField).join(","));
  }

  return Buffer.from(`\uFEFF${lines.join("\r\n")}`, "utf8");
}
