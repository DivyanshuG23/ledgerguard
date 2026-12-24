import { ArrowRight, CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { SpotlightCard } from "@/components/ui/SpotlightCard";
import { SiteFooter } from "@/components/website/SiteFooter";
import { SiteHeader } from "@/components/website/SiteHeader";
import { getOptionalAuthenticatedAppUser } from "@/lib/serverUser";

export const dynamic = "force-dynamic";

const TIERS = [
  {
    name: "Community / ₹0 Free Tier",
    price: "₹0",
    period: "forever",
    highlight: true,
    description:
      "Full pre-audit copilot running on local MongoDB / Atlas M0 Free Tier and Google AI Studio free Gemini quota.",
    features: [
      "11 deterministic TypeScript GST rules + Mod-36 checksum",
      "SHA-256 zero-AI duplicate interception",
      "Split-screen PDF/Image inspector with Zoom & Rotate",
      "Bank/Tally CSV & XLSX reconciliation",
      "4-sheet CA Excel (.xlsx) & formula-safe CSV export",
    ],
    ctaLabel: "Start Free Workspace",
    ctaHref: "/register",
  },
  {
    name: "CA Practice (Roadmap)",
    price: "₹999",
    period: "/ month",
    highlight: false,
    description:
      "Designed for growing Chartered Accountant offices managing dozens of MSME clients each month.",
    features: [
      "Everything in ₹0 Community Tier",
      "Multi-client GSTIN switcher & isolated client folders",
      "GSTR-2B portal JSON/Excel ITC reconciliation",
      "Direct Tally Prime XML purchase voucher export",
      "Team RBAC roles & immutable audit log exports",
    ],
    ctaLabel: "Try Current Workspace",
    ctaHref: "/register",
  },
  {
    name: "Enterprise Self-Hosted",
    price: "Custom",
    period: "VPC / On-Prem",
    highlight: false,
    description:
      "Dedicated deployment for wholesalers and finance teams with strict data residency and volume SLAs.",
    features: [
      "Private VPC + S3 / Cloudflare R2 binary storage",
      "Paid Gemini zero-data-retention tier",
      "Custom tolerance & HSN rate rule packs",
      "Automated email & WhatsApp ingestion pipelines",
    ],
    ctaLabel: "Explore Architecture",
    ctaHref: "/features",
  },
];

export default async function PricingPage() {
  const user = await getOptionalAuthenticatedAppUser();

  return (
    <div className="min-h-screen bg-[#F7F8FC] text-slate-950 transition-colors dark:bg-[#060911] dark:text-slate-50">
      <SiteHeader user={user} />

      <main className="lg-dot-grid lg-hero-aura mx-auto max-w-7xl px-4 py-14 sm:px-8 lg:py-20">
        <div className="mx-auto max-w-2xl text-center">
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.12em] text-indigo-600 dark:text-indigo-400">
            Transparent Architecture &amp; Plans
          </p>
          <h1
            style={{ fontSize: "clamp(1.95rem, 1.3rem + 2.2vw, 3rem)" }}
            className="mt-2.5 font-bold leading-tight tracking-[-0.03em] text-slate-950 [text-wrap:balance] dark:text-white"
          >
            Run the entire CA SaaS at ₹0 cost today
          </h1>
          <p className="mt-3 text-base leading-7 text-slate-600 dark:text-slate-300">
            Built to operate on free-tier infrastructure (MongoDB Atlas M0 + GridFS + Gemini)
            while scaling effortlessly into a multi-client CA practice suite.
          </p>
        </div>

        <div className="mt-14 grid gap-6 lg:grid-cols-3">
          {TIERS.map((tier) => (
            <SpotlightCard
              as="section"
              key={tier.name}
              className={`flex flex-col justify-between rounded-2xl p-7 ${
                tier.highlight
                  ? "ring-2 ring-indigo-500/40 dark:ring-indigo-400/50"
                  : ""
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-slate-950 dark:text-white">
                    {tier.name}
                  </h2>
                  {tier.highlight ? (
                    <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300">
                      Available Now
                    </span>
                  ) : null}
                </div>

                <div className="mt-4 flex items-baseline gap-1.5">
                  <span className="font-mono text-3xl font-bold text-slate-950 dark:text-white">
                    {tier.price}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">{tier.period}</span>
                </div>

                <p className="mt-3 text-sm leading-6 text-slate-600 dark:text-slate-400">
                  {tier.description}
                </p>

                <ul className="mt-6 space-y-2.5 border-t border-slate-200/80 pt-5 text-xs text-slate-700 dark:border-white/[0.08] dark:text-slate-300">
                  {tier.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <CheckCircle2
                        className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                        aria-hidden="true"
                      />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <Link
                href={user && tier.ctaHref === "/register" ? "/dashboard" : tier.ctaHref}
                className={`mt-8 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold ${
                  tier.highlight ? "lg-btn-primary" : "lg-btn-secondary"
                }`}
              >
                <span>
                  {user && tier.ctaHref === "/register" ? "Open Dashboard" : tier.ctaLabel}
                </span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </SpotlightCard>
          ))}
        </div>

        {/* Clean FAQ */}
        <section className="mx-auto mt-16 max-w-3xl space-y-3">
          <h2 className="text-xl font-semibold text-slate-950 dark:text-white">
            Frequently Asked Questions
          </h2>
          <details className="lg-card rounded-xl p-4">
            <summary className="cursor-pointer text-sm font-semibold text-slate-950 dark:text-white">
              How does LedgerGuard run at ₹0 infrastructure cost?
            </summary>
            <p className="mt-2 text-xs leading-6 text-slate-600 dark:text-slate-400">
              It uses Next.js Route Handlers, MongoDB Atlas M0 + GridFS binary storage, Google AI
              Studio Gemini keys, and SHA-256 deduplication so duplicate invoices consume zero AI
              quota.
            </p>
          </details>
          <details className="lg-card rounded-xl p-4">
            <summary className="cursor-pointer text-sm font-semibold text-slate-950 dark:text-white">
              Can AI hallucinations ever mark a wrong tax calculation as GREEN?
            </summary>
            <p className="mt-2 text-xs leading-6 text-slate-600 dark:text-slate-400">
              No. Gemini only extracts raw fields into JSON. All arithmetic checks, Mod-36 GSTIN
              checksums, CGST/SGST parity, GSTR-2B matching, and duplicate flags run inside pure
              deterministic TypeScript functions (<code className="font-mono">rulesEngine.ts</code>).
            </p>
          </details>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
