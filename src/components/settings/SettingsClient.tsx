"use client";

import { CheckCircle2, OctagonAlert, Save, ShieldCheck, Sliders } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import type { AppShellUser } from "@/components/layout/AppShell";
import { validateGstin } from "@/lib/audit/gstin";

interface SettingsClientProps {
  user: AppShellUser;
  readiness: {
    nodeEnv: string;
    mongodbConfigured: boolean;
    geminiConfigured: boolean;
    geminiKeysCount: number;
    groqConfigured: boolean;
    cloudflareConfigured: boolean;
    googleOAuthConfigured: boolean;
    eInvoicePublicKeyConfigured: boolean;
    storageMode: string;
    jwtConfigured: boolean;
    geminiModel: string;
  };
}

const RULE_THRESHOLDS = [
  { rule: "Tax Math Rounding Tolerance", value: "±₹1.00" },
  { rule: "CGST = SGST Parity Tolerance", value: "±₹0.50" },
  { rule: "Single-Rate GST Deviation", value: "±₹2.00" },
  { rule: "Minimum AI Confidence", value: "75 / 100" },
  { rule: "MSME Sec 43B(h) Max Limit", value: "45 days (10d warn)" },
  { rule: "ITC Sec 16(4) Age Limit", value: "548 days (~18 months)" },
  { rule: "Max Upload Size per Invoice", value: "10 MB (PDF/JPG/PNG)" },
];

