import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  detectSupportedMimeType,
  LocalDiskStorage,
  MAX_UPLOAD_BYTES,
  resolveSafeStoragePath,
  sanitizeDownloadFilename,
  StorageValidationError,
  validateInvoiceBinary,
} from "@/lib/storage/storageProvider";

const PDF_BYTES = Buffer.from("%PDF-1.7\n%sample invoice\n", "utf8");
const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

describe("storageProvider security & validation", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    await Promise.all(tempDirs.map((dir) => fs.rm(dir, { recursive: true, force: true })));
    tempDirs.length = 0;
  });

  it("detects valid PDF, PNG, and JPEG magic bytes", () => {
    expect(detectSupportedMimeType(PDF_BYTES)).toBe("application/pdf");
    expect(detectSupportedMimeType(PNG_BYTES)).toBe("image/png");
    expect(detectSupportedMimeType(JPEG_BYTES)).toBe("image/jpeg");
  });

  it("rejects spoofed files, empty files, and oversized binaries", () => {
    const fakePdf = Buffer.from("MZ-executable-disguised-as-pdf", "utf8");
    expect(() => validateInvoiceBinary(fakePdf, "application/pdf")).toThrow(
      StorageValidationError
    );

    expect(() => validateInvoiceBinary(Buffer.alloc(0))).toThrow(StorageValidationError);

    expect(() => validateInvoiceBinary(PDF_BYTES, "image/png")).toThrow(
      StorageValidationError
    );

    const oversized = Buffer.alloc(MAX_UPLOAD_BYTES + 1);
    oversized[0] = 0x25;
    oversized[1] = 0x50;
    expect(() => validateInvoiceBinary(oversized, "application/pdf")).toThrow(/maximum allowed/);
  });

  it("blocks directory traversal attempts", () => {
    const root = path.resolve("/tmp/ledgerguard-storage");
    expect(() => resolveSafeStoragePath(root, "../../etc/passwd")).toThrow(/Path traversal/);
    expect(() => resolveSafeStoragePath(root, "/absolute/path.pdf")).toThrow(/Invalid storage key/);
  });

  it("saves, reads, checks existence, and deletes binaries within isolated user directory", async () => {
    const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "lg-storage-"));
    tempDirs.push(tempRoot);

    const storage = new LocalDiskStorage(tempRoot);
    const key = await storage.save({
      userId: "user_123",
      buffer: PDF_BYTES,
      mimeType: "application/pdf",
    });

    expect(key.startsWith("user_123/")).toBe(true);
    expect(key.endsWith(".pdf")).toBe(true);
    expect(await storage.exists(key)).toBe(true);

    const readBack = await storage.read(key);
    expect(readBack.equals(PDF_BYTES)).toBe(true);

    await storage.delete(key);
    expect(await storage.exists(key)).toBe(false);
  });

  it("sanitizes unsafe filename characters for Content-Disposition", () => {
    expect(sanitizeDownloadFilename('../../evil"bill?.pdf')).toBe(".._.._evil_bill_.pdf");
  });
});
