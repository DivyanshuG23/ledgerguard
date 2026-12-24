import { GoogleGenAI, Type, type Schema } from "@google/genai";
import {
  callCloudflareAiJson,
  callGroqJson,
  callOpenRouterJson,
  extractPdfReadableText,
} from "@/lib/ai/providerFallback";
import {
  getEnv,
  getGeminiApiKeyPool,
  getGeminiModelChain,
  requireEnvVar,
} from "@/lib/env";
import {
  AiExtractedInvoiceSchema,
  type AiExtractedInvoice,
} from "@/lib/schemas/invoice.zod";
import type { SupportedMimeType } from "@/lib/storage/storageProvider";

export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

export const INDIAN_GST_SYSTEM_INSTRUCTION = `You are a precision Indian GST invoice extraction engine.
Your ONLY job is to read the attached PDF or image invoice and output structured JSON matching the schema.
Rules:
1. Extract ONLY what is visibly printed on the invoice. NEVER guess, compute missing totals, or fabricate a GSTIN.
2. If any text field (vendorName, vendorGstin, invoiceNumber, invoiceDate, placeOfSupplyStateCode) is missing or illegible, return null. Never return "N/A" or "Unknown".
3. Format invoiceDate as YYYY-MM-DD when clearly readable, otherwise return the exact date text printed on the bill.
4. For placeOfSupplyStateCode, extract only the 2-digit Indian GST state code (e.g. "27" for Maharashtra) if printed.
5. Extract taxableAmount, cgst, sgst, igst, cess, roundOff (may be negative like -0.45), and totalAmount as numbers. Use 0 when a tax component is absent.
6. Set gstRate to the slab percentage (5, 12, 18, 28, etc.) only if a single uniform rate applies; set gstRate to null for multi-rate bills.
7. Extract msmeUdyamNumber (format UDYAM-XX-00-0000000) and msmeCategory ("MICRO", "SMALL", or "MEDIUM") if visibly printed on the invoice; otherwise null.
8. Set reverseChargeApplicable to true if "Reverse Charge: Yes/Y" or "RCM Applicable" is printed, false if explicitly printed "No", or null if absent.
9. Provide an honest confidenceScore (0-100) and add extractionWarnings if the bill is blurry, cropped, handwritten, or partially illegible.`;

export const GEMINI_INVOICE_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    vendorName: { type: Type.STRING, nullable: true },
    vendorGstin: { type: Type.STRING, nullable: true },
    invoiceNumber: { type: Type.STRING, nullable: true },
    invoiceDate: { type: Type.STRING, nullable: true },
    placeOfSupplyStateCode: { type: Type.STRING, nullable: true },
    taxableAmount: { type: Type.NUMBER },
    cgst: { type: Type.NUMBER },
    sgst: { type: Type.NUMBER },
    igst: { type: Type.NUMBER },
    cess: { type: Type.NUMBER },
    roundOff: { type: Type.NUMBER },
    totalAmount: { type: Type.NUMBER },
    gstRate: { type: Type.NUMBER, nullable: true },
    msmeUdyamNumber: { type: Type.STRING, nullable: true },
    msmeCategory: { type: Type.STRING, nullable: true },
    reverseChargeApplicable: { type: Type.BOOLEAN, nullable: true },
    confidenceScore: { type: Type.NUMBER },
    extractionWarnings: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    lineItems: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          description: { type: Type.STRING },
          hsnSac: { type: Type.STRING, nullable: true },
          quantity: { type: Type.NUMBER, nullable: true },
          taxableValue: { type: Type.NUMBER },
          gstRate: { type: Type.NUMBER, nullable: true },
          taxAmount: { type: Type.NUMBER, nullable: true },
        },
        required: ["description", "taxableValue"],
      },
    },
  },
  required: [
    "vendorName",
    "vendorGstin",
    "invoiceNumber",
    "invoiceDate",
    "taxableAmount",
    "cgst",
    "sgst",
    "igst",
    "totalAmount",
    "confidenceScore",
  ],
};

export interface MultimodalGenerateRequest {
  model: string;
  systemInstruction: string;
  prompt: string;
  buffer: Buffer;
  mimeType: SupportedMimeType;
}

export interface MultimodalGenerateClient {
  generateJson(request: MultimodalGenerateRequest): Promise<string>;
}

