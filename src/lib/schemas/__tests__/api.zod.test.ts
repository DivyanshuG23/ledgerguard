import { describe, expect, it } from "vitest";
import {
  CreateAuditRunSchema,
  LoginSchema,
  ManualOverrideInvoiceSchema,
  RegisterSchema,
} from "@/lib/schemas/api.zod";

describe("API Zod schemas", () => {
  it("validates user registration and normalizes email and businessGstin", () => {
    const parsed = RegisterSchema.parse({
      name: "Divya Sharma",
      email: "  CA.Divya@Example.COM ",
      password: "StrongPassword123",
      businessName: "Sharma & Associates",
      businessGstin: " 27aaacs1234a1z5 ",
    });

    expect(parsed.email).toBe("ca.divya@example.com");
    expect(parsed.businessGstin).toBe("27AAACS1234A1Z5");
  });

  it("rejects short passwords on register and empty passwords on login", () => {
    expect(() =>
      RegisterSchema.parse({
        name: "A",
        email: "user@example.com",
        password: "123",
        businessName: "Firm",
      })
    ).toThrow();

    expect(() => LoginSchema.parse({ email: "user@example.com", password: "" })).toThrow();
  });

  it("validates CreateAuditRunSchema financialPeriod YYYY-MM and nullable clientId", () => {
    const valid = CreateAuditRunSchema.parse({
      title: "December 2026 Vendor Bills",
      financialPeriod: "2026-12",
      clientId: null,
      businessGstinSnapshot: null,
    });
    expect(valid.title).toBe("December 2026 Vendor Bills");
    expect(valid.clientId).toBeNull();

    const emptyClient = CreateAuditRunSchema.parse({
      title: "Workspace Direct Run",
      financialPeriod: "",
      clientId: "",
    });
    expect(emptyClient.clientId).toBeNull();
    expect(emptyClient.financialPeriod).toBeUndefined();

    expect(() =>
      CreateAuditRunSchema.parse({
        title: "Bad Period",
        financialPeriod: "2026-13",
      })
    ).toThrow();
  });

  it("validates ManualOverrideInvoiceSchema partial edits and rounding", () => {
    const parsed = ManualOverrideInvoiceSchema.parse({
      taxableAmount: 1000.456,
      manualStatusOverride: "GREEN",
      notes: "Verified against physical stamp copy",
    });

    expect(parsed.taxableAmount).toBe(1000.46);
    expect(parsed.manualStatusOverride).toBe("GREEN");
  });
});
