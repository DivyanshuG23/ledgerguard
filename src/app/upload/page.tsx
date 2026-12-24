import { isValidObjectId } from "mongoose";
import { AppShell } from "@/components/layout/AppShell";
import { BulkUploadClient, type UploadClientOption } from "@/components/upload/BulkUploadClient";
import { connectToDatabase } from "@/lib/db";
import { getAuthenticatedAppUser } from "@/lib/serverUser";
import { AuditRunModel } from "@/models/AuditRun";
import { ClientModel } from "@/models/Client";

export const dynamic = "force-dynamic";

export default async function UploadPage({
  searchParams,
}: {
  searchParams: Promise<{ runId?: string; clientId?: string }>;
}) {
  const user = await getAuthenticatedAppUser();
  const { runId, clientId } = await searchParams;

  let initialRunId: string | undefined;
  let initialRunTitle: string | undefined;
  let initialClientId: string | undefined;
  let clients: UploadClientOption[] = [];

  try {
    await connectToDatabase();
    const clientDocs = await ClientModel.find({ userId: user.id })
      .sort({ name: 1 })
      .select("name gstin")
      .lean();
    clients = clientDocs.map((c) => ({
      id: c._id.toString(),
      name: c.name,
      gstin: c.gstin,
    }));

    if (clientId && isValidObjectId(clientId)) {
      if (clients.some((c) => c.id === clientId)) {
        initialClientId = clientId;
      }
    }

    if (runId && isValidObjectId(runId)) {
      const run = await AuditRunModel.findOne({ _id: runId, userId: user.id })
        .select("title clientId")
        .lean();
      if (run) {
        initialRunId = run._id.toString();
        initialRunTitle = run.title;
        if (run.clientId) {
          initialClientId = run.clientId.toString();
        }
      }
    }
  } catch {
    // Ignore invalid lookup and start fresh run form
  }

  return (
    <AppShell user={user}>
      <BulkUploadClient
        user={user}
        clients={clients}
        initialClientId={initialClientId}
        initialRunId={initialRunId}
        initialRunTitle={initialRunTitle}
      />
    </AppShell>
  );
}
