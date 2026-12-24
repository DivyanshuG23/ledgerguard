import { randomUUID } from "node:crypto";
import { computeGstinCheckDigit } from "@/lib/audit/gstin";
import { computeSha256 } from "@/lib/audit/hasher";
import { evaluateInvoiceAudit } from "@/lib/audit/rulesEngine";
import { recalculateAuditRunStats } from "@/lib/audit/runService";
import { hashPassword } from "@/lib/auth";
import { normalizeInvoiceNumber } from "@/lib/schemas/invoice.zod";
import { getStorageProvider } from "@/lib/storage/storageProvider";
import { AuditLogModel } from "@/models/AuditLog";
import { AuditRunModel } from "@/models/AuditRun";
import { ClientModel } from "@/models/Client";
import { InvoiceModel } from "@/models/Invoice";
import { UserModel } from "@/models/User";

function escapePdfText(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

/**
 * Generates a valid single-page PDF binary containing readable invoice summary lines
 * so the Split-Screen Inspector renders a real PDF without external assets.
 */
export function buildSampleInvoicePdf(lines: ReadonlyArray<string>): Buffer {
  const textOps = lines
    .map((line, index) => {
      const y = 740 - index * 22;
      return `BT /F1 11 Tf 48 ${y} Td (${escapePdfText(line)}) Tj ET`;
    })
    .join("\n");

  const streamContent = `${textOps}\n`;
  const objects = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n",
    `4 0 obj << /Length ${Buffer.byteLength(streamContent, "utf8")} >> stream\n${streamContent}endstream\nendobj\n`,
    "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
  ];

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += obj;
  }

  const xrefOffset = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, "utf8");
}

function validGstin(prefix14: string): string {
  return `${prefix14}${computeGstinCheckDigit(prefix14)}`;
}

