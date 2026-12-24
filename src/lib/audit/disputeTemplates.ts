import { formatIndianDate, formatINR } from "@/lib/format";
import type { AuditFlag, AuditStatus } from "@/lib/schemas/invoice.zod";

export interface VendorDisputeInput {
  vendorName: string | null;
  vendorGstin: string | null;
  invoiceNumber: string | null;
  invoiceDate: Date | string | null;
  totalAmount: number;
  auditStatus: AuditStatus;
  flags: AuditFlag[];
  buyerFirmName?: string;
}

export interface VendorDisputeDraft {
  subject: string;
  body: string;
  whatsappHref: string;
  mailtoHref: string;
}

/**
 * Generates a structured, polite Indian GST pre-audit discrepancy notice ready for WhatsApp or email.
 */
export function buildVendorDisputeMessage(input: VendorDisputeInput): VendorDisputeDraft {
  const vendor = input.vendorName?.trim() || "Supplier Team";
  const invNo = input.invoiceNumber?.trim() || "Pending Reference";
  const dateLabel = formatIndianDate(input.invoiceDate);
  const firm = input.buyerFirmName?.trim() || "our accounts team";

  const subject = `GST Pre-Audit Discrepancy: Invoice ${invNo} (${formatINR(input.totalAmount)})`;

  const issueLines =
    input.flags.length > 0
      ? input.flags.map((flag, idx) => {
          const variancePart =
            typeof flag.discrepancyAmount === "number" && flag.discrepancyAmount > 0
              ? ` [Variance: ${formatINR(flag.discrepancyAmount)}]`
              : "";
          return `${idx + 1}. ${flag.code}${variancePart}: ${flag.message}`;
        })
      : ["1. MANUAL_REVIEW: Additional verification requested prior to ITC booking."];

  const body = [
    `Hello ${vendor},`,
    "",
    `During automated GST pre-audit by ${firm}, we noticed compliance discrepancy(ies) on:`,
    `- Invoice Number: ${invNo}`,
    `- Invoice Date: ${dateLabel}`,
    `- Vendor GSTIN: ${input.vendorGstin ?? "Not Provided"}`,
    `- Billed Total: ${formatINR(input.totalAmount)}`,
    "",
    `Flagged Compliance Items (${input.auditStatus}):`,
    ...issueLines,
    "",
    "Kindly share a corrected tax invoice / credit note or confirm GSTR-1 filing status so we can process payment and claim Input Tax Credit smoothly.",
    "",
    "Thank you.",
  ].join("\n");

  return {
    subject,
    body,
    whatsappHref: `https://wa.me/?text=${encodeURIComponent(body)}`,
    mailtoHref: `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`,
  };
}
