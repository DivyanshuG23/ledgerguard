"use client";

import {
  ArrowUpRight,
  Bot,
  Loader2,
  MapPin,
  SendHorizontal,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useToast } from "@/components/ui/ToastProvider";
import type { CopilotSuggestedAction } from "@/lib/schemas/api.zod";

interface CopilotChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  routePath?: string;
  suggestedActions?: CopilotSuggestedAction[];
  createdAt?: string;
}

function getContextSummaryForPath(pathname: string): {
  label: string;
  prompts: string[];
} {
  if (pathname.startsWith("/invoices/")) {
    return {
      label: "Inspecting Active Bill",
      prompts: [
        "Is bill mein kya problem hai aur kaise fix karun?",
        "Vendor ko bhejne wala polite dispute summary do",
        "Check GSTIN validity and tax variance on this bill",
      ],
    };
  }
  if (pathname.startsWith("/audit/")) {
    return {
      label: "Analyzing Audit Run Report",
      prompts: [
        "Is run ke saare RED flagged bills explain karo",
        "GSTR-2B aur Bank mismatch resolve karne ka next step batao",
        "How much discrepancy exposure is in this batch?",
      ],
    };
  }
  if (pathname.startsWith("/clients")) {
    return {
      label: "Managing Client Workspaces",
      prompts: [
        "Kaunse clients ke paas Magic Portal active hai?",
        "Kis client ke sabse zyada flagged bills hain?",
        "Explain how to onboard a new client via Magic Link",
      ],
    };
  }
  if (pathname.startsWith("/upload")) {
    return {
      label: "Bulk Upload & PDF Queue",
      prompts: [
        "Multi-page PDF aur SHA-256 duplicate kaise kaam karta hai?",
        "Upload karne ke baad audit status kaunsa step chalega?",
      ],
    };
  }
  return {
    label: "Workspace Cockpit Overview",
    prompts: [
      "Mere workspace aur audit results ko analyze karke batao",
      "Maine abhi tak kya-kya kiya hai? Recent activity dikhao",
      "Kaunse RED bills par mujhe sabse pehle action lena chahiye?",
    ],
  };
}

/**
 * Safely renders lightweight bold markdown (**text**) and line breaks without innerHTML.
 */
function renderSafeCopilotText(text: string) {
  const lines = text.split("\n");
  return lines.map((line, lineIdx) => {
    const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    return (
      <span key={lineIdx} className="block min-h-[1.25rem]">
        {parts.map((part, partIdx) => {
          if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
            return (
              <strong key={partIdx} className="font-semibold text-slate-950 dark:text-white">
                {part.slice(2, -2)}
              </strong>
            );
          }
          if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
            return (
              <code
                key={partIdx}
                className="rounded bg-slate-200/70 px-1 py-0.5 font-mono text-[11px] dark:bg-white/10"
              >
                {part.slice(1, -1)}
              </code>
            );
          }
          return <span key={partIdx}>{part}</span>;
        })}
      </span>
    );
  });
}

