"use client";

export function formatGoogleOAuthError(code: string | null | undefined): string | null {
  if (!code) return null;
  switch (code) {
    case "google_not_configured":
      return "Google Sign-In is not configured yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env.local (with Authorized Redirect URI /api/auth/google/callback).";
    case "google_cancelled":
      return "Google Sign-In was cancelled. You can try again or sign in with email.";
    case "google_state_mismatch":
      return "Security session expired during Google Sign-In. Please click Continue with Google again.";
    case "google_email_unverified":
      return "Your Google account email must be verified by Google before accessing a workspace.";
    case "google_id_token_invalid":
    case "google_token_exchange":
    case "google_token_network":
    case "google_invalid_callback":
    case "google_oauth_failed":
      return "Unable to complete Google Sign-In right now. Please try again.";
    default:
      return "Authentication failed. Please try again.";
  }
}

export function GoogleSignInButton({
  label = "Continue with Google",
  nextPath = "/dashboard",
  configured = true,
}: {
  label?: string;
  nextPath?: string;
  configured?: boolean;
}) {
  const href = `/api/auth/google?next=${encodeURIComponent(nextPath)}`;

  return (
    <div className="space-y-2">
      <a
        href={href}
        className="flex min-h-11 w-full items-center justify-center gap-3 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 shadow-2xs transition hover:border-slate-400 hover:bg-slate-50 dark:border-white/15 dark:bg-white/[0.06] dark:text-white dark:hover:border-white/25 dark:hover:bg-white/[0.1]"
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 48 48"
          aria-hidden="true"
          className="shrink-0"
        >
          <path
            fill="#EA4335"
            d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
          />
          <path
            fill="#4285F4"
            d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
          />
          <path
            fill="#FBBC05"
            d="M10.53 28.59a14.5 14.5 0 0 1 0-9.18l-7.98-6.19a24.0 24.0 0 0 0 0 21.56l7.98-6.19z"
          />
          <path
            fill="#34A853"
            d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
          />
        </svg>
        <span>{label}</span>
      </a>
      {!configured ? (
        <p className="text-center text-[11px] text-amber-700 dark:text-amber-300">
          OAuth setup pending: add <code className="font-mono">GOOGLE_CLIENT_ID</code> &amp;{" "}
          <code className="font-mono">GOOGLE_CLIENT_SECRET</code> in{" "}
          <code className="font-mono">.env.local</code>
        </p>
      ) : null}
    </div>
  );
}
