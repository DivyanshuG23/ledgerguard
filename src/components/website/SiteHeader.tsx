"use client";

import { ArrowRight, Menu, ShieldCheck, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import type { AppShellUser } from "@/components/layout/AppShell";
import { ThemeToggle } from "@/components/ui/ThemeProvider";

const PUBLIC_NAV_LINKS = [
  { href: "/", label: "Home" },
  { href: "/features", label: "Features" },
  { href: "/rules", label: "GST Rules & Tool" },
  { href: "/pricing", label: "Pricing" },
];

export function SiteHeader({ user }: { user: AppShellUser | null }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/75 bg-white/80 backdrop-blur-xl transition-colors dark:border-white/[0.07] dark:bg-[#060911]/80">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-8">
        <Link href="/" className="group flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-slate-900 via-slate-800 to-indigo-950 text-white shadow-sm ring-1 ring-white/15 transition-transform duration-200 group-hover:scale-105 dark:from-indigo-500 dark:to-indigo-700">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <span className="block text-sm font-semibold tracking-tight text-slate-950 dark:text-white">
              LedgerGuard
            </span>
            <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
              GST &amp; Invoice Audit Copilot
            </span>
          </div>
        </Link>

        {/* Desktop Pill Navigation */}
        <nav
          aria-label="Primary"
          className="hidden items-center gap-1 rounded-full border border-slate-200/80 bg-slate-100/70 p-1 backdrop-blur-xs md:flex dark:border-white/[0.08] dark:bg-white/[0.03]"
        >
          {PUBLIC_NAV_LINKS.map((item) => {
            const active =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all duration-150 ${
                  active
                    ? "bg-white text-slate-950 shadow-xs dark:bg-white/12 dark:text-white dark:shadow-none"
                    : "text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Desktop Right Actions */}
        <div className="hidden items-center gap-2.5 md:flex">
          <ThemeToggle />
          {user ? (
            <>
              <span className="rounded-xl border border-slate-200/80 bg-slate-50/90 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300">
                {user.businessName}
              </span>
              <Link
                href="/dashboard"
                className="lg-btn-primary inline-flex min-h-9.5 items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold"
              >
                <span>Open Dashboard</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className="lg-btn-secondary inline-flex min-h-9.5 items-center rounded-xl px-3.5 py-2 text-xs font-semibold"
              >
                Sign in
              </Link>
              <Link
                href="/register"
                className="lg-btn-primary inline-flex min-h-9.5 items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold"
              >
                <span>Start Free Audit</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </>
          )}
        </div>

        {/* Mobile Menu Toggle */}
        <div className="flex items-center gap-2 md:hidden">
          <ThemeToggle />
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-controls="public-mobile-nav"
            aria-label={mobileOpen ? "Close website menu" : "Open website menu"}
            className="lg-btn-secondary inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen ? (
        <div
          id="public-mobile-nav"
          className="border-t border-slate-200 bg-white/95 px-4 py-4 backdrop-blur-xl md:hidden dark:border-white/10 dark:bg-[#0B101B]/95"
        >
          <nav aria-label="Mobile" className="flex flex-col gap-1">
            {PUBLIC_NAV_LINKS.map((item) => {
              const active =
                item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  onClick={() => setMobileOpen(false)}
                  className={`rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                    active
                      ? "bg-slate-100 text-slate-950 dark:bg-white/10 dark:text-white"
                      : "text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-white/5"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="mt-4 flex flex-col gap-2 border-t border-slate-200 pt-4 dark:border-white/10">
            {user ? (
              <Link
                href="/dashboard"
                onClick={() => setMobileOpen(false)}
                className="lg-btn-primary inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-sm font-medium"
              >
                <span>Open Dashboard</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  onClick={() => setMobileOpen(false)}
                  className="lg-btn-secondary inline-flex min-h-10 items-center justify-center rounded-xl px-4 py-2 text-sm font-medium"
                >
                  Sign in
                </Link>
                <Link
                  href="/register"
                  onClick={() => setMobileOpen(false)}
                  className="lg-btn-primary inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-sm font-medium"
                >
                  <span>Start Free Audit</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </>
            )}
          </div>
        </div>
      ) : null}
    </header>
  );
}
