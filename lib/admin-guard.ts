import "server-only";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, hasValidAdmin } from "./auth";
import { fail } from "./api";

/** Renvoie une réponse 403 si le mot de passe administrateur n'a pas été saisi, sinon null. */
export async function denyUnlessAdmin() {
  const ok = await hasValidAdmin((await cookies()).get(ADMIN_COOKIE)?.value);
  return ok ? null : fail("Onglet verrouillé : mot de passe administrateur requis.", 403);
}
