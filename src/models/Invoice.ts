import mongoose, { Schema, type HydratedDocument, type Model, type Types } from "mongoose";
import type {
  MsmeCategory,
  MsmeComplianceStatus,
  MsmePaymentStatus,
  RcmComplianceStatus,
  RcmStatusOverride,
} from "@/lib/audit/msmeRcm";
import type { AuditFlag, AuditStatus, InvoiceLineItem } from "@/lib/schemas/invoice.zod";

export type ReconciliationStatus =
  | "UNCHECKED"
  | "MATCHED"
  | "AMOUNT_MISMATCH"
  | "NOT_FOUND_IN_SHEET";

export type Gstr2bStatus =
  | "UNCHECKED"
  | "MATCHED_2B"
  | "TAX_MISMATCH_2B"
  | "MISSING_IN_2B";

export type EInvoiceQrStatus =
  | "UNCHECKED"
  | "VERIFIED"
  | "TAMPERED"
  | "INVALID_QR";

export interface IInvoiceEInvoiceQr {
  status: EInvoiceQrStatus;
  irn: string | null;
  sellerGstin: string | null;
  buyerGstin: string | null;
  docNo: string | null;
  docDate: string | null;
  totalValue: number | null;
  mainHsnCode: string | null;
}

export interface IInvoiceExtractedData {
  vendorName: string | null;
  vendorGstin: string | null;
  invoiceNumber: string | null;
  normalizedInvoiceNumber: string | null;
  invoiceDate: Date | null;
  placeOfSupplyStateCode: string | null;
  taxableAmount: number;
  cgst: number;
  sgst: number;
  igst: number;
  cess: number;
  roundOff: number;
  totalAmount: number;
  gstRate: number | null;
  msmeUdyamNumber?: string | null;
  msmeCategory?: MsmeCategory | null;
  reverseChargeApplicable?: boolean | null;
  lineItems: InvoiceLineItem[];
}

export interface IInvoiceMsmeCompliance {
  status: MsmeComplianceStatus;
  udyamNumber: string | null;
  category: MsmeCategory;
  creditPeriodDays: number;
  paymentStatus: MsmePaymentStatus;
  paidAt: Date | null;
  dueDate: Date | null;
  daysElapsed: number | null;
  daysRemaining: number | null;
}

export interface IInvoiceRcmCompliance {
  status: RcmComplianceStatus;
  category: string | null;
  matchedRuleLabel: string | null;
  taxRatePct: number | null;
  estimatedRcmTax: number;
  rcmStatusOverride: RcmStatusOverride;
}

export interface IInvoiceCompliance {
  msme: IInvoiceMsmeCompliance;
  rcm: IInvoiceRcmCompliance;
}

export interface IInvoiceAiMeta {
  model: string;
  confidenceScore: number;
  extractionWarnings: string[];
  retryCount: number;
  fallbackTriggered: boolean;
  rawResponse: Record<string, unknown> | null;
}

export interface IInvoiceReconciliation {
  status: ReconciliationStatus;
  sheetReference: string | null;
  sheetAmount: number | null;
  differenceAmount: number;
}

export interface IInvoiceManualOverride {
  isOverridden: boolean;
  overriddenBy: Types.ObjectId | null;
  overriddenAt: Date | null;
  notes: string;
}

export interface IInvoiceGstr2b {
  status: Gstr2bStatus;
  supplierGstinIn2b: string | null;
  totalTaxIn2b: number | null;
  taxDifference: number;
}

export interface IInvoice {
  userId: Types.ObjectId;
  clientId: Types.ObjectId | null;
  auditRunId: Types.ObjectId;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  storageKey: string;
  fileHash: string;
  extractedData: IInvoiceExtractedData;
  aiMeta: IInvoiceAiMeta;
  auditStatus: AuditStatus;
  flags: AuditFlag[];
  reconciliation: IInvoiceReconciliation;
  gstr2b: IInvoiceGstr2b;
  eInvoiceQr: IInvoiceEInvoiceQr;
  compliance?: IInvoiceCompliance;
  manualOverride: IInvoiceManualOverride;
  createdAt: Date;
  updatedAt: Date;
}

export type InvoiceDocument = HydratedDocument<IInvoice>;

const LineItemSubSchema = new Schema<InvoiceLineItem>(
  {
    description: { type: String, required: true, trim: true },
    hsnSac: { type: String, default: null },
    quantity: { type: Number, default: null },
    taxableValue: { type: Number, required: true, min: 0 },
    gstRate: { type: Number, default: null },
    taxAmount: { type: Number, default: null },
  },
  { _id: false }
);

