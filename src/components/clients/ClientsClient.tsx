"use client";

import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Link2,
  Link2Off,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { CopyChip } from "@/components/ui/CopyChip";
import { EmptyState } from "@/components/ui/EmptyState";
import { KpiCard } from "@/components/ui/KpiCard";
import { SpotlightCard } from "@/components/ui/SpotlightCard";
import { useToast } from "@/components/ui/ToastProvider";
import { validateGstin } from "@/lib/audit/gstin";

export interface ClientSummaryItem {
  id: string;
  name: string;
  gstin: string | null;
  stateCode: string | null;
  contactPerson: string | null;
  email: string | null;
  notes: string;
  portalTokenEnabled?: boolean;
  runCount: number;
  invoiceCount: number;
  flaggedCount: number;
  createdAt: string;
}

interface ClientsClientProps {
  initialClients: ClientSummaryItem[];
}

export function ClientsClient({ initialClients }: ClientsClientProps) {
  const { pushToast } = useToast();
  const [clients, setClients] = useState<ClientSummaryItem[]>(initialClients);
  const [query, setQuery] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<ClientSummaryItem | null>(null);

  // Form state
  const [name, setName] = useState("");
  const [gstin, setGstin] = useState("");
  const [contactPerson, setContactPerson] = useState("");
  const [email, setEmail] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [portalBusyId, setPortalBusyId] = useState<string | null>(null);

  const gstinCheck = useMemo(() => {
    const trimmed = gstin.trim().toUpperCase();
    if (!trimmed) return null;
    return validateGstin(trimmed);
  }, [gstin]);

  const filteredClients = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.gstin ?? "").toLowerCase().includes(q) ||
        (c.contactPerson ?? "").toLowerCase().includes(q)
    );
  }, [clients, query]);

  const totals = useMemo(() => {
    return clients.reduce(
      (acc, c) => {
        acc.runs += c.runCount;
        acc.invoices += c.invoiceCount;
        acc.flagged += c.flaggedCount;
        return acc;
      },
      { runs: 0, invoices: 0, flagged: 0 }
    );
  }, [clients]);

  function openCreateModal() {
    setEditingClient(null);
    setName("");
    setGstin("");
    setContactPerson("");
    setEmail("");
    setNotes("");
    setModalOpen(true);
  }

  function openEditModal(client: ClientSummaryItem) {
    setEditingClient(client);
    setName(client.name);
    setGstin(client.gstin ?? "");
    setContactPerson(client.contactPerson ?? "");
    setEmail(client.email ?? "");
    setNotes(client.notes ?? "");
    setModalOpen(true);
  }

  function applySuggestedCheckDigit() {
    if (!gstinCheck?.expectedCheckDigit) return;
    const normalized = gstin.trim().toUpperCase();
    if (normalized.length === 15) {
      setGstin(`${normalized.slice(0, 14)}${gstinCheck.expectedCheckDigit}`);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      pushToast({ tone: "error", title: "Client business name is required." });
      return;
    }
    if (gstin.trim() && gstinCheck && !gstinCheck.isValid) {
      pushToast({
        tone: "error",
        title: "Invalid Client GSTIN",
        description:
          gstinCheck.reason === "INVALID_CHECKSUM" && gstinCheck.expectedCheckDigit
            ? `Expected check digit "${gstinCheck.expectedCheckDigit}". Click Fix Check Digit.`
            : "Enter a valid 15-character GSTIN or leave blank.",
      });
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        name: name.trim(),
        gstin: gstin.trim() ? gstin.trim().toUpperCase() : null,
        contactPerson: contactPerson.trim() ? contactPerson.trim() : null,
        email: email.trim() ? email.trim() : null,
        notes: notes.trim(),
      };

      const url = editingClient ? `/api/clients/${editingClient.id}` : "/api/clients";
      const method = editingClient ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        client?: ClientSummaryItem;
        error?: { message?: string };
      };

      if (!res.ok || !json.client) {
        pushToast({
          tone: "error",
          title: editingClient ? "Update failed" : "Could not add client",
          description: json.error?.message ?? "Please verify details and try again.",
        });
        return;
      }

      const savedClient = json.client;
      if (editingClient) {
        setClients((prev) =>
          prev.map((c) =>
            c.id === savedClient.id
              ? {
                  ...savedClient,
                  runCount: c.runCount,
                  invoiceCount: c.invoiceCount,
                  flaggedCount: c.flaggedCount,
                }
              : c
          )
        );
        pushToast({
          tone: "success",
          title: `Updated ${savedClient.name}`,
        });
      } else {
        setClients((prev) =>
          [{ ...savedClient, runCount: 0, invoiceCount: 0, flaggedCount: 0 }, ...prev]
        );
        pushToast({
          tone: "success",
          title: `Added client ${savedClient.name}`,
          description: "Ready to run multi-client GST audits.",
        });
      }
      setModalOpen(false);
    } catch {
      pushToast({ tone: "error", title: "Network error while saving client." });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(client: ClientSummaryItem) {
    setDeletingId(client.id);
    try {
      const res = await fetch(`/api/clients/${client.id}`, { method: "DELETE" });
      if (!res.ok) {
        const json = (await res.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        pushToast({
          tone: "error",
          title: "Cannot delete client",
          description: json?.error?.message ?? "Please try again.",
        });
        return;
      }
      setClients((prev) => prev.filter((c) => c.id !== client.id));
      pushToast({
        tone: "info",
        title: `Removed ${client.name}`,
      });
    } catch {
      pushToast({ tone: "error", title: "Failed to delete client." });
    } finally {
      setDeletingId(null);
    }
  }

  async function handleGeneratePortalLink(client: ClientSummaryItem) {
    setPortalBusyId(client.id);
    try {
      const res = await fetch(`/api/clients/${client.id}/portal-token`, {
        method: "POST",
      });
      const json = (await res.json().catch(() => null)) as {
        portalUrl?: string;
        error?: { message?: string };
      } | null;

      if (!res.ok || !json?.portalUrl) {
        pushToast({
          tone: "error",
          title: "Could not create portal link",
          description: json?.error?.message ?? "Please try again.",
        });
        return;
      }

      setClients((prev) =>
        prev.map((c) => (c.id === client.id ? { ...c, portalTokenEnabled: true } : c))
      );

      let copied = false;
      try {
        await navigator.clipboard.writeText(json.portalUrl);
        copied = true;
      } catch {
        // Ignore clipboard failure
      }

      pushToast({
        tone: "success",
        title: copied ? "Magic Portal Link Copied!" : "Magic Portal Link Ready",
        description: copied
          ? `Share with ${client.name} on WhatsApp so bills upload straight to their run.`
          : json.portalUrl,
      });
    } catch {
      pushToast({ tone: "error", title: "Network error creating portal link." });
    } finally {
      setPortalBusyId(null);
    }
  }

  async function handleRevokePortalLink(client: ClientSummaryItem) {
    setPortalBusyId(client.id);
    try {
      const res = await fetch(`/api/clients/${client.id}/portal-token`, {
        method: "DELETE",
      });
      if (!res.ok) {
        pushToast({ tone: "error", title: "Unable to revoke portal link." });
        return;
      }
      setClients((prev) =>
        prev.map((c) => (c.id === client.id ? { ...c, portalTokenEnabled: false } : c))
      );
      pushToast({ tone: "info", title: `Revoked upload link for ${client.name}` });
    } finally {
      setPortalBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Client Workspaces
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Manage CA client GSTINs, segregate audit runs per entity, and validate Place-of-Supply rules automatically.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="lg-btn-primary inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add Client GSTIN
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard label="Managed Clients" value={clients.length} helper="Active CA entities" />
        <KpiCard label="Client Audit Runs" value={totals.runs} helper="Tagged batches" />
        <KpiCard label="Audited Invoices" value={totals.invoices} helper="Across client entities" />
        <KpiCard
          label="Flagged Bills"
          value={totals.flagged}
          tone={totals.flagged > 0 ? "red" : "green"}
          helper="Require CA resolution"
        />
      </div>

      <div className="lg-card flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by client name, GSTIN, or contact..."
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:bg-slate-800"
          />
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Showing {filteredClients.length} of {clients.length} client entities
        </p>
      </div>

      {filteredClients.length === 0 ? (
        <EmptyState
          icon={<Building2 className="h-6 w-6" />}
          title={clients.length === 0 ? "No client entities yet" : "No matching clients"}
          description={
            clients.length === 0
              ? "Add your first SME or enterprise client GSTIN so LedgerGuard auto-checks intra-state vs inter-state GST and segregates reports."
              : "Try clearing your search filter or add a new client GSTIN."
          }
          actionLabel={clients.length === 0 ? undefined : "Clear Search"}
          actionHref={clients.length === 0 ? undefined : "/clients"}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredClients.map((client) => (
            <SpotlightCard
              as="article"
              key={client.id}
              className="flex flex-col justify-between rounded-2xl p-5"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="truncate text-base font-semibold text-slate-900 dark:text-slate-100">
                      {client.name}
                    </h2>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      <CopyChip value={client.gstin} placeholder="No GSTIN" labelPrefix="Copy GSTIN" />
                      {client.stateCode ? (
                        <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          State {client.stateCode}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditModal(client)}
                      aria-label={`Edit ${client.name}`}
                      className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={deletingId === client.id}
                      onClick={() => handleDelete(client)}
                      aria-label={`Delete ${client.name}`}
                      className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50 dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {(client.contactPerson || client.email) && (
                  <p className="mt-3 truncate text-xs text-slate-500 dark:text-slate-400">
                    {[client.contactPerson, client.email].filter(Boolean).join(" • ")}
                  </p>
                )}

                {client.notes ? (
                  <p className="mt-2 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">
                    {client.notes}
                  </p>
                ) : null}
              </div>

              <div className="mt-5 border-t border-slate-100 pt-4 dark:border-slate-800">
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg bg-slate-50 px-2 py-1.5 dark:bg-slate-800/70">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Runs</p>
                    <p className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {client.runCount}
                    </p>
                  </div>
                  <div className="rounded-lg bg-slate-50 px-2 py-1.5 dark:bg-slate-800/70">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Bills</p>
                    <p className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {client.invoiceCount}
                    </p>
                  </div>
                  <div className="rounded-lg bg-slate-50 px-2 py-1.5 dark:bg-slate-800/70">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Flagged</p>
                    <p
                      className={`font-mono text-sm font-semibold ${
                        client.flaggedCount > 0
                          ? "text-rose-600 dark:text-rose-400"
                          : "text-emerald-600 dark:text-emerald-400"
                      }`}
                    >
                      {client.flaggedCount}
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Link
                      href={`/dashboard?clientId=${client.id}`}
                      className="text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                    >
                      Dashboard
                    </Link>
                    <button
                      type="button"
                      disabled={portalBusyId === client.id}
                      onClick={() => handleGeneratePortalLink(client)}
                      title="Generate & copy client WhatsApp upload link"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:border-indigo-300 hover:text-indigo-700 disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300 dark:hover:text-indigo-300"
                    >
                      <Link2 className="h-3 w-3" aria-hidden="true" />
                      <span>{client.portalTokenEnabled ? "New Portal Link" : "Magic Link"}</span>
                    </button>
                    {client.portalTokenEnabled ? (
                      <button
                        type="button"
                        disabled={portalBusyId === client.id}
                        onClick={() => handleRevokePortalLink(client)}
                        title="Revoke active client upload link"
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300"
                      >
                        <Link2Off className="h-3 w-3" aria-hidden="true" />
                        <span>Revoke</span>
                      </button>
                    ) : null}
                  </div>
                  <Link
                    href={`/upload?clientId=${client.id}`}
                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 transition-colors hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300 dark:hover:bg-indigo-900/60"
                  >
                    Start Audit
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </SpotlightCard>
          ))}
        </div>
      )}

      {modalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="client-modal-title"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h2
                id="client-modal-title"
                className="text-lg font-semibold text-slate-900 dark:text-slate-100"
              >
                {editingClient ? "Edit Client Entity" : "Add Client GSTIN"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Legal / Trade Name *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Horizon Retail Traders Pvt Ltd"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Client 15-Digit GSTIN
                </label>
                <input
                  type="text"
                  maxLength={15}
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value.toUpperCase())}
                  placeholder="27AABCH1234F1Z5"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm uppercase text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
                {gstinCheck ? (
                  <div className="mt-1.5 flex items-center justify-between gap-2 text-xs">
                    {gstinCheck.isValid ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Valid Mod-36 GSTIN • {gstinCheck.stateCode} ({gstinCheck.stateName})
                      </span>
                    ) : (
                      <span className="text-rose-600 dark:text-rose-400">
                        {gstinCheck.reason === "INVALID_CHECKSUM" && gstinCheck.expectedCheckDigit
                          ? `Checksum mismatch (expected "${gstinCheck.expectedCheckDigit}")`
                          : `Invalid GSTIN (${gstinCheck.reason})`}
                      </span>
                    )}
                    {!gstinCheck.isValid &&
                    gstinCheck.reason === "INVALID_CHECKSUM" &&
                    gstinCheck.expectedCheckDigit ? (
                      <button
                        type="button"
                        onClick={applySuggestedCheckDigit}
                        className="inline-flex items-center gap-1 rounded bg-indigo-50 px-2 py-0.5 font-medium text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300"
                      >
                        <Sparkles className="h-3 w-3" aria-hidden="true" />
                        Fix Check Digit ({gstinCheck.expectedCheckDigit})
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Contact Person
                  </label>
                  <input
                    type="text"
                    value={contactPerson}
                    onChange={(e) => setContactPerson(e.target.value)}
                    placeholder="Rajesh Mehta"
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Email
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="accounts@client.in"
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Engagement Notes
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Monthly GSTR-2B reconciliation & Tally voucher prep..."
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-indigo-600 dark:hover:bg-indigo-500"
                >
                  {submitting
                    ? "Saving..."
                    : editingClient
                    ? "Save Changes"
                    : "Create Client"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
