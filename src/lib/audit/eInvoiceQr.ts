import { roundCurrency } from "@/lib/format";
import { normalizeInvoiceNumber, type AuditFlag } from "@/lib/schemas/invoice.zod";

export type EInvoiceQrStatus =
  | "UNCHECKED"
  | "VERIFIED"
  | "TAMPERED"
  | "INVALID_QR";

export interface ParsedEInvoiceQrClaims {
  irn: string;
  irnDate: string | null;
  sellerGstin: string;
  buyerGstin: string | null;
  docNo: string;
  docDate: string | null;
  docType: string | null;
  totalValue: number;
  itemCount: number | null;
  mainHsnCode: string | null;
}

export interface EInvoiceQrParseResult {
  isValid: boolean;
  claims: ParsedEInvoiceQrClaims | null;
  reason?: string;
}

const TOTAL_QR_TOLERANCE_INR = 1.0;

function decodeBase64UrlToUtf8(segment: string): string {
  const padded = segment
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .padEnd(Math.ceil(segment.length / 4) * 4, "=");

  if (typeof Buffer !== "undefined") {
    return Buffer.from(padded, "base64").toString("utf8");
  }
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function encodeUtf8ToBase64Url(text: string): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(text, "utf8").toString("base64url");
  }
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function asTrimmedString(val: unknown): string | null {
  if (typeof val !== "string") return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Parses an Indian GST Portal (NIC/IRP) E-Invoice Signed QR Code JWT payload.
 * Supports both official nested `claims.data` JSON strings and flat claim objects.
 */
export function parseEInvoiceQrJwt(rawQrText: string): EInvoiceQrParseResult {
  const trimmed = rawQrText.trim();
  if (!trimmed) {
    return { isValid: false, claims: null, reason: "Empty QR payload." };
  }

  const parts = trimmed.split(".");
  if (parts.length !== 3 || !parts[0] || !parts[1]) {
    return {
      isValid: false,
      claims: null,
      reason: "E-Invoice QR code must be a 3-segment JWT string.",
    };
  }

  try {
    const payloadJson = JSON.parse(decodeBase64UrlToUtf8(parts[1])) as Record<
      string,
      unknown
    >;

    let innerData: Record<string, unknown> = payloadJson;
    if (typeof payloadJson.data === "string") {
      innerData = JSON.parse(payloadJson.data) as Record<string, unknown>;
    } else if (
      payloadJson.data &&
      typeof payloadJson.data === "object" &&
      !Array.isArray(payloadJson.data)
    ) {
      innerData = payloadJson.data as Record<string, unknown>;
    }

    const sellerGstin = asTrimmedString(
      innerData.SellerGstin ?? innerData.sellerGstin
    )?.toUpperCase();
    const docNo = asTrimmedString(innerData.DocNo ?? innerData.docNo);
    const irn = asTrimmedString(innerData.Irn ?? innerData.irn)?.toLowerCase();
    const rawTotVal = innerData.TotInvVal ?? innerData.totInvVal;
    const totalValue =
      typeof rawTotVal === "number"
        ? roundCurrency(rawTotVal)
        : typeof rawTotVal === "string" && rawTotVal.trim() !== ""
          ? roundCurrency(Number(rawTotVal))
          : Number.NaN;

    if (!sellerGstin || !docNo || !irn || !Number.isFinite(totalValue)) {
      return {
        isValid: false,
        claims: null,
        reason: "QR payload is missing mandatory NIC E-Invoice fields (SellerGstin, DocNo, Irn, TotInvVal).",
      };
    }

    const buyerGstin =
      asTrimmedString(innerData.BuyerGstin ?? innerData.buyerGstin)?.toUpperCase() ?? null;
    const docDate = asTrimmedString(innerData.DocDt ?? innerData.docDt);
    const docType = asTrimmedString(innerData.DocTyp ?? innerData.docTyp);
    const irnDate = asTrimmedString(innerData.IrnDt ?? innerData.irnDt);
    const mainHsnCode = asTrimmedString(innerData.MainHsnCode ?? innerData.mainHsnCode);
    const rawItemCnt = innerData.ItemCnt ?? innerData.itemCnt;
    const itemCount =
      typeof rawItemCnt === "number" && Number.isFinite(rawItemCnt)
        ? Math.trunc(rawItemCnt)
        : null;

    return {
      isValid: true,
      claims: {
        irn,
        irnDate,
        sellerGstin,
        buyerGstin,
        docNo,
        docDate,
        docType,
        totalValue,
        itemCount,
        mainHsnCode,
      },
    };
  } catch {
    return {
      isValid: false,
      claims: null,
      reason: "Unable to decode Base64url E-Invoice QR JWT payload.",
    };
  }
}

/**
 * Generates a realistic NIC-formatted E-Invoice QR JWT string for testing, sandboxes, and demos.
 */
export function buildSampleEInvoiceQrToken(claims: {
  sellerGstin: string;
  buyerGstin?: string | null;
  docNo: string;
  docDate?: string;
  totalValue: number;
  irn?: string;
  mainHsnCode?: string;
}): string {
  const header = encodeUtf8ToBase64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const irn =
    claims.irn ??
    "a8f4d9c3b2e10987654321fedcba0987654321abcdef1234567890abcdef1234";
  const innerData = JSON.stringify({
    SellerGstin: claims.sellerGstin.toUpperCase(),
    BuyerGstin: claims.buyerGstin ? claims.buyerGstin.toUpperCase() : "27AAACB2894G1Z9",
    DocNo: claims.docNo,
    DocDt: claims.docDate ?? "14/12/2026",
    DocTyp: "INV",
    TotInvVal: roundCurrency(claims.totalValue),
    ItemCnt: 1,
    MainHsnCode: claims.mainHsnCode ?? "996511",
    Irn: irn,
    IrnDt: "2026-12-14 14:22:00",
  });
  const payload = encodeUtf8ToBase64Url(
    JSON.stringify({
      iss: "NIC",
      data: innerData,
    })
  );
  const sig = encodeUtf8ToBase64Url("nic-irp-demo-signature");
  return `${header}.${payload}.${sig}`;
}

/**
 * Deterministically compares OCR/manual invoice fields against the signed E-Invoice QR claims.
 */
export function compareInvoiceWithEInvoiceQr(input: {
  extractedData: {
    vendorGstin: string | null;
    invoiceNumber: string | null;
    totalAmount: number;
  };
  qrClaims: {
    sellerGstin: string | null;
    buyerGstin: string | null;
    docNo: string | null;
    totalValue: number | null;
  };
  businessGstin?: string | null;
}): {
  status: EInvoiceQrStatus;
  flags: AuditFlag[];
} {
  const flags: AuditFlag[] = [];
  const { extractedData, qrClaims, businessGstin } = input;

  if (qrClaims.totalValue !== null) {
    const diff = roundCurrency(Math.abs(extractedData.totalAmount - qrClaims.totalValue));
    if (diff > TOTAL_QR_TOLERANCE_INR) {
      flags.push({
        code: "EINVOICE_QR_TAMPER_DETECTED",
        severity: "ERROR",
        field: "totalAmount",
        expectedValue: qrClaims.totalValue,
        actualValue: extractedData.totalAmount,
        discrepancyAmount: diff,
        message: `Printed total ₹${extractedData.totalAmount.toFixed(
          2
        )} does not match Govt E-Invoice QR signed value ₹${qrClaims.totalValue.toFixed(
          2
        )} (variance ₹${diff.toFixed(2)}).`,
      });
    }
  }

  if (qrClaims.sellerGstin) {
    const actualGstin = extractedData.vendorGstin?.trim().toUpperCase() ?? "";
    if (actualGstin && actualGstin !== qrClaims.sellerGstin.toUpperCase()) {
      flags.push({
        code: "EINVOICE_QR_TAMPER_DETECTED",
        severity: "ERROR",
        field: "vendorGstin",
        expectedValue: qrClaims.sellerGstin,
        actualValue: actualGstin,
        message: `Invoice Seller GSTIN (${actualGstin}) conflicts with Govt E-Invoice QR Seller GSTIN (${qrClaims.sellerGstin}).`,
      });
    }
  }

  if (qrClaims.docNo) {
    const normQrDoc = normalizeInvoiceNumber(qrClaims.docNo);
    const normActualDoc = normalizeInvoiceNumber(extractedData.invoiceNumber);
    if (normActualDoc && normQrDoc && normActualDoc !== normQrDoc) {
      flags.push({
        code: "EINVOICE_QR_TAMPER_DETECTED",
        severity: "ERROR",
        field: "invoiceNumber",
        expectedValue: qrClaims.docNo,
        actualValue: extractedData.invoiceNumber ?? "",
        message: `Invoice number (${extractedData.invoiceNumber}) conflicts with Govt E-Invoice QR DocNo (${qrClaims.docNo}).`,
      });
    }
  }

  if (businessGstin && qrClaims.buyerGstin) {
    const cleanBuyer = businessGstin.trim().toUpperCase();
    const cleanQrBuyer = qrClaims.buyerGstin.trim().toUpperCase();
    if (cleanBuyer && cleanQrBuyer && cleanBuyer !== cleanQrBuyer) {
      flags.push({
        code: "EINVOICE_BUYER_MISMATCH",
        severity: "ERROR",
        field: "vendorGstin",
        expectedValue: cleanBuyer,
        actualValue: cleanQrBuyer,
        message: `Govt E-Invoice QR is billed to Buyer GSTIN ${cleanQrBuyer}, which does not match active client/business GSTIN ${cleanBuyer}.`,
      });
    }
  }

  return {
    status: flags.length > 0 ? "TAMPERED" : "VERIFIED",
    flags,
  };
}
