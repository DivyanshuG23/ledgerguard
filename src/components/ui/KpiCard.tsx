"use client";

import type { ReactNode } from "react";
import { SpotlightCard } from "@/components/ui/SpotlightCard";

interface KpiCardProps {
  label: string;
  value: string | number;
  helper?: string;
  tone?: "default" | "green" | "yellow" | "red";
  icon?: ReactNode;
  mono?: boolean;
}

const TONE_ACCENT: Record<NonNullable<KpiCardProps["tone"]>, string> = {
  default: "text-slate-950 dark:text-slate-50",
  green: "text-emerald-700 dark:text-emerald-400",
  yellow: "text-amber-700 dark:text-amber-400",
  red: "text-rose-700 dark:text-rose-400",
};

const ICON_CONTAINER_TONE: Record<NonNullable<KpiCardProps["tone"]>, string> = {
  default:
    "border-slate-200/80 bg-slate-50 text-slate-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-400",
  green:
    "border-emerald-200/80 bg-emerald-50/80 text-emerald-600 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-400",
  yellow:
    "border-amber-200/80 bg-amber-50/80 text-amber-600 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-400",
  red: "border-rose-200/80 bg-rose-50/80 text-rose-600 dark:border-rose-500/20 dark:bg-rose-500/10 dark:text-rose-400",
};

export function KpiCard({
  label,
  value,
  helper,
  tone = "default",
  icon,
  mono = true,
}: KpiCardProps) {
  return (
    <SpotlightCard className="rounded-2xl p-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500 dark:text-slate-400">
          {label}
        </p>
        {icon ? (
          <span
            aria-hidden="true"
            className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border ${ICON_CONTAINER_TONE[tone]}`}
          >
            {icon}
          </span>
        ) : null}
      </div>
      <p
        className={`mt-3 text-2xl font-semibold tracking-tight sm:text-[1.65rem] ${TONE_ACCENT[tone]} ${
          mono ? "font-mono tabular-nums" : ""
        }`}
      >
        {value}
      </p>
      {helper ? (
        <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">{helper}</p>
      ) : null}
    </SpotlightCard>
  );
}
