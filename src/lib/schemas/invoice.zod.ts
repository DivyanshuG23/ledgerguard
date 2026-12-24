import { z } from "zod";
import { roundCurrency } from "@/lib/format";

const optionalTrimmedString = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((val) => {
    if (typeof val !== "string") return null;
    const trimmed = val.trim();
    return trimmed.length > 0 ? trimmed : null;
  });

const optionalUpperTrimmedString = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((val) => {
    if (typeof val !== "string") return null;
    const trimmed = val.trim().toUpperCase();
    return trimmed.length > 0 ? trimmed : null;
  });

const nonNegativeCurrency = z
  .number({ invalid_type_error: "Amount must be a number" })
  .finite()
  .min(0, "Amount cannot be negative")
  .transform(roundCurrency);

const signedCurrency = z
  .number({ invalid_type_error: "Round-off must be a number" })
  .finite()
  .min(-100, "Round-off adjustment exceeds reasonable bounds (-₹100 to +₹100)")
  .max(100, "Round-off adjustment exceeds reasonable bounds (-₹100 to +₹100)")
  .transform(roundCurrency);

export const LineItemSchema = z.object({
  description: z.string().trim().min(1, "Line item description is required"),
  hsnSac: optionalUpperTrimmedString.default(null),
  quantity: z.number().finite().nonnegative().nullable().optional().default(null),
  taxableValue: nonNegativeCurrency,
  gstRate: z.number().finite().min(0).max(28).nullable().optional().default(null),
  taxAmount: nonNegativeCurrency.nullable().optional().default(null),
});

export type InvoiceLineItem = z.infer<typeof LineItemSchema>;

/**
 * Strict runtime validation schema for AI-extracted Indian GST invoice JSON.
 * AI output must pass this boundary before reaching the deterministic rules engine.
 */
export const AiExtractedInvoiceSchema = z.object({
  vendorName: optionalTrimmedString.default(null),
  vendorGstin: optionalUpperTrimmedString.default(null),
  invoiceNumber: optionalTrimmedString.default(null),
  invoiceDate: optionalTrimmedString.default(null),
  placeOfSupplyStateCode: z
    .union([z.string(), z.null(), z.undefined()])
    .transform((val) => {
      if (typeof val !== "string") return null;
      const digits = val.trim().slice(0, 2);
      return /^\d{2}$/.test(digits) ? digits : null;
    })
    .default(null),
  taxableAmount: nonNegativeCurrency,
  cgst: nonNegativeCurrency.default(0),
  sgst: nonNegativeCurrency.default(0),
  igst: nonNegativeCurrency.default(0),
  cess: nonNegativeCurrency.default(0),
  roundOff: signedCurrency.default(0),
  totalAmount: nonNegativeCurrency,
  gstRate: z.number().finite().min(0).max(28).nullable().optional().default(null),
  msmeUdyamNumber: optionalUpperTrimmedString.default(null),
  msmeCategory: z
    .union([z.enum(["MICRO", "SMALL", "MEDIUM"]), z.null(), z.undefined()])
    .transform((val) => val ?? null)
    .default(null),
  reverseChargeApplicable: z.boolean().nullable().optional().default(null),
  confidenceScore: z.number().finite().min(0).max(100).default(70),
  extractionWarnings: z.array(z.string().trim().min(1)).default([]),
  lineItems: z.array(LineItemSchema).default([]),
});

export type AiExtractedInvoice = z.infer<typeof AiExtractedInvoiceSchema>;

export const AuditStatusSchema = z.enum(["GREEN", "YELLOW", "RED"]);
export type AuditStatus = z.infer<typeof AuditStatusSchema>;

export const AuditSeveritySchema = z.enum(["WARNING", "ERROR"]);
export type AuditSeverity = z.infer<typeof AuditSeveritySchema>;

export const AuditFlagSchema = z.object({
  code: z.string().trim().min(1),
  severity: AuditSeveritySchema,
  message: z.string().trim().min(1),
  field: z.string().trim().optional(),
  expectedValue: z.union([z.number(), z.string()]).optional(),
  actualValue: z.union([z.number(), z.string()]).optional(),
  discrepancyAmount: z.number().finite().nonnegative().optional(),
});

export type AuditFlag = z.infer<typeof AuditFlagSchema>;

/**
 * Normalizes an invoice number for deterministic duplicate detection
 * (trims, uppercases, and strips internal spaces around separators).
 */
export function normalizeInvoiceNumber(invoiceNumber: string | null | undefined): string | null {
  if (!invoiceNumber) return null;
  const normalized = invoiceNumber.trim().toUpperCase().replace(/\s+/g, "");
  return normalized.length > 0 ? normalized : null;
}
