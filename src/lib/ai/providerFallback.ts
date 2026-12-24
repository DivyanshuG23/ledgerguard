import { inflateSync } from "node:zlib";
import type { SupportedMimeType } from "@/lib/storage/storageProvider";

const DEFAULT_PROVIDER_TIMEOUT_MS = 28_000;

export class AiProviderError extends Error {
  readonly provider: string;
  readonly statusCode?: number;

  constructor(provider: string, message: string, statusCode?: number) {
    super(`[${provider}] ${message}`);
    this.name = "AiProviderError";
    this.provider = provider;
    this.statusCode = statusCode;
  }
}

/**
 * Extracts human-readable text strings from digital PDF streams (including FlateDecode streams)
 * so text-capable fallback providers (e.g. Groq) can still parse digital PDFs when Gemini is down.
 */
export function extractPdfReadableText(buffer: Buffer, maxChars = 12_000): string {
  const chunks: string[] = [];

  const collectLiteralParens = (source: string) => {
    const parenRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
    let match: RegExpExecArray | null;
    while ((match = parenRegex.exec(source)) !== null) {
      const cleaned = (match[1] ?? "")
        .replace(/\\([()\\])/g, "$1")
        .replace(/\s+/g, " ")
        .trim();
      if (cleaned.length >= 2 && /[A-Za-z0-9]/.test(cleaned)) {
        chunks.push(cleaned);
      }
    }
  };

  const rawLatin = buffer.toString("latin1");
  collectLiteralParens(rawLatin);

  // Attempt lightweight zlib decompression of FlateDecode object streams
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let streamMatch: RegExpExecArray | null;
  let streamCount = 0;
  while ((streamMatch = streamRegex.exec(rawLatin)) !== null && streamCount < 25) {
    streamCount += 1;
    const rawStreamBody = streamMatch[1];
    if (!rawStreamBody) continue;
    try {
      const inflated = inflateSync(Buffer.from(rawStreamBody, "latin1")).toString("utf8");
      collectLiteralParens(inflated);
    } catch {
      // Skip non-zlib / image binary streams safely
    }
  }

  const combined = chunks.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  if (combined.length <= maxChars) return combined;
  return combined.slice(0, maxChars);
}

interface OpenAiChatContentPartText {
  type: "text";
  text: string;
}

interface OpenAiChatContentPartImage {
  type: "image_url";
  image_url: { url: string };
}

interface OpenAiChatContentPartFile {
  type: "file";
  file: {
    filename: string;
    file_data: string;
  };
}

type OpenAiChatContentPart =
  | OpenAiChatContentPartText
  | OpenAiChatContentPartImage
  | OpenAiChatContentPartFile;