export function CopilotWidget({ businessName }: { businessName: string }) {
  const pathname = usePathname();
  const { pushToast } = useToast();
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [open, setOpen] = useState(false);
  const [loadedHistory, setLoadedHistory] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [sending, setSending] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<CopilotChatMessage[]>([]);

  const screenContext = useMemo(() => getContextSummaryForPath(pathname), [pathname]);

  // Global keyboard shortcut Ctrl+/ or Cmd+/
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === "/") {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (e.key === "Escape" && open) {
        setOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  // Load persisted conversation memory on first open
  useEffect(() => {
    if (!open || loadedHistory) return;
    let cancelled = false;

    async function fetchHistory() {
      setLoadingHistory(true);
      try {
        const res = await fetch("/api/copilot");
        const json = (await res.json().catch(() => null)) as {
          messages?: CopilotChatMessage[];
        } | null;
        if (!cancelled && res.ok && Array.isArray(json?.messages)) {
          setMessages(json.messages);
          setLoadedHistory(true);
        }
      } finally {
        if (!cancelled) setLoadingHistory(false);
      }
    }

    void fetchHistory();
    return () => {
      cancelled = true;
    };
  }, [open, loadedHistory]);

  // Auto-scroll to latest message + focus input when opened
  useEffect(() => {
    if (!open) return;
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    window.requestAnimationFrame(() => inputRef.current?.focus());
  }, [open, messages.length]);

  async function sendQuestion(questionText: string) {
    const trimmed = questionText.trim();
    if (!trimmed || sending) return;

    const optimisticId = `temp-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      { id: optimisticId, role: "user", content: trimmed, routePath: pathname },
    ]);
    setInput("");
    setSending(true);

    try {
      const res = await fetch("/api/copilot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: trimmed,
          pathname,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        userMessage?: CopilotChatMessage;
        assistantMessage?: CopilotChatMessage;
        error?: { message?: string };
      } | null;

      if (!res.ok || !json?.assistantMessage) {
        pushToast({
          tone: "error",
          title: "Copilot could not respond",
          description: json?.error?.message ?? "Please try again in a moment.",
        });
        setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
        return;
      }

      setMessages((prev) => [
        ...prev.filter((m) => m.id !== optimisticId),
        ...(json.userMessage ? [json.userMessage] : []),
        json.assistantMessage!,
      ]);
    } catch {
      pushToast({ tone: "error", title: "Network failure contacting Copilot." });
      setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void sendQuestion(input);
  }

  async function handleClearHistory() {
    if (clearing || messages.length === 0) return;
    setClearing(true);
    try {
      const res = await fetch("/api/copilot", { method: "DELETE" });
      if (res.ok) {
        setMessages([]);
        pushToast({ tone: "info", title: "Copilot chat history cleared" });
      }
    } finally {
      setClearing(false);
    }
  }

  return (
    <div className="lg-no-print fixed right-5 bottom-5 z-40">
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open LedgerGuard AI Copilot (Ctrl+/)"
          className="lg-btn-primary group inline-flex items-center gap-2.5 rounded-full px-4 py-3 text-xs font-semibold shadow-xl"
        >
          <span className="relative flex h-6 w-6 items-center justify-center rounded-full bg-indigo-500/25 text-indigo-200">
            <Sparkles className="h-3.5 w-3.5 transition-transform group-hover:scale-110" aria-hidden="true" />
            <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-emerald-400 lg-live-dot" />
          </span>
          <span>Ask Copilot</span>
          <kbd className="hidden rounded border border-white/20 bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-slate-200 sm:inline">
            Ctrl+/
          </kbd>
        </button>
      ) : (
        <section
          role="dialog"
          aria-label="LedgerGuard AI Copilot"
          className="lg-card flex h-[min(78vh,600px)] w-[min(94vw,420px)] flex-col overflow-hidden rounded-2xl shadow-2xl"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-200/80 bg-slate-50/90 px-4 py-3 backdrop-blur-md dark:border-white/[0.08] dark:bg-[#0B101B]">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-indigo-800 text-white shadow-xs">
                <Bot className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2 className="truncate text-xs font-bold tracking-tight text-slate-950 dark:text-white">
                  LedgerGuard AI Copilot
                </h2>
                <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                  Memory Active • {businessName}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              {messages.length > 0 ? (
                <button
                  type="button"
                  disabled={clearing}
                  onClick={handleClearHistory}
                  title="Clear copilot chat memory"
                  aria-label="Clear copilot chat memory"
                  className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-rose-600 dark:hover:bg-white/10 dark:hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close Copilot"
                className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Active Screen Context Strip */}
          <div className="flex items-center justify-between border-b border-slate-200/70 bg-indigo-50/50 px-4 py-1.5 text-[11px] text-indigo-800 dark:border-white/[0.06] dark:bg-indigo-500/10 dark:text-indigo-300">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>{screenContext.label}</span>
            </span>
            <span className="font-mono text-[10px] opacity-80">DB Grounded</span>
          </div>

          {/* Messages Feed */}
          <div className="flex-1 space-y-3 overflow-y-auto bg-[#F7F8FC]/60 p-4 dark:bg-[#060911]">
            {loadingHistory ? (
              <div className="flex items-center justify-center py-10 text-xs text-slate-500 dark:text-slate-400">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                Loading workspace memory...
              </div>
            ) : messages.length === 0 ? (
              <div className="space-y-4 py-2">
                <div className="lg-card rounded-xl p-3.5 text-xs leading-5 text-slate-700 dark:text-slate-300">
                  <p className="font-semibold text-slate-950 dark:text-white">
                    Namaste! Main aapka LedgerGuard Compliance Copilot hoon.
                  </p>
                  <p className="mt-1">
                    Mujhe aapke Clients, Audit Runs, RED/YELLOW flags, GSTR-2B gaps, aur pichhli
                    saari activity yaad hai. Kuch bhi puchho:
                  </p>
                </div>

                <div className="space-y-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Suggested Questions For This Screen
                  </p>
                  {screenContext.prompts.map((promptText) => (
                    <button
                      key={promptText}
                      type="button"
                      onClick={() => void sendQuestion(promptText)}
                      className="lg-btn-secondary block w-full rounded-xl px-3 py-2 text-left text-xs font-medium text-slate-700 hover:text-indigo-700 dark:text-slate-200 dark:hover:text-indigo-300"
                    >
                      {promptText}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                {messages.map((msg) => {
                  const isUser = msg.role === "user";
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
                    >
                      <div
                        className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs leading-5 ${
                          isUser
                            ? "bg-slate-900 text-white dark:bg-indigo-600"
                            : "lg-card text-slate-700 dark:text-slate-200"
                        }`}
                      >
                        {isUser ? msg.content : renderSafeCopilotText(msg.content)}
                      </div>

                      {!isUser && msg.suggestedActions && msg.suggestedActions.length > 0 ? (
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {msg.suggestedActions.map((act, idx) => (
                            <Link
                              key={`${act.href}-${idx}`}
                              href={act.href}
                              onClick={() => setOpen(false)}
                              className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 transition-colors hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25"
                            >
                              <span>{act.label}</span>
                              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                            </Link>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  );
                })}

                {sending ? (
                  <div className="flex items-start">
                    <div className="lg-card inline-flex items-center gap-2 rounded-2xl px-3.5 py-2.5 text-xs text-slate-500 dark:text-slate-400">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600" aria-hidden="true" />
                      <span>Analyzing workspace records...</span>
                    </div>
                  </div>
                ) : null}
              </>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Input Composer */}
          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-2 border-t border-slate-200/80 bg-white px-3 py-2.5 dark:border-white/[0.08] dark:bg-[#0B101B]"
          >
            <input
              ref={inputRef}
              type="text"
              value={input}
              disabled={sending}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about bills, flags, or next steps..."
              className="min-h-9 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-950 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white dark:border-white/10 dark:bg-white/[0.04] dark:text-white dark:focus:border-indigo-400 dark:focus:bg-[#101726]"
            />
            <button
              type="submit"
              disabled={!input.trim() || sending}
              aria-label="Send message to Copilot"
              className="lg-btn-primary inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl disabled:opacity-50"
            >
              <SendHorizontal className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
