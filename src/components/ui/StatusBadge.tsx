import { AlertTriangle, CheckCircle2, OctagonAlert } from "lucide-react";
import type { AuditStatus } from "@/lib/schemas/invoice.zod";

interface StatusBadgeProps {
  status: AuditStatus;
  compact?: boolean;
}

const STATUS_META: Record<
  AuditStatus,
  {
    label: string;
    shortLabel: string;
    classes: string;
    dotClasses: string;
    pulse: boolean;
    Icon: typeof CheckCircle2;
  }
> = {
  GREEN: {
    label: "Verified",
    shortLabel: "GREEN",
    classes:
      "border-emerald-200/90 bg-emerald-50/90 text-emerald-800 shadow-[inset_0_1px_0_rgba(255,255,255,0.6)] dark:border-emerald-500/25 dark:bg-emerald-500/12 dark:text-emerald-300 dark:shadow-none",
    dotClasses: "bg-emerald-500",
    pulse: false,
    Icon: CheckCircle2,
  },
  YELLOW: {
    label: "Review Needed",
    shortLabel: "YELLOW",
    classes:
      "border-amber-200/90 bg-amber-50/90 text-amber-800 shadow-[inset_0_1px_0_rgba(255,255,255,0.6)] dark:border-amber-500/25 dark:bg-amber-500/12 dark:text-amber-300 dark:shadow-none",
    dotClasses: "bg-amber-500",
    pulse: true,
    Icon: AlertTriangle,
  },
  RED: {
    label: "Flagged",
    shortLabel: "RED",
    classes:
      "border-rose-200/90 bg-rose-50/90 text-rose-800 shadow-[inset_0_1px_0_rgba(255,255,255,0.6)] dark:border-rose-500/30 dark:bg-rose-500/14 dark:text-rose-300 dark:shadow-none",
    dotClasses: "bg-rose-500",
    pulse: true,
    Icon: OctagonAlert,
  },
};

export function StatusBadge({ status, compact = false }: StatusBadgeProps) {
  const meta = STATUS_META[status];
  const Icon = meta.Icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors ${meta.classes}`}
    >
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 rounded-full ${meta.dotClasses} ${
          meta.pulse ? "lg-live-dot" : ""
        }`}
      />
      <Icon className="h-3 w-3 shrink-0 opacity-85" aria-hidden="true" />
      <span>{compact ? meta.shortLabel : meta.label}</span>
    </span>
  );
}
