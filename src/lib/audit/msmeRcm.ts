import { formatIndianDate, parseIndianDate, roundCurrency } from "@/lib/format";
import type { AuditFlag } from "@/lib/schemas/invoice.zod";

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const UDYAM_REGEX = /^UDYAM-[A-Z]{2}-\d{2}-\d{7}$/;

export const MAX_MSME_43BH_DAYS = 45;
export const DEFAULT_MSME_CREDIT_DAYS = 45;
export const MSME_DUE_SOON_WINDOW_DAYS = 10;

export type MsmeCategory = "MICRO" | "SMALL" | "MEDIUM" | "UNKNOWN";
export type MsmePaymentStatus = "UNPAID" | "PAID";
export type MsmeComplianceStatus =
  | "NOT_MSME"
  | "WITHIN_LIMIT"
  | "DUE_SOON"
  | "OVERDUE"
  | "PAID_SETTLED"
  | "EXEMPT_MEDIUM"
  | "INVALID_UDYAM";

export interface UdyamValidationResult {
  isValid: boolean;
  normalized: string | null;
}

/**
 * Validates and normalizes an Indian MSME Udyam registration number
 * (`UDYAM-XX-00-0000000`).
 */
export function validateUdyamNumber(raw: string | null | undefined): UdyamValidationResult {
  if (!raw) return { isValid: false, normalized: null };
  const cleaned = raw.trim().toUpperCase().replace(/\s+/g, "");
  if (!cleaned) return { isValid: false, normalized: null };
  return {
    isValid: UDYAM_REGEX.test(cleaned),
    normalized: cleaned,
  };
}

export interface EvaluateMsme43bhInput {
  udyamNumber: string | null | undefined;
  msmeCategory?: MsmeCategory | null;
  invoiceDate: Date | string | null | undefined;
  taxableAmount: number;
  paymentStatus?: MsmePaymentStatus | null;
  creditPeriodDays?: number | null;
  paidAt?: Date | string | null;
  referenceDate?: Date;
}

export interface Msme43bhEvaluation {
  status: MsmeComplianceStatus;
  udyamNumber: string | null;
  category: MsmeCategory;
  creditPeriodDays: number;
  paymentStatus: MsmePaymentStatus;
  dueDate: Date | null;
  daysElapsed: number | null;
  daysRemaining: number | null;
  flags: AuditFlag[];
}

