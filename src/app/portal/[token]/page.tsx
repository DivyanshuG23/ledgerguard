import { ShieldAlert } from "lucide-react";
import Link from "next/link";
import { MagicPortalClient } from "@/components/portal/MagicPortalClient";
import { connectToDatabase } from "@/lib/db";
import { resolvePortalClientByToken } from "@/lib/portal/portalHelper";

export const dynamic = "force-dynamic";

export default async function ClientMagicPortalPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  let resolved: { client: { name: string }; firmName: string } | null = null;
  try {
    await connectToDatabase();
    resolved = await resolvePortalClientByToken(token);
  } catch {
    resolved = null;
  }

  if (!resolved) {
    return (
      <main className="lg-dot-grid flex min-h-screen items-center justify-center bg-[#F7F8FC] px-4 text-slate-950 dark:bg-[#060911] dark:text-slate-100">
        <div className="lg-card max-w-md rounded-2xl p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400">
            <ShieldAlert className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-lg font-bold">Portal Link Invalid or Revoked</h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Ask your Chartered Accountant workspace administrator to generate a fresh upload link.
          </p>
          <Link
            href="/"
            className="lg-btn-secondary mt-6 inline-flex min-h-10 items-center justify-center rounded-xl px-4 py-2 text-sm font-semibold"
          >
            Go to LedgerGuard Home
          </Link>
        </div>
      </main>
    );
  }

  return (
    <MagicPortalClient
      token={token}
      clientName={resolved.client.name}
      firmName={resolved.firmName}
    />
  );
}
