"use client";

import { CheckCircle2, Eye, EyeOff, OctagonAlert, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import { ThemeToggle } from "@/components/ui/ThemeProvider";
import { validateGstin } from "@/lib/audit/gstin";

export function RegisterFormClient({
  googleOAuthConfigured,
}: {
  googleOAuthConfigured: boolean;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [businessGstin, setBusinessGstin] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const gstinCheck = useMemo(() => {
    const trimmed = businessGstin.trim();
    if (!trimmed) return null;
    return validateGstin(trimmed);
  }, [businessGstin]);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);

    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          password,
          businessName,
          businessGstin: businessGstin.trim() ? businessGstin.trim().toUpperCase() : null,
        }),
      });

      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        setErrorMessage(payload?.error?.message ?? "Unable to create account.");
        return;
      }

      router.push("/dashboard");
      router.refresh();
    } catch {
      setErrorMessage("Network error while creating account. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="grid min-h-screen bg-[#F7F8FC] text-slate-950 transition-colors dark:bg-[#060911] dark:text-slate-50 lg:grid-cols-12">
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
            <span className="block text-xs text-slate-400">CA &amp; Business Compliance Suite</span>
          </div>
        </Link>

        <div className="relative space-y-5">
          <h2 className="text-3xl font-bold leading-snug tracking-tight text-white [text-wrap:balance]">
            Launch your deterministic GST audit workspace in 30 seconds.
          </h2>
          <p className="text-sm leading-6 text-slate-300">
            Upload messy PDFs or WhatsApp receipt photos, verify math and GSTINs offline in pure
            TypeScript, reconcile GSTR-2B, and download Tally Prime XML reports.
          </p>
        </div>

        <p className="relative text-xs text-slate-400">
          Assistive pre-audit copilot — built for CA offices &amp; Indian MSMEs.
        </p>
      </section>

      <section className="lg-dot-grid relative flex items-center justify-center px-4 py-10 lg:col-span-7">
        <div className="absolute top-5 right-5">
          <ThemeToggle />
        </div>
        <div className="lg-card w-full max-w-lg rounded-2xl p-8">
          <Link href="/" className="flex items-center gap-2.5 lg:hidden">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-indigo-600">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <span className="block text-sm font-semibold text-slate-950 dark:text-white">
                LedgerGuard
              </span>
              <span className="block text-xs text-slate-500 dark:text-slate-400">
                Create CA / Business Workspace
              </span>
            </div>
          </Link>

          <h1 className="mt-6 text-xl font-bold tracking-tight text-slate-950 lg:mt-0 dark:text-white">
            Set up your audit workspace
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Sign up instantaneously with Google or enter your firm details below.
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
              or register with email
            </span>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="reg-name"
                  className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400"
                >
                  Full name
                </label>
                <input
                  id="reg-name"
                  name="name"
                  type="text"
                  required
                  minLength={2}
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Divya Sharma"
                  className="mt-1.5 block min-h-11 w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 py-2 text-sm text-slate-950 focus:border-indigo-500 focus:bg-white dark:border-white/10 dark:bg-white/[0.04] dark:text-white dark:focus:border-indigo-400 dark:focus:bg-[#0B101B]"
                />
              </div>

              <div>
                <label
                  htmlFor="reg-business"
                  className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400"
                >
                  Business / Firm name
                </label>
                <input
                  id="reg-business"
                  name="businessName"
                  type="text"
                  required
                  minLength={2}
                  autoComplete="organization"
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="Sharma & Associates"
                  className="mt-1.5 block min-h-11 w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 py-2 text-sm text-slate-950 focus:border-indigo-500 focus:bg-white dark:border-white/10 dark:bg-white/[0.04] dark:text-white dark:focus:border-indigo-400 dark:focus:bg-[#0B101B]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="reg-email"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400"
              >
                Work email
              </label>
              <input
                id="reg-email"
                name="email"
                type="email"
                required
                autoComplete="email"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="accounts@company.in"
                className="mt-1.5 block min-h-11 w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 py-2 text-sm text-slate-950 focus:border-indigo-500 focus:bg-white dark:border-white/10 dark:bg-white/[0.04] dark:text-white dark:focus:border-indigo-400 dark:focus:bg-[#0B101B]"
              />
            </div>

            <div>
              <label
                htmlFor="reg-gstin"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400"
              >
                Business GSTIN <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <span id="reg-gstin-hint" className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
                Leave blank if testing, or enter a 15-character GSTIN for state-code checks.
              </span>
              <input
                id="reg-gstin"
                name="businessGstin"
                type="text"
                maxLength={15}
                autoCorrect="off"
                autoCapitalize="characters"
                spellCheck={false}
                aria-describedby="reg-gstin-hint"
                value={businessGstin}
                onChange={(e) => setBusinessGstin(e.target.value.toUpperCase())}
                placeholder="27AABCU9603R1Z5"
                className="mt-1.5 block min-h-11 w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 py-2 font-mono text-sm text-slate-950 uppercase focus:border-indigo-500 focus:bg-white dark:border-white/10 dark:bg-white/[0.04] dark:text-white dark:focus:border-indigo-400 dark:focus:bg-[#0B101B]"
              />
              {gstinCheck ? (
                <p
                  className={`mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium ${
                    gstinCheck.isValid
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-rose-700 dark:text-rose-400"
                  }`}
                >
                  {gstinCheck.isValid ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        Valid GSTIN ({gstinCheck.stateName} • {gstinCheck.stateCode})
                      </span>
                    </>
                  ) : (
                    <>
                      <OctagonAlert className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {gstinCheck.reason === "INVALID_CHECKSUM"
                          ? `Checksum mismatch (expected '${gstinCheck.expectedCheckDigit}')`
                          : "Enter a valid 15-character GSTIN or leave blank"}
                      </span>
                    </>
                  )}
                </p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="reg-password"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400"
              >
                Password
              </label>
              <span id="reg-password-hint" className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
                Minimum 8 characters.
              </span>
              <div className="relative mt-1.5">
                <input
                  id="reg-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  aria-describedby="reg-password-hint"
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
              {submitting ? "Creating workspace..." : "Create workspace"}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-slate-600 dark:text-slate-400">
            Already registered?{" "}
            <Link
              href="/login"
              className="font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
            >
              Sign in
            </Link>
          </p>
        </div>
      </section>
    </main>
  );
}
