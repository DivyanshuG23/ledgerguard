import { describe, expect, it } from "vitest";
import {
  getEnvReadiness,
  getGeminiApiKeyPool,
  getGeminiModelChain,
  parseEnv,
  requireEnvVar,
} from "@/lib/env";

describe("env parser", () => {
  it("applies safe defaults when optional keys are omitted or empty", () => {
    const parsed = parseEnv({
      NODE_ENV: "test",
      MONGODB_URI: "",
      GEMINI_API_KEY: "",
      JWT_SECRET: "",
    });

    expect(parsed.NODE_ENV).toBe("test");
    expect(parsed.MONGODB_URI).toBeUndefined();
    expect(parsed.GEMINI_API_KEY).toBeUndefined();
    expect(parsed.STORAGE_LOCAL_DIR).toBe("./storage/uploads");
    expect(parsed.APP_URL).toBe("http://localhost:3000");
  });

  it("rejects invalid APP_URL", () => {
    expect(() =>
      parseEnv({
        APP_URL: "not-a-valid-url",
      })
    ).toThrow(/Invalid environment configuration/);
  });

  it("reports readiness flags accurately", () => {
    const env = parseEnv({
      MONGODB_URI: "mongodb://127.0.0.1:27017/ledgerguard",
      JWT_SECRET: "a-very-secure-secret-with-at-least-32-chars",
    });

    const readiness = getEnvReadiness(env);
    expect(readiness.mongodbConfigured).toBe(true);
    expect(readiness.geminiConfigured).toBe(false);
    expect(readiness.jwtConfigured).toBe(true);
  });

  it("enforces required secrets when explicitly requested", () => {
    const env = parseEnv({ JWT_SECRET: "too-short" });
    expect(() => requireEnvVar("MONGODB_URI", env)).toThrow(/Missing required/);
    expect(() => requireEnvVar("JWT_SECRET", env)).toThrow(/at least 32 characters/);
  });

  it("deduplicates multi-key Gemini pools, fallback models, and secondary provider flags", () => {
    const env = parseEnv({
      GEMINI_API_KEY: "key-1",
      GEMINI_API_KEYS: "key-2, key-1, key-3 ",
      GEMINI_MODEL: "gemini-3.5-flash-lite",
      GEMINI_FALLBACK_MODELS: "gemini-2.5-flash-lite, gemini-3.5-flash-lite, gemini-2.5-flash",
      GROQ_API_KEY: "gsk_test_123",
      CLOUDFLARE_ACCOUNT_ID: "cf_acc_123",
      CLOUDFLARE_API_TOKEN: "cfut_token_123",
      OPENROUTER_API_KEY: "sk-or-test_456",
    });

    expect(getGeminiApiKeyPool(env)).toEqual(["key-1", "key-2", "key-3"]);
    expect(getGeminiModelChain(undefined, env)).toEqual([
      "gemini-3.5-flash-lite",
      "gemini-2.5-flash-lite",
      "gemini-2.5-flash",
    ]);

    const readiness = getEnvReadiness(env);
    expect(readiness.geminiKeysCount).toBe(3);
    expect(readiness.groqConfigured).toBe(true);
    expect(readiness.cloudflareConfigured).toBe(true);
    expect(readiness.openrouterConfigured).toBe(true);
  });
});
