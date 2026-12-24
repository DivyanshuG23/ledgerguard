import { AppShell } from "@/components/layout/AppShell";
import { VendorsClient } from "@/components/vendors/VendorsClient";
import {
  computeVendorDirectory,
  type AnalyticsInvoiceInput,
} from "@/lib/audit/analyticsService";
import { connectToDatabase } from "@/lib/db";
import { getAuthenticatedAppUser } from "@/lib/serverUser";
import { InvoiceModel } from "@/models/Invoice";

export const dynamic = "force-dynamic";

export default async function VendorsPage() {
  const user = await getAuthenticatedAppUser();
  await connectToDatabase();

  const docs = await InvoiceModel.find({ userId: user.id })
    .select(
      "auditStatus flags createdAt extractedData.vendorName extractedData.vendorGstin extractedData.invoiceDate extractedData.taxableAmount extractedData.cgst extractedData.sgst extractedData.igst extractedData.cess extractedData.totalAmount"
    )
    .lean();

  const inputs: AnalyticsInvoiceInput[] = docs.map((doc) => ({
    id: doc._id.toString(),
    auditStatus: doc.auditStatus,
    flags: doc.flags,
    createdAt: doc.createdAt,
    extractedData: doc.extractedData,
  }));

  const vendors = computeVendorDirectory(inputs);

  return (
    <AppShell user={user}>
      <VendorsClient vendors={vendors} />
    </AppShell>
  );
}