function toUtcMidnightMs(date: Date): number {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

/**
 * Evaluates Income Tax Act Section 43B(h) 45-day payment disallowance exposure
 * for Micro and Small MSME vendors. Medium enterprises are exempt by law.
 */
export function evaluateMsme43bh(input: EvaluateMsme43bhInput): Msme43bhEvaluation {
  const category: MsmeCategory = input.msmeCategory ?? "UNKNOWN";
  const paymentStatus: MsmePaymentStatus = input.paymentStatus ?? "UNPAID";
  const rawLimit =
    typeof input.creditPeriodDays === "number" && Number.isFinite(input.creditPeriodDays)
      ? Math.round(input.creditPeriodDays)
      : DEFAULT_MSME_CREDIT_DAYS;
  const creditPeriodDays = Math.min(MAX_MSME_43BH_DAYS, Math.max(1, rawLimit));

  const udyamCheck = validateUdyamNumber(input.udyamNumber);
  const hasRawUdyam = Boolean(udyamCheck.normalized);

  if (hasRawUdyam && !udyamCheck.isValid) {
    return {
      status: "INVALID_UDYAM",
      udyamNumber: udyamCheck.normalized,
      category,
      creditPeriodDays,
      paymentStatus,
      dueDate: null,
      daysElapsed: null,
      daysRemaining: null,
      flags: [
        {
          code: "INVALID_UDYAM_NUMBER",
          severity: "WARNING",
          field: "msmeUdyamNumber",
          actualValue: udyamCheck.normalized ?? undefined,
          message: `Udyam number '${udyamCheck.normalized}' does not match official format UDYAM-XX-00-0000000; verify MSME Section 43B(h) applicability.`,
        },
      ],
    };
  }

  const isCoveredCategory =
    category === "MICRO" ||
    category === "SMALL" ||
    (udyamCheck.isValid && category === "UNKNOWN");

  if (!udyamCheck.isValid && category === "UNKNOWN") {
    return {
      status: "NOT_MSME",
      udyamNumber: null,
      category,
      creditPeriodDays,
      paymentStatus,
      dueDate: null,
      daysElapsed: null,
      daysRemaining: null,
      flags: [],
    };
  }

  if (category === "MEDIUM") {
    return {
      status: "EXEMPT_MEDIUM",
      udyamNumber: udyamCheck.isValid ? udyamCheck.normalized : null,
      category,
      creditPeriodDays,
      paymentStatus,
      dueDate: null,
      daysElapsed: null,
      daysRemaining: null,
      flags: [],
    };
  }

  if (!isCoveredCategory) {
    return {
      status: "NOT_MSME",
      udyamNumber: udyamCheck.isValid ? udyamCheck.normalized : null,
      category,
      creditPeriodDays,
      paymentStatus,
      dueDate: null,
      daysElapsed: null,
      daysRemaining: null,
      flags: [],
    };
  }

  const parsedInvoiceDate = parseIndianDate(input.invoiceDate);
  if (!parsedInvoiceDate) {
    return {
      status: paymentStatus === "PAID" ? "PAID_SETTLED" : "WITHIN_LIMIT",
      udyamNumber: udyamCheck.isValid ? udyamCheck.normalized : null,
      category,
      creditPeriodDays,
      paymentStatus,
      dueDate: null,
      daysElapsed: null,
      daysRemaining: null,
      flags: [],
    };
  }

  const invUtc = toUtcMidnightMs(parsedInvoiceDate);
  const dueDate = new Date(invUtc + creditPeriodDays * MS_PER_DAY);
  const refDate = input.referenceDate ?? new Date();
  const refUtc = toUtcMidnightMs(refDate);

  const daysElapsed = Math.floor((refUtc - invUtc) / MS_PER_DAY);
  const daysRemaining = creditPeriodDays - daysElapsed;

  if (paymentStatus === "PAID") {
    return {
      status: "PAID_SETTLED",
      udyamNumber: udyamCheck.isValid ? udyamCheck.normalized : null,
      category,
      creditPeriodDays,
      paymentStatus,
      dueDate,
      daysElapsed,
      daysRemaining,
      flags: [],
    };
  }

  const udyamLabel = udyamCheck.normalized ?? `${category} MSME`;
  const taxableExposure = roundCurrency(Math.max(0, input.taxableAmount));

  if (daysElapsed > creditPeriodDays) {
    const overdueDays = daysElapsed - creditPeriodDays;
    return {
      status: "OVERDUE",
      udyamNumber: udyamCheck.isValid ? udyamCheck.normalized : null,
      category,
      creditPeriodDays,
      paymentStatus,
      dueDate,
      daysElapsed,
      daysRemaining,
      flags: [
        {
          code: "MSME_43BH_OVERDUE",
          severity: "ERROR",
          field: "invoiceDate",
          expectedValue: `${creditPeriodDays}d (due ${formatIndianDate(dueDate)})`,
          actualValue: `${daysElapsed}d elapsed`,
          discrepancyAmount: taxableExposure,
          message: `MSME Sec 43B(h) breach: ${overdueDays} day(s) overdue past ${creditPeriodDays}-day limit for ${udyamLabel} (due ${formatIndianDate(dueDate)}). Unpaid principal ₹${taxableExposure.toFixed(2)} risks Income Tax disallowance.`,
        },
      ],
    };
  }

  if (daysElapsed >= creditPeriodDays - MSME_DUE_SOON_WINDOW_DAYS) {
    return {
      status: "DUE_SOON",
      udyamNumber: udyamCheck.isValid ? udyamCheck.normalized : null,
      category,
      creditPeriodDays,
      paymentStatus,
      dueDate,
      daysElapsed,
      daysRemaining,
      flags: [
        {
          code: "MSME_43BH_DUE_SOON",
          severity: "WARNING",
          field: "invoiceDate",
          expectedValue: formatIndianDate(dueDate),
          actualValue: `${Math.max(0, daysRemaining)}d left`,
          message: `MSME Sec 43B(h) deadline alert: ${Math.max(0, daysRemaining)} day(s) remaining (due ${formatIndianDate(dueDate)}) for ${udyamLabel}. Settle before deadline to protect deduction.`,
        },
      ],
    };
  }

  return {
    status: "WITHIN_LIMIT",
    udyamNumber: udyamCheck.isValid ? udyamCheck.normalized : null,
    category,
    creditPeriodDays,
    paymentStatus,
    dueDate,
    daysElapsed,
    daysRemaining,
    flags: [],
  };
}

export type RcmComplianceStatus =
  | "NOT_APPLICABLE"
  | "RCM_REQUIRED"
  | "TAX_CONFLICT"
  | "RCM_PAID"
  | "FORWARD_CHARGE_EXEMPT";

export type RcmStatusOverride = "AUTO" | "RCM_PAID" | "FORWARD_CHARGE_EXEMPT";

interface RcmRuleCatalogEntry {
  key: string;
  label: string;
  sacPrefixes: readonly string[];
  keywords: readonly string[];
  defaultRatePct: number;
  /** True when forward charge is generally disallowed by law (e.g. Individual Advocate / Director Sitting Fees). */
  mandatoryForwardChargeBlocked: boolean;
}

const RCM_CATALOG: readonly RcmRuleCatalogEntry[] = [
  {
    key: "LEGAL_ADVOCATE",
    label: "Legal / Advocate Services (Sec 9(3))",
    sacPrefixes: ["998211", "998212", "998213"],
    keywords: [
      "advocate",
      "legal service",
      "legal fees",
      "legal fee",
      "law firm",
      "arbitral",
      "litigation",
      "vakalatnama",
    ],
    defaultRatePct: 18,
    mandatoryForwardChargeBlocked: true,
  },
  {
    key: "DIRECTOR_SITTING_FEE",
    label: "Director Sitting Fees / Remuneration (Sec 9(3))",
    sacPrefixes: [],
    keywords: [
      "director sitting fee",
      "sitting fees to director",
      "remuneration to director",
    ],
    defaultRatePct: 18,
    mandatoryForwardChargeBlocked: true,
  },
  {
    key: "GTA",
    label: "Goods Transport Agency — GTA Freight (Sec 9(3))",
    sacPrefixes: ["9965", "996791"],
    keywords: [
      "goods transport",
      "gta",
      "consignment note",
      "lorry receipt",
      "bilty",
      "road freight",
      "trucking freight",
    ],
    defaultRatePct: 5,
    mandatoryForwardChargeBlocked: false,
  },
  {
    key: "SECURITY",
    label: "Security Personnel Services (Sec 9(3))",
    sacPrefixes: ["998525"],
    keywords: [
      "security service",
      "security guard",
      "watchman",
      "manpower security",
    ],
    defaultRatePct: 18,
    mandatoryForwardChargeBlocked: false,
  },
  {
    key: "SPONSORSHIP",
    label: "Sponsorship Services (Sec 9(3))",
    sacPrefixes: ["998397"],
    keywords: ["sponsorship", "event sponsor"],
    defaultRatePct: 18,
    mandatoryForwardChargeBlocked: false,
  },
  {
    key: "MOTOR_VEHICLE_RENT",
    label: "Renting of Motor Vehicle (Sec 9(3))",
    sacPrefixes: ["996601"],
    keywords: ["rent a cab", "rent-a-cab", "cab hire", "motor vehicle rent"],
    defaultRatePct: 5,
    mandatoryForwardChargeBlocked: false,
  },
];

export interface RcmLineItemInput {
  description: string;
  hsnSac?: string | null;
  gstRate?: number | null;
}

export interface EvaluateRcmInput {
  reverseChargePrinted: boolean | null | undefined;
  vendorName: string | null | undefined;
  lineItems?: ReadonlyArray<RcmLineItemInput>;
  taxableAmount: number;
  cgst: number;
  sgst: number;
  igst: number;
  gstRate?: number | null;
  rcmStatusOverride?: RcmStatusOverride | null;
}

export interface RcmEvaluation {
  status: RcmComplianceStatus;
  category: string | null;
  matchedRuleLabel: string | null;
  taxRatePct: number | null;
  estimatedRcmTax: number;
  rcmStatusOverride: RcmStatusOverride;
  flags: AuditFlag[];
}

function matchRcmCategory(
  vendorName: string | null | undefined,
  lineItems: ReadonlyArray<RcmLineItemInput> | undefined
): RcmRuleCatalogEntry | null {
  const sacList = (lineItems ?? [])
    .map((item) => item.hsnSac?.trim().toUpperCase() ?? "")
    .filter(Boolean);

  for (const entry of RCM_CATALOG) {
    if (
      entry.sacPrefixes.some((prefix) =>
        sacList.some((sac) => sac.startsWith(prefix))
      )
    ) {
      return entry;
    }
  }

  const haystack = [
    vendorName ?? "",
    ...(lineItems ?? []).map((item) => item.description),
  ]
    .join(" ")
    .toLowerCase();

  for (const entry of RCM_CATALOG) {
    if (entry.keywords.some((kw) => haystack.includes(kw))) {
      return entry;
    }
  }

  return null;
}

/**
 * Deterministically detects GST Reverse Charge Mechanism (Section 9(3))
 * liabilities and forward-tax billing conflicts.
 */
export function evaluateRcmCompliance(input: EvaluateRcmInput): RcmEvaluation {
  const override: RcmStatusOverride = input.rcmStatusOverride ?? "AUTO";
  const matched = matchRcmCategory(input.vendorName, input.lineItems);
  const vendorTax = roundCurrency(input.cgst + input.sgst + input.igst);

  const effectiveRate =
    input.gstRate && input.gstRate > 0
      ? input.gstRate
      : matched?.defaultRatePct ?? 18;
  const estimatedRcmTax =
    input.taxableAmount > 0 && (matched || input.reverseChargePrinted === true)
      ? roundCurrency((input.taxableAmount * effectiveRate) / 100)
      : 0;

  if (override === "RCM_PAID") {
    return {
      status: "RCM_PAID",
      category: matched?.key ?? (input.reverseChargePrinted ? "PRINTED_RCM" : null),
      matchedRuleLabel: matched?.label ?? "Declared Reverse Charge (Sec 9(3))",
      taxRatePct: effectiveRate,
      estimatedRcmTax,
      rcmStatusOverride: override,
      flags: [],
    };
  }

  if (override === "FORWARD_CHARGE_EXEMPT") {
    return {
      status: "FORWARD_CHARGE_EXEMPT",
      category: matched?.key ?? null,
      matchedRuleLabel: matched?.label ?? null,
      taxRatePct: effectiveRate,
      estimatedRcmTax: 0,
      rcmStatusOverride: override,
      flags: [],
    };
  }

  // Case 1: Vendor marked Reverse Charge = Yes AND also charged forward GST on bill
  if (input.reverseChargePrinted === true && vendorTax > 1) {
    return {
      status: "TAX_CONFLICT",
      category: matched?.key ?? "PRINTED_RCM",
      matchedRuleLabel: matched?.label ?? "Printed Reverse Charge = Yes",
      taxRatePct: effectiveRate,
      estimatedRcmTax,
      rcmStatusOverride: override,
      flags: [
        {
          code: "RCM_TAX_CHARGED_BY_VENDOR",
          severity: "ERROR",
          field: "cgst",
          expectedValue: 0,
          actualValue: vendorTax,
          discrepancyAmount: vendorTax,
          message: `Invoice declares Reverse Charge (RCM) = Yes yet vendor charged ₹${vendorTax.toFixed(2)} GST. Paying vendor tax + buyer RCM causes double taxation & blocked ITC.`,
        },
      ],
    };
  }

  // Case 2: Strictly mandatory RCM category (Advocate / Director Sitting Fee) with vendor forward GST
  if (matched?.mandatoryForwardChargeBlocked && vendorTax > 1) {
    return {
      status: "TAX_CONFLICT",
      category: matched.key,
      matchedRuleLabel: matched.label,
      taxRatePct: effectiveRate,
      estimatedRcmTax,
      rcmStatusOverride: override,
      flags: [
        {
          code: "RCM_TAX_CHARGED_BY_VENDOR",
          severity: "ERROR",
          field: "cgst",
          expectedValue: 0,
          actualValue: vendorTax,
          discrepancyAmount: vendorTax,
          message: `${matched.label} generally mandates Reverse Charge (0% vendor GST), yet ₹${vendorTax.toFixed(2)} tax was billed. Verify exemption or debit-note vendor.`,
        },
      ],
    };
  }

  // Case 3: RCM supply where vendor rightly billed 0% tax -> remind CA to deposit RCM in GSTR-3B
  const isZeroTaxRcmSupply =
    input.reverseChargePrinted === true ||
    (Boolean(matched) && vendorTax <= 1 && input.reverseChargePrinted !== false);

  if (isZeroTaxRcmSupply) {
    const label = matched?.label ?? "Invoice marked Reverse Charge (Sec 9(3))";
    return {
      status: "RCM_REQUIRED",
      category: matched?.key ?? "PRINTED_RCM",
      matchedRuleLabel: label,
      taxRatePct: effectiveRate,
      estimatedRcmTax,
      rcmStatusOverride: override,
      flags: [
        {
          code: "RCM_LIABILITY_DUE",
          severity: "WARNING",
          field: "gstRate",
          expectedValue: estimatedRcmTax,
          actualValue: vendorTax,
          message: `${label} detected. Deposit ₹${estimatedRcmTax.toFixed(2)} (${effectiveRate}% RCM) via cash ledger in GSTR-3B & raise self-invoice before claiming ITC.`,
        },
      ],
    };
  }

  return {
    status: "NOT_APPLICABLE",
    category: matched?.key ?? null,
    matchedRuleLabel: matched?.label ?? null,
    taxRatePct: null,
    estimatedRcmTax: 0,
    rcmStatusOverride: override,
    flags: [],
  };
}
