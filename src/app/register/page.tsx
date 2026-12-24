import { RegisterFormClient } from "@/components/auth/RegisterFormClient";
import { getEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

export default function RegisterPage() {
  const env = getEnv();
  const googleOAuthConfigured = Boolean(
    env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
  );

  return <RegisterFormClient googleOAuthConfigured={googleOAuthConfigured} />;
}
