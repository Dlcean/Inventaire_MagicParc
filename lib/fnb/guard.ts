import "server-only";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { FNB_ADMIN_COOKIE, hasValidFnbAdmin } from "@/lib/auth";

/**
 * Deuxième barrière (le middleware vérifie déjà) : chaque route du module F&B refuse
 * l'accès sans mot de passe administrateur. Renvoie une réponse 403 ou null.
 */
export async function denyUnlessFnbAdmin() {
  const ok = await hasValidFnbAdmin((await cookies()).get(FNB_ADMIN_COOKIE)?.value);
  return ok ? null : NextResponse.json({ ok: false, error: "Module verrouillé : mot de passe administrateur requis." }, { status: 403 });
}
