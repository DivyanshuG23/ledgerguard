import { describe, expect, it, vi } from "vitest";
import {
  extractInvoiceWithGemini,
  parseAndValidateAiInvoice,
  stripJsonMarkdownFences,
  type MultimodalGenerateClient,
} from "@/lib/ai/extractor";

const SAMPLE_BUFFER = Buffer.from("%PDF-1.7\n");

describe("Gemini invoice extractor & resilience layer", () => {
  it("strips optional markdown JSON fences cleanly", () => {
    const fenced = '```json\n{"vendorName": "ABC"}\n```';
    expect(stripJsonMarkdownFences(fenced)).toBe('{"vendorName": "ABC"}');
  });

  it("extracts and validates a clean invoice on the first attempt without retry", async () => {
    const mockClient: MultimodalGenerateClient = {
      generateJson: vi.fn().mockResolvedValue(
        JSON.stringify({
          vendorName: "Kiran Traders",
          vendorGstin: "27AABCU9603R1Z5",
          invoiceNumber: "KT/2026/101",
          invoiceDate: "2026-12-10",
          placeOfSupplyStateCode: "27",
          taxableAmount: 5000,
          cgst: 450,
          sgst: 450,
          igst: 0,
          cess: 0,
          roundOff: 0,
          totalAmount: 5900,
          gstRate: 18,
          confidenceScore: 96,
          extractionWarnings: [],
          lineItems: [],
        })
      ),
    };

    const result = await extractInvoiceWithGemini(
      {
        buffer: SAMPLE_BUFFER,
        mimeType: "application/pdf",
        fileName: "kiran.pdf",
      },
      mockClient
    );

    expect(mockClient.generateJson).toHaveBeenCalledTimes(1);
    expect(result.extracted.vendorName).toBe("Kiran Traders");
    expect(result.extracted.totalAmount).toBe(5900);
    expect(result.aiMeta.retryCount).toBe(0);
    expect(result.aiMeta.fallbackTriggered).toBe(false);
    expect(result.aiMeta.confidenceScore).toBe(96);
  });

  it("retries once with validation feedback when first attempt violates Zod schema", async () => {
    const generateJson = vi
      .fn()
      // Attempt 1 fails Zod (negative taxableAmount)
      .mockResolvedValueOnce(
        JSON.stringify({
          vendorName: "Kiran Traders",
          vendorGstin: null,
          invoiceNumber: "KT-1",
          invoiceDate: "2026-12-10",
          taxableAmount: -500,
          cgst: 0,
          sgst: 0,
          igst: 0,
          totalAmount: 500,
          confidenceScore: 80,
        })
      )
      // Attempt 2 succeeds
      .mockResolvedValueOnce(
        JSON.stringify({
          vendorName: "Kiran Traders",
          vendorGstin: null,
          invoiceNumber: "KT-1",
          invoiceDate: "2026-12-10",
          taxableAmount: 500,
          cgst: 45,
          sgst: 45,
          igst: 0,
          totalAmount: 590,
          confidenceScore: 88,
        })
      );

    const result = await extractInvoiceWithGemini(
      {
        buffer: SAMPLE_BUFFER,
        mimeType: "application/pdf",
        fileName: "retry-bill.pdf",
      },
      { generateJson }
    );

    expect(generateJson).toHaveBeenCalledTimes(2);
    expect(generateJson.mock.calls[1]?.[0].prompt).toContain("Schema validation failed");
    expect(result.extracted.taxableAmount).toBe(500);
    expect(result.aiMeta.retryCount).toBe(1);
    expect(result.aiMeta.fallbackTriggered).toBe(false);
  });

  it("triggers deterministic YELLOW manual-review fallback if retry also fails", async () => {
    const generateJson = vi
      .fn()
      .mockResolvedValueOnce("{broken-json")
      .mockResolvedValueOnce('{"taxableAmount": "not-a-number"}');

    const result = await extractInvoiceWithGemini(
      {
        buffer: SAMPLE_BUFFER,
        mimeType: "image/jpeg",
        fileName: "blurry-whatsapp-photo.jpg",
      },
      { generateJson }
    );

    expect(generateJson).toHaveBeenCalledTimes(2);
    expect(result.aiMeta.retryCount).toBe(1);
    expect(result.aiMeta.fallbackTriggered).toBe(true);
    expect(result.aiMeta.confidenceScore).toBe(0);
    expect(result.extracted.totalAmount).toBe(0);
    expect(result.aiMeta.extractionWarnings[0]).toContain("fallback triggered");
  });

  it("reports parse errors cleanly in parseAndValidateAiInvoice", () => {
    const bad = parseAndValidateAiInvoice("not json at all");
    expect(bad.success).toBe(false);
    if (!bad.success) {
      expect(bad.errorSummary).toContain("Invalid JSON");
    }
  });
});
