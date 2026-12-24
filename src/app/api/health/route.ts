import { apiOk } from "@/lib/api/errors";
import { getEnvReadiness } from "@/lib/env";

export async function GET() {
  const readiness = getEnvReadiness();

  return apiOk({
    status: "ok",
    service: "ledgerguard",
    timestamp: new Date().toISOString(),
    runtime: {
      nodeVersion: process.version,
    },
    readiness,
  });
}
