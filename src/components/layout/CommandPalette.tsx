"use client";

import {
  Activity,
  ArrowRight,
  BarChart3,
  Briefcase,
  Building2,
  FileUp,
  LayoutDashboard,
  Search,
  Settings,
  Sparkles,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

interface CommandItem {
  id: string;
  label: string;
  description: string;
  href: string;
  keywords: string;
  Icon: typeof LayoutDashboard;
}

const COMMANDS: CommandItem[] = [
  {
    id: "dashboard",
    label: "Compliance Dashboard",
    description: "Audit KPIs, status distribution donut, and recent audit runs",
    href: "/dashboard",
    keywords: "dashboard workspace kpi runs",
    Icon: LayoutDashboard,
  },
  {
    id: "clients",
    label: "Client Workspaces",
    description: "Manage multiple CA client businesses and GSTIN profiles",
    href: "/clients",
    keywords: "clients firms multi client gstin",
    Icon: Briefcase,
  },
  {
    id: "upload",
    label: "New Bulk Upload Audit",
    description: "Drag & drop PDFs or bill photos into the concurrent audit queue",
    href: "/upload",
    keywords: "upload pdf image scan new run",
    Icon: FileUp,
  },
  {
    id: "vendors",
    label: "Vendor Compliance Directory",
    description: "Supplier risk scorecards, GSTIN validity, and spend ledger",
    href: "/vendors",
    keywords: "suppliers vendors gstin risk",
    Icon: Building2,
  },
  {
    id: "analytics",
    label: "GST & ITC Analytics",
    description: "Claimable vs blocked ITC, CGST/SGST/IGST mix, and rule trends",
    href: "/analytics",
    keywords: "charts itc tax trends reports",
    Icon: BarChart3,
  },
  {
    id: "activity",
    label: "Compliance Activity Log",
    description: "Immutable timeline of runs, overrides, reconciliations, and exports",
    href: "/activity",
    keywords: "audit trail logs history events",
    Icon: Activity,
  },
  {
    id: "settings",
    label: "Workspace & Rule Settings",
    description: "Configure Business GSTIN, rule tolerances, and runtime health",
    href: "/settings",
    keywords: "gstin profile config thresholds",
    Icon: Settings,
  },
  {
    id: "home",
    label: "Website Home & Live Sandbox",
    description: "Main LedgerGuard website with 5 sections and interactive engine",
    href: "/",
    keywords: "website home landing demo sandbox",
    Icon: Sparkles,
  },
  {
    id: "rules",
    label: "11 GST Rules & GSTIN Validator",
    description: "Public Mod-36 GSTIN checker and complete deterministic rule matrix",
    href: "/rules",
    keywords: "rules gstin checksum tool",
    Icon: Sparkles,
  },
];

export function CommandPalette() {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [query, setQuery] = useState("");

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (dialogRef.current?.open) {
          dialogRef.current.close();
        } else {
          setQuery("");
          dialogRef.current?.showModal();
          window.requestAnimationFrame(() => inputRef.current?.focus());
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return COMMANDS;
    return COMMANDS.filter(
      (cmd) =>
        cmd.label.toLowerCase().includes(q) ||
        cmd.description.toLowerCase().includes(q) ||
        cmd.keywords.toLowerCase().includes(q)
    );
  }, [query]);

  function openPalette() {
    setQuery("");
    dialogRef.current?.showModal();
    window.requestAnimationFrame(() => inputRef.current?.focus());
  }

  function navigateTo(href: string) {
    dialogRef.current?.close();
    router.push(href);
  }

  return (
    <>
      <button
        type="button"
        onClick={openPalette}
        className="flex min-h-9 w-full items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
      >
        <span className="inline-flex items-center gap-2">
          <Search className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
          <span>Quick jump...</span>
        </span>
        <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
          Ctrl K
        </kbd>
      </button>

      <dialog
        ref={dialogRef}
        aria-labelledby="cmd-palette-title"
        onClick={(e) => {
          if (e.target === dialogRef.current) {
            dialogRef.current?.close();
          }
        }}
        className="m-auto w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white p-0 shadow-2xl dark:border-slate-800 dark:bg-slate-950"
      >
        <h2 id="cmd-palette-title" className="visually-hidden">
          Quick navigation command palette
        </h2>

        <div className="flex items-center gap-2.5 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <Search className="h-4 w-4 text-slate-400" aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && filtered[0]) {
                e.preventDefault();
                navigateTo(filtered[0].href);
              }
            }}
            placeholder="Jump to page or workflow..."
            className="w-full bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-400 dark:text-slate-100"
          />
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            className="rounded border border-slate-200 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            ESC
          </button>
        </div>

        <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto p-2 dark:divide-slate-900">
          {filtered.length === 0 ? (
            <li className="px-3 py-6 text-center text-xs text-slate-500">
              No matching workspace pages found.
            </li>
          ) : (
            filtered.map((cmd) => {
              const Icon = cmd.Icon;
              return (
                <li key={cmd.id}>
                  <button
                    type="button"
                    onClick={() => navigateTo(cmd.href)}
                    className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-slate-100 dark:hover:bg-slate-900"
                  >
                    <div className="flex items-center gap-3">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <div>
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          {cmd.label}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {cmd.description}
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                  </button>
                </li>
              );
            })
          )}
        </ul>
      </dialog>
    </>
  );
}
