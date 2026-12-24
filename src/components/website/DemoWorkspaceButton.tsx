"use client";

import { Loader2, Play } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useToast } from "@/components/ui/ToastProvider";

export function DemoWorkspaceButton({
  label = "Launch Live Demo CA Workspace",
  variant = "secondary",
}: {
  label?: string;
  variant?: "primary" | "secondary";
}) {
  const router = useRouter();
  const { pushToast } = useToast();
  const [loading, setLoading] = useState(false);

  async function handleLaunchDemo() {
    setLoading(true);
    try {
      const res = await fetch("/api/auth/demo", { method: "POST" });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        pushToast({
          tone: "error",
          title: "Demo launch failed",
          description: json?.error?.message ?? "Ensure MongoDB is connected.",
        });
        return;
      }

      pushToast({
        tone: "success",
        title: "Demo CA Workspace Ready",
        description: "Loaded 2 Indian clients, 2 audit runs, and sample PDF bills.",
      });
      router.push(json.redirectTo ?? "/dashboard");
      router.refresh();
    } catch {
      pushToast({
        tone: "error",
        title: "Network error",
        description: "Could not start demo workspace.",
      });
    } finally {
      setLoading(false);
    }
  }

  const classes =
    variant === "primary"
      ? "lg-btn-primary"
      : "lg-btn-secondary hover:border-indigo-300 dark:hover:border-indigo-500/40";

  return (
    <button
      type="button"
      onClick={handleLaunchDemo}
      disabled={loading}
      className={`group inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold disabled:opacity-60 ${classes}`}
    >
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      ) : (
        <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-indigo-500/15 text-indigo-600 transition-transform group-hover:scale-110 dark:bg-indigo-400/20 dark:text-indigo-300">
          <Play className="h-3 w-3 fill-current" aria-hidden="true" />
        </span>
      )}
      <span>{loading ? "Preparing Demo..." : label}</span>
    </button>
  );
}
