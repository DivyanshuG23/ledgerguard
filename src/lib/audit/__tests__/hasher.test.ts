import { describe, expect, it } from "vitest";
import { computeSha256 } from "@/lib/audit/hasher";

describe("computeSha256", () => {
  it("produces deterministic 64-character lowercase hex digests", () => {
    const hash1 = computeSha256(Buffer.from("sample-pdf-bytes"));
    const hash2 = computeSha256(Buffer.from("sample-pdf-bytes"));
    const hash3 = computeSha256(Buffer.from("different-pdf-bytes"));

    expect(hash1).toHaveLength(64);
    expect(hash1).toBe(hash2);
    expect(hash1).not.toBe(hash3);
  });
});
