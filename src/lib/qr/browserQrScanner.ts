"use client";

import jsQR from "jsqr";

const MAX_SCAN_DIMENSION = 1600;

/**
 * Decodes an Indian E-Invoice (or general) QR code directly in the browser from a JPEG/PNG File.
 * Returns null cleanly when no QR is present or if the file is not an image.
 */
export async function scanQrFromImageFile(file: File): Promise<string | null> {
  if (typeof window === "undefined") return null;
  const isImage =
    file.type.startsWith("image/") || /\.(jpe?g|png|webp)$/i.test(file.name);
  if (!isImage) return null;

  try {
    const bitmap = await createImageBitmap(file);
    try {
      const scale = Math.min(
        1,
        MAX_SCAN_DIMENSION / Math.max(bitmap.width, bitmap.height, 1)
      );
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return null;

      ctx.drawImage(bitmap, 0, 0, width, height);
      const imageData = ctx.getImageData(0, 0, width, height);
      const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
        inversionAttempts: "attemptBoth",
      });

      return decoded?.data?.trim() || null;
    } finally {
      bitmap.close();
    }
  } catch {
    return null;
  }
}