export async function createSeededDemoWorkspace() {
  const storage = getStorageProvider();
  const suffix = randomUUID().slice(0, 8);
  const demoEmail = `demo-${suffix}@ledgerguard.demo`;
  const passwordHash = await hashPassword(randomUUID());

  const apexGstin = validGstin("27AAACB2894G1Z");
  const kiranGstin = validGstin("29AAACB2894G1Z");
  const vendorMhGstin = validGstin("27AABCU9603R1Z");
  const vendorDlGstin = validGstin("07AABCU9603R1Z");
  const badChecksumGstin = `27AABCU9603R1Z${vendorMhGstin.charAt(14) === "A" ? "B" : "A"}`;

  const user = await UserModel.create({
    name: "Aarav Mehta (Demo CA)",
    email: demoEmail,
    passwordHash,
    role: "admin",
    businessName: "Mehta & Associates CA",
    businessGstin: apexGstin,
  });

  const userId = user._id.toString();

  const [apexClient, kiranClient] = await Promise.all([
    ClientModel.create({
      userId,
      name: "Apex Retail Pvt Ltd",
      gstin: apexGstin,
      stateCode: "27",
      contactPerson: "Rohan Deshmukh",
      email: "accounts@apexretail.in",
      notes: "Monthly purchase register & GSTR-2B audit client.",
    }),
    ClientModel.create({
      userId,
      name: "Kiran Pharma Distributors",
      gstin: kiranGstin,
      stateCode: "29",
      contactPerson: "Sneha Kulkarni",
      email: "finance@kiranpharma.in",
      notes: "Multi-rate 5% / 12% / 18% GST pharma bills.",
    }),
  ]);

  const run1 = await AuditRunModel.create({
    userId,
    clientId: apexClient._id,
    title: "Dec 2026 Vendor Bills — Apex Retail",
    financialPeriod: "2026-12",
    businessGstinSnapshot: apexGstin,
    status: "processing",
  });

  const run2 = await AuditRunModel.create({
    userId,
    clientId: kiranClient._id,
    title: "Nov 2026 Pharma Purchases — Kiran",
    financialPeriod: "2026-11",
    businessGstinSnapshot: kiranGstin,
    status: "processing",
  });

  const sampleSpecs = [
    {
      run: run1,
      clientId: apexClient._id,
      buyerGstin: apexGstin,
      fileName: "shree-ganesh-tax-invoice.pdf",
      pdfLines: [
        "TAX INVOICE - SHREE GANESH PACKAGING",
        `Vendor GSTIN: ${vendorMhGstin}`,
        "Invoice No: SGP/26-27/104   Date: 2026-12-10",
        "Taxable Value: INR 25,000.00",
        "CGST (9%): INR 2,250.00  |  SGST (9%): INR 2,250.00",
        "Invoice Total: INR 29,500.00",
      ],
      data: {
        vendorName: "Shree Ganesh Packaging",
        vendorGstin: vendorMhGstin,
        invoiceNumber: "SGP/26-27/104",
        invoiceDate: new Date("2026-12-10T00:00:00.000Z"),
        placeOfSupplyStateCode: "27",
        taxableAmount: 25000,
        cgst: 2250,
        sgst: 2250,
        igst: 0,
        cess: 0,
        roundOff: 0,
        totalAmount: 29500,
        gstRate: 18,
      },
      confidence: 97,
      lineItems: [
        {
          description: "Corrugated Shipping Cartons",
          hsnSac: "48191010",
          quantity: 500,
          taxableValue: 25000,
          gstRate: 18,
          taxAmount: 4500,
        },
      ],
    },
    {
      run: run1,
      clientId: apexClient._id,
      buyerGstin: apexGstin,
      fileName: "bharat-freight-mismatch.pdf",
      pdfLines: [
        "TAX INVOICE - BHARAT FREIGHT CARRIERS",
        `Vendor GSTIN: ${vendorMhGstin}`,
        "Invoice No: BFC/26/882   Date: 2026-12-12",
        "Taxable Value: INR 10,000.00",
        "CGST (9%): INR 900.00  |  SGST (9%): INR 900.00",
        "Printed Bill Total: INR 11,200.00  (Math Error: INR 600)",
      ],
      data: {
        vendorName: "Bharat Freight Carriers",
        vendorGstin: vendorMhGstin,
        invoiceNumber: "BFC/26/882",
        invoiceDate: new Date("2026-12-12T00:00:00.000Z"),
        placeOfSupplyStateCode: "27",
        taxableAmount: 10000,
        cgst: 900,
        sgst: 900,
        igst: 0,
        cess: 0,
        roundOff: 0,
        totalAmount: 11200,
        gstRate: 18,
      },
      confidence: 94,
      lineItems: [
        {
          description: "Intercity Road Logistics",
          hsnSac: "996511",
          quantity: 1,
          taxableValue: 10000,
          gstRate: 18,
          taxAmount: 1800,
        },
      ],
    },
    {
      run: run1,
      clientId: apexClient._id,
      buyerGstin: apexGstin,
      fileName: "delhi-it-services-state-review.pdf",
      pdfLines: [
        "TAX INVOICE - NORTHSTAR CLOUD TECH",
        `Vendor GSTIN: ${vendorDlGstin}`,
        "Invoice No: NCT/DL/209   Date: 2026-12-14",
        "Taxable Value: INR 15,000.00",
        "CGST (9%): INR 1,350.00  |  SGST (9%): INR 1,350.00",
        "Invoice Total: INR 17,700.00",
      ],
      data: {
        vendorName: "Northstar Cloud Tech",
        vendorGstin: vendorDlGstin,
        invoiceNumber: "NCT/DL/209",
        invoiceDate: new Date("2026-12-14T00:00:00.000Z"),
        placeOfSupplyStateCode: null,
        taxableAmount: 15000,
        cgst: 1350,
        sgst: 1350,
        igst: 0,
        cess: 0,
        roundOff: 0,
        totalAmount: 17700,
        gstRate: 18,
      },
      confidence: 89,
      lineItems: [],
    },
    {
      run: run1,
      clientId: apexClient._id,
      buyerGstin: apexGstin,
      fileName: "orion-einvoice-qr-tamper.pdf",
      pdfLines: [
        "TAX INVOICE - ORION PRECISION WORKS",
        `Vendor GSTIN: ${vendorMhGstin}`,
        "Invoice No: OPW/26/512   Date: 2026-12-16",
        "Taxable Value: INR 15,000.00",
        "CGST (9%): INR 1,350.00  |  SGST (9%): INR 1,350.00",
        "Printed Invoice Total: INR 17,700.00  (NIC QR Signed Total: INR 17,200.00)",
      ],
      data: {
        vendorName: "Orion Precision Works",
        vendorGstin: vendorMhGstin,
        invoiceNumber: "OPW/26/512",
        invoiceDate: new Date("2026-12-16T00:00:00.000Z"),
        placeOfSupplyStateCode: "27",
        taxableAmount: 15000,
        cgst: 1350,
        sgst: 1350,
        igst: 0,
        cess: 0,
        roundOff: 0,
        totalAmount: 17700,
        gstRate: 18,
      },
      eInvoiceQr: {
        status: "TAMPERED" as const,
        irn: "d4c3b2a19087654321fedcba0987654321abcdef1234567890abcdef12345678",
        sellerGstin: vendorMhGstin,
        buyerGstin: apexGstin,
        docNo: "OPW/26/512",
        docDate: "16/12/2026",
        totalValue: 17200,
        mainHsnCode: "8481",
      },
      confidence: 96,
      lineItems: [
        {
          description: "CNC Machined Industrial Valves",
          hsnSac: "84818030",
          quantity: 30,
          taxableValue: 15000,
          gstRate: 18,
          taxAmount: 2700,
        },
      ],
    },
    {
      run: run2,
      clientId: kiranClient._id,
      buyerGstin: kiranGstin,
      fileName: "metro-pharma-bad-gstin.pdf",
      pdfLines: [
        "TAX INVOICE - METRO MEDICAL AGENCIES",
        `Vendor GSTIN: ${badChecksumGstin} (Typo in 15th char)`,
        "Invoice No: MMA/774   Date: 2026-11-18",
        "Taxable Value: INR 12,000.00",
        "IGST (12%): INR 1,440.00",
        "Invoice Total: INR 13,440.00",
      ],
      data: {
        vendorName: "Metro Medical Agencies",
        vendorGstin: badChecksumGstin,
        invoiceNumber: "MMA/774",
        invoiceDate: new Date("2026-11-18T00:00:00.000Z"),
        placeOfSupplyStateCode: "29",
        taxableAmount: 12000,
        cgst: 0,
        sgst: 0,
        igst: 1440,
        cess: 0,
        roundOff: 0,
        totalAmount: 13440,
        gstRate: 12,
      },
      confidence: 91,
      lineItems: [],
    },
    {
      run: run2,
      clientId: kiranClient._id,
      buyerGstin: kiranGstin,
      fileName: "deshmukh-advocate-msme-rcm.pdf",
      pdfLines: [
        "INVOICE - DESHMUKH LEGAL & ASSOCIATES (ADVOCATES)",
        `Vendor GSTIN: ${vendorMhGstin}  |  Udyam: UDYAM-MH-26-0148921 (SMALL)`,
        "Invoice No: DLA/26/109   Date: 2026-10-15 (Unpaid > 45d Sec 43B(h) Trap)",
        "Service: Litigation & Legal Retainership (SAC 998212)",
        "Taxable Value: INR 25,000.00  |  Reverse Charge Applicable: YES (0% Billed GST)",
        "Invoice Total: INR 25,000.00",
      ],
      data: {
        vendorName: "Deshmukh Legal & Associates",
        vendorGstin: vendorMhGstin,
        invoiceNumber: "DLA/26/109",
        invoiceDate: new Date("2026-10-15T00:00:00.000Z"),
        placeOfSupplyStateCode: "29",
        taxableAmount: 25000,
        cgst: 0,
        sgst: 0,
        igst: 0,
        cess: 0,
        roundOff: 0,
        totalAmount: 25000,
        gstRate: 18,
        msmeUdyamNumber: "UDYAM-MH-26-0148921",
        msmeCategory: "SMALL" as const,
        reverseChargeApplicable: true,
      },
      confidence: 95,
      lineItems: [
        {
          description: "High Court Litigation & Legal Retainership (Sec 9(3) RCM)",
          hsnSac: "998212",
          quantity: 1,
          taxableValue: 25000,
          gstRate: 18,
          taxAmount: 0,
        },
      ],
    },
  ];

  for (const spec of sampleSpecs) {
    const buffer = buildSampleInvoicePdf(spec.pdfLines);
    const fileHash = computeSha256(buffer);
    const storageKey = await storage.save({
      userId,
      buffer,
      mimeType: "application/pdf",
    });

    const eInvoiceQrRecord = spec.eInvoiceQr ?? {
      status: "UNCHECKED" as const,
      irn: null,
      sellerGstin: null,
      buyerGstin: null,
      docNo: null,
      docDate: null,
      totalValue: null,
      mainHsnCode: null,
    };

    const auditResult = evaluateInvoiceAudit({
      fileHash,
      extractedData: {
        ...spec.data,
        lineItems: spec.lineItems,
      },
      aiMeta: { confidenceScore: spec.confidence, fallbackTriggered: false },
      context: {
        businessGstin: spec.buyerGstin,
        eInvoiceQr: eInvoiceQrRecord,
        referenceDate: new Date("2026-12-21T00:00:00.000Z"),
      },
    });

    await InvoiceModel.create({
      userId,
      clientId: spec.clientId,
      auditRunId: spec.run._id,
      fileName: spec.fileName,
      mimeType: "application/pdf",
      fileSizeBytes: buffer.byteLength,
      storageKey,
      fileHash,
      extractedData: {
        ...spec.data,
        normalizedInvoiceNumber: normalizeInvoiceNumber(spec.data.invoiceNumber),
        lineItems: spec.lineItems,
      },
      aiMeta: {
        model: "gemini-3.5-flash-lite",
        confidenceScore: spec.confidence,
        extractionWarnings: [],
        retryCount: 0,
        fallbackTriggered: false,
        rawResponse: null,
      },
      auditStatus: auditResult.auditStatus,
      flags: auditResult.flags,
      eInvoiceQr: eInvoiceQrRecord,
      compliance: auditResult.compliance,
    });
  }

  await Promise.all([
    recalculateAuditRunStats(run1._id.toString()),
    recalculateAuditRunStats(run2._id.toString()),
  ]);

  await AuditLogModel.insertMany([
    {
      userId,
      clientId: apexClient._id,
      entityType: "CLIENT",
      entityId: apexClient._id.toString(),
      action: "CLIENT_CREATED",
      summary: `Seeded demo client "${apexClient.name}" (${apexGstin}).`,
    },
    {
      userId,
      clientId: apexClient._id,
      entityType: "AUDIT_RUN",
      entityId: run1._id.toString(),
      action: "RUN_COMPLETED",
      summary: `Audited 4 invoices for "${run1.title}" — caught math mismatch, state conflict & E-Invoice QR ₹500 tamper.`,
    },
    {
      userId,
      clientId: kiranClient._id,
      entityType: "AUDIT_RUN",
      entityId: run2._id.toString(),
      action: "RUN_COMPLETED",
      summary: `Audited 2 invoices for "${run2.title}" — caught Mod-36 GSTIN checksum error, MSME 43B(h) overdue & Advocate RCM due.`,
    },
  ]);

  return {
    userId,
    email: user.email,
    role: user.role,
  };
}
