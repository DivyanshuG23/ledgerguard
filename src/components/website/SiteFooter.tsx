import { ShieldCheck } from "lucide-react";
import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="border-t border-slate-200/80 bg-white text-slate-600 transition-colors dark:border-white/[0.07] dark:bg-[#060911] dark:text-slate-400">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-8">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-12">
          {/* Brand Column */}
          <div className="lg:col-span-4">
            <Link
              href="/"
              className="group inline-flex items-center gap-2.5 text-slate-950 dark:text-white"
            >
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-slate-900 to-indigo-950 text-white shadow-xs transition-transform group-hover:scale-105 dark:from-indigo-500 dark:to-indigo-700">
                <ShieldCheck className="h-4.5 w-4.5" aria-hidden="true" />
              </div>
              <span className="text-sm font-semibold tracking-tight">LedgerGuard</span>
            </Link>
            <p className="mt-3 max-w-xs text-xs leading-6 text-slate-600 dark:text-slate-400">
              AI-assisted multimodal extraction paired with a pure deterministic TypeScript GST
              rules engine for Indian MSMEs, wholesalers, and CA firms.
            </p>
            <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-emerald-200/80 bg-emerald-50/70 px-3 py-1 text-[11px] font-medium text-emerald-800 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 lg-live-dot" aria-hidden="true" />
              Deterministic GST + GSTR-2B Engine Active
            </div>
          </div>

          {/* Product */}
          <div className="lg:col-span-2">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-950 dark:text-slate-200">
              Product
            </h2>
            <ul className="mt-3.5 space-y-2.5 text-xs">
              <li>
                <Link href="/" className="transition-colors hover:text-indigo-600 dark:hover:text-indigo-400">
                  Home
                </Link>
              </li>
              <li>
                <Link href="/features" className="transition-colors hover:text-indigo-600 dark:hover:text-indigo-400">
                  Features
                </Link>
              </li>
              <li>
                <Link href="/#live-demo" className="transition-colors hover:text-indigo-600 dark:hover:text-indigo-400">
                  Live Audit Sandbox
                </Link>
              </li>
              <li>
                <Link href="/pricing" className="transition-colors hover:text-indigo-600 dark:hover:text-indigo-400">
                  Pricing &amp; ₹0 Tier
                </Link>
              </li>
            </ul>
          </div>

          {/* Compliance */}
          <div className="lg:col-span-3">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-950 dark:text-slate-200">
              Compliance &amp; Tools
            </h2>
            <ul className="mt-3.5 space-y-2.5 text-xs">
              <li>
                <Link href="/rules" className="transition-colors hover:text-indigo-600 dark:hover:text-indigo-400">
                  11 Deterministic GST Rules
                </Link>
              </li>
              <li>
                <Link href="/rules#gstin-tool" className="transition-colors hover:text-indigo-600 dark:hover:text-indigo-400">
                  Free Mod-36 GSTIN Validator
                </Link>
              </li>
              <li>
                <Link href="/features#reconciliation" className="transition-colors hover:text-indigo-600 dark:hover:text-indigo-400">
                  GSTR-2B &amp; Bank Reconciliation
                </Link>
              </li>
              <li>
                <Link href="/features#export" className="transition-colors hover:text-indigo-600 dark:hover:text-indigo-400">
                  4-Sheet Excel &amp; Tally XML
                </Link>
              </li>
            </ul>
          </div>

          {/* Workspace */}
          <div className="lg:col-span-3">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-950 dark:text-slate-200">
              CA Cockpit Workspace
            </h2>
            <ul className="mt-3.5 space-y-2.5 text-xs">
              <li>
                <Link href="/dashboard" className="transition-colors hover:text-indigo-600 dark:hover:text-indigo-400">
                  Compliance Dashboard
                </Link>
              </li>
              <li>
                <Link href="/clients" className="transition-colors hover:text-indigo-600 dark:hover:text-indigo-400">
                  Client Workspaces
                </Link>
              </li>
              <li>
                <Link href="/upload" className="transition-colors hover:text-indigo-600 dark:hover:text-indigo-400">
                  Bulk Upload Audit
                </Link>
              </li>
              <li>
                <Link href="/vendors" className="transition-colors hover:text-indigo-600 dark:hover:text-indigo-400">
                  Vendor Risk Directory
                </Link>
              </li>
              <li>
                <Link href="/analytics" className="transition-colors hover:text-indigo-600 dark:hover:text-indigo-400">
                  GST &amp; ITC Analytics
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-12 flex flex-col justify-between gap-2 border-t border-slate-200/80 pt-6 text-xs text-slate-500 sm:flex-row sm:items-center dark:border-white/[0.07]">
          <span>LedgerGuard © 2026 — Hybrid AI + Deterministic GST Audit Copilot.</span>
          <span>
            Assistive pre-audit tool only; final GST filing and ITC claims must be verified by
            a qualified Chartered Accountant.
          </span>
        </div>
      </div>
    </footer>
  );
}
