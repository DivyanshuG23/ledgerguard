import { describe, expect, it } from "vitest";
import { computeGstinCheckDigit } from "@/lib/audit/gstin";
import {
  buildSampleEInvoiceQrToken,
  compareInvoiceWithEInvoiceQr,
  parseEInvoiceQrJwt,
} from "@/lib/audit/eInvoiceQr";

const SELLER_GSTIN = `27AABCU9603R1Z${computeGstinCheckDigit("27AABCU9603R1Z")}`;
const OTHER_SELLER = `07AAACB2894G1Z${computeGstinCheckDigit("07AAACB2894G1Z")}`;
const BUYER_GSTIN = `27AAACB2894G1Z${computeGstinCheckDigit("27AAACB2894G1Z")}`;

describe("Govt E-Invoice QR JWT parser & anti-tamper engine", () => {
  it("parses valid NIC nested JSON JWT payloads accurately", () => {
    const token = buildSampleEInvoiceQrToken({
      sellerGstin: SELLER_GSTIN,
      buyerGstin: BUYER_GSTIN,
      docNo: "INV/26-27/104",
      docDate: "14/12/2026",
      totalValue: 11800,
    });

    const parsed = parseEInvoiceQrJwt(token);
    expect(parsed.isValid).toBe(true);
    expect(parsed.claims?.sellerGstin).toBe(SELLER_GSTIN);
    expect(parsed.claims?.buyerGstin).toBe(BUYER_GSTIN);
    expect(parsed.claims?.docNo).toBe("INV/26-27/104");
    expect(parsed.claims?.totalValue).toBe(11800);
    expect(parsed.claims?.irn).toHaveLength(64);
  });

  it("verifies matching invoices cleanly without tamper flags", () => {
    const token = buildSampleEInvoiceQrToken({
      sellerGstin: SELLER_GSTIN,
      buyerGstin: BUYER_GSTIN,
      docNo: "INV/26-27/104",
      totalValue: 11800,
    });
    const parsed = parseEInvoiceQrJwt(token);

    const check = compareInvoiceWithEInvoiceQr({
      extractedData: {
        vendorGstin: SELLER_GSTIN,
        invoiceNumber: "INV/26-27/104",
        totalAmount: 11800,
      },
      qrClaims: parsed.claims!,
      businessGstin: BUYER_GSTIN,
    });

    expect(check.status).toBe("VERIFIED");
    expect(check.flags).toHaveLength(0);
  });

  it("flags EINVOICE_QR_TAMPER_DETECTED and EINVOICE_BUYER_MISMATCH on altered bills", () => {
    const token = buildSampleEInvoiceQrToken({
      sellerGstin: SELLER_GSTIN,
      buyerGstin: BUYER_GSTIN,
      docNo: "INV/26-27/104",
      totalValue: 11800,
    });
    const parsed = parseEInvoiceQrJwt(token);

    const check = compareInvoiceWithEInvoiceQr({
      extractedData: {
        vendorGstin: OTHER_SELLER,
        invoiceNumber: "INV/26-27/999",
        totalAmount: 15800, // Altered by ₹4,000!
      },
      qrClaims: parsed.claims!,
      businessGstin: OTHER_SELLER, // Wrong buyer!
    });

    expect(check.status).toBe("TAMPERED");
    const codes = check.flags.map((f) => f.code);
    expect(codes).toContain("EINVOICE_QR_TAMPER_DETECTED");
    expect(codes).toContain("EINVOICE_BUYER_MISMATCH");
    expect(check.flags[0]?.discrepancyAmount).toBe(4000);
  });

  it("rejects malformed non-JWT strings safely", () => {
    const bad = parseEInvoiceQrJwt("not-a-jwt-payload");
    expect(bad.isValid).toBe(false);
    expect(bad.claims).toBeNull();
  });
});
