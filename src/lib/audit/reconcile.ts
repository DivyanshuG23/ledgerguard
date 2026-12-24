import ExcelJS from "exceljs";
import { roundCurrency } from "@/lib/format";
import { normalizeInvoiceNumber } from "@/lib/schemas/invoice.zod";
import type { ReconciliationStatus } from "@/models/Invoice";

export interface PaymentSheetRow {
  rowNumber: number;
  invoiceNumber: string | null;
  normalizedInvoiceNumber: string | null;
  vendorName: string | null;
  vendorGstin: string | null;
  amount: number;
  paymentRef: string | null;
}

export interface InvoiceReconciliationMatch {
  status: ReconciliationStatus;
  sheetReference: string | null;
  sheetAmount: number | null;
  differenceAmount: number;
}

const AMOUNT_TOLERANCE_INR = 1.0;

function normalizeHeader(raw: string): string {
  return raw.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
}

function parseAmountCell(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return roundCurrency(Math.abs(raw));
  }
  if (typeof raw === "string") {
    const cleaned = raw.replace(/[₹$,\s]/g, "").trim();
    if (!cleaned) return null;
    const num = Number(cleaned);
    if (Number.isFinite(num)) {
      return roundCurrency(Math.abs(num));
    }
  }
  return null;
}

function cellToString(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "object" && "text" in raw && typeof raw.text === "string") {
    const trimmed = raw.text.trim();
    return trimmed || null;
  }
  const str = String(raw).trim();
  return str.length > 0 ? str : null;
}

function findColumnIndex(headers: string[], candidates: ReadonlyArray<string>): number {
  for (const candidate of candidates) {
    const idx = headers.findIndex((h) => h === candidate);
    if (idx !== -1) return idx;
  }
  for (const candidate of candidates) {
    const idx = headers.findIndex((h) => h.includes(candidate));
    if (idx !== -1) return idx;
  }
  return -1;
}

function parseCsvMatrix(csvText: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = "";
  let inQuotes = false;

  const normalized = csvText.replace(/^\uFEFF/, "");

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized.charAt(i);
    const next = normalized.charAt(i + 1);

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      currentRow.push(currentCell);
      currentCell = "";
    } else if (ch === "\r" && next === "\n") {
      currentRow.push(currentCell);
      rows.push(currentRow);
      currentRow = [];
      currentCell = "";
      i += 1;
    } else if (ch === "\n" || ch === "\r") {
      currentRow.push(currentCell);
      rows.push(currentRow);
      currentRow = [];
      currentCell = "";
    } else {
      currentCell += ch;
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell);
    rows.push(currentRow);
  }

  return rows.filter((row) => row.some((cell) => cell.trim().length > 0));
}

function extractRowsFromMatrix(matrix: unknown[][]): PaymentSheetRow[] {
  if (matrix.length < 2) {
    throw new Error("Payment sheet must include a header row and at least one data row.");
  }

  const headerRow = matrix[0]!.map((cell) => normalizeHeader(String(cell ?? "")));

  const invCol = findColumnIndex(headerRow, [
    "invoicenumber",
    "invoiceno",
    "invno",
    "billno",
    "billnumber",
    "voucherno",
    "vouchernumber",
  ]);
  const vendorCol = findColumnIndex(headerRow, [
    "vendorname",
    "vendor",
    "partyname",
    "party",
    "supplier",
    "particulars",
  ]);
  const gstinCol = findColumnIndex(headerRow, ["vendorgstin", "gstin", "gstno"]);
  const amountCol = findColumnIndex(headerRow, [
    "totalamount",
    "paidamount",
    "billamount",
    "netamount",
    "amount",
    "total",
    "debit",
    "credit",
  ]);
  const refCol = findColumnIndex(headerRow, [
    "paymentref",
    "utr",
    "referenceno",
    "refno",
    "transactionid",
    "chequeno",
    "reference",
  ]);

  if (amountCol === -1) {
    throw new Error(
      "Could not detect an Amount column (expected header like Amount, Total, Paid Amount, or Debit)."
    );
  }
  if (invCol === -1 && vendorCol === -1) {
    throw new Error(
      "Could not detect an Invoice Number or Vendor Name column to match bills against."
    );
  }

  const parsedRows: PaymentSheetRow[] = [];

  for (let i = 1; i < matrix.length; i++) {
    const row = matrix[i]!;
    const amount = parseAmountCell(row[amountCol]);
    if (amount === null) continue;

    const invoiceNumber = invCol !== -1 ? cellToString(row[invCol]) : null;
    const vendorName = vendorCol !== -1 ? cellToString(row[vendorCol]) : null;
    const vendorGstin =
      gstinCol !== -1 ? (cellToString(row[gstinCol])?.toUpperCase() ?? null) : null;
    const paymentRef = refCol !== -1 ? cellToString(row[refCol]) : null;

    if (!invoiceNumber && !vendorName) continue;

    parsedRows.push({
      rowNumber: i + 1,
      invoiceNumber,
      normalizedInvoiceNumber: normalizeInvoiceNumber(invoiceNumber),
      vendorName,
      vendorGstin,
      amount,
      paymentRef,
    });
  }

  if (parsedRows.length === 0) {
    throw new Error("No valid payment rows with numeric amounts were found in the sheet.");
  }

  return parsedRows;
}

