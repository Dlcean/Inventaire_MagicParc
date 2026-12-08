import { cookies } from "next/headers";
import { ADMIN_COOKIE, adminCode, adminToken, hasValidAdmin, safeEqual } from "@/lib/auth";
import { ok, fail } from "@/lib/api";

export const dynamic = "force-dynamic";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** GET → l'onglet admin est-il déverrouillé sur cet appareil ? */
export async function GET() {
  const unlocked = await hasValidAdmin((await cookies()).get(ADMIN_COOKIE)?.value);
  return ok({ unlocked, configured: Boolean(adminCode()) });
}

/** POST { password } → déverrouille l'onglet Bons Cadeaux (cookie de session). */
export async function POST(req: Request) {
  const code = adminCode();
  if (!code) return fail("Le mot de passe administrateur n'est pas configuré (variable ADMIN_CODE dans Vercel).", 503);
  const body = await req.json().catch(() => null);
  const given = typeof body?.password === "string" ? body.password.trim() : "";
  if (!given || !safeEqual(given, code)) {
    await sleep(800);
    return fail("Mot de passe administrateur incorrect.", 401);
  }
  (await cookies()).set(ADMIN_COOKIE, await adminToken(code), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    // Pas de durée : supprimé à la fermeture ; reverrouillé aussi en quittant l'onglet.
  });
  return ok({ unlocked: true });
}

/** DELETE → reverrouille. */
export async function DELETE() {
  (await cookies()).delete(ADMIN_COOKIE);
  return ok({ unlocked: false });
}
