import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/db";
import { getEnv } from "@/lib/env";

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

export type SupportedMimeType = "application/pdf" | "image/jpeg" | "image/png";

const MIME_TO_EXT: Readonly<Record<SupportedMimeType, string>> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
};

export class StorageValidationError extends Error {
  public readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "StorageValidationError";
    this.statusCode = statusCode;
  }
}

/**
 * Inspects file header magic bytes to determine the real binary file type,
 * preventing disguised executables or arbitrary uploads.
 */
export function detectSupportedMimeType(buffer: Buffer): SupportedMimeType | null {
  if (buffer.length < 4) return null;

  // PDF: "%PDF-" (25 50 44 46 2D)
  if (
    buffer.length >= 5 &&
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46 &&
    buffer[4] === 0x2d
  ) {
    return "application/pdf";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }

  return null;
}

/**
 * Validates size, magic-byte signature, and declared MIME compatibility.
 */
export function validateInvoiceBinary(
  buffer: Buffer,
  declaredMimeType?: string
): SupportedMimeType {
  if (buffer.length === 0) {
    throw new StorageValidationError("Uploaded file is empty.", 400);
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new StorageValidationError(
      `File exceeds the maximum allowed size of ${MAX_UPLOAD_BYTES / (1024 * 1024)} MB.`,
      413
    );
  }

  const detectedMime = detectSupportedMimeType(buffer);
  if (!detectedMime) {
    throw new StorageValidationError(
      "Unsupported file content. Only valid PDF, JPEG, and PNG files are accepted.",
      422
    );
  }

  if (
    declaredMimeType &&
    declaredMimeType !== "application/octet-stream" &&
    declaredMimeType !== detectedMime
  ) {
    // Allow image/jpg alias commonly sent by older browsers
    const normalizedDeclared =
      declaredMimeType === "image/jpg" ? "image/jpeg" : declaredMimeType;
    if (normalizedDeclared !== detectedMime) {
      throw new StorageValidationError(
        `File content (${detectedMime}) does not match declared type (${declaredMimeType}).`,
        422
      );
    }
  }

  return detectedMime;
}

/**
 * Resolves a storage key within rootDir and blocks directory traversal.
 */
export function resolveSafeStoragePath(rootDir: string, storageKey: string): string {
  if (!storageKey || storageKey.includes("\0") || path.isAbsolute(storageKey)) {
    throw new StorageValidationError("Invalid storage key.", 400);
  }

  const resolvedRoot = path.resolve(rootDir);
  const resolvedTarget = path.resolve(resolvedRoot, storageKey);

  if (
    resolvedTarget !== resolvedRoot &&
    !resolvedTarget.startsWith(`${resolvedRoot}${path.sep}`)
  ) {
    throw new StorageValidationError("Path traversal attempt blocked.", 403);
  }

  return resolvedTarget;
}

