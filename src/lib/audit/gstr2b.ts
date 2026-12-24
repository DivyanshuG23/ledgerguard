import ExcelJS from "exceljs";
import { roundCurrency } from "@/lib/format";
import { normalizeInvoiceNumber } from "@/lib/schemas/invoice.zod";
import type { Gstr2bStatus } from "@/models/Invoice";

export interface Gstr2bEntry {
  supplierGstin: string | null;
  invoiceNumber: string | null;
  normalizedInvoiceNumber: string | null;
  taxableValue: number;
  igst: number;
  cgst: number;
  sgst: number;
  cess: number;
  totalTax: number;
}

export interface Gstr2bMatchResult {
  status: Gstr2bStatus;
  supplierGstinIn2b: string | null;
  totalTaxIn2b: number | null;
  taxDifference: number;
}

const GSTR2B_TAX_TOLERANCE_INR = 1.0;

function toFiniteNumber(raw: unknown): number {
  if (typeof raw === "number" && Number.isFinite(raw)) return roundCurrency(Math.abs(raw));
  if (typeof raw === "string") {
    const cleaned = raw.replace(/[₹$,\s]/g, "").trim();
    const num = Number(cleaned);
    if (cleaned && Number.isFinite(num)) return roundCurrency(Math.abs(num));
  }
  return 0;
}

function normalizeHeader(raw: string): string {
  return raw.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
}

function findColumn(headers: string[], candidates: ReadonlyArray<string>): number {
  for (const c of candidates) {
    const idx = headers.findIndex((h) => h === c);
    if (idx !== -1) return idx;
  }
  for (const c of candidates) {
    const idx = headers.findIndex((h) => h.includes(c));
    if (idx !== -1) return idx;
  }
  return -1;
}

function parseCsvLines(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  const text = csvText.replace(/^\uFEFF/, "");

  for (let i = 0; i < text.length; i++) {
    const ch = text.charAt(i);
    const next = text.charAt(i + 1);
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\r" && next === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      i += 1;
    } else if (ch === "\n" || ch === "\r") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim().length > 0));
}

function parseGstr2bJson(rawJson: unknown): Gstr2bEntry[] {
  if (!rawJson || typeof rawJson !== "object") {
    throw new Error("Invalid GSTR-2B JSON structure.");
  }

  const root = rawJson as Record<string, unknown>;
  const dataNode = (root.data as Record<string, unknown> | undefined) ?? root;
  const docdata = (dataNode.docdata as Record<string, unknown> | undefined) ?? dataNode;
  const b2bList = docdata.b2b;

  if (!Array.isArray(b2bList)) {
    throw new Error("GSTR-2B JSON does not contain a docdata.b2b array.");
  }

  const entries: Gstr2bEntry[] = [];
  for (const supplierNode of b2bList) {
    if (!supplierNode || typeof supplierNode !== "object") continue;
    const supplier = supplierNode as Record<string, unknown>;
    const ctin =
      typeof supplier.ctin === "string" ? supplier.ctin.trim().toUpperCase() : null;
    const invList = Array.isArray(supplier.inv) ? supplier.inv : [];

    for (const invNode of invList) {
      if (!invNode || typeof invNode !== "object") continue;
      const inv = invNode as Record<string, unknown>;
      const inum = typeof inv.inum === "string" ? inv.inum.trim() : null;
      const igst = toFiniteNumber(inv.igst);
      const cgst = toFiniteNumber(inv.cgst);
      const sgst = toFiniteNumber(inv.sgst);
      const cess = toFiniteNumber(inv.cess);
      const taxableValue = toFiniteNumber(inv.txval);

      entries.push({
        supplierGstin: ctin,
        invoiceNumber: inum,
        normalizedInvoiceNumber: normalizeInvoiceNumber(inum),
        taxableValue,
        igst,
        cgst,
        sgst,
        cess,
        totalTax: roundCurrency(igst + cgst + sgst + cess),
      });
    }
  }

  if (entries.length === 0) {
    throw new Error("No B2B invoice entries found inside GSTR-2B JSON.");
  }
  return entries;
}

