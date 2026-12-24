import { createVerify, createSign } from "node:crypto";

export interface QrSignatureVerificationResult {
  checked: boolean;
  valid: boolean;
  reason?: string;
}

/**
 * Normalizes multi-line PEM certificates stored with escaped `\n` inside env variables.
 */
export function normalizePemKey(rawPem: string): string {
  return rawPem.replace(/\\n/g, "\n").trim();
}

/**
 * Verifies an RS256 JWS/JWT signature (NIC/IRP E-Invoice QR) against an RSA public key PEM.
 * When `publicKeyPem` is absent, returns `{ checked: false, valid: true }` so claim-only mode still functions.
 */
export function verifyEInvoiceQrJwtSignature(
  rawToken: string,
  publicKeyPem?: string | null
): QrSignatureVerificationResult {
  if (!publicKeyPem || !publicKeyPem.trim()) {
    return { checked: false, valid: true };
  }

  const parts = rawToken.trim().split(".");
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    return {
      checked: true,
      valid: false,
      reason: "E-Invoice QR JWT must contain header, payload, and signature segments.",
    };
  }

  try {
    const headerJson = JSON.parse(
      Buffer.from(parts[0], "base64url").toString("utf8")
    ) as { alg?: string };

    if (headerJson.alg && headerJson.alg.toUpperCase() !== "RS256") {
      return {
        checked: true,
        valid: false,
        reason: `Unsupported E-Invoice JWT algorithm '${headerJson.alg}' (expected RS256).`,
      };
    }

    const signingInput = `${parts[0]}.${parts[1]}`;
    const signatureBytes = Buffer.from(parts[2], "base64url");
    const verifier = createVerify("RSA-SHA256");
    verifier.update(signingInput);
    verifier.end();

    const isSignatureValid = verifier.verify(normalizePemKey(publicKeyPem), signatureBytes);
    if (!isSignatureValid) {
      return {
        checked: true,
        valid: false,
        reason: "Cryptographic RSA-SHA256 signature verification failed against NIC public key.",
      };
    }

    return { checked: true, valid: true };
  } catch {
    return {
      checked: true,
      valid: false,
      reason: "Unable to execute RSA-SHA256 signature check on E-Invoice QR token.",
    };
  }
}

/**
 * Signs a JWT header.payload with an RSA private key using RS256 (used in test fixtures & sandboxes).
 */
export function signRs256Jwt(
  payload: Record<string, unknown>,
  privateKeyPem: string
): string {
  const headerB64 = Buffer.from(
    JSON.stringify({ alg: "RS256", typ: "JWT" }),
    "utf8"
  ).toString("base64url");
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signingInput = `${headerB64}.${payloadB64}`;

  const signer = createSign("RSA-SHA256");
  signer.update(signingInput);
  signer.end();
  const signatureB64 = signer.sign(normalizePemKey(privateKeyPem)).toString("base64url");

  return `${signingInput}.${signatureB64}`;
}