const ExtractedDataSchema = new Schema<IInvoiceExtractedData>(
  {
    vendorName: { type: String, default: null, trim: true },
    vendorGstin: { type: String, default: null, uppercase: true, trim: true },
    invoiceNumber: { type: String, default: null, trim: true },
    normalizedInvoiceNumber: { type: String, default: null, uppercase: true, trim: true },
    invoiceDate: { type: Date, default: null },
    placeOfSupplyStateCode: { type: String, default: null },
    taxableAmount: { type: Number, default: 0, min: 0 },
    cgst: { type: Number, default: 0, min: 0 },
    sgst: { type: Number, default: 0, min: 0 },
    igst: { type: Number, default: 0, min: 0 },
    cess: { type: Number, default: 0, min: 0 },
    roundOff: { type: Number, default: 0 },
    totalAmount: { type: Number, default: 0, min: 0 },
    gstRate: { type: Number, default: null },
    msmeUdyamNumber: { type: String, default: null, uppercase: true, trim: true },
    msmeCategory: {
      type: String,
      enum: ["MICRO", "SMALL", "MEDIUM", "UNKNOWN", null],
      default: null,
    },
    reverseChargeApplicable: { type: Boolean, default: null },
    lineItems: { type: [LineItemSubSchema], default: [] },
  },
  { _id: false }
);

const AiMetaSchema = new Schema<IInvoiceAiMeta>(
  {
    model: { type: String, default: "none" },
    confidenceScore: { type: Number, default: 0, min: 0, max: 100 },
    extractionWarnings: { type: [String], default: [] },
    retryCount: { type: Number, default: 0, min: 0 },
    fallbackTriggered: { type: Boolean, default: false },
    rawResponse: { type: Schema.Types.Mixed, default: null },
  },
  { _id: false }
);

const AuditFlagSubSchema = new Schema<AuditFlag>(
  {
    code: { type: String, required: true },
    severity: { type: String, enum: ["WARNING", "ERROR"], required: true },
    message: { type: String, required: true },
    field: { type: String, required: false },
    expectedValue: { type: Schema.Types.Mixed, required: false },
    actualValue: { type: Schema.Types.Mixed, required: false },
    discrepancyAmount: { type: Number, required: false, min: 0 },
  },
  { _id: false }
);

const ReconciliationSubSchema = new Schema<IInvoiceReconciliation>(
  {
    status: {
      type: String,
      enum: ["UNCHECKED", "MATCHED", "AMOUNT_MISMATCH", "NOT_FOUND_IN_SHEET"],
      default: "UNCHECKED",
    },
    sheetReference: { type: String, default: null },
    sheetAmount: { type: Number, default: null },
    differenceAmount: { type: Number, default: 0 },
  },
  { _id: false }
);

const ManualOverrideSubSchema = new Schema<IInvoiceManualOverride>(
  {
    isOverridden: { type: Boolean, default: false },
    overriddenBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    overriddenAt: { type: Date, default: null },
    notes: { type: String, default: "" },
  },
  { _id: false }
);

const Gstr2bSubSchema = new Schema<IInvoiceGstr2b>(
  {
    status: {
      type: String,
      enum: ["UNCHECKED", "MATCHED_2B", "TAX_MISMATCH_2B", "MISSING_IN_2B"],
      default: "UNCHECKED",
    },
    supplierGstinIn2b: { type: String, default: null },
    totalTaxIn2b: { type: Number, default: null },
    taxDifference: { type: Number, default: 0 },
  },
  { _id: false }
);

const EInvoiceQrSubSchema = new Schema<IInvoiceEInvoiceQr>(
  {
    status: {
      type: String,
      enum: ["UNCHECKED", "VERIFIED", "TAMPERED", "INVALID_QR"],
      default: "UNCHECKED",
    },
    irn: { type: String, default: null },
    sellerGstin: { type: String, default: null },
    buyerGstin: { type: String, default: null },
    docNo: { type: String, default: null },
    docDate: { type: String, default: null },
    totalValue: { type: Number, default: null },
    mainHsnCode: { type: String, default: null },
  },
  { _id: false }
);

const MsmeComplianceSubSchema = new Schema<IInvoiceMsmeCompliance>(
  {
    status: {
      type: String,
      enum: [
        "NOT_MSME",
        "WITHIN_LIMIT",
        "DUE_SOON",
        "OVERDUE",
        "PAID_SETTLED",
        "EXEMPT_MEDIUM",
        "INVALID_UDYAM",
      ],
      default: "NOT_MSME",
    },
    udyamNumber: { type: String, default: null },
    category: {
      type: String,
      enum: ["MICRO", "SMALL", "MEDIUM", "UNKNOWN"],
      default: "UNKNOWN",
    },
    creditPeriodDays: { type: Number, default: 45 },
    paymentStatus: {
      type: String,
      enum: ["UNPAID", "PAID"],
      default: "UNPAID",
    },
    paidAt: { type: Date, default: null },
    dueDate: { type: Date, default: null },
    daysElapsed: { type: Number, default: null },
    daysRemaining: { type: Number, default: null },
  },
  { _id: false }
);