async function postOpenAiCompatibleJson(params: {
  providerName: string;
  endpointUrl: string;
  apiKey: string;
  model: string;
  systemInstruction: string;
  userContent: string | OpenAiChatContentPart[];
  temperature?: number;
  extraHeaders?: Record<string, string>;
  useJsonResponseFormat?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<string> {
  const fetchFn = params.fetchImpl ?? fetch;

  const body: Record<string, unknown> = {
    model: params.model,
    temperature: params.temperature ?? 0.1,
    messages: [
      { role: "system", content: params.systemInstruction },
      { role: "user", content: params.userContent },
    ],
  };

  if (params.useJsonResponseFormat !== false) {
    body.response_format = { type: "json_object" };
  }

  let response: Response;
  try {
    response = await fetchFn(params.endpointUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${params.apiKey}`,
        ...(params.extraHeaders ?? {}),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(DEFAULT_PROVIDER_TIMEOUT_MS),
    });
  } catch (err) {
    throw new AiProviderError(
      params.providerName,
      `Network/timeout failure: ${err instanceof Error ? err.message : "unknown"}`
    );
  }

  const rawBodyText = await response.text().catch(() => "");
  if (!response.ok) {
    throw new AiProviderError(
      params.providerName,
      `HTTP ${response.status}: ${rawBodyText.slice(0, 260) || response.statusText}`,
      response.status
    );
  }

  let parsed: {
    choices?: Array<{ message?: { content?: string | null } }>;
    error?: { message?: string };
  };
  try {
    parsed = JSON.parse(rawBodyText) as typeof parsed;
  } catch {
    throw new AiProviderError(params.providerName, "Invalid JSON envelope returned by provider.");
  }

  if (parsed.error?.message) {
    throw new AiProviderError(params.providerName, parsed.error.message);
  }

  const content = parsed.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new AiProviderError(params.providerName, "Provider returned empty completion content.");
  }

  return content;
}

export async function callGroqJson(params: {
  apiKey: string;
  model: string;
  systemInstruction: string;
  userPrompt: string;
  temperature?: number;
  image?: { buffer: Buffer; mimeType: "image/jpeg" | "image/png" };
  fetchImpl?: typeof fetch;
}): Promise<string> {
  const userContent: string | OpenAiChatContentPart[] = params.image
    ? [
        {
          type: "image_url",
          image_url: {
            url: `data:${params.image.mimeType};base64,${params.image.buffer.toString("base64")}`,
          },
        },
        { type: "text", text: params.userPrompt },
      ]
    : params.userPrompt;

  return postOpenAiCompatibleJson({
    providerName: "groq",
    endpointUrl: "https://api.groq.com/openai/v1/chat/completions",
    apiKey: params.apiKey,
    model: params.model,
    systemInstruction: params.systemInstruction,
    userContent,
    temperature: params.temperature,
    useJsonResponseFormat: true,
    fetchImpl: params.fetchImpl,
  });
}

export async function callCloudflareAiJson(params: {
  accountId: string;
  apiToken: string;
  model: string;
  systemInstruction: string;
  userPrompt: string;
  temperature?: number;
  image?: { buffer: Buffer; mimeType: "image/jpeg" | "image/png" };
  fetchImpl?: typeof fetch;
}): Promise<string> {
  const userContent: string | OpenAiChatContentPart[] = params.image
    ? [
        {
          type: "image_url",
          image_url: {
            url: `data:${params.image.mimeType};base64,${params.image.buffer.toString("base64")}`,
          },
        },
        { type: "text", text: params.userPrompt },
      ]
    : params.userPrompt;

  return postOpenAiCompatibleJson({
    providerName: "cloudflare",
    endpointUrl: `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
      params.accountId
    )}/ai/v1/chat/completions`,
    apiKey: params.apiToken,
    model: params.model,
    systemInstruction: params.systemInstruction,
    userContent,
    temperature: params.temperature,
    useJsonResponseFormat: false,
    fetchImpl: params.fetchImpl,
  });
}

export async function callOpenRouterJson(params: {
  apiKey: string;
  model: string;
  systemInstruction: string;
  userPrompt: string;
  temperature?: number;
  appUrl?: string;
  attachment?: { buffer: Buffer; mimeType: SupportedMimeType; fileName: string };
  fetchImpl?: typeof fetch;
}): Promise<string> {
  let userContent: string | OpenAiChatContentPart[] = params.userPrompt;

  if (params.attachment) {
    const dataUri = `data:${params.attachment.mimeType};base64,${params.attachment.buffer.toString(
      "base64"
    )}`;
    if (params.attachment.mimeType === "application/pdf") {
      userContent = [
        {
          type: "file",
          file: {
            filename: params.attachment.fileName,
            file_data: dataUri,
          },
        },
        { type: "text", text: params.userPrompt },
      ];
    } else {
      userContent = [
        {
          type: "image_url",
          image_url: { url: dataUri },
        },
        { type: "text", text: params.userPrompt },
      ];
    }
  }

  return postOpenAiCompatibleJson({
    providerName: "openrouter",
    endpointUrl: "https://openrouter.ai/api/v1/chat/completions",
    apiKey: params.apiKey,
    model: params.model,
    systemInstruction: params.systemInstruction,
    userContent,
    temperature: params.temperature,
    extraHeaders: {
      "HTTP-Referer": params.appUrl ?? "http://localhost:3000",
      "X-Title": "LedgerGuard GST Audit Copilot",
    },
    useJsonResponseFormat: false,
    fetchImpl: params.fetchImpl,
  });
}
