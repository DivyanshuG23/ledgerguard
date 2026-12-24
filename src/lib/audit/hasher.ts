import { createHash } from "node:crypto";

/**
 * Computes a lowercase hex SHA-256 digest for binary or text payloads.
 * Used to detect exact duplicate file uploads prior to calling the AI layer.
 */
export function computeSha256(input: Buffer | Uint8Array | string): string {
  return createHash("sha256").update(input).digest("hex");
}