export function createGoogleGenAiClient(apiKeyOverride?: string): MultimodalGenerateClient {
  const apiKey = apiKeyOverride ?? requireEnvVar("GEMINI_API_KEY");
  const ai = new GoogleGenAI({ apiKey });

  return {
    async generateJson(req: MultimodalGenerateRequest): Promise<string> {
      const response = await ai.models.generateContent({
        model: req.model,
        contents: [
          {
            role: "user",
            parts: [
              {
                inlineData: {
                  mimeType: req.mimeType,
                  data: req.buffer.toString("base64"),
                },
              },
              { text: req.prompt },
            ],
          },
        ],
        config: {
          systemInstruction: req.systemInstruction,
          responseMimeType: "application/json",
          responseSchema: GEMINI_INVOICE_RESPONSE_SCHEMA,
          temperature: 0.1,
        },
      });

      return response.text ?? "";
    },
  };
}

export function stripJsonMarkdownFences(rawText: string): string {
  const trimmed = rawText.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenced?.[1] ? fenced[1].trim() : trimmed;
}

export function parseAndValidateAiInvoice(rawText: string): {
  success: true;
  data: AiExtractedInvoice;
  rawObject: Record<string, unknown>;
} | {
  success: false;
  errorSummary: string;
  rawObject: Record<string, unknown> | null;
} {
  const cleaned = stripJsonMarkdownFences(rawText);
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(cleaned);
  } catch (err) {
    return {
      success: false,
      errorSummary: `Invalid JSON: ${err instanceof Error ? err.message : "parse error"}`,
      rawObject: null,
    };
  }

  const rawObject =
    parsedJson !== null && typeof parsedJson === "object" && !Array.isArray(parsedJson)
      ? (parsedJson as Record<string, unknown>)
      : null;

  const zodResult = AiExtractedInvoiceSchema.safeParse(parsedJson);
  if (!zodResult.success) {
    const issues = zodResult.error.issues
      .map((i) => `${i.path.join(".") || "root"}: ${i.message}`)
      .join("; ");
    return {
      success: false,
      errorSummary: `Schema validation failed: ${issues}`,
      rawObject,
    };
  }

  return {
    success: true,
    data: zodResult.data,
    rawObject: rawObject ?? {},
  };
}

export interface ExtractInvoiceInput {
  buffer: Buffer;
  mimeType: SupportedMimeType;
  fileName: string;
  model?: string;
}

export interface ExtractInvoiceResult {
  extracted: AiExtractedInvoice;
  aiMeta: {
    model: string;
    confidenceScore: number;
    extractionWarnings: string[];
    retryCount: number;
    fallbackTriggered: boolean;
    rawResponse: Record<string, unknown> | null;
  };
}

function buildFallbackInvoice(
  model: string,
  errorSummary: string,
  rawResponse: Record<string, unknown> | null
): ExtractInvoiceResult {
  return {
    extracted: {
      vendorName: null,
      vendorGstin: null,
      invoiceNumber: null,
      invoiceDate: null,
      placeOfSupplyStateCode: null,
      taxableAmount: 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
      cess: 0,
      roundOff: 0,
      totalAmount: 0,
      gstRate: null,
      msmeUdyamNumber: null,
      msmeCategory: null,
      reverseChargeApplicable: null,
      confidenceScore: 0,
      extractionWarnings: [
        `Automatic extraction fallback triggered after retry: ${errorSummary}`,
      ],
      lineItems: [],
    },
    aiMeta: {
      model,
      confidenceScore: 0,
      extractionWarnings: [
        `Automatic extraction fallback triggered after retry: ${errorSummary}`,
      ],
      retryCount: 1,
      fallbackTriggered: true,
      rawResponse,
    },
  };
}

function formatErrorReason(err: unknown): string {
  return err instanceof Error ? err.message : "unknown AI error";
}

const FALLBACK_JSON_SCHEMA_HINT = `Return strictly a single JSON object matching these exact keys:
{
  "vendorName": string | null,
  "vendorGstin": string | null,
  "invoiceNumber": string | null,
  "invoiceDate": string | null,
  "placeOfSupplyStateCode": string | null,
  "taxableAmount": number,
  "cgst": number,
  "sgst": number,
  "igst": number,
  "cess": number,
  "roundOff": number,
  "totalAmount": number,
  "gstRate": number | null,
  "msmeUdyamNumber": string | null,
  "msmeCategory": "MICRO" | "SMALL" | "MEDIUM" | null,
  "reverseChargeApplicable": boolean | null,
  "confidenceScore": number,
  "extractionWarnings": string[],
  "lineItems": [{ "description": string, "hsnSac": string | null, "quantity": number | null, "taxableValue": number, "gstRate": number | null, "taxAmount": number | null }]
}`;

async function runWithSchemaRetry(params: {
  client: MultimodalGenerateClient;
  apiModel: string;
  modelLabel: string;
  input: ExtractInvoiceInput;
  initialPrompt: string;
}): Promise<
  | { ok: true; result: ExtractInvoiceResult }
  | { ok: false; errorSummary: string; rawObject: Record<string, unknown> | null }
