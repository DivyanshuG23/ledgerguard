import { deflateSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { extractInvoiceWithGemini } from "@/lib/ai/extractor";
import { extractPdfReadableText } from "@/lib/ai/providerFallback";
import { buildSampleInvoicePdf } from "@/lib/demo/seedDemoWorkspace";

const VALID_AI_INVOICE_JSON = JSON.stringify({
  vendorName: "Deshmukh Logistics Pvt Ltd",
  vendorGstin: "27AABCU9603R1Z5",
  invoiceNumber: "DL-2026-901",
  invoiceDate: "2026-12-18",
  placeOfSupplyStateCode: "27",
  taxableAmount: 10000,
  cgst: 900,
  sgst: 900,
  igst: 0,
  cess: 0,
  roundOff: 0,
  totalAmount: 11800,
  gstRate: 18,
  msmeUdyamNumber: null,
  msmeCategory: null,
  reverseChargeApplicable: false,
  confidenceScore: 92,
  extractionWarnings: [],
  lineItems: [],
});

describe("Multi-Provider AI Resilience & Fallback Engine", () => {
  const envBackup = { ...process.env };

  afterEach(() => {
    process.env = { ...envBackup };
    vi.restoreAllMocks();
  });

  it("extracts readable text from digital and FlateDecode-compressed PDFs", () => {
    const plainPdf = buildSampleInvoicePdf([
      "TAX INVOICE - SHREE GANESH PACKAGING",
      "Invoice No: SGP/26/104  Total: INR 29,500.00",
    ]);
    const extractedPlain = extractPdfReadableText(plainPdf);
    expect(extractedPlain).toContain("TAX INVOICE - SHREE GANESH PACKAGING");
    expect(extractedPlain).toContain("SGP/26/104");

    const compressedBody = deflateSync(
      Buffer.from("BT (INVOICE #ZLIB-99) Tj ET", "utf8")
    ).toString("latin1");
    const zlibPdf = Buffer.from(
      `%PDF-1.4\n1 0 obj << /Filter /FlateDecode >> stream\n${compressedBody}\nendstream\n%%EOF`,
      "latin1"
    );
    expect(extractPdfReadableText(zlibPdf)).toContain("INVOICE #ZLIB-99");
  });

  it("falls back to Groq Vision when Gemini keys are unavailable on JPG/PNG bills", async () => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEYS;
    process.env.GROQ_API_KEY = "gsk_test_key";
    process.env.GROQ_VISION_MODEL = "meta-llama/llama-4-scout-17b-16e-instruct";

    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: VALID_AI_INVOICE_JSON } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    ) as unknown as typeof fetch;

    const res = await extractInvoiceWithGemini(
      {
        buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
        mimeType: "image/jpeg",
        fileName: "whatsapp-bill.jpg",
      },
      undefined,
      { fetchImpl: mockFetch }
    );

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(res.aiMeta.fallbackTriggered).toBe(false);
    expect(res.aiMeta.model).toBe("groq:meta-llama/llama-4-scout-17b-16e-instruct");
    expect(res.extracted.vendorName).toBe("Deshmukh Logistics Pvt Ltd");
    expect(res.extracted.totalAmount).toBe(11800);
  });

  it("cascades from Groq 429 rate-limit into Cloudflare Workers AI fallback seamlessly", async () => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEYS;
    delete process.env.OPENROUTER_API_KEY;
    process.env.GROQ_API_KEY = "gsk_rate_limited";
    process.env.CLOUDFLARE_ACCOUNT_ID = "cf_acc_test";
    process.env.CLOUDFLARE_API_TOKEN = "cf_token_test";
    process.env.CLOUDFLARE_TEXT_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

    const digitalPdf = buildSampleInvoicePdf([
      "TAX INVOICE - DESHMUKH LOGISTICS",
      "Total: INR 11,800.00",
    ]);

    const mockFetch = vi
      .fn()
      // First call goes to Groq -> 429
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { message: "Rate limit exceeded" } }), {
          status: 429,
        })
      )
      // Second call cascades to Cloudflare Workers AI -> 200 OK
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            choices: [{ message: { content: VALID_AI_INVOICE_JSON } }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      ) as unknown as typeof fetch;

    const res = await extractInvoiceWithGemini(
      {
        buffer: digitalPdf,
        mimeType: "application/pdf",
        fileName: "bill.pdf",
      },
      undefined,
      { fetchImpl: mockFetch }
    );

    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(res.aiMeta.fallbackTriggered).toBe(false);
    expect(res.aiMeta.model).toBe("cloudflare:@cf/meta/llama-3.3-70b-instruct-fp8-fast");
    expect(res.extracted.invoiceNumber).toBe("DL-2026-901");
  });

  it("never crashes when Gemini, Groq, and Cloudflare Workers AI all fail; returns safe YELLOW fallback", async () => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEYS;
    delete process.env.OPENROUTER_API_KEY;
    process.env.GROQ_API_KEY = "gsk_down";
    process.env.CLOUDFLARE_ACCOUNT_ID = "cf_acc_down";
    process.env.CLOUDFLARE_API_TOKEN = "cf_tok_down";

    const mockFetch = vi
      .fn()
      .mockResolvedValue(new Response("Service Unavailable", { status: 503 })) as unknown as typeof fetch;

    const res = await extractInvoiceWithGemini(
      {
        buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
        mimeType: "image/png",
        fileName: "outage-bill.png",
      },
      undefined,
      { fetchImpl: mockFetch }
    );

    expect(mockFetch).toHaveBeenCalledTimes(2); // Groq + Cloudflare Workers AI attempted
    expect(res.aiMeta.fallbackTriggered).toBe(true);
    expect(res.aiMeta.confidenceScore).toBe(0);
    expect(res.aiMeta.model).toBe("offline-manual-fallback");
    expect(res.aiMeta.extractionWarnings[0]).toContain("groq");
    expect(res.aiMeta.extractionWarnings[0]).toContain("cloudflare");
  });
});
