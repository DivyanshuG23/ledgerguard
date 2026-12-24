import {
  DashboardClient,
  type DashboardClientOption,
  type DashboardKpis,
  type DashboardRunItem,
} from "@/components/dashboard/DashboardClient";
import { AppShell } from "@/components/layout/AppShell";
import { connectToDatabase } from "@/lib/db";
import { roundCurrency } from "@/lib/format";
import { getAuthenticatedAppUser } from "@/lib/serverUser";
import { AuditRunModel } from "@/models/AuditRun";
import { ClientModel } from "@/models/Client";

export const dynamic = "force-dynamic";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ clientId?: string }>;
}) {
  const user = await getAuthenticatedAppUser();
  const { clientId } = await searchParams;

  let runs: DashboardRunItem[] = [];
  let clients: DashboardClientOption[] = [];
  let kpis: DashboardKpis = {
    totalRuns: 0,
    totalInvoices: 0,
    verifiedCount: 0,
    warningCount: 0,
    flaggedCount: 0,
    totalDiscrepancyAmount: 0,
  };
  let dbUnavailable = false;

  try {
    await connectToDatabase();
    const [docs, clientDocs] = await Promise.all([
      AuditRunModel.find({ userId: user.id }).sort({ createdAt: -1 }).lean(),
      ClientModel.find({ userId: user.id }).sort({ name: 1 }).select("name gstin").lean(),
    ]);

    clients = clientDocs.map((c) => ({
      id: c._id.toString(),
      name: c.name,
      gstin: c.gstin,
    }));
    const clientNameMap = new Map(clients.map((c) => [c.id, c.name]));

    runs = docs.map((doc) => {
      const cid = doc.clientId ? doc.clientId.toString() : null;
      return {
        id: doc._id.toString(),
        clientId: cid,
        clientName: cid ? clientNameMap.get(cid) ?? null : null,
        title: doc.title,
        financialPeriod: doc.financialPeriod,
        businessGstinSnapshot: doc.businessGstinSnapshot,
        totalInvoices: doc.totalInvoices,
        verifiedCount: doc.verifiedCount,
        warningCount: doc.warningCount,
        flaggedCount: doc.flaggedCount,
        totalTaxableAmount: doc.totalTaxableAmount,
        totalGstAmount: doc.totalGstAmount,
        totalDiscrepancyAmount: doc.totalDiscrepancyAmount,
        status: doc.status,
        createdAt: doc.createdAt.toISOString(),
      };
    });

    kpis = {
      totalRuns: runs.length,
      totalInvoices: runs.reduce((s, r) => s + r.totalInvoices, 0),
      verifiedCount: runs.reduce((s, r) => s + r.verifiedCount, 0),
      warningCount: runs.reduce((s, r) => s + r.warningCount, 0),
      flaggedCount: runs.reduce((s, r) => s + r.flaggedCount, 0),
      totalDiscrepancyAmount: roundCurrency(
        runs.reduce((s, r) => s + r.totalDiscrepancyAmount, 0)
      ),
    };
  } catch {
    dbUnavailable = true;
  }

  return (
    <AppShell user={user}>
      <DashboardClient
        user={user}
        clients={clients}
        initialClientId={clientId ?? ""}
        initialRuns={runs}
        initialKpis={kpis}
        dbUnavailable={dbUnavailable}
      />
    </AppShell>
  );
}
