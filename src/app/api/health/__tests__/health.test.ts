import { describe, expect, it } from "vitest";
import { GET } from "@/app/api/health/route";

describe("GET /api/health", () => {
  it("returns ok health payload with readiness flags", async () => {
    const response = await GET();
    expect(response.status).toBe(200);

    const json = await response.json();
    expect(json.status).toBe("ok");
    expect(json.service).toBe("ledgerguard");
    expect(typeof json.timestamp).toBe("string");
    expect(json.readiness).toHaveProperty("mongodbConfigured");
    expect(json.readiness).toHaveProperty("geminiConfigured");
  });
});