const RcmComplianceSubSchema = new Schema<IInvoiceRcmCompliance>(
  {
    status: {
      type: String,
      enum: [
        "NOT_APPLICABLE",
        "RCM_REQUIRED",
        "TAX_CONFLICT",
        "RCM_PAID",
        "FORWARD_CHARGE_EXEMPT",
      ],
      default: "NOT_APPLICABLE",
    },
    category: { type: String, default: null },
    matchedRuleLabel: { type: String, default: null },
    taxRatePct: { type: Number, default: null },
    estimatedRcmTax: { type: Number, default: 0 },
    rcmStatusOverride: {
      type: String,
      enum: ["AUTO", "RCM_PAID", "FORWARD_CHARGE_EXEMPT"],
      default: "AUTO",
    },
  },
  { _id: false }
);

const ComplianceSubSchema = new Schema<IInvoiceCompliance>(
  {
    msme: { type: MsmeComplianceSubSchema, required: true },
    rcm: { type: RcmComplianceSubSchema, required: true },
  },
  { _id: false }
);

const InvoiceSchema = new Schema<IInvoice>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    clientId: { type: Schema.Types.ObjectId, ref: "Client", default: null, index: true },
    auditRunId: { type: Schema.Types.ObjectId, ref: "AuditRun", required: true },
    fileName: { type: String, required: true, trim: true },
    mimeType: { type: String, required: true },
    fileSizeBytes: { type: Number, required: true, min: 0 },
    storageKey: { type: String, required: true },
    fileHash: { type: String, required: true },
    extractedData: { type: ExtractedDataSchema, required: true },
    aiMeta: { type: AiMetaSchema, required: true },
    auditStatus: {
      type: String,
      enum: ["GREEN", "YELLOW", "RED"],
      required: true,
    },
    flags: { type: [AuditFlagSubSchema], default: [] },
    reconciliation: {
      type: ReconciliationSubSchema,
      default: () => ({
        status: "UNCHECKED",
        sheetReference: null,
        sheetAmount: null,
        differenceAmount: 0,
      }),
    },
    gstr2b: {
      type: Gstr2bSubSchema,
      default: () => ({
        status: "UNCHECKED",
        supplierGstinIn2b: null,
        totalTaxIn2b: null,
        taxDifference: 0,
      }),
    },
    eInvoiceQr: {
      type: EInvoiceQrSubSchema,
      default: () => ({
        status: "UNCHECKED",
        irn: null,
        sellerGstin: null,
        buyerGstin: null,
        docNo: null,
        docDate: null,
        totalValue: null,
        mainHsnCode: null,
      }),
    },
    compliance: {
      type: ComplianceSubSchema,
      default: () => ({
        msme: {
          status: "NOT_MSME",
          udyamNumber: null,
          category: "UNKNOWN",
          creditPeriodDays: 45,
          paymentStatus: "UNPAID",
          paidAt: null,
          dueDate: null,
          daysElapsed: null,
          daysRemaining: null,
        },
        rcm: {
          status: "NOT_APPLICABLE",
          category: null,
          matchedRuleLabel: null,
          taxRatePct: null,
          estimatedRcmTax: 0,
          rcmStatusOverride: "AUTO",
        },
      }),
    },
    manualOverride: {
      type: ManualOverrideSubSchema,
      default: () => ({
        isOverridden: false,
        overriddenBy: null,
        overriddenAt: null,
        notes: "",
      }),
    },
  },
  {
    collection: "invoices",
    timestamps: true,
  }
);

// Fast audit report table filtering
InvoiceSchema.index({ auditRunId: 1, auditStatus: 1 });

// Non-unique duplicate detection indexes (duplicates MUST be stored and flagged RED)
InvoiceSchema.index({ userId: 1, fileHash: 1 });
InvoiceSchema.index({
  userId: 1,
  "extractedData.vendorGstin": 1,
  "extractedData.normalizedInvoiceNumber": 1,
});

export const InvoiceModel: Model<IInvoice> =
  (mongoose.models.Invoice as Model<IInvoice> | undefined) ??
  mongoose.model<IInvoice>("Invoice", InvoiceSchema);
