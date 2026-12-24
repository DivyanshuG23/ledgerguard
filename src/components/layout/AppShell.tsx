"use client";

import {
  Activity,
  BarChart3,
  Bell,
  Briefcase,
  Building2,
  FileUp,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { CommandPalette } from "@/components/layout/CommandPalette";
import { CopilotWidget } from "@/components/copilot/CopilotWidget";
import { ThemeToggle } from "@/components/ui/ThemeProvider";
import { GST_STATE_CODES } from "@/lib/audit/gstin";

export interface AppShellUser {
  id: string;
  name: string;
  email: string;
  role: "admin" | "accountant";
  businessName: string;
  businessGstin: string | null;
}

interface AppShellProps {
  user: AppShellUser;
  children: ReactNode;
}

const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard", Icon: LayoutDashboard },
  { href: "/clients", label: "Clients", Icon: Briefcase },
  { href: "/upload", label: "Bulk Upload Audit", Icon: FileUp },
  { href: "/vendors", label: "Vendor Compliance", Icon: Building2 },
  { href: "/analytics", label: "GST & ITC Analytics", Icon: BarChart3 },
  { href: "/activity", label: "Activity Log", Icon: Activity },
  { href: "/settings", label: "Workspace Settings", Icon: Settings },
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0) return "LG";
  if (parts.length === 1) return (parts[0]?.slice(0, 2) ?? "LG").toUpperCase();
  return `${parts[0]?.[0] ?? ""}${parts[parts.length - 1]?.[0] ?? ""}`.toUpperCase();
}

