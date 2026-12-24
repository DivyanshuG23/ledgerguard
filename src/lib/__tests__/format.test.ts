import { describe, expect, it } from "vitest";
import { formatIndianDate, formatINR, parseIndianDate, roundCurrency } from "@/lib/format";

describe("formatINR", () => {
  it("formats Indian rupee amounts with lakh/crore grouping", () => {
    expect(formatINR(124500)).toBe("₹1,24,500.00");
    expect(formatINR(10000000)).toBe("₹1,00,00,000.00");
    expect(formatINR(-450.5)).toBe("-₹450.50");
    expect(formatINR(null)).toBe("₹0.00");
  });

  it("supports hiding currency symbol and custom decimals", () => {
    expect(formatINR(2500, { showSymbol: false, decimals: 0 })).toBe("2,500");
  });
});

describe("roundCurrency", () => {
  it("avoids floating point precision drift", () => {
    expect(roundCurrency(100.005)).toBe(100.01);
    expect(roundCurrency(0.1 + 0.2)).toBe(0.3);
  });
});

describe("parseIndianDate & formatIndianDate", () => {
  it("parses DD/MM/YYYY without US MM/DD confusion", () => {
    const date = parseIndianDate("20/12/2026");
    expect(date?.toISOString()).toBe("2026-12-20T00:00:00.000Z");
    expect(formatIndianDate(date)).toBe("20 Dec 2026");
  });

  it("parses DD-MM-YY, DD.MM.YYYY, ISO, and named months", () => {
    expect(parseIndianDate("05-01-26")?.toISOString()).toBe("2026-01-05T00:00:00.000Z");
    expect(parseIndianDate("15.08.2026")?.toISOString()).toBe("2026-08-15T00:00:00.000Z");
    expect(parseIndianDate("2026-03-31")?.toISOString()).toBe("2026-03-31T00:00:00.000Z");
    expect(parseIndianDate("02 Dec 2026")?.toISOString()).toBe("2026-12-02T00:00:00.000Z");
  });

  it("rejects impossible calendar dates like 31/02/2026", () => {
    expect(parseIndianDate("31/02/2026")).toBeNull();
    expect(parseIndianDate("99/99/2026")).toBeNull();
    expect(parseIndianDate("")).toBeNull();
  });
});
