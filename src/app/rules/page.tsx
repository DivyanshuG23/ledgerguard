import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { GstinToolClient } from "@/components/website/GstinToolClient";
import { SiteFooter } from "@/components/website/SiteFooter";
import { SiteHeader } from "@/components/website/SiteHeader";
import { getOptionalAuthenticatedAppUser } from "@/lib/serverUser";

export const dynamic = "force-dynamic";

const ALL_AUDIT_RULES = [
  {
    code: "DUPLICATE_FILE",
    severity: "RED",
    tolerance: "Exact SHA-256",
    logic: "Catches re-uploaded identical PDFs/images before calling Gemini API.",
  },
  {
    code: "DUPLICATE_INVOICE",
    severity: "RED",
    tolerance: "Exact Normalized",
    logic: "Matches same vendorGstin + trimmed uppercase invoiceNumber across user records.",
  },
  {
    code: "INVALID_GSTIN",
    severity: "RED",
    tolerance: "Mod-36 Checksum",
    logic: "Regex + valid Indian GST State Code + 15th-character Mod-36 check digit.",
  },
  {
    code: "TAX_MATH_MISMATCH",
    severity: "RED",
    tolerance: "±₹1.00",
    logic: "Verifies Taxable + CGST + SGST + IGST + Cess + Round-Off equals Total.",
  },
  {
    code: "TAX_TYPE_CONFLICT",
    severity: "RED",
    tolerance: "±₹0.50 parity",
    logic: "Blocks mixing CGST/SGST with IGST and requires CGST == SGST.",
  },
  {
    code: "EINVOICE_QR_TAMPER_DETECTED",
    severity: "RED",
    tolerance: "±₹1.00 / Exact",
    logic: "Cross-verifies printed Total, Seller GSTIN & Invoice # against decoded Govt NIC E-Invoice JWT QR.",
  },
  {
    code: "EINVOICE_BUYER_MISMATCH",
    severity: "RED",
    tolerance: "Exact GSTIN",
    logic: "Flags E-Invoice QR whose BuyerGstin differs from the active client/workspace GSTIN.",
  },
  {
    code: "MSME_43BH_OVERDUE",
    severity: "RED",
    tolerance: "45 days max",
    logic: "Flags unpaid Micro/Small Udyam bills past credit limit (max 45 days) risking Sec 43B(h) tax disallowance.",
  },
  {
    code: "RCM_TAX_CHARGED_BY_VENDOR",
    severity: "RED",
    tolerance: "₹0 forward tax",
    logic: "Catches bills marked Reverse Charge = Yes or mandatory Sec 9(3) supplies where vendor illegally charged GST.",
  },
  {
    code: "PAYMENT_MISMATCH",
    severity: "RED",
    tolerance: "±₹1.00",
    logic: "Compares invoice total against reconciled Bank/Tally CSV or XLSX sheet.",
  },
  {
    code: "STATE_TAX_CONFLICT",
    severity: "YELLOW",
    tolerance: "2-digit State",
    logic: "Flags intra-state IGST or inter-state CGST/SGST for Place-of-Supply review.",
  },
  {
    code: "GST_RATE_DEVIATION",
    severity: "YELLOW",
    tolerance: "±₹2.00",
    logic: "Cross-checks extracted tax against taxableAmount × gstRate% on single-rate bills.",
  },
  {
    code: "MISSING_CRITICAL_FIELD",
    severity: "YELLOW",
    tolerance: "Non-empty",
    logic: "Flags missing vendorName, vendorGstin, invoiceNumber, or invoiceDate.",
  },
  {
    code: "DATE_ANOMALY",
    severity: "YELLOW",
    tolerance: "18 months",
    logic: "Flags future dates and bills >548 days old (GST Sec 16(4) ITC time-bar risk).",
  },
  {
    code: "LOW_AI_CONFIDENCE",
    severity: "YELLOW",
    tolerance: "< 75 / 100",
    logic: "Flags blurry scans or Zod schema fallback outputs for manual accountant review.",
  },
  {
    code: "MSME_43BH_DUE_SOON",
    severity: "YELLOW",
    tolerance: "10-day window",
    logic: "Alerts 10 days before Micro/Small MSME supplier crosses Income Tax Sec 43B(h) payment deadline.",
  },
  {
    code: "RCM_LIABILITY_DUE",
    severity: "YELLOW",
    tolerance: "Sec 9(3) SAC/KW",
    logic: "Detects 0% GST GTA, Legal, Security, Sponsorship, or Cab RCM supplies requiring buyer GSTR-3B deposit.",
  },
];

export default async function RulesPage() {
  const user = await getOptionalAuthenticatedAppUser();

  return (
    <div className="min-h-screen bg-[#F7F8FC] text-slate-950 transition-colors dark:bg-[#060911] dark:text-slate-50">
      <SiteHeader user={user} />

      <main className="lg-dot-grid lg-hero-aura mx-auto max-w-7xl space-y-12 px-4 py-14 sm:px-8 lg:py-18">
        <div className="max-w-3xl">
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.12em] text-indigo-600 dark:text-indigo-400">
            Deterministic Compliance Specification
          </p>
          <h1
            style={{ fontSize: "clamp(1.95rem, 1.3rem + 2.2vw, 3rem)" }}
            className="mt-2.5 font-bold leading-tight tracking-[-0.03em] text-slate-950 [text-wrap:balance] dark:text-white"
          >
            Deterministic GST Rules &amp; Public GSTIN Validator
          </h1>
          <p className="mt-3 text-base leading-7 text-slate-600 dark:text-slate-300">
            Every rule runs deterministically outside the LLM so audit verdicts are repeatable,
            transparent, and backed by automated unit tests.
          </p>
        </div>

        <GstinToolClient />

        <section aria-labelledby="rules-table-heading" className="space-y-4">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
            <h2
              id="rules-table-heading"
              className="text-xl font-semibold text-slate-950 dark:text-white"
            >
              Complete Audit Rule Matrix
            </h2>
            <Link
              href={user ? "/upload" : "/register"}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
            >
              <span>{user ? "Upload bills to run rules" : "Create free workspace"}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          <div
            tabIndex={0}
            role="region"
            aria-labelledby="rules-table-heading"
            className="lg-card overflow-auto rounded-2xl"
          >
            <table className="w-full min-w-[760px] border-collapse text-left text-sm">
              <caption className="visually-hidden">
                Deterministic Indian GST audit rules enforced by LedgerGuard
              </caption>
              <thead className="border-b border-slate-200/80 bg-slate-50/90 text-xs font-semibold uppercase tracking-wide text-slate-600 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-slate-300">
                <tr>
                  <th scope="col" className="px-5 py-3.5">
                    Rule Code
                  </th>
                  <th scope="col" className="px-5 py-3.5">
                    Verdict
                  </th>
                  <th scope="col" className="px-5 py-3.5">
                    Tolerance / Basis
                  </th>
                  <th scope="col" className="px-5 py-3.5">
                    Deterministic Check Logic
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-white/[0.06]">
                {ALL_AUDIT_RULES.map((rule) => (
                  <tr key={rule.code} className="lg-table-row">
                    <td className="px-5 py-3.5 font-mono text-xs font-semibold text-slate-950 dark:text-white">
                      {rule.code}
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
                          rule.severity === "RED"
                            ? "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300"
                            : "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300"
                        }`}
                      >
                        {rule.severity}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-600 dark:text-slate-300">
                      {rule.tolerance}
                    </td>
                    <td className="px-5 py-3.5 text-sm text-slate-700 dark:text-slate-300">
                      {rule.logic}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
