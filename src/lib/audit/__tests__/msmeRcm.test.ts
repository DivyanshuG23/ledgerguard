import { describe, expect, it } from "vitest";
import {
  evaluateMsme43bh,
  evaluateRcmCompliance,
  validateUdyamNumber,
} from "@/lib/audit/msmeRcm";

describe("validateUdyamNumber", () => {
  it("normalizes and validates official Indian Udyam numbers", () => {
    expect(validateUdyamNumber("  udyam-mh-26-0123456 ")).toEqual({
      isValid: true,
      normalized: "UDYAM-MH-26-0123456",
    });
    expect(validateUdyamNumber("UDYAM-INVALID-99")).toEqual({
      isValid: false,
      normalized: "UDYAM-INVALID-99",
    });
    expect(validateUdyamNumber(null)).toEqual({
      isValid: false,
      normalized: null,
    });
  });
});

describe("evaluateMsme43bh (Section 43B(h) 45-Day Trap)", () => {
  const refDate = new Date("2026-12-22T00:00:00.000Z");

  it("flags MSME_43BH_OVERDUE (RED) when unpaid past 45 days for Micro/Small supplier", () => {
    const res = evaluateMsme43bh({
      udyamNumber: "UDYAM-MH-26-0123456",
      msmeCategory: "SMALL",
      invoiceDate: "2026-10-20", // 63 days elapsed
      taxableAmount: 50000,
      paymentStatus: "UNPAID",
      creditPeriodDays: 45,
      referenceDate: refDate,
    });

    expect(res.status).toBe("OVERDUE");
    expect(res.daysElapsed).toBe(63);
    expect(res.daysRemaining).toBe(-18);
    expect(res.flags).toHaveLength(1);
    expect(res.flags[0]?.code).toBe("MSME_43BH_OVERDUE");
    expect(res.flags[0]?.severity).toBe("ERROR");
    expect(res.flags[0]?.discrepancyAmount).toBe(50000);
  });

  it("flags MSME_43BH_DUE_SOON (YELLOW) within 10 days of statutory deadline", () => {
    const res = evaluateMsme43bh({
      udyamNumber: "UDYAM-DL-01-0098765",
      msmeCategory: "MICRO",
      invoiceDate: "2026-11-12", // 40 days elapsed (5 days left)
      taxableAmount: 18000,
      paymentStatus: "UNPAID",
      creditPeriodDays: 45,
      referenceDate: refDate,
    });

    expect(res.status).toBe("DUE_SOON");
    expect(res.daysElapsed).toBe(40);
    expect(res.daysRemaining).toBe(5);
    expect(res.flags[0]?.code).toBe("MSME_43BH_DUE_SOON");
    expect(res.flags[0]?.severity).toBe("WARNING");
  });

  it("clears overdue exposure when settled as PAID or when enterprise is MEDIUM", () => {
    const paid = evaluateMsme43bh({
      udyamNumber: "UDYAM-MH-26-0123456",
      msmeCategory: "SMALL",
      invoiceDate: "2026-10-01",
      taxableAmount: 50000,
      paymentStatus: "PAID",
      referenceDate: refDate,
    });
    expect(paid.status).toBe("PAID_SETTLED");
    expect(paid.flags).toHaveLength(0);

    const medium = evaluateMsme43bh({
      udyamNumber: "UDYAM-MH-26-0123456",
      msmeCategory: "MEDIUM",
      invoiceDate: "2026-10-01",
      taxableAmount: 50000,
      paymentStatus: "UNPAID",
      referenceDate: refDate,
    });
    expect(medium.status).toBe("EXEMPT_MEDIUM");
    expect(medium.flags).toHaveLength(0);
  });
});

describe("evaluateRcmCompliance (Section 9(3) Reverse Charge)", () => {
  it("flags RCM_LIABILITY_DUE (YELLOW) for 0-tax GTA / freight bills", () => {
    const res = evaluateRcmCompliance({
      reverseChargePrinted: true,
      vendorName: "VRL Logistics GTA",
      lineItems: [{ description: "Road Freight GTA Transport", hsnSac: "996511" }],
      taxableAmount: 20000,
      cgst: 0,
      sgst: 0,
      igst: 0,
    });

    expect(res.status).toBe("RCM_REQUIRED");
    expect(res.category).toBe("GTA");
    expect(res.estimatedRcmTax).toBe(1000); // 5% GTA default
    expect(res.flags[0]?.code).toBe("RCM_LIABILITY_DUE");
    expect(res.flags[0]?.severity).toBe("WARNING");
  });

  it("flags RCM_TAX_CHARGED_BY_VENDOR (RED) when vendor marks RCM=Yes or Advocate charges GST", () => {
    const printedRcmConflict = evaluateRcmCompliance({
      reverseChargePrinted: true,
      vendorName: "Deshmukh Freight Lines",
      lineItems: [{ description: "Freight charges", hsnSac: "996511" }],
      taxableAmount: 10000,
      cgst: 900,
      sgst: 900,
      igst: 0,
    });

    expect(printedRcmConflict.status).toBe("TAX_CONFLICT");
    expect(printedRcmConflict.flags[0]?.code).toBe("RCM_TAX_CHARGED_BY_VENDOR");
    expect(printedRcmConflict.flags[0]?.severity).toBe("ERROR");
    expect(printedRcmConflict.flags[0]?.discrepancyAmount).toBe(1800);

    const advocateConflict = evaluateRcmCompliance({
      reverseChargePrinted: null,
      vendorName: "Rao Legal Advocates",
      lineItems: [{ description: "Litigation Advisory", hsnSac: "998212" }],
      taxableAmount: 40000,
      cgst: 3600,
      sgst: 3600,
      igst: 0,
    });

    expect(advocateConflict.status).toBe("TAX_CONFLICT");
    expect(advocateConflict.flags[0]?.code).toBe("RCM_TAX_CHARGED_BY_VENDOR");
  });

  it("respects GTA Forward Charge opt-in when not marked RCM=Yes and avoids false positive", () => {
    const forwardChargeGta = evaluateRcmCompliance({
      reverseChargePrinted: null,
      vendorName: "Bharat Freight Carriers",
      lineItems: [{ description: "Intercity Road Logistics", hsnSac: "996511" }],
      taxableAmount: 10000,
      cgst: 900,
      sgst: 900,
      igst: 0,
    });

    expect(forwardChargeGta.status).toBe("NOT_APPLICABLE");
    expect(forwardChargeGta.flags).toHaveLength(0);
  });
});
