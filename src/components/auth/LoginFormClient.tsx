"use client";

import { CheckCircle2, Eye, EyeOff, Lock, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  formatGoogleOAuthError,
  GoogleSignInButton,
} from "@/components/auth/GoogleSignInButton";
import { ThemeToggle } from "@/components/ui/ThemeProvider";
import { DemoWorkspaceButton } from "@/components/website/DemoWorkspaceButton";

export function LoginFormClient({
  googleOAuthConfigured,
  initialOAuthError,
}: {
  googleOAuthConfigured: boolean;
  initialOAuthError: string | null;
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(
    formatGoogleOAuthError(initialOAuthError)
  );
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        setErrorMessage(payload?.error?.message ?? "Unable to sign in.");
        return;
      }

      router.push("/dashboard");
      router.refresh();
    } catch {
      setErrorMessage("Network error while signing in. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="grid min-h-screen bg-[#F7F8FC] text-slate-950 transition-colors dark:bg-[#060911] dark:text-slate-50 lg:grid-cols-12">
      {/* Left Brand Trust Panel */}
      <section className="relative hidden flex-col justify-between overflow-hidden bg-[#070B14] p-10 text-white lg:col-span-5 lg:flex">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-20 h-72 w-72 rounded-full bg-indigo-500/25 blur-3xl"
        />
        <Link href="/" className="relative flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-indigo-700 text-white shadow-md">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <span className="block text-sm font-semibold">LedgerGuard</span>
            <span className="block text-xs text-slate-400">GST &amp; Invoice Audit Copilot</span>
          </div>
        </Link>

        <div className="relative space-y-6">
          <h2 className="text-3xl font-bold leading-snug tracking-tight text-white [text-wrap:balance]">
            Zero-hallucination GST pre-audit for Indian accounting teams.
          </h2>
          <ul className="space-y-3.5 text-sm text-slate-300">
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
              <span>SHA-256 duplicate bill interception before calling Gemini AI</span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
              <span>Official Mod-36 GSTIN checksum, E-Invoice QR &amp; MSME 43B(h) checks</span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
              <span>Split-screen inspector with Smart Fix &amp; Tally Prime XML export</span>
            </li>
          </ul>
        </div>

        <p className="relative inline-flex items-center gap-1.5 text-xs text-slate-400">
          <Lock className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
          <span>HTTP-only encrypted session cookies &amp; OIDC PKCE Google Sign-In</span>
        </p>
      </section>

      {/* Right Auth Form */}
      <section className="lg-dot-grid relative flex items-center justify-center px-4 py-12 lg:col-span-7">
        <div className="absolute top-5 right-5">
          <ThemeToggle />
        </div>
        <div className="lg-card w-full max-w-md rounded-2xl p-8">
          <Link href="/" className="flex items-center gap-2.5 lg:hidden">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-indigo-600">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <span className="block text-sm font-semibold text-slate-950 dark:text-white">
                LedgerGuard
              </span>
              <span className="block text-xs text-slate-500 dark:text-slate-400">
                GST &amp; Invoice Audit Copilot
              </span>
            </div>
          </Link>

          <h1 className="mt-6 text-xl font-bold tracking-tight text-slate-950 lg:mt-0 dark:text-white">
            Sign in to your audit workspace
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Access vendor bill audits, GSTR-2B checks, and Tally-ready reports.
          </p>

          {errorMessage ? (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200"
            >
              {errorMessage}
            </div>
          ) : null}

          <div className="mt-6">
            <GoogleSignInButton
              label="Continue with Google"
              configured={googleOAuthConfigured}
            />
          </div>

          <div className="relative my-5 flex items-center justify-center">
            <div className="absolute inset-x-0 border-t border-slate-200 dark:border-white/10" />
            <span className="relative bg-white px-3 text-xs font-medium uppercase tracking-wider text-slate-400 dark:bg-[#0D1322]">
              or sign in with email
            </span>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400"
              >
                Work email
              </label>
              <input
                id="login-email"
                name="email"
                type="email"
                required
                autoComplete="email"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ca.sharma@firm.in"
                className="mt-1.5 block min-h-11 w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 py-2 text-sm text-slate-950 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white dark:border-white/10 dark:bg-white/[0.04] dark:text-white dark:focus:border-indigo-400 dark:focus:bg-[#0B101B]"
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400"
              >
                Password
              </label>
              <div className="relative mt-1.5">
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="block min-h-11 w-full rounded-xl border border-slate-300 bg-slate-50/70 py-2 pr-11 pl-3.5 text-sm text-slate-950 focus:border-indigo-500 focus:bg-white dark:border-white/10 dark:bg-white/[0.04] dark:text-white dark:focus:border-indigo-400 dark:focus:bg-[#0B101B]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-pressed={showPassword}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="lg-btn-primary mt-2 flex min-h-11 w-full items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-60"
            >
              {submitting ? "Signing in..." : "Sign in"}
            </button>
          </form>

          <div className="mt-5 flex flex-col gap-3 border-t border-slate-200/80 pt-5 dark:border-white/[0.08]">
            <DemoWorkspaceButton label="Launch 1-Click Demo CA Workspace" />
          </div>

          <p className="mt-6 text-center text-sm text-slate-600 dark:text-slate-400">
            New firm or business?{" "}
            <Link
              href="/register"
              className="font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
            >
              Create an account
            </Link>
          </p>
        </div>
      </section>
    </main>
  );
}
