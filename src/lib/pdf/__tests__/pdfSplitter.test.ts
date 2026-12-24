import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { splitPdfBufferIntoPages } from "@/lib/pdf/pdfSplitter";

describe("splitPdfBufferIntoPages", () => {
  it("splits a multi-page PDF into valid single-page PDF documents", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([400, 600]);
    doc.addPage([400, 600]);
    doc.addPage([400, 600]);
    const combinedBytes = await doc.save();

    const parts = await splitPdfBufferIntoPages(combinedBytes, "vendor_bundle.pdf");
    expect(parts).toHaveLength(3);
    expect(parts[0]?.fileName).toBe("vendor_bundle_page_1.pdf");
    expect(parts[2]?.fileName).toBe("vendor_bundle_page_3.pdf");

    for (const part of parts) {
      expect(part.bytes.slice(0, 5).toString()).toContain("37,80,68,70"); // %PDF
      const reloaded = await PDFDocument.load(part.bytes);
      expect(reloaded.getPageCount()).toBe(1);
    }
  });

  it("keeps single-page PDFs intact without renaming", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([400, 600]);
    const singleBytes = await doc.save();

    const parts = await splitPdfBufferIntoPages(singleBytes, "single_bill.pdf");
    expect(parts).toHaveLength(1);
    expect(parts[0]?.fileName).toBe("single_bill.pdf");
  });
});
