import { describe, expect, it } from "vitest";
import { AuditRunModel, InvoiceModel, UserModel } from "@/models";

describe("Mongoose model schemas and indexes", () => {
  it("uses expected collection names", () => {
    expect(UserModel.collection.collectionName).toBe("users");
    expect(AuditRunModel.collection.collectionName).toBe("audit_runs");
    expect(InvoiceModel.collection.collectionName).toBe("invoices");
  });

  it("defines unique email index on UserModel", () => {
    const indexes = UserModel.schema.indexes();
    const emailIndex = indexes.find(([fields]) => fields.email === 1);
    expect(emailIndex).toBeDefined();
    expect(emailIndex?.[1].unique).toBe(true);
  });

  it("defines NON-UNIQUE duplicate lookup indexes on InvoiceModel so RED duplicates can be persisted", () => {
    const indexes = InvoiceModel.schema.indexes();

    const fileHashIndex = indexes.find(
      ([fields]) => fields.userId === 1 && fields.fileHash === 1
    );
    expect(fileHashIndex).toBeDefined();
    expect(fileHashIndex?.[1].unique).not.toBe(true);

    const logicalDupIndex = indexes.find(
      ([fields]) =>
        fields.userId === 1 &&
        fields["extractedData.vendorGstin"] === 1 &&
        fields["extractedData.normalizedInvoiceNumber"] === 1
    );
    expect(logicalDupIndex).toBeDefined();
    expect(logicalDupIndex?.[1].unique).not.toBe(true);

    const reportFilterIndex = indexes.find(
      ([fields]) => fields.auditRunId === 1 && fields.auditStatus === 1
    );
    expect(reportFilterIndex).toBeDefined();
  });
});
