import type { ExportInvoiceInput } from "@/lib/export/excel";
import { roundCurrency } from "@/lib/format";

export function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function formatTallyDate(date: Date | null): string {
  if (!date) return "20261201";
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}${m}${d}`;
}

/**
 * Generates a Tally Prime compatible Purchase Voucher XML envelope
 * containing only verified GREEN invoices.
 */
export function buildTallyPurchaseXmlBuffer(
  runTitle: string,
  invoices: ReadonlyArray<ExportInvoiceInput>
): Buffer {
  const verified = invoices.filter((inv) => inv.auditStatus === "GREEN");

  const vouchersXml = verified
    .map((inv) => {
      const partyName = escapeXml(inv.extractedData.vendorName ?? "Sundry Creditor");
      const invNo = escapeXml(inv.extractedData.invoiceNumber ?? inv.fileName);
      const gstin = escapeXml(inv.extractedData.vendorGstin ?? "");
      const dateStr = formatTallyDate(inv.extractedData.invoiceDate);
      const taxable = roundCurrency(inv.extractedData.taxableAmount).toFixed(2);
      const cgst = roundCurrency(inv.extractedData.cgst).toFixed(2);
      const sgst = roundCurrency(inv.extractedData.sgst).toFixed(2);
      const igst = roundCurrency(inv.extractedData.igst).toFixed(2);
      const total = roundCurrency(inv.extractedData.totalAmount).toFixed(2);

      const taxEntries: string[] = [];
      if (Number(cgst) > 0) {
        taxEntries.push(`
            <ALLLEDGERENTRIES.LIST>
              <LEDGERNAME>Input CGST</LEDGERNAME>
              <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
              <AMOUNT>-${cgst}</AMOUNT>
            </ALLLEDGERENTRIES.LIST>`);
      }
      if (Number(sgst) > 0) {
        taxEntries.push(`
            <ALLLEDGERENTRIES.LIST>
              <LEDGERNAME>Input SGST</LEDGERNAME>
              <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
              <AMOUNT>-${sgst}</AMOUNT>
            </ALLLEDGERENTRIES.LIST>`);
      }
      if (Number(igst) > 0) {
        taxEntries.push(`
            <ALLLEDGERENTRIES.LIST>
              <LEDGERNAME>Input IGST</LEDGERNAME>
              <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
              <AMOUNT>-${igst}</AMOUNT>
            </ALLLEDGERENTRIES.LIST>`);
      }

      return `
        <TALLYMESSAGE xmlns:UDF="TallyUDF">
          <VOUCHER VCHTYPE="Purchase" ACTION="Create" OBJVIEW="Invoice Voucher View">
            <DATE>${dateStr}</DATE>
            <REFERENCEDATE>${dateStr}</REFERENCEDATE>
            <VOUCHERTYPENAME>Purchase</VOUCHERTYPENAME>
            <REFERENCE>${invNo}</REFERENCE>
            <PARTYLEDGERNAME>${partyName}</PARTYLEDGERNAME>
            <PARTYGSTIN>${gstin}</PARTYGSTIN>
            <NARRATION>Verified by LedgerGuard (${escapeXml(runTitle)})</NARRATION>
            <ALLLEDGERENTRIES.LIST>
              <LEDGERNAME>${partyName}</LEDGERNAME>
              <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
              <ISPARTYLEDGER>Yes</ISPARTYLEDGER>
              <AMOUNT>${total}</AMOUNT>
            </ALLLEDGERENTRIES.LIST>
            <ALLLEDGERENTRIES.LIST>
              <LEDGERNAME>Purchase GST</LEDGERNAME>
              <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
              <AMOUNT>-${taxable}</AMOUNT>
            </ALLLEDGERENTRIES.LIST>${taxEntries.join("")}
          </VOUCHER>
        </TALLYMESSAGE>`;
    })
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER>
    <TALLYREQUEST>Import Data</TALLYREQUEST>
  </HEADER>
  <BODY>
    <IMPORTDATA>
      <REQUESTDESC>
        <REPORTNAME>Vouchers</REPORTNAME>
      </REQUESTDESC>
      <REQUESTDATA>${vouchersXml}
      </REQUESTDATA>
    </IMPORTDATA>
  </BODY>
</ENVELOPE>
`;

  return Buffer.from(xml, "utf8");
}