> {
  const firstRaw = await params.client.generateJson({
    model: params.apiModel,
    systemInstruction: INDIAN_GST_SYSTEM_INSTRUCTION,
    prompt: params.initialPrompt,
    buffer: params.input.buffer,
    mimeType: params.input.mimeType,
  });

  const firstCheck = parseAndValidateAiInvoice(firstRaw);
  if (firstCheck.success) {
    return {
      ok: true,
      result: {
        extracted: firstCheck.data,
        aiMeta: {
          model: params.modelLabel,
          confidenceScore: firstCheck.data.confidenceScore,
          extractionWarnings: firstCheck.data.extractionWarnings,
          retryCount: 0,
          fallbackTriggered: false,
          rawResponse: firstCheck.rawObject,
        },
      },
    };
  }

  const retryPrompt = `${params.initialPrompt}

Your previous JSON response failed strict schema validation.
Validation error: ${firstCheck.errorSummary}
Previous output snippet: ${firstRaw.slice(0, 800)}
Re-examine the invoice "${params.input.fileName}" and return ONLY valid JSON conforming strictly to all numeric/non-negative/null rules.`;

  const secondRaw = await params.client.generateJson({
    model: params.apiModel,
    systemInstruction: INDIAN_GST_SYSTEM_INSTRUCTION,
    prompt: retryPrompt,
    buffer: params.input.buffer,
    mimeType: params.input.mimeType,
  });

  const secondCheck = parseAndValidateAiInvoice(secondRaw);
  if (secondCheck.success) {
    return {
      ok: true,
      result: {
        extracted: secondCheck.data,
        aiMeta: {
          model: params.modelLabel,
          confidenceScore: secondCheck.data.confidenceScore,
          extractionWarnings: secondCheck.data.extractionWarnings,
          retryCount: 1,
          fallbackTriggered: false,
          rawResponse: secondCheck.rawObject,
        },
      },
    };
  }

  return {
    ok: false,
    errorSummary: secondCheck.errorSummary,
    rawObject: secondCheck.rawObject,
  };
}

/**
 * Extracts structured Indian GST invoice fields with 4-tier resilience:
 * Tier 1: Gemini key pool + model waterfall
 * Tier 2: Groq Vision / digital PDF text fallback
 * Tier 3: OpenRouter Vision / PDF file fallback
 * Tier 4: Deterministic YELLOW manual-review safe fallback (never drops an uploaded bill)
 */
