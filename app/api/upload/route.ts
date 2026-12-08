import { put } from "@vercel/blob";
import { ok, fail, serverError } from "@/lib/api";
import { requireUser } from "@/lib/api";
import { blobEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

const MAX_BYTES = 4 * 1024 * 1024; // la photo est compressée côté téléphone avant envoi (~300-800 Ko)
const ALLOWED = ["image/jpeg", "image/png", "image/webp"];

/** POST /api/upload — multipart/form-data { file } → { url } */
export async function POST(req: Request) {
  try {
    const auth = await requireUser();
    if (auth.denied) return auth.denied;
    const token = blobEnv();
    if (!token)
      return fail(
        "Stockage des photos non connecté : dans Vercel, Storage → Blob → Connect Project, puis redéployez.",
        500
      );
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) return fail("Aucune photo reçue.");
    if (!ALLOWED.includes(file.type)) return fail("Format non supporté (JPEG, PNG ou WebP).");
    if (file.size > MAX_BYTES) return fail("Photo trop lourde (4 Mo max).");

    const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const blob = await put(`items/photo.${ext}`, file, {
      access: "public",
      addRandomSuffix: true,
      contentType: file.type,
      cacheControlMaxAge: 60 * 60 * 24 * 365,
      token: token.value,
    });
    return ok({ url: blob.url }, 201);
  } catch (e) {
    return serverError(e);
  }
}
