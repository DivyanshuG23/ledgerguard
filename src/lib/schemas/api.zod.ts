import { z } from "zod";
import { AuditStatusSchema } from "@/lib/schemas/invoice.zod";
import { roundCurrency } from "@/lib/format";

const optionalGstinInput = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((val) => {
    if (typeof val !== "string") return null;
    const cleaned = val.trim().toUpperCase();
    return cleaned.length > 0 ? cleaned : null;
  });

export const RegisterSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
  email: z.string().trim().email("Valid email address is required").toLowerCase(),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password is too long"),
  businessName: z.string().trim().min(2, "Business name is required").max(120),
  businessGstin: optionalGstinInput.default(null),
});

export type RegisterInput = z.infer<typeof RegisterSchema>;

export const LoginSchema = z.object({
  email: z.string().trim().email("Valid email address is required").toLowerCase(),
  password: z.string().min(1, "Password is required"),
});

export type LoginInput = z.infer<typeof LoginSchema>;

export const UpdateProfileSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  businessName: z.string().trim().min(2).max(120).optional(),
  businessGstin: optionalGstinInput.optional(),
});

export type UpdateProfileInput = z.infer<typeof UpdateProfileSchema>;

export const CreateAuditRunSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, "Audit run title must be at least 2 characters")
    .max(120, "Title cannot exceed 120 characters"),
  financialPeriod: z
    .union([
      z.string().trim().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Financial period must use YYYY-MM format"),
      z.literal(""),
      z.null(),
      z.undefined(),
    ])
    .transform((v) => (typeof v === "string" && v.trim() ? v.trim() : undefined))
    .optional(),
  businessGstinSnapshot: optionalGstinInput.optional(),
  clientId: z
    .union([z.string(), z.null(), z.undefined()])
    .transform((v) => {
      if (typeof v !== "string") return null;
      const trimmed = v.trim();
      return trimmed.length > 0 ? trimmed : null;
    })
    .optional(),
});

export type CreateAuditRunInput = z.infer<typeof CreateAuditRunSchema>;

export const CreateClientSchema = z.object({
  name: z.string().trim().min(2, "Client name must be at least 2 characters").max(120),
  gstin: optionalGstinInput.default(null),
  contactPerson: z
    .union([z.string(), z.null(), z.undefined()])
    .transform((v) => (typeof v === "string" && v.trim() ? v.trim() : null))
    .default(null),
  email: z
    .union([z.string().trim().email(), z.literal(""), z.null(), z.undefined()])
    .transform((v) => (typeof v === "string" && v.trim() ? v.trim().toLowerCase() : null))
    .default(null),
  notes: z.string().trim().max(1000).default(""),
});

export type CreateClientInput = z.infer<typeof CreateClientSchema>;

export const UpdateClientSchema = CreateClientSchema.partial();
export type UpdateClientInput = z.infer<typeof UpdateClientSchema>;

const currencyField = z.number().finite().min(0).transform(roundCurrency);

export const ManualOverrideInvoiceSchema = z.object({
  vendorName: z.string().trim().max(200).nullable().optional(),
  vendorGstin: optionalGstinInput.optional(),
  invoiceNumber: z.string().trim().max(100).nullable().optional(),
  invoiceDate: z.string().trim().nullable().optional(),
  placeOfSupplyStateCode: z
    .union([z.string().trim().regex(/^\d{2}$/), z.null()])
    .optional(),
  taxableAmount: currencyField.optional(),
  cgst: currencyField.optional(),
  sgst: currencyField.optional(),
  igst: currencyField.optional(),
  cess: currencyField.optional(),
  roundOff: z.number().finite().min(-100).max(100).transform(roundCurrency).optional(),
  totalAmount: currencyField.optional(),
  gstRate: z.number().finite().min(0).max(28).nullable().optional(),
  msmeUdyamNumber: optionalGstinInput.optional(),
  msmeCategory: z.enum(["MICRO", "SMALL", "MEDIUM", "UNKNOWN"]).optional(),
  msmeCreditPeriodDays: z.number().finite().int().min(1).max(45).optional(),
  msmePaymentStatus: z.enum(["UNPAID", "PAID"]).optional(),
  reverseChargeApplicable: z.boolean().nullable().optional(),
  rcmStatusOverride: z.enum(["AUTO", "RCM_PAID", "FORWARD_CHARGE_EXEMPT"]).optional(),
  manualStatusOverride: AuditStatusSchema.optional(),
  notes: z.string().trim().max(2000).default(""),
});

export type ManualOverrideInvoiceInput = z.infer<typeof ManualOverrideInvoiceSchema>;

export const CopilotSuggestedActionSchema = z.object({
  label: z.string().trim().min(1).max(60),
  href: z
    .string()
    .trim()
    .refine((v) => v.startsWith("/") && !v.startsWith("//"), "Action URL must be a relative path"),
});

export const CopilotAiReplySchema = z.object({
  answerMarkdown: z.string().trim().min(1).max(4000),
  suggestedActions: z.array(CopilotSuggestedActionSchema).max(4).default([]),
});

export const CopilotChatRequestSchema = z.object({
  message: z.string().trim().min(1, "Please enter a question.").max(1500),
  pathname: z.string().trim().max(300).default("/dashboard"),
  auditRunId: z.string().trim().max(64).optional(),
  invoiceId: z.string().trim().max(64).optional(),
  clientId: z.string().trim().max(64).optional(),
});

export type CopilotSuggestedAction = z.infer<typeof CopilotSuggestedActionSchema>;
export type CopilotAiReply = z.infer<typeof CopilotAiReplySchema>;
export type CopilotChatRequest = z.infer<typeof CopilotChatRequestSchema>;