export async function extractInvoiceWithGemini(
  input: ExtractInvoiceInput,
  clientOverride?: MultimodalGenerateClient,
  options?: { fetchImpl?: typeof fetch }
): Promise<ExtractInvoiceResult> {
  const initialPrompt = `Extract all GST invoice details from file "${input.fileName}" as strict JSON.`;

  if (clientOverride) {
    const model = input.model ?? getEnv().GEMINI_MODEL ?? DEFAULT_GEMINI_MODEL;
    try {
      const attempt = await runWithSchemaRetry({
        client: clientOverride,
        apiModel: model,
        modelLabel: model,
        input,
        initialPrompt,
      });
      if (attempt.ok) return attempt.result;
      return buildFallbackInvoice(model, attempt.errorSummary, attempt.rawObject);
    } catch (err) {
      return buildFallbackInvoice(model, formatErrorReason(err), null);
    }
  }

  const env = getEnv();
  const failureNotes: string[] = [];

  // Tier 1: Google Gemini multi-key + model waterfall
  const geminiKeys = getGeminiApiKeyPool(env);
  const geminiModels = getGeminiModelChain(input.model, env);

  for (const modelName of geminiModels) {
    for (let idx = 0; idx < geminiKeys.length; idx += 1) {
      const apiKey = geminiKeys[idx]!;
      const client = createGoogleGenAiClient(apiKey);
      try {
        const attempt = await runWithSchemaRetry({
          client,
          apiModel: modelName,
          modelLabel: modelName,
          input,
          initialPrompt,
        });
        if (attempt.ok) return attempt.result;
        failureNotes.push(`gemini:${modelName}#${idx + 1}: ${attempt.errorSummary}`);
      } catch (err) {
        failureNotes.push(`gemini:${modelName}#${idx + 1}: ${formatErrorReason(err)}`);
      }
    }
  }

  const isRasterImage =
    input.mimeType === "image/jpeg" || input.mimeType === "image/png";
  const pdfText =
    input.mimeType === "application/pdf" ? extractPdfReadableText(input.buffer) : "";
  const canRunVisionOrDigitalPdf = isRasterImage || pdfText.length >= 25;

  const openAiLikeTextOrVisionProviders: Array<{
    enabled: boolean;
    labelPrefix: string;
    model: string;
    invoke: (req: MultimodalGenerateRequest) => Promise<string>;
  }> = [
    {
      enabled: Boolean(env.GROQ_API_KEY) && canRunVisionOrDigitalPdf,
      labelPrefix: "groq",
      model: isRasterImage ? env.GROQ_VISION_MODEL : env.GROQ_TEXT_MODEL,
      invoke: (req) =>
        callGroqJson({
          apiKey: env.GROQ_API_KEY!,
          model: req.model,
          systemInstruction: `${req.systemInstruction}\n\n${FALLBACK_JSON_SCHEMA_HINT}`,
          userPrompt: isRasterImage
            ? req.prompt
            : `${req.prompt}\n\nExtracted PDF text:\n"""\n${pdfText}\n"""`,
          image: isRasterImage
            ? {
                buffer: req.buffer,
                mimeType: req.mimeType as "image/jpeg" | "image/png",
              }
            : undefined,
          fetchImpl: options?.fetchImpl,
        }),
    },
    {
      enabled:
        Boolean(env.CLOUDFLARE_ACCOUNT_ID && env.CLOUDFLARE_API_TOKEN) &&
        canRunVisionOrDigitalPdf,
      labelPrefix: "cloudflare",
      model: isRasterImage ? env.CLOUDFLARE_VISION_MODEL : env.CLOUDFLARE_TEXT_MODEL,
      invoke: (req) =>
        callCloudflareAiJson({
          accountId: env.CLOUDFLARE_ACCOUNT_ID!,
          apiToken: env.CLOUDFLARE_API_TOKEN!,
          model: req.model,
          systemInstruction: `${req.systemInstruction}\n\n${FALLBACK_JSON_SCHEMA_HINT}`,
          userPrompt: isRasterImage
            ? req.prompt
            : `${req.prompt}\n\nExtracted PDF text:\n"""\n${pdfText}\n"""`,
          image: isRasterImage
            ? {
                buffer: req.buffer,
                mimeType: req.mimeType as "image/jpeg" | "image/png",
              }
            : undefined,
          fetchImpl: options?.fetchImpl,
        }),
    },
  ];

  // Tier 2 & 3: Groq & Cloudflare Workers AI (JPG/PNG multimodal vision OR digital PDF text)
  for (const provider of openAiLikeTextOrVisionProviders) {
    if (!provider.enabled) continue;
    try {
      const attempt = await runWithSchemaRetry({
        client: { generateJson: provider.invoke },
        apiModel: provider.model,
        modelLabel: `${provider.labelPrefix}:${provider.model}`,
        input,
        initialPrompt,
      });
      if (attempt.ok) return attempt.result;
      failureNotes.push(`${provider.labelPrefix}:${provider.model}: ${attempt.errorSummary}`);
    } catch (err) {
      failureNotes.push(`${provider.labelPrefix}:${provider.model}: ${formatErrorReason(err)}`);
    }
  }

  // Tier 4 (Optional): OpenRouter
  if (env.OPENROUTER_API_KEY) {
    const openRouterModel = env.OPENROUTER_MODEL;
    const openRouterClient: MultimodalGenerateClient = {
      generateJson: async (req) =>
        callOpenRouterJson({
          apiKey: env.OPENROUTER_API_KEY!,
          model: req.model,
          systemInstruction: `${req.systemInstruction}\n\n${FALLBACK_JSON_SCHEMA_HINT}`,
          userPrompt: req.prompt,
          appUrl: env.APP_URL,
          attachment: {
            buffer: req.buffer,
            mimeType: req.mimeType,
            fileName: input.fileName,
          },
          fetchImpl: options?.fetchImpl,
        }),
    };

    try {
      const attempt = await runWithSchemaRetry({
        client: openRouterClient,
        apiModel: openRouterModel,
        modelLabel: `openrouter:${openRouterModel}`,
        input,
        initialPrompt,
      });
      if (attempt.ok) return attempt.result;
      failureNotes.push(`openrouter:${openRouterModel}: ${attempt.errorSummary}`);
    } catch (err) {
      failureNotes.push(`openrouter:${openRouterModel}: ${formatErrorReason(err)}`);
    }
  }

  // Tier 4: Zero-Crash Safe YELLOW Fallback
  const summary =
    failureNotes.length > 0
      ? failureNotes.join(" | ").slice(0, 400)
      : "No AI provider key configured.";
  return buildFallbackInvoice("offline-manual-fallback", summary, null);
}