function parseGstr2bMatrix(matrix: unknown[][]): Gstr2bEntry[] {
  if (matrix.length < 2) {
    throw new Error("GSTR-2B sheet must have a header row and at least one invoice row.");
  }

  const headers = matrix[0]!.map((cell) => normalizeHeader(String(cell ?? "")));
  const gstinCol = findColumn(headers, ["gstinofsupplier", "suppliergstin", "ctin", "gstin"]);
  const invCol = findColumn(headers, ["invoicenumber", "invoiceno", "inum", "invno", "billno"]);
  const taxableCol = findColumn(headers, ["taxablevalue", "txval", "taxableamount"]);
  const igstCol = findColumn(headers, ["igst", "integratedtax"]);
  const cgstCol = findColumn(headers, ["cgst", "centraltax"]);
  const sgstCol = findColumn(headers, ["sgst", "statetax", "utgst"]);
  const cessCol = findColumn(headers, ["cess"]);
  const totalTaxCol = findColumn(headers, ["totaltax", "taxamount", "itcavailable"]);

  if (invCol === -1) {
    throw new Error("GSTR-2B sheet requires an Invoice Number column.");
  }

  const entries: Gstr2bEntry[] = [];
  for (let i = 1; i < matrix.length; i++) {
    const row = matrix[i]!;
    const rawInv = row[invCol];
    const invoiceNumber =
      rawInv !== null && rawInv !== undefined ? String(rawInv).trim() : "";
    if (!invoiceNumber) continue;

    const supplierGstin =
      gstinCol !== -1 && row[gstinCol]
        ? String(row[gstinCol]).trim().toUpperCase()
        : null;
    const igst = igstCol !== -1 ? toFiniteNumber(row[igstCol]) : 0;
    const cgst = cgstCol !== -1 ? toFiniteNumber(row[cgstCol]) : 0;
    const sgst = sgstCol !== -1 ? toFiniteNumber(row[sgstCol]) : 0;
    const cess = cessCol !== -1 ? toFiniteNumber(row[cessCol]) : 0;
    const explicitTax = totalTaxCol !== -1 ? toFiniteNumber(row[totalTaxCol]) : 0;
    const componentSum = roundCurrency(igst + cgst + sgst + cess);

    entries.push({
      supplierGstin,
      invoiceNumber,
      normalizedInvoiceNumber: normalizeInvoiceNumber(invoiceNumber),
      taxableValue: taxableCol !== -1 ? toFiniteNumber(row[taxableCol]) : 0,
      igst,
      cgst,
      sgst,
      cess,
      totalTax: componentSum > 0 ? componentSum : explicitTax,
    });
  }

  if (entries.length === 0) {
    throw new Error("No valid invoice rows found in GSTR-2B sheet.");
  }
  return entries;
}

/**
 * Parses official GSTN GSTR-2B JSON or exported CSV/XLSX files into normalized B2B entries.
 */
export async function parseGstr2bBuffer(
  buffer: Buffer,
  fileName: string
): Promise<Gstr2bEntry[]> {
  const lower = fileName.toLowerCase();

  if (lower.endsWith(".json")) {
    const parsed = JSON.parse(buffer.toString("utf8")) as unknown;
    return parseGstr2bJson(parsed);
  }

  if (lower.endsWith(".csv")) {
    const matrix = parseCsvLines(buffer.toString("utf8"));
    return parseGstr2bMatrix(matrix);
  }

  if (lower.endsWith(".xlsx")) {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
    const ws = workbook.worksheets[0];
    if (!ws) throw new Error("GSTR-2B Excel workbook has no sheets.");

    const matrix: unknown[][] = [];
    ws.eachRow({ includeEmpty: false }, (row) => {
      matrix.push(Array.isArray(row.values) ? row.values.slice(1) : []);
    });
    return parseGstr2bMatrix(matrix);
  }

  throw new Error("Unsupported GSTR-2B format. Upload .json, .csv, or .xlsx.");
}

/**
 * Matches a vendor invoice deterministically against parsed GSTR-2B entries.
 */
export function matchInvoiceWithGstr2b(
  invoice: {
    vendorGstin: string | null;
    normalizedInvoiceNumber: string | null;
    cgst: number;
    sgst: number;
    igst: number;
    cess: number;
  },
  entries: ReadonlyArray<Gstr2bEntry>
): Gstr2bMatchResult {
  if (!invoice.normalizedInvoiceNumber) {
    return {
      status: "MISSING_IN_2B",
      supplierGstinIn2b: null,
      totalTaxIn2b: null,
      taxDifference: 0,
    };
  }

  const candidates = entries.filter(
    (e) => e.normalizedInvoiceNumber === invoice.normalizedInvoiceNumber
  );

  const match =
    (invoice.vendorGstin
      ? candidates.find((c) => c.supplierGstin === invoice.vendorGstin)
      : undefined) ?? candidates[0];

  if (!match) {
    return {
      status: "MISSING_IN_2B",
      supplierGstinIn2b: null,
      totalTaxIn2b: null,
      taxDifference: 0,
    };
  }

  const invoiceTax = roundCurrency(
    invoice.cgst + invoice.sgst + invoice.igst + invoice.cess
  );
  const diff = roundCurrency(Math.abs(invoiceTax - match.totalTax));

  if (diff > GSTR2B_TAX_TOLERANCE_INR) {
    return {
      status: "TAX_MISMATCH_2B",
      supplierGstinIn2b: match.supplierGstin,
      totalTaxIn2b: match.totalTax,
      taxDifference: diff,
    };
  }

  return {
    status: "MATCHED_2B",
    supplierGstinIn2b: match.supplierGstin,
    totalTaxIn2b: match.totalTax,
    taxDifference: diff,
  };
}
