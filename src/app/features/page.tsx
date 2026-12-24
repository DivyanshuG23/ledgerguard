import {
  ArrowRight,
  BarChart3,
  Building2,
  Cpu,
  FileSpreadsheet,
  Fingerprint,
  RotateCw,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import { SpotlightCard } from "@/components/ui/SpotlightCard";
import { SiteFooter } from "@/components/website/SiteFooter";
import { SiteHeader } from "@/components/website/SiteHeader";
import { getOptionalAuthenticatedAppUser } from "@/lib/serverUser";

export const dynamic = "force-dynamic";

const FEATURE_BLOCKS = [
  {
    id: "dedup",
    title: "SHA-256 Zero-AI Duplicate Interception",
    summary:
      "Every uploaded file is hashed before hitting Gemini. Exact duplicate uploads are flagged RED immediately with zero API cost.",
    Icon: Fingerprint,
    badge: "Cost & Latency Guard",
  },
  {
    id: "ocr",
    title: "Gemini Multimodal OCR + Strict Zod Boundary",
    summary:
      "Reads digital PDFs, crooked scans, and WhatsApp receipt photos. Failed JSON responses get 1 error-feedback retry or deterministic YELLOW manual-review fallback.",
    Icon: Cpu,
    badge: "Resilient AI Layer",
  },
  {
    id: "inspector",
    title: "Sticky Split-Screen Inspector (Zoom & Rotate)",
    summary:
      "Inspect the original PDF or rotated bill photo side-by-side against extracted fields, live variance math, line items, and Prev/Next keyboard navigation.",
    Icon: RotateCw,
    badge: "CA Ergonomics",
  },
  {
    id: "reconciliation",
    title: "Bank & Tally Sheet Reconciliation",
    summary:
      "Upload .csv or .xlsx bank/Tally statements to match payments by invoice number or vendor + amount, flagging variances above ±₹1.00 as PAYMENT_MISMATCH.",
    Icon: Building2,
    badge: "Payment Verification",
  },
  {
    id: "export",
    title: "4-Sheet CA-Ready Excel & Formula-Safe CSV",
    summary:
      "One-click export generates Summary, All Invoices, Flagged Action Items, and Tally Ready (Verified) sheets with spreadsheet formula-injection neutralization.",
    Icon: FileSpreadsheet,
    badge: "Tally Ready",
  },
  {
    id: "analytics",
    title: "Vendor Risk Directory & GST ITC Analytics",
    summary:
      "Aggregate supplier compliance scores across runs, monitor claimable vs blocked ITC (₹), and spot CGST/SGST vs IGST mix anomalies.",
    Icon: BarChart3,
    badge: "Executive Insights",
  },
];

export default async function FeaturesPage() {
  const user = await getOptionalAuthenticatedAppUser();

  return (
    <div className="min-h-screen bg-[#F7F8FC] text-slate-950 transition-colors dark:bg-[#060911] dark:text-slate-50">
      <SiteHeader user={user} />

      <main>
        <section className="lg-dot-grid lg-hero-aura mx-auto max-w-7xl px-4 pt-14 pb-12 sm:px-8 lg:pt-18">
          <div className="max-w-3xl">
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.12em] text-indigo-600 dark:text-indigo-400">
              Platform Capabilities
            </p>
            <h1
              style={{ fontSize: "clamp(1.95rem, 1.3rem + 2.2vw, 3rem)" }}
              className="mt-2.5 font-bold leading-tight tracking-[-0.03em] text-slate-950 [text-wrap:balance] dark:text-white"
            >
              Every tool a CA team needs between receiving messy bills and filing GST
            </h1>
            <p className="mt-4 text-base leading-7 text-slate-600 [text-wrap:pretty] dark:text-slate-300">
              LedgerGuard combines high-speed multimodal extraction with pure deterministic
              TypeScript compliance checks, split-screen review ergonomics, and Tally-ready
              exports.
            </p>
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-4 pb-16 sm:px-8">
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {FEATURE_BLOCKS.map(({ id, title, summary, Icon, badge }) => (
              <SpotlightCard
                as="article"
                key={id}
                className="flex flex-col justify-between rounded-2xl p-6"
              >
                <div id={id}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-indigo-200/80 bg-indigo-50 text-indigo-600 dark:border-indigo-500/25 dark:bg-indigo-500/15 dark:text-indigo-400">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <span className="rounded-full border border-slate-200/80 bg-slate-50 px-2.5 py-0.5 font-mono text-[11px] font-medium text-slate-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300">
                      {badge}
                    </span>
                  </div>

                  <h2 className="mt-5 text-base font-semibold text-slate-950 dark:text-white">
                    {title}
                  </h2>
                  <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-400">
                    {summary}
                  </p>
                </div>
              </SpotlightCard>
            ))}
          </div>
        </section>

        {/* Visual Showcase Banner */}
        <section className="border-y border-slate-200/80 bg-white py-16 transition-colors dark:border-white/[0.07] dark:bg-[#090D16]">
          <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 sm:px-8 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 dark:border-emerald-500/25 dark:bg-emerald-500/15 dark:text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>End-to-End Deterministic Audit</span>
              </div>
              <h2 className="mt-4 text-2xl font-bold tracking-tight text-slate-950 [text-wrap:balance] dark:text-white">
                See how LedgerGuard connects extraction, rules, and CA review
              </h2>
              <p className="mt-3 text-sm leading-6 text-slate-600 dark:text-slate-400">
                Explore the full deterministic engine and test any Indian GSTIN in our
                free public validator, or jump straight into your workspace.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link
                  href="/rules"
                  className="lg-btn-secondary inline-flex min-h-10 items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold"
                >
                  <span>Inspect GST Rules</span>
                </Link>
                <Link
                  href={user ? "/dashboard" : "/register"}
                  className="lg-btn-primary inline-flex min-h-10 items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold"
                >
                  <span>{user ? "Open Dashboard" : "Start Free Workspace"}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>

            <div className="lg:col-span-6">
              <SpotlightCard className="rounded-2xl p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/images/hybrid-pipeline.jpg"
                  alt="LedgerGuard hybrid extraction and deterministic audit pipeline"
                  width={1280}
                  height={720}
                  loading="lazy"
                  className="block aspect-video w-full rounded-xl object-cover"
                />
              </SpotlightCard>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
