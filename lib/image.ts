"use client";

/**
 * Redimensionne et compresse la photo sur le téléphone avant l'envoi :
 * envoi plus rapide en 4G et reste sous la limite de taille des fonctions Vercel.
 */
export async function compressImage(file: File, maxSide = 1600, quality = 0.82): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const w = Math.round(bitmap.width * scale);
    const h = Math.round(bitmap.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas");
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close?.();
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", quality));
    if (!blob) throw new Error("toBlob");
    return blob;
  } catch {
    // Navigateur trop ancien ou format exotique : on envoie l'original s'il est acceptable
    if (["image/jpeg", "image/png", "image/webp"].includes(file.type)) return file;
    throw new Error("Format de photo non supporté. Réessayez avec l'appareil photo.");
  }
}
