import {
  ArrowRight,
  CheckCircle2,
  Cpu,
  FileCheck2,
  FileSpreadsheet,
  Fingerprint,
  Lock,
  RotateCw,
  Scale,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { LiveAuditSandbox } from "@/components/landing/LiveAuditSandbox";
import type { AppShellUser } from "@/components/layout/AppShell";
import { SpotlightCard } from "@/components/ui/SpotlightCard";
import { DemoWorkspaceButton } from "@/components/website/DemoWorkspaceButton";
import { SiteFooter } from "@/components/website/SiteFooter";
import { SiteHeader } from "@/components/website/SiteHeader";

const SECURITY_GUARDS = [
  {
    title: "Magic-Byte Binary Verification",
    tag: "UPLOAD GUARD",
    detail:
      "Every upload is inspected at the byte level (PDF, JPEG, PNG) — disguised executables are rejected before storage write.",
  },
  {
    title: "Cross-User 403 Tenant Isolation",
    tag: "RBAC ISOLATION",
    detail:
      "Client entities, invoices, GridFS streams, and exports enforce strict userId ownership checks on every Route Handler.",
  },
  {
    title: "Spreadsheet Formula Neutralization",
    tag: "CSV / XLSX SAFE",
    detail:
      "Untrusted vendor strings or remarks starting with =, +, -, or @ are sanitized automatically before Excel/CSV download.",
  },
  {
    title: "HTTP-Only Signed JWT Sessions",
    tag: "HS256 + BCRYPT",
    detail:
      "Credentials use salted bcrypt hashes, HS256 HTTP-only cookies, and immutable audit trail logging.",
  },
];

export function LandingPage({ user = null }: { user?: AppShellUser | null }) {
  return (
    <div className="min-h-screen bg-[#F7F8FC] text-slate-950 transition-colors dark:bg-[#060911] dark:text-slate-50">
      <SiteHeader user={user} />

      <main>
        {/* SECTION 1: Atmospheric SaaS Hero + Layered Browser Showcase */}
        <section className="lg-dot-grid lg-hero-aura relative overflow-hidden border-b border-slate-200/75 dark:border-white/[0.06]">
          <div className="mx-auto max-w-7xl px-4 pt-14 pb-20 sm:px-8 lg:pt-20 lg:pb-24">
            <div className="grid items-center gap-14 lg:grid-cols-12">
              <div className="lg-animate-in min-w-0 lg:col-span-6">
                <div className="inline-flex items-center gap-2 rounded-full border border-indigo-200/80 bg-white/85 px-3.5 py-1 text-xs font-semibold text-indigo-800 shadow-2xs backdrop-blur-xs dark:border-indigo-500/30 dark:bg-indigo-500/12 dark:text-indigo-200">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 lg-live-dot" aria-hidden="true" />
                  <Scale className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>India&apos;s Deterministic GST Audit Copilot</span>
                </div>

                <h1
                  style={{ fontSize: "clamp(2.2rem, 1.4rem + 2.7vw, 3.55rem)" }}
                  className="mt-6 font-bold leading-[1.06] tracking-[-0.03em] text-slate-950 [text-wrap:balance] dark:text-white"
                >
                  Audit bulk GST vendor bills with{" "}
                  <span className="bg-gradient-to-r from-indigo-600 via-blue-600 to-emerald-600 bg-clip-text text-transparent dark:from-indigo-400 dark:via-sky-400 dark:to-emerald-400">
                    zero AI math hallucinations.
                  </span>
                </h1>

                <p className="mt-5 max-w-xl text-base leading-7 text-slate-600 [text-wrap:pretty] dark:text-slate-300">
                  LedgerGuard pairs Gemini multimodal OCR for crooked PDFs and WhatsApp bill
                  photos with a pure deterministic TypeScript rules engine — catching Mod-36 GSTIN
                  typos, math drift, GSTR-2B mismatches, and Tally variances in seconds.
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-3">
                  <Link
                    href={user ? "/dashboard" : "/register"}
                    className="lg-btn-primary inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
                  >
                    <span>{user ? "Open CA Dashboard" : "Create Free Workspace"}</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  {!user ? (
                    <DemoWorkspaceButton label="Try 1-Click Live Demo" variant="secondary" />
                  ) : null}
                  <a
                    href="#live-demo"
                    className="lg-btn-secondary inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold"
                  >
                    <Sparkles className="h-4 w-4 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                    <span>Live Sandbox</span>
                  </a>
                </div>

                <dl className="mt-10 grid grid-cols-3 gap-6 border-t border-slate-200/80 pt-7 dark:border-white/[0.08]">
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500 dark:text-slate-400">
                      Rule Engine
                    </dt>
                    <dd className="mt-1.5 font-mono text-base font-semibold tracking-tight text-slate-950 sm:text-lg dark:text-white">
                      13+ Pure Rules
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500 dark:text-slate-400">
                      ITC Protection
                    </dt>
                    <dd className="mt-1.5 font-mono text-base font-semibold tracking-tight text-slate-950 sm:text-lg dark:text-white">
                      Mod-36 + 2B
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500 dark:text-slate-400">
                      CA Exports
                    </dt>
                    <dd className="mt-1.5 font-mono text-base font-semibold tracking-tight text-slate-950 sm:text-lg dark:text-white">
                      XLSX + Tally XML
                    </dd>
                  </div>
                </dl>
              </div>

              {/* Right Column: Layered Glass Product Theater */}
              <div className="min-w-0 lg:col-span-6">
                <div className="group relative">
                  {/* Ambient Indigo Halo */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -inset-3 rounded-3xl bg-gradient-to-tr from-indigo-500/20 via-sky-500/10 to-emerald-500/20 opacity-75 blur-2xl transition-opacity duration-500 group-hover:opacity-100"
                  />

                  <div className="lg-card relative overflow-hidden rounded-2xl p-2 shadow-2xl">
                    {/* Browser Chrome Header */}
                    <div className="flex items-center justify-between border-b border-slate-200/80 px-3 py-2 text-[11px] dark:border-white/[0.07]">
                      <div className="flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-full bg-rose-400/80" />
                        <span className="h-2.5 w-2.5 rounded-full bg-amber-400/80" />
                        <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" />
                        <span className="ml-2 font-mono text-slate-500 dark:text-slate-400">
                          ledgerguard.app / audit-cockpit
                        </span>
                      </div>
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 lg-live-dot" />
                        LIVE VERIFIED
                      </span>
                    </div>

                    <div className="relative mt-2 overflow-hidden rounded-xl">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src="/images/hero-audit-cockpit.jpg"
                        alt="Isometric illustration of an Indian GST invoice flowing through a scanner prism into verified, warning, and flagged audit cards"
                        width={1280}
                        height={720}
                        fetchPriority="high"
                        loading="eager"
                        className="block aspect-video w-full object-cover transition-transform duration-500 group-hover:scale-[1.015]"
                      />
                    </div>

                    {/* Floating Live Telemetry Strip */}
                    <div className="mt-2 grid grid-cols-3 gap-2 rounded-xl border border-slate-200/80 bg-slate-50/90 p-2.5 text-[11px] dark:border-white/[0.07] dark:bg-[#080C16]">
                      <div className="rounded-lg bg-white/90 px-2.5 py-1.5 shadow-2xs dark:bg-white/[0.04]">
                        <span className="block text-[10px] font-medium text-slate-500 dark:text-slate-400">
                          SHA-256 Hash
                        </span>
                        <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                          Zero-AI Dup Catch
                        </span>
                      </div>
                      <div className="rounded-lg bg-white/90 px-2.5 py-1.5 shadow-2xs dark:bg-white/[0.04]">
                        <span className="block text-[10px] font-medium text-slate-500 dark:text-slate-400">
                          Tax Arithmetic
                        </span>
                        <span className="font-mono font-semibold text-indigo-700 dark:text-indigo-300">
                          ±₹1.00 Guard
                        </span>
                      </div>
                      <div className="rounded-lg bg-white/90 px-2.5 py-1.5 shadow-2xs dark:bg-white/[0.04]">
                        <span className="block text-[10px] font-medium text-slate-500 dark:text-slate-400">
                          Export Ready
                        </span>
                        <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          Tally XML &amp; XLSX
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 2: Interactive Live Deterministic Rules Sandbox */}
        <section
          id="live-demo"
          className="border-b border-slate-200/80 bg-white py-20 transition-colors dark:border-white/[0.06] dark:bg-[#090D16]"
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-8">
            <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
              <div className="max-w-2xl">
                <p className="font-mono text-xs font-semibold uppercase tracking-[0.12em] text-indigo-600 dark:text-indigo-400">
                  Interactive Audit Console
                </p>
                <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl [text-wrap:balance] dark:text-white">
                  Test the deterministic GST engine right here — no signup required
                </h2>
                <p className="mt-2.5 text-sm leading-6 text-slate-600 [text-wrap:pretty] dark:text-slate-400">
                  Switch between three Indian vendor bills below to watch{" "}
                  <code className="rounded-md border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-800 dark:border-white/10 dark:bg-white/[0.06] dark:text-indigo-300">
                    rulesEngine.ts
                  </code>{" "}
                  flag math drift, Mod-36 GSTIN typos, and bank variances live in-browser.
                </p>
              </div>
              <Link
                href="/rules"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 transition-colors hover:text-indigo-500 dark:text-indigo-400"
              >
                <span>Open Full 13-Rule Matrix &amp; GSTIN Tool</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            <div className="mt-8">
              <LiveAuditSandbox />
            </div>
          </div>
        </section>

        {/* SECTION 3: 4-Stage Asymmetric SaaS Bento Architecture */}
        <section id="architecture" className="mx-auto max-w-7xl px-4 py-20 sm:px-8">
          <div className="grid items-center gap-12 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <p className="font-mono text-xs font-semibold uppercase tracking-[0.12em] text-indigo-600 dark:text-indigo-400">
                Hybrid System Architecture
              </p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl [text-wrap:balance] dark:text-white">
                Why AI never touches your tax arithmetic
              </h2>
              <p className="mt-3 text-sm leading-6 text-slate-600 [text-wrap:pretty] dark:text-slate-400">
                Multimodal LLMs excel at reading crooked thermal receipts, not deterministic
                accounting math. LedgerGuard isolates Gemini strictly behind a Zod boundary and
                runs every compliance check in unit-tested TypeScript.
              </p>

              <SpotlightCard className="mt-7 rounded-2xl p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/images/hybrid-pipeline.jpg"
                  alt="Architecture visual showing document hashing, cryptographic shield, ledger engine blocks, and Excel export"
                  width={1280}
                  height={720}
                  loading="lazy"
                  className="block aspect-video w-full rounded-xl object-cover"
                />
              </SpotlightCard>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:col-span-7">
              <SpotlightCard as="article" className="rounded-2xl p-6">
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-indigo-200/80 bg-indigo-50 text-indigo-600 dark:border-indigo-500/25 dark:bg-indigo-500/15 dark:text-indigo-400">
                    <Fingerprint className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <span className="rounded-full bg-rose-50 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
                    DUPLICATE_FILE
                  </span>
                </div>
                <h3 className="mt-5 text-sm font-semibold text-slate-950 dark:text-white">
                  1. SHA-256 Pre-Hashing
                </h3>
                <p className="mt-2 text-xs leading-5 text-slate-600 dark:text-slate-400">
                  Exact duplicate PDFs and images are intercepted by SHA-256 hash before calling
                  Gemini — saving API latency and quota automatically.
                </p>
              </SpotlightCard>

              <SpotlightCard as="article" className="rounded-2xl p-6">
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-indigo-200/80 bg-indigo-50 text-indigo-600 dark:border-indigo-500/25 dark:bg-indigo-500/15 dark:text-indigo-400">
                    <Cpu className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <span className="rounded-full bg-amber-50 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                    ZOD + RETRY
                  </span>
                </div>
                <h3 className="mt-5 text-sm font-semibold text-slate-950 dark:text-white">
                  2. Multimodal OCR + Zod Retry
                </h3>
                <p className="mt-2 text-xs leading-5 text-slate-600 dark:text-slate-400">
                  Gemini structured JSON runs through strict Zod validation with 1 automatic retry,
                  falling back safely to <code className="font-mono font-semibold">YELLOW</code> review.
                </p>
              </SpotlightCard>

              <SpotlightCard as="article" className="rounded-2xl p-6">
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-200/80 bg-emerald-50 text-emerald-600 dark:border-emerald-500/25 dark:bg-emerald-500/15 dark:text-emerald-400">
                    <FileCheck2 className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                    MOD-36 + 2B
                  </span>
                </div>
                <h3 className="mt-5 text-sm font-semibold text-slate-950 dark:text-white">
                  3. Deterministic GST + 2B Audit
                </h3>
                <p className="mt-2 text-xs leading-5 text-slate-600 dark:text-slate-400">
                  Verifies Mod-36 GSTIN check digits, CGST=SGST vs IGST parity, ±₹1 rounding guard,
                  Sec 16(4) age limits, and GSTR-2B ITC matching.
                </p>
              </SpotlightCard>

              <SpotlightCard as="article" className="rounded-2xl p-6">
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-200/80 bg-emerald-50 text-emerald-600 dark:border-emerald-500/25 dark:bg-emerald-500/15 dark:text-emerald-400">
                    <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                    TALLY XML + XLSX
                  </span>
                </div>
                <h3 className="mt-5 text-sm font-semibold text-slate-950 dark:text-white">
                  4. Reconcile &amp; CA Exports
                </h3>
                <p className="mt-2 text-xs leading-5 text-slate-600 dark:text-slate-400">
                  Reconcile Bank/Tally sheets for <code className="font-mono font-semibold">PAYMENT_MISMATCH</code>,
                  then export a 4-sheet Excel workbook or Tally Prime Purchase XML.
                </p>
              </SpotlightCard>
            </div>
          </div>
        </section>

        {/* SECTION 4: Real-World CA Ergonomics */}
        <section
          id="ca-workflow"
          className="border-y border-slate-200/80 bg-white py-20 transition-colors dark:border-white/[0.06] dark:bg-[#090D16]"
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-8">
            <div className="grid items-center gap-12 lg:grid-cols-12">
              <div className="order-2 lg:order-1 lg:col-span-6">
                <SpotlightCard className="rounded-2xl p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/images/ca-workstation.jpg"
                    alt="Chartered Accountant workstation laptop showing green, yellow, and red audited ledger rows alongside paper receipts"
                    width={1200}
                    height={900}
                    loading="lazy"
                    className="block aspect-[4/3] w-full rounded-xl object-cover"
                  />
                </SpotlightCard>
              </div>

              <div className="order-1 lg:order-2 lg:col-span-6">
                <p className="font-mono text-xs font-semibold uppercase tracking-[0.12em] text-indigo-600 dark:text-indigo-400">
                  Built for Real CA Practices
                </p>
                <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl [text-wrap:balance] dark:text-white">
                  Engineered for WhatsApp bill photos, split-screen review, and Tally sign-off
                </h2>
                <p className="mt-3 text-sm leading-6 text-slate-600 [text-wrap:pretty] dark:text-slate-400">
                  Unlike rigid accounting suites built only for clean e-invoices, LedgerGuard
                  equips junior articles and Chartered Accountants for messy real-world bills.
                </p>

                <ul className="mt-6 space-y-3.5">
                  <li className="lg-card lg-card-interactive flex items-start gap-3.5 rounded-xl p-4">
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-indigo-200/80 bg-indigo-50 text-indigo-600 dark:border-indigo-500/25 dark:bg-indigo-500/15 dark:text-indigo-400">
                      <RotateCw className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-slate-950 dark:text-white">
                        Draggable Split Inspector + Smart Fix &amp; J/K Shortcuts
                      </h3>
                      <p className="mt-1 text-xs leading-5 text-slate-600 dark:text-slate-400">
                        Resize the document pane, rotate crooked scans 90°, apply 1-click Smart Fixes
                        on math or Mod-36 checksum errors, and step through bills with <kbd className="rounded border px-1 font-mono text-[10px]">J</kbd> / <kbd className="rounded border px-1 font-mono text-[10px]">K</kbd>.
                      </p>
                    </div>
                  </li>

                  <li className="lg-card lg-card-interactive flex items-start gap-3.5 rounded-xl p-4">
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-emerald-200/80 bg-emerald-50 text-emerald-600 dark:border-emerald-500/25 dark:bg-emerald-500/15 dark:text-emerald-400">
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-slate-950 dark:text-white">
                        Multi-Client Workspaces + Compliance Activity Trail
                      </h3>
                      <p className="mt-1 text-xs leading-5 text-slate-600 dark:text-slate-400">
                        Segregate runs per client GSTIN and track every manual override, GSTR-2B
                        match, and export in an immutable compliance timeline.
                      </p>
                    </div>
                  </li>

                  <li className="lg-card lg-card-interactive flex items-start gap-3.5 rounded-xl p-4">
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-emerald-200/80 bg-emerald-50 text-emerald-600 dark:border-emerald-500/25 dark:bg-emerald-500/15 dark:text-emerald-400">
                      <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-slate-950 dark:text-white">
                        Tally Prime Purchase XML &amp; 4-Sheet Excel Workbooks
                      </h3>
                      <p className="mt-1 text-xs leading-5 text-slate-600 dark:text-slate-400">
                        Export verified GREEN vouchers straight to Tally Prime XML while isolating
                        RED/YELLOW discrepancies into Action Items tabs.
                      </p>
                    </div>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 5: Security Guardrails & Glowing Obsidian CTA */}
        <section id="security" className="mx-auto max-w-7xl px-4 py-20 sm:px-8">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
            <div>
              <p className="font-mono text-xs font-semibold uppercase tracking-[0.12em] text-indigo-600 dark:text-indigo-400">
                Production Security Standards
              </p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl dark:text-white">
                Hardened for sensitive financial records
              </h2>
            </div>
            <span className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-600 shadow-2xs dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300">
              <Lock className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <span>81 automated security &amp; audit engine tests passing</span>
            </span>
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {SECURITY_GUARDS.map((guard) => (
              <SpotlightCard key={guard.title} as="article" className="rounded-2xl p-5">
                <span className="inline-block rounded-md border border-slate-200/80 bg-slate-50 px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-slate-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-400">
                  {guard.tag}
                </span>
                <h3 className="mt-3 text-sm font-semibold text-slate-950 dark:text-white">
                  {guard.title}
                </h3>
                <p className="mt-1.5 text-xs leading-5 text-slate-600 dark:text-slate-400">
                  {guard.detail}
                </p>
              </SpotlightCard>
            ))}
          </div>

          {/* Obsidian Gradient CTA Banner */}
          <div className="relative mt-14 overflow-hidden rounded-3xl border border-indigo-500/25 bg-[#070B14] p-8 text-white shadow-2xl sm:p-12">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full bg-indigo-500/25 blur-3xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-24 left-12 h-60 w-60 rounded-full bg-emerald-500/15 blur-3xl"
            />
            <div className="relative flex flex-col items-start justify-between gap-8 lg:flex-row lg:items-center">
              <div className="max-w-xl">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1 font-mono text-[11px] font-semibold text-indigo-300">
                  ₹0 Free Tier • MongoDB GridFS + Gemini Ready
                </span>
                <h2 className="mt-4 text-2xl font-bold tracking-tight text-white sm:text-3xl [text-wrap:balance]">
                  Ready to audit vendor bills with CA-grade precision?
                </h2>
                <p className="mt-2.5 text-sm leading-6 text-slate-300">
                  Launch the 1-Click Live Demo CA Workspace right now or create your own firm
                  account in under 30 seconds.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href={user ? "/dashboard" : "/register"}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 transition-all hover:bg-indigo-500 active:scale-[0.98]"
                >
                  <span>{user ? "Open CA Dashboard" : "Create Free Workspace"}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                {!user ? (
                  <DemoWorkspaceButton label="Try Live Demo" variant="secondary" />
                ) : (
                  <Link
                    href="/upload"
                    className="inline-flex min-h-11 items-center justify-center rounded-xl border border-white/15 bg-white/5 px-5 py-3 text-sm font-semibold text-slate-100 transition-colors hover:bg-white/10"
                  >
                    Upload Bulk Bills
                  </Link>
                )}
              </div>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