export function AppShell({ user, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const stateCode = user.businessGstin?.slice(0, 2) ?? null;
  const stateName = stateCode ? GST_STATE_CODES[stateCode] ?? null : null;

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/");
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#F7F8FC] dark:bg-[#060911] lg:flex-row">
      <a href="#main-content" className="skip-link visually-hidden">
        Skip to main content
      </a>

      {/* Mobile Header */}
      <header className="flex items-center justify-between border-b border-slate-200/80 bg-white/90 px-4 py-3 backdrop-blur-lg dark:border-white/[0.07] dark:bg-[#060911]/90 lg:hidden">
        <Link href="/" className="flex items-center gap-2 font-semibold text-slate-950 dark:text-white">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-slate-900 to-indigo-950 text-white dark:from-indigo-500 dark:to-indigo-700">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          </div>
          <span>LedgerGuard</span>
        </Link>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav-drawer"
            aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
            className="lg-btn-secondary inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </header>

      {/* Sidebar Rail */}
      <aside
        id="mobile-nav-drawer"
        className={`${
          mobileOpen ? "flex" : "hidden"
        } w-full flex-col justify-between border-b border-slate-200/80 bg-white/95 p-4 backdrop-blur-xl dark:border-white/[0.07] dark:bg-[#090D16] lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:border-r lg:border-b-0`}
      >
        <div className="overflow-y-auto">
          <Link
            href="/"
            className="group hidden items-center gap-2.5 px-2 py-1.5 text-slate-950 dark:text-white lg:flex"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-slate-900 to-indigo-950 text-white shadow-xs ring-1 ring-white/15 transition-transform group-hover:scale-105 dark:from-indigo-500 dark:to-indigo-700">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <span className="block text-sm font-semibold tracking-tight">LedgerGuard</span>
              <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                CA Cockpit v2
              </span>
            </div>
          </Link>

          <div className="mt-2 lg:mt-4">
            <CommandPalette />
          </div>

          <nav aria-label="Primary" className="mt-4">
            <ul className="space-y-1">
              {NAV_ITEMS.map(({ href, label, Icon }) => {
                const isActive =
                  href === "/dashboard"
                    ? pathname === "/dashboard" ||
                      pathname.startsWith("/audit/") ||
                      pathname.startsWith("/invoices/")
                    : pathname.startsWith(href);

                return (
                  <li key={href}>
                    <Link
                      href={href}
                      aria-current={isActive ? "page" : undefined}
                      onClick={() => setMobileOpen(false)}
                      className={`group relative flex min-h-9.5 items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-medium transition-all duration-150 ${
                        isActive
                          ? "border border-indigo-200/80 bg-indigo-50/80 text-indigo-950 shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200 dark:shadow-none"
                          : "border border-transparent text-slate-600 hover:translate-x-0.5 hover:bg-slate-100/80 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-white/[0.05] dark:hover:text-slate-100"
                      }`}
                    >
                      {isActive ? (
                        <span
                          aria-hidden="true"
                          className="absolute inset-y-2 left-0 w-1 rounded-r bg-indigo-600 dark:bg-indigo-400"
                        />
                      ) : null}
                      <Icon
                        className={`h-4 w-4 shrink-0 transition-colors ${
                          isActive
                            ? "text-indigo-600 dark:text-indigo-400"
                            : "text-slate-400 group-hover:text-slate-700 dark:text-slate-500 dark:group-hover:text-slate-200"
                        }`}
                        aria-hidden="true"
                      />
                      <span>{label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className="mt-4 space-y-1 border-t border-slate-100 pt-3 dark:border-slate-800">
            <Link
              href="/"
              onClick={() => setMobileOpen(false)}
              className="flex min-h-9 items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-900 dark:hover:text-slate-100"
            >
              <Sparkles className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <span>Website Home (/)</span>
            </Link>
            <div className="flex gap-2 px-3 pt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              <Link href="/features" className="hover:text-slate-900 hover:underline dark:hover:text-slate-100">
                Features
              </Link>
              <span>•</span>
              <Link href="/rules" className="hover:text-slate-900 hover:underline dark:hover:text-slate-100">
                GST Rules
              </Link>
              <span>•</span>
              <Link href="/pricing" className="hover:text-slate-900 hover:underline dark:hover:text-slate-100">
                Pricing
              </Link>
            </div>
          </div>
        </div>

        <div className="mt-4 space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2.5">
              <div
                aria-hidden="true"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-900 font-mono text-xs font-semibold text-white dark:bg-blue-600"
              >
                {getInitials(user.name)}
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {user.name}
                </p>
                <p className="truncate text-[11px] text-slate-500 capitalize dark:text-slate-400">
                  {user.role}
                </p>
              </div>
            </div>

            <div className="mt-2.5 border-t border-slate-200 pt-2 dark:border-slate-800">
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-800 dark:text-slate-200">
                <Building2 className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
                <span className="truncate">{user.businessName}</span>
              </div>
              <p className="mt-1 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                {user.businessGstin ?? "GSTIN not configured"}
              </p>
              {stateName ? (
                <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                  {stateName} ({stateCode})
                </p>
              ) : null}
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="flex min-h-9.5 w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{loggingOut ? "Signing out..." : "Sign out"}</span>
          </button>
        </div>
      </aside>

      {/* Main Content + Top SaaS Bar + Footer */}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="lg-no-print sticky top-0 z-20 hidden items-center justify-between border-b border-slate-200/80 bg-white/80 px-8 py-2.5 backdrop-blur-xl dark:border-white/[0.07] dark:bg-[#060911]/80 lg:flex">
          <div className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-400">
            <span className="h-2 w-2 rounded-full bg-emerald-500 lg-live-dot" aria-hidden="true" />
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {user.businessName}
            </span>
            <span className="text-slate-300 dark:text-slate-700">/</span>
            <span className="rounded-full border border-slate-200/80 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300">
              Deterministic GST + GSTR-2B + Tally XML
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/activity"
              aria-label="Open compliance activity log"
              className="lg-btn-secondary inline-flex min-h-9 min-w-9 items-center justify-center rounded-xl text-slate-600 dark:text-slate-300"
            >
              <Bell className="h-4 w-4" aria-hidden="true" />
            </Link>
            <ThemeToggle />
            <Link
              href="/upload"
              className="lg-btn-primary inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold"
            >
              <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
              <span>New Audit</span>
            </Link>
          </div>
        </div>

        <main id="main-content" tabIndex={-1} className="lg-animate-in flex-1 px-4 py-6 sm:px-8 sm:py-8">
          <div className="mx-auto max-w-7xl">{children}</div>
        </main>
      </div>

      <CopilotWidget businessName={user.businessName} />
    </div>
  );
}
