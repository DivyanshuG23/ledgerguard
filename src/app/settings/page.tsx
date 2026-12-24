import { AppShell } from "@/components/layout/AppShell";
import { SettingsClient } from "@/components/settings/SettingsClient";
import { getEnv, getEnvReadiness } from "@/lib/env";
import { getAuthenticatedAppUser } from "@/lib/serverUser";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await getAuthenticatedAppUser();
  const env = getEnv();
  const readiness = getEnvReadiness(env);

  return (
    <AppShell user={user}>
      <SettingsClient
        user={user}
        readiness={{
          nodeEnv: readiness.nodeEnv,
          mongodbConfigured: readiness.mongodbConfigured,
          geminiConfigured: readiness.geminiConfigured,
          geminiKeysCount: readiness.geminiKeysCount,
          groqConfigured: readiness.groqConfigured,
          cloudflareConfigured: readiness.cloudflareConfigured,
          googleOAuthConfigured: readiness.googleOAuthConfigured,
          eInvoicePublicKeyConfigured: readiness.eInvoicePublicKeyConfigured,
          storageMode: readiness.storageMode,
          jwtConfigured: readiness.jwtConfigured,
          geminiModel: env.GEMINI_MODEL,
        }}
      />
    </AppShell>
  );
}
