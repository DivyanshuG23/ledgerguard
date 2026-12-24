import { describe, expect, it } from "vitest";
import { computeGstinCheckDigit, validateGstin } from "@/lib/audit/gstin";

function makeValidGstin(prefix14: string): string {
  return `${prefix14}${computeGstinCheckDigit(prefix14)}`;
}

describe("GSTIN validator & Mod-36 checksum", () => {
  it("validates a well-formed Maharashtra GSTIN with valid Mod-36 checksum", () => {
    const gstin = makeValidGstin("27AABCU9603R1Z");
    const result = validateGstin(`  ${gstin.toLowerCase()} `);

    expect(result.isValid).toBe(true);
    expect(result.normalized).toBe(gstin);
    expect(result.stateCode).toBe("27");
    expect(result.stateName).toBe("Maharashtra");
  });

  it("rejects empty, null, or malformed GSTINs", () => {
    expect(validateGstin(null).reason).toBe("EMPTY");
    expect(validateGstin("   ").reason).toBe("EMPTY");
    expect(validateGstin("27AABCU9603R1Z").reason).toBe("INVALID_FORMAT"); // 14 chars
    expect(validateGstin("2712345678901Z5").reason).toBe("INVALID_FORMAT"); // wrong PAN positions
  });

  it("rejects invalid Indian state codes like 00 or 88", () => {
    const badState = makeValidGstin("88AABCU9603R1Z");
    const result = validateGstin(badState);

    expect(result.isValid).toBe(false);
    expect(result.reason).toBe("INVALID_STATE_CODE");
    expect(result.stateCode).toBe("88");
  });

  it("detects a single-character checksum typo in the 15th digit", () => {
    const valid = makeValidGstin("29ABCDE1234F1Z");
    const lastChar = valid.charAt(14);
    const corruptedLastChar = lastChar === "5" ? "6" : "5";
    const corrupted = `${valid.slice(0, 14)}${corruptedLastChar}`;

    const result = validateGstin(corrupted);
    expect(result.isValid).toBe(false);
    expect(result.reason).toBe("INVALID_CHECKSUM");
    expect(result.expectedCheckDigit).toBe(lastChar);
  });
});