export function SettingsClient({ user, readiness }: SettingsClientProps) {
  const router = useRouter();
  const [name, setName] = useState(user.name);
  const [businessName, setBusinessName] = useState(user.businessName);
  const [businessGstin, setBusinessGstin] = useState(user.businessGstin ?? "");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const gstinCheck = useMemo(() => {
    const trimmed = businessGstin.trim();
    if (!trimmed) return null;
    return validateGstin(trimmed);
  }, [businessGstin]);

  async function handleSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setNotice(null);

    try {
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          businessName: businessName.trim(),
          businessGstin: businessGstin.trim() ? businessGstin.trim().toUpperCase() : null,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setNotice({ type: "err", text: json?.error?.message ?? "Failed to update settings." });
        return;
      }

      setNotice({ type: "ok", text: "Workspace settings updated." });
      router.refresh();
    } catch {
      setNotice({ type: "err", text: "Network error while saving workspace settings." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Workspace &amp; Compliance Settings
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Manage your CA firm profile, active Business GSTIN, deterministic audit tolerances,
          and runtime readiness.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Profile & GSTIN Form */}
        <section
          aria-labelledby="profile-settings-heading"
          className="lg-card rounded-2xl p-6 lg:col-span-7"
        >
          <h2
            id="profile-settings-heading"
            className="text-base font-semibold text-slate-900 dark:text-slate-100"
          >
            Firm Profile &amp; Active GSTIN
          </h2>

          {notice ? (
            <div
              role={notice.type === "err" ? "alert" : "status"}
              className={`mt-4 rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
                notice.type === "err"
                  ? "border-rose-200 bg-rose-50 text-rose-800"
                  : "border-emerald-200 bg-emerald-50 text-emerald-800"
              }`}
            >
              {notice.text}
            </div>
          ) : null}

          <form onSubmit={handleSave} className="mt-5 space-y-4">
            <div>
              <label htmlFor="set-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Accountant / User Name
              </label>
              <input
                id="set-name"
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1.5 block min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div>
              <label htmlFor="set-business" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Business / CA Firm Name
              </label>
              <input
                id="set-business"
                type="text"
                required
                minLength={2}
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                className="mt-1.5 block min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div>
              <label htmlFor="set-gstin" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Default Buyer / Client GSTIN
              </label>
              <span id="set-gstin-help" className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
                Snapshotted onto new Audit Runs to verify CGST+SGST vs IGST state rules.
              </span>
              <input
                id="set-gstin"
                type="text"
                maxLength={15}
                autoCorrect="off"
                autoCapitalize="characters"
                spellCheck={false}
                aria-describedby="set-gstin-help"
                value={businessGstin}
                onChange={(e) => setBusinessGstin(e.target.value.toUpperCase())}
                placeholder="27AABCU9603R1Z5"
                className="mt-1.5 block min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm uppercase text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />

              {gstinCheck ? (
                <p
                  className={`mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium ${
                    gstinCheck.isValid ? "text-emerald-700" : "text-rose-700"
                  }`}
                >
                  {gstinCheck.isValid ? (
                    <>
                      <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        Valid Mod-36 GSTIN • {gstinCheck.stateName} ({gstinCheck.stateCode})
                      </span>
                    </>
                  ) : (
                    <>
                      <OctagonAlert className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {gstinCheck.reason === "INVALID_CHECKSUM"
                          ? `Checksum mismatch (expected '${gstinCheck.expectedCheckDigit}')`
                          : "Invalid 15-character GSTIN format"}
                      </span>
                    </>
                  )}
                </p>
              ) : null}
            </div>

            <button
              type="submit"
              disabled={saving || Boolean(gstinCheck && !gstinCheck.isValid)}
              className="lg-btn-primary inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-5 py-2 text-sm font-semibold disabled:opacity-50"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              <span>{saving ? "Saving..." : "Save Workspace Settings"}</span>
            </button>
          </form>
        </section>

        {/* Engine Tolerances & System Health */}
        <div className="space-y-6 lg:col-span-5">
          <section
            aria-labelledby="thresholds-heading"
            className="lg-card rounded-2xl p-5"
          >
            <div className="flex items-center gap-2">
              <Sliders className="h-4 w-4 text-slate-500 dark:text-slate-400" aria-hidden="true" />
              <h2
                id="thresholds-heading"
                className="text-sm font-semibold text-slate-900 dark:text-slate-100"
              >
                Active Deterministic Rule Thresholds
              </h2>
            </div>
            <dl className="mt-4 divide-y divide-slate-100 text-xs dark:divide-slate-800">
              {RULE_THRESHOLDS.map((item) => (
                <div key={item.rule} className="flex items-center justify-between py-2.5">
                  <dt className="text-slate-600 dark:text-slate-400">{item.rule}</dt>
                  <dd className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {item.value}
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          <section
            aria-labelledby="runtime-heading"
            className="lg-card rounded-2xl p-5"
          >
            <h2
              id="runtime-heading"
              className="text-sm font-semibold text-slate-900 dark:text-slate-100"
            >
              Runtime &amp; AI Readiness
            </h2>
            <dl className="mt-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <dt className="text-slate-600 dark:text-slate-400">MongoDB Connection</dt>
                <dd className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {readiness.mongodbConfigured ? "Configured" : "Missing"}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-600 dark:text-slate-400">Tier 1 — Gemini Keys</dt>
                <dd
                  className={`inline-flex items-center gap-1 font-medium ${
                    readiness.geminiConfigured
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-amber-700 dark:text-amber-400"
                  }`}
                >
                  {readiness.geminiConfigured
                    ? `Configured (${readiness.geminiKeysCount})`
                    : "Missing"}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-600 dark:text-slate-400">Tier 2 — Groq Fallback</dt>
                <dd
                  className={`font-medium ${
                    readiness.groqConfigured
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-slate-500 dark:text-slate-400"
                  }`}
                >
                  {readiness.groqConfigured ? "Active" : "Optional"}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-600 dark:text-slate-400">Tier 3 — Cloudflare AI</dt>
                <dd
                  className={`font-medium ${
                    readiness.cloudflareConfigured
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-slate-500 dark:text-slate-400"
                  }`}
                >
                  {readiness.cloudflareConfigured ? "Active" : "Optional"}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-600 dark:text-slate-400">Google Sign-In (OIDC)</dt>
                <dd
                  className={`font-medium ${
                    readiness.googleOAuthConfigured
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-amber-700 dark:text-amber-400"
                  }`}
                >
                  {readiness.googleOAuthConfigured ? "Configured" : "Not configured"}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-600 dark:text-slate-400">Active Gemini Model</dt>
                <dd className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                  {readiness.geminiModel}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-600 dark:text-slate-400">Storage Mode</dt>
                <dd className="font-mono font-semibold uppercase text-slate-900 dark:text-slate-100">
                  {readiness.storageMode}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-600 dark:text-slate-400">JWT Cookie Security</dt>
                <dd className="font-medium text-emerald-700 dark:text-emerald-400">
                  {readiness.jwtConfigured ? "32+ char HS256" : "Weak secret"}
                </dd>
              </div>
            </dl>
          </section>
        </div>
      </div>
    </div>
  );
}
