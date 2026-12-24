"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";

interface CopyChipProps {
  value: string | null | undefined;
  placeholder?: string;
  labelPrefix?: string;
}

export function CopyChip({
  value,
  placeholder = "Missing",
  labelPrefix = "Copy",
}: CopyChipProps) {
  const [copied, setCopied] = useState(false);

  if (!value) {
    return (
      <span className="inline-flex items-center rounded-md border border-dashed border-slate-300 bg-slate-50/70 px-2 py-0.5 font-mono text-[11px] text-slate-400 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-500">
        {placeholder}
      </span>
    );
  }

  async function handleCopy() {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard unavailable in restricted contexts
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={`${labelPrefix} ${value}`}
      className="inline-flex items-center gap-1.5 rounded-md border border-slate-200/90 bg-slate-50/90 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-700 transition-all hover:border-indigo-300 hover:bg-indigo-50/70 hover:text-indigo-950 active:scale-[0.97] dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-200 dark:hover:border-indigo-500/40 dark:hover:bg-indigo-500/15 dark:hover:text-indigo-200"
    >
      <span>{value}</span>
      {copied ? (
        <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
      ) : (
        <Copy className="h-3 w-3 text-slate-400" aria-hidden="true" />
      )}
      <span className="visually-hidden" aria-live="polite">
        {copied ? "Copied to clipboard" : ""}
      </span>
    </button>
  );
}
