import { ClientsClient, type ClientSummaryItem } from "@/components/clients/ClientsClient";
import { AppShell } from "@/components/layout/AppShell";
import { connectToDatabase } from "@/lib/db";
import { getAuthenticatedAppUser } from "@/lib/serverUser";
import { AuditRunModel } from "@/models/AuditRun";
import { ClientModel } from "@/models/Client";

export const dynamic = "force-dynamic";

export default async function ClientsPage() {
  const user = await getAuthenticatedAppUser();
  await connectToDatabase();

  const [clientDocs, runs] = await Promise.all([
    ClientModel.find({ userId: user.id }).sort({ name: 1 }).lean(),
    AuditRunModel.find({ userId: user.id, clientId: { $ne: null } })
      .select("clientId totalInvoices flaggedCount")
      .lean(),
  ]);

  const statsMap = new Map<
    string,
    { runCount: number; invoiceCount: number; flaggedCount: number }
  >();
  for (const run of runs) {
    const cid = run.clientId?.toString();
    if (!cid) continue;
    const prev = statsMap.get(cid) ?? { runCount: 0, invoiceCount: 0, flaggedCount: 0 };
    prev.runCount += 1;
    prev.invoiceCount += run.totalInvoices;
    prev.flaggedCount += run.flaggedCount;
    statsMap.set(cid, prev);
  }

  const initialClients: ClientSummaryItem[] = clientDocs.map((c) => {
    const id = c._id.toString();
    const stats = statsMap.get(id) ?? { runCount: 0, invoiceCount: 0, flaggedCount: 0 };
    return {
      id,
      name: c.name,
      gstin: c.gstin,
      stateCode: c.stateCode,
      contactPerson: c.contactPerson,
      email: c.email,
      notes: c.notes,
      portalTokenEnabled: Boolean(c.portalTokenEnabled),
      runCount: stats.runCount,
      invoiceCount: stats.invoiceCount,
      flaggedCount: stats.flaggedCount,
      createdAt: c.createdAt.toISOString(),
    };
  });

  return (
    <AppShell user={user}>
      <ClientsClient initialClients={initialClients} />
    </AppShell>
  );
}
