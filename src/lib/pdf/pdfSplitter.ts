import { PDFDocument } from "pdf-lib";

export interface SplitPdfPageResult {
  pageNumber: number;
  totalPages: number;
  fileName: string;
  bytes: Uint8Array;
}

/**
 * Splits a multi-page PDF buffer into individual 1-page PDFs (1 page = 1 separate invoice).
 */
export async function splitPdfBufferIntoPages(
  inputBytes: Uint8Array | ArrayBuffer,
  originalFileName: string
): Promise<SplitPdfPageResult[]> {
  const sourceDoc = await PDFDocument.load(inputBytes, { ignoreEncryption: true });
  const totalPages = sourceDoc.getPageCount();
  const baseName = originalFileName.replace(/\.pdf$/i, "");

  if (totalPages <= 1) {
    return [
      {
        pageNumber: 1,
        totalPages: Math.max(1, totalPages),
        fileName: originalFileName,
        bytes: inputBytes instanceof Uint8Array ? inputBytes : new Uint8Array(inputBytes),
      },
    ];
  }

  const pages: SplitPdfPageResult[] = [];
  for (let i = 0; i < totalPages; i++) {
    const outDoc = await PDFDocument.create();
    const [copiedPage] = await outDoc.copyPages(sourceDoc, [i]);
    if (copiedPage) {
      outDoc.addPage(copiedPage);
    }
    const saved = await outDoc.save();
    pages.push({
      pageNumber: i + 1,
      totalPages,
      fileName: `${baseName}_page_${i + 1}.pdf`,
      bytes: saved,
    });
  }

  return pages;
}

/**
 * Browser-friendly wrapper converting a multi-page File into per-page File objects.
 */
export async function splitPdfFileIfMultiPage(file: File): Promise<File[]> {
  const isPdf =
    file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
  if (!isPdf) return [file];

  const buf = await file.arrayBuffer();
  const parts = await splitPdfBufferIntoPages(buf, file.name);
  if (parts.length <= 1) return [file];

  return parts.map((part) => {
    const bufferCopy = new Uint8Array(part.bytes).buffer;
    return new File([bufferCopy], part.fileName, { type: "application/pdf" });
  });
}
