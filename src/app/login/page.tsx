import { LoginFormClient } from "@/components/auth/LoginFormClient";
import { getEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  const env = getEnv();
  const googleOAuthConfigured = Boolean(
    env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
  );

  return (
    <LoginFormClient
      googleOAuthConfigured={googleOAuthConfigured}
      initialOAuthError={params.error ?? null}
    />
  );
}