/**
 * Parses a CSV or XLSX Bank/Tally sheet buffer into normalized payment rows.
 */
export async function parsePaymentSheetBuffer(
  buffer: Buffer,
  fileName: string
): Promise<PaymentSheetRow[]> {
  const lowerName = fileName.toLowerCase();

  if (lowerName.endsWith(".csv")) {
    const matrix = parseCsvMatrix(buffer.toString("utf8"));
    return extractRowsFromMatrix(matrix);
  }

  if (lowerName.endsWith(".xlsx")) {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
    const worksheet = workbook.worksheets[0];
    if (!worksheet) {
      throw new Error("Excel workbook has no worksheets.");
    }

    const matrix: unknown[][] = [];
    worksheet.eachRow({ includeEmpty: false }, (row) => {
      const values = Array.isArray(row.values) ? row.values.slice(1) : [];
      matrix.push(values);
    });

    return extractRowsFromMatrix(matrix);
  }

  throw new Error("Unsupported sheet format. Upload a .csv or .xlsx file.");
}

function normalizeVendor(name: string | null | undefined): string {
  return (name ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Deterministically matches an audited invoice against parsed Bank/Tally sheet rows.
 */
export function matchInvoiceWithPaymentSheet(
  invoice: {
    normalizedInvoiceNumber: string | null;
    vendorGstin: string | null;
    vendorName: string | null;
    totalAmount: number;
  },
  sheetRows: ReadonlyArray<PaymentSheetRow>
): InvoiceReconciliationMatch {
  let matchedRow: PaymentSheetRow | undefined;

  // Priority 1: Exact normalized invoice number (prefer same vendorGstin when available)
  if (invoice.normalizedInvoiceNumber) {
    const candidates = sheetRows.filter(
      (r) => r.normalizedInvoiceNumber === invoice.normalizedInvoiceNumber
    );
    if (candidates.length > 0) {
      matchedRow =
        (invoice.vendorGstin
          ? candidates.find((c) => c.vendorGstin === invoice.vendorGstin)
          : undefined) ?? candidates[0];
    }
  }

  // Priority 2: Fallback by normalized vendor name (closest amount)
  if (!matchedRow && invoice.vendorName) {
    const targetVendor = normalizeVendor(invoice.vendorName);
    const vendorMatches = sheetRows.filter((r) => {
      const rowVendor = normalizeVendor(r.vendorName);
      return (
        rowVendor.length > 2 &&
        (rowVendor === targetVendor ||
          rowVendor.includes(targetVendor) ||
          targetVendor.includes(rowVendor))
      );
    });

    if (vendorMatches.length > 0) {
      matchedRow = vendorMatches.reduce((best, curr) => {
        const bestDiff = Math.abs(best.amount - invoice.totalAmount);
        const currDiff = Math.abs(curr.amount - invoice.totalAmount);
        return currDiff < bestDiff ? curr : best;
      });
    }
  }

  if (!matchedRow) {
    return {
      status: "NOT_FOUND_IN_SHEET",
      sheetReference: null,
      sheetAmount: null,
      differenceAmount: 0,
    };
  }

  const diff = roundCurrency(Math.abs(invoice.totalAmount - matchedRow.amount));
  const refLabel =
    matchedRow.paymentRef ??
    matchedRow.invoiceNumber ??
    `Row ${matchedRow.rowNumber}`;

  if (diff > AMOUNT_TOLERANCE_INR) {
    return {
      status: "AMOUNT_MISMATCH",
      sheetReference: refLabel,
      sheetAmount: matchedRow.amount,
      differenceAmount: diff,
    };
  }

  return {
    status: "MATCHED",
    sheetReference: refLabel,
    sheetAmount: matchedRow.amount,
    differenceAmount: diff,
  };
}
