"use client";

import {
  Activity,
  ArrowUpRight,
  Building2,
  Download,
  FileCheck2,
  FolderKanban,
  Search,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { EmptyState } from "@/components/ui/EmptyState";
import { formatDateTimeIST } from "@/lib/format";
import type { AuditLogEntityType } from "@/models/AuditLog";

export interface ActivityLogItem {
  id: string;
  clientId: string | null;
  clientName: string | null;
  entityType: AuditLogEntityType;
  entityId: string | null;
  action: string;
  summary: string;
  createdAt: string;
}

interface ActivityClientProps {
  logs: ActivityLogItem[];
}

const ENTITY_FILTERS: Array<{ value: "ALL" | AuditLogEntityType; label: string }> = [
  { value: "ALL", label: "All Events" },
  { value: "AUDIT_RUN", label: "Audit Runs" },
  { value: "INVOICE", label: "Invoices" },
  { value: "CLIENT", label: "Clients" },
  { value: "EXPORT", label: "Exports" },
  { value: "AUTH", label: "Security & Demo" },
];

const ENTITY_STYLE: Record<
  AuditLogEntityType,
  { badge: string; Icon: typeof Activity }
> = {
  AUDIT_RUN: {
    badge:
      "border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-900/70 dark:bg-indigo-950/60 dark:text-indigo-300",
    Icon: FolderKanban,
  },
  INVOICE: {
    badge:
      "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/70 dark:bg-emerald-950/60 dark:text-emerald-300",
    Icon: FileCheck2,
  },
  CLIENT: {
    badge:
      "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900/70 dark:bg-amber-950/60 dark:text-amber-300",
    Icon: Building2,
  },
  EXPORT: {
    badge:
      "border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300",
    Icon: Download,
  },
  AUTH: {
    badge:
      "border-purple-200 bg-purple-50 text-purple-700 dark:border-purple-900/70 dark:bg-purple-950/60 dark:text-purple-300",
    Icon: ShieldCheck,
  },
};

function getEntityHref(log: ActivityLogItem): string | null {
  if (!log.entityId) return null;
  if (log.entityType === "AUDIT_RUN" || log.entityType === "EXPORT") {
    return `/audit/${log.entityId}`;
  }
  if (log.entityType === "INVOICE") {
    return `/invoices/${log.entityId}`;
  }
  if (log.entityType === "CLIENT") {
    return "/clients";
  }
  return null;
}

export function ActivityClient({ logs }: ActivityClientProps) {
  const [entityFilter, setEntityFilter] = useState<"ALL" | AuditLogEntityType>("ALL");
  const [search, setSearch] = useState("");

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((log) => {
      if (entityFilter !== "ALL" && log.entityType !== entityFilter) {
        return false;
      }
      if (!q) return true;
      return (
        log.summary.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q) ||
        (log.clientName ?? "").toLowerCase().includes(q)
      );
    });
  }, [logs, entityFilter, search]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Compliance Activity Trail
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Immutable log of invoice uploads, manual CA overrides, GSTR-2B reconciliations, client changes, and Tally exports.
        </p>
      </div>

      <div className="lg-card flex flex-col gap-3 rounded-2xl p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {ENTITY_FILTERS.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => setEntityFilter(item.value)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                entityFilter === item.value
                  ? "bg-slate-900 text-white dark:bg-indigo-600"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="relative w-full lg:w-72">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search audit trail..."
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:bg-slate-800"
          />
        </div>
      </div>

      {filteredLogs.length === 0 ? (
        <EmptyState
          icon={<Activity className="h-6 w-6" />}
          title="No compliance events yet"
          description="Actions such as creating audit runs, resolving invoice flags, reconciling GSTR-2B, or exporting Tally XML will appear here automatically."
          actionLabel="Start New Audit"
          actionHref="/upload"
        />
      ) : (
        <div className="lg-card divide-y divide-slate-200/80 overflow-hidden rounded-2xl dark:divide-white/[0.06]">
          {filteredLogs.map((log) => {
            const style = ENTITY_STYLE[log.entityType];
            const Icon = style.Icon;
            const href = getEntityHref(log);

            return (
              <div
                key={log.id}
                className="lg-table-row flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-start gap-3">
                  <span
                    className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${style.badge}`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        {log.action}
                      </span>
                      {log.clientName ? (
                        <span className="rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                          {log.clientName}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1 text-sm text-slate-900 dark:text-slate-100">{log.summary}</p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {formatDateTimeIST(log.createdAt)}
                    </p>
                  </div>
                </div>
                {href ? (
                  <Link
                    href={href}
                    className="inline-flex shrink-0 items-center gap-1 self-start rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 sm:self-center dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    Open
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
