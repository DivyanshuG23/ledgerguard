import { z } from "zod";

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  MONGODB_URI: z.string().trim().optional(),
  GEMINI_API_KEY: z.string().trim().optional(),
  GEMINI_API_KEYS: z.string().trim().optional(),
  GEMINI_MODEL: z.string().trim().min(1).default("gemini-3.5-flash-lite"),
  GEMINI_FALLBACK_MODELS: z
    .string()
    .trim()
    .default("gemini-2.5-flash-lite,gemini-2.5-flash"),
  GROQ_API_KEY: z.string().trim().optional(),
  GROQ_VISION_MODEL: z
    .string()
    .trim()
    .min(1)
    .default("meta-llama/llama-4-scout-17b-16e-instruct"),
  GROQ_TEXT_MODEL: z.string().trim().min(1).default("llama-3.3-70b-versatile"),
  CLOUDFLARE_ACCOUNT_ID: z.string().trim().optional(),
  CLOUDFLARE_API_TOKEN: z.string().trim().optional(),
  CLOUDFLARE_VISION_MODEL: z
    .string()
    .trim()
    .min(1)
    .default("@cf/meta/llama-3.2-11b-vision-instruct"),
  CLOUDFLARE_TEXT_MODEL: z
    .string()
    .trim()
    .min(1)
    .default("@cf/meta/llama-3.3-70b-instruct-fp8-fast"),
  OPENROUTER_API_KEY: z.string().trim().optional(),
  OPENROUTER_MODEL: z.string().trim().min(1).default("google/gemma-3-27b-it:free"),
  JWT_SECRET: z.string().trim().optional(),
  GOOGLE_CLIENT_ID: z.string().trim().optional(),
  GOOGLE_CLIENT_SECRET: z.string().trim().optional(),
  STORAGE_LOCAL_DIR: z.string().trim().min(1).default("./storage/uploads"),
  STORAGE_MODE: z.enum(["auto", "local", "gridfs"]).default("auto"),
  NIC_EINVOICE_PUBLIC_KEY: z.string().trim().optional(),
  APP_URL: z.string().trim().url().default("http://localhost:3000"),
});

export type AppEnv = z.infer<typeof EnvSchema>;

/**
 * Parses and validates an environment variable record using Zod.
 * Exported as a pure function for deterministic unit testing.
 */
export function parseEnv(raw: Record<string, string | undefined>): AppEnv {
  const normalized: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(raw)) {
    normalized[key] = value === "" ? undefined : value;
  }

  const parsed = EnvSchema.safeParse(normalized);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${issues}`);
  }

  return parsed.data;
}

export function getEnv(): AppEnv {
  return parseEnv(process.env);
}

export function getGeminiApiKeyPool(env: AppEnv = getEnv()): string[] {
  const seen = new Set<string>();
  const keys: string[] = [];
  const rawList = [
    env.GEMINI_API_KEY ?? "",
    ...(env.GEMINI_API_KEYS ? env.GEMINI_API_KEYS.split(",") : []),
  ];
  for (const raw of rawList) {
    const cleaned = raw.trim();
    if (cleaned && !seen.has(cleaned)) {
      seen.add(cleaned);
      keys.push(cleaned);
    }
  }
  return keys;
}

export function getGeminiModelChain(
  primaryOverride?: string,
  env: AppEnv = getEnv()
): string[] {
  const seen = new Set<string>();
  const models: string[] = [];
  const rawList = [
    primaryOverride ?? env.GEMINI_MODEL,
    ...env.GEMINI_FALLBACK_MODELS.split(","),
  ];
  for (const raw of rawList) {
    const cleaned = raw.trim();
    if (cleaned && !seen.has(cleaned)) {
      seen.add(cleaned);
      models.push(cleaned);
    }
  }
  return models;
}

export function getEnvReadiness(env: AppEnv = getEnv()) {
  const geminiKeys = getGeminiApiKeyPool(env);
  return {
    nodeEnv: env.NODE_ENV,
    mongodbConfigured: Boolean(env.MONGODB_URI),
    geminiConfigured: geminiKeys.length > 0,
    geminiKeysCount: geminiKeys.length,
    groqConfigured: Boolean(env.GROQ_API_KEY),
    cloudflareConfigured: Boolean(env.CLOUDFLARE_ACCOUNT_ID && env.CLOUDFLARE_API_TOKEN),
    openrouterConfigured: Boolean(env.OPENROUTER_API_KEY),
    jwtConfigured: Boolean(env.JWT_SECRET && env.JWT_SECRET.length >= 32),
    eInvoicePublicKeyConfigured: Boolean(env.NIC_EINVOICE_PUBLIC_KEY),
    googleOAuthConfigured: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    storageMode: env.STORAGE_MODE,
    storageDir: env.STORAGE_LOCAL_DIR,
  };
}

export function requireEnvVar(
  key: "MONGODB_URI" | "GEMINI_API_KEY" | "JWT_SECRET",
  env: AppEnv = getEnv()
): string {
  const value = env[key];
  if (!value) {
    throw new Error(
      `Missing required environment variable ${key}. Configure it in .env.local before invoking this feature.`
    );
  }
  if (key === "JWT_SECRET" && value.length < 32) {
    throw new Error("JWT_SECRET must be at least 32 characters long.");
  }
  return value;
}
