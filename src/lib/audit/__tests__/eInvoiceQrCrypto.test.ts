import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { parseEInvoiceQrJwt } from "@/lib/audit/eInvoiceQr";
import {
  signRs256Jwt,
  verifyEInvoiceQrJwtSignature,
} from "@/lib/audit/eInvoiceQrCrypto";

describe("RSA-SHA256 (RS256) E-Invoice QR Cryptographic Verification", () => {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });

  const { publicKey: wrongPublicKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });

  const validClaimsPayload = {
    iss: "NIC",
    data: JSON.stringify({
      SellerGstin: "27AABCU9603R1Z5",
      BuyerGstin: "27AAACB2894G1Z9",
      DocNo: "INV-2026-RS256",
      DocDt: "20/12/2026",
      TotInvVal: 29500,
      Irn: "b".repeat(64),
    }),
  };

  it("verifies a genuine RS256-signed NIC E-Invoice QR token and parses its claims", () => {
    const token = signRs256Jwt(validClaimsPayload, privateKey);

    const sigCheck = verifyEInvoiceQrJwtSignature(token, publicKey);
    expect(sigCheck).toEqual({ checked: true, valid: true });

    const parsed = parseEInvoiceQrJwt(token);
    expect(parsed.isValid).toBe(true);
    expect(parsed.claims?.totalValue).toBe(29500);
  });

  it("rejects tampered JWT payloads even when the original signature is reused", () => {
    const genuine = signRs256Jwt(validClaimsPayload, privateKey);
    const parts = genuine.split(".");
    const forgedPayload = Buffer.from(
      JSON.stringify({
        iss: "NIC",
        data: JSON.stringify({
          SellerGstin: "27AABCU9603R1Z5",
          DocNo: "INV-2026-RS256",
          TotInvVal: 99999,
          Irn: "b".repeat(64),
        }),
      }),
      "utf8"
    ).toString("base64url");

    const tamperedToken = `${parts[0]}.${forgedPayload}.${parts[2]}`;
    const sigCheck = verifyEInvoiceQrJwtSignature(tamperedToken, publicKey);
    expect(sigCheck.checked).toBe(true);
    expect(sigCheck.valid).toBe(false);
    expect(sigCheck.reason).toContain("RSA-SHA256");
  });

  it("rejects tokens signed by an untrusted private key and skips cleanly when no key is configured", () => {
    const token = signRs256Jwt(validClaimsPayload, privateKey);

    const wrongKeyCheck = verifyEInvoiceQrJwtSignature(token, wrongPublicKey);
    expect(wrongKeyCheck.checked).toBe(true);
    expect(wrongKeyCheck.valid).toBe(false);

    const skippedCheck = verifyEInvoiceQrJwtSignature(token, null);
    expect(skippedCheck).toEqual({ checked: false, valid: true });
  });
});
