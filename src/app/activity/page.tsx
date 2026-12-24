import { ActivityClient, type ActivityLogItem } from "@/components/activity/ActivityClient";
import { AppShell } from "@/components/layout/AppShell";
import { connectToDatabase } from "@/lib/db";
import { getAuthenticatedAppUser } from "@/lib/serverUser";
import { AuditLogModel } from "@/models/AuditLog";
import { ClientModel } from "@/models/Client";

export const dynamic = "force-dynamic";

export default async function ActivityPage() {
  const user = await getAuthenticatedAppUser();
  await connectToDatabase();

  const [logDocs, clients] = await Promise.all([
    AuditLogModel.find({ userId: user.id }).sort({ createdAt: -1 }).limit(100).lean(),
    ClientModel.find({ userId: user.id }).select("name").lean(),
  ]);

  const clientNameMap = new Map(clients.map((c) => [c._id.toString(), c.name]));

  const logs: ActivityLogItem[] = logDocs.map((log) => {
    const clientId = log.clientId ? log.clientId.toString() : null;
    return {
      id: log._id.toString(),
      clientId,
      clientName: clientId ? clientNameMap.get(clientId) ?? null : null,
      entityType: log.entityType,
      entityId: log.entityId,
      action: log.action,
      summary: log.summary,
      createdAt: log.createdAt.toISOString(),
    };
  });

  return (
    <AppShell user={user}>
      <ActivityClient logs={logs} />
    </AppShell>
  );
}