export function sanitizeDownloadFilename(fileName: string): string {
  const cleaned = fileName
    .replace(/[/\\?%*:|"<>]/g, "_")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length > 0 ? cleaned.slice(0, 120) : "invoice";
}

export interface SaveBinaryInput {
  userId: string;
  buffer: Buffer;
  mimeType: SupportedMimeType;
}

export interface StorageProvider {
  save(input: SaveBinaryInput): Promise<string>;
  read(storageKey: string): Promise<Buffer>;
  delete(storageKey: string): Promise<void>;
  exists(storageKey: string): Promise<boolean>;
}

export class LocalDiskStorage implements StorageProvider {
  private readonly rootDir: string;

  constructor(rootDir?: string) {
    this.rootDir = path.resolve(rootDir ?? getEnv().STORAGE_LOCAL_DIR);
  }

  async save(input: SaveBinaryInput): Promise<string> {
    const safeUserSegment = input.userId.replace(/[^a-zA-Z0-9_-]/g, "");
    if (!safeUserSegment) {
      throw new StorageValidationError("Invalid user scope for file storage.", 400);
    }

    const ext = MIME_TO_EXT[input.mimeType];
    const storageKey = `${safeUserSegment}/${randomUUID()}.${ext}`;
    const targetPath = resolveSafeStoragePath(this.rootDir, storageKey);

    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.writeFile(targetPath, input.buffer);
    return storageKey;
  }

  async read(storageKey: string): Promise<Buffer> {
    const targetPath = resolveSafeStoragePath(this.rootDir, storageKey);
    return fs.readFile(targetPath);
  }

  async delete(storageKey: string): Promise<void> {
    const targetPath = resolveSafeStoragePath(this.rootDir, storageKey);
    await fs.rm(targetPath, { force: true });
  }

  async exists(storageKey: string): Promise<boolean> {
    const targetPath = resolveSafeStoragePath(this.rootDir, storageKey);
    try {
      await fs.access(targetPath);
      return true;
    } catch {
      return false;
    }
  }
}

const GRIDFS_KEY_PREFIX = "gridfs:";

export class GridFsStorageProvider implements StorageProvider {
  private async getBucket() {
    await connectToDatabase();
    const db = mongoose.connection.db;
    if (!db) {
      throw new Error("MongoDB connection database handle is unavailable for GridFS.");
    }
    return new mongoose.mongo.GridFSBucket(db, { bucketName: "invoice_files" });
  }

  private parseObjectId(storageKey: string): mongoose.mongo.ObjectId {
    if (!storageKey.startsWith(GRIDFS_KEY_PREFIX)) {
      throw new StorageValidationError("Invalid GridFS storage key.", 400);
    }
    const hex = storageKey.slice(GRIDFS_KEY_PREFIX.length);
    if (!mongoose.isValidObjectId(hex)) {
      throw new StorageValidationError("Malformed GridFS file identifier.", 400);
    }
    return new mongoose.mongo.ObjectId(hex);
  }

  async save(input: SaveBinaryInput): Promise<string> {
    const bucket = await this.getBucket();
    const ext = MIME_TO_EXT[input.mimeType];
    const filename = `${input.userId}-${randomUUID()}.${ext}`;

    return new Promise<string>((resolve, reject) => {
      const uploadStream = bucket.openUploadStream(filename, {
        metadata: {
          userId: input.userId,
          mimeType: input.mimeType,
        },
      });
      uploadStream.on("error", reject);
      uploadStream.on("finish", () => {
        resolve(`${GRIDFS_KEY_PREFIX}${uploadStream.id.toString()}`);
      });
      uploadStream.end(input.buffer);
    });
  }

  async read(storageKey: string): Promise<Buffer> {
    const bucket = await this.getBucket();
    const objectId = this.parseObjectId(storageKey);

    return new Promise<Buffer>((resolve, reject) => {
      const chunks: Buffer[] = [];
      const downloadStream = bucket.openDownloadStream(objectId);
      downloadStream.on("data", (chunk: Buffer) => chunks.push(chunk));
      downloadStream.on("error", reject);
      downloadStream.on("end", () => resolve(Buffer.concat(chunks)));
    });
  }

  async delete(storageKey: string): Promise<void> {
    const bucket = await this.getBucket();
    const objectId = this.parseObjectId(storageKey);
    await bucket.delete(objectId).catch(() => undefined);
  }

  async exists(storageKey: string): Promise<boolean> {
    const bucket = await this.getBucket();
    const objectId = this.parseObjectId(storageKey);
    const files = await bucket.find({ _id: objectId }).limit(1).toArray();
    return files.length > 0;
  }
}

export class HybridStorageProvider implements StorageProvider {
  private readonly local: LocalDiskStorage;
  private readonly gridfs: GridFsStorageProvider;
  private readonly preferGridFs: boolean;

  constructor(preferGridFs: boolean) {
    this.local = new LocalDiskStorage();
    this.gridfs = new GridFsStorageProvider();
    this.preferGridFs = preferGridFs;
  }

  async save(input: SaveBinaryInput): Promise<string> {
    return this.preferGridFs ? this.gridfs.save(input) : this.local.save(input);
  }

  async read(storageKey: string): Promise<Buffer> {
    return storageKey.startsWith(GRIDFS_KEY_PREFIX)
      ? this.gridfs.read(storageKey)
      : this.local.read(storageKey);
  }

  async delete(storageKey: string): Promise<void> {
    return storageKey.startsWith(GRIDFS_KEY_PREFIX)
      ? this.gridfs.delete(storageKey)
      : this.local.delete(storageKey);
  }

  async exists(storageKey: string): Promise<boolean> {
    return storageKey.startsWith(GRIDFS_KEY_PREFIX)
      ? this.gridfs.exists(storageKey)
      : this.local.exists(storageKey);
  }
}

export function shouldUseGridFs(): boolean {
  const mode = getEnv().STORAGE_MODE;
  if (mode === "gridfs") return true;
  if (mode === "local") return false;
  return process.env.VERCEL === "1";
}

export function getStorageProvider(): StorageProvider {
  return new HybridStorageProvider(shouldUseGridFs());
}
