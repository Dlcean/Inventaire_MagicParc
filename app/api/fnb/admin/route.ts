import { cookies } from "next/headers";
import { FNB_ADMIN_COOKIE, fnbAdminCode, fnbAdminToken, hasValidFnbAdmin, safeEqual } from "@/lib/auth";
import { fail, ok } from "@/lib/fnb/api";

export const dynamic = "force-dynamic";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** GET → le module Gestion des Stocks F&B est-il déverrouillé sur cet appareil ? */
export async function GET() {
  const unlocked = await hasValidFnbAdmin((await cookies()).get(FNB_ADMIN_COOKIE)?.value);
  return ok({ unlocked, configured: Boolean(fnbAdminCode()) });
}

/** POST { password } → déverrouille le module (cookie de session, effacé à la fermeture). */
export async function POST(req: Request) {
  const code = fnbAdminCode();
  if (!code) return fail("Le mot de passe administrateur n'est pas configuré (variable ADMIN_CODE ou FNB_ADMIN_CODE dans Vercel).", 503);
  const body = await req.json().catch(() => null);
  const given = typeof body?.password === "string" ? body.password.trim() : "";
  if (!given || !safeEqual(given, code)) {
    await sleep(800); // ralentit les essais en série
    return fail("Mot de passe administrateur incorrect.", 401);
  }
  (await cookies()).set(FNB_ADMIN_COOKIE, await fnbAdminToken(code), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
  });
  return ok({ unlocked: true });
}

/** DELETE → reverrouille. */
export async function DELETE() {
  (await cookies()).delete(FNB_ADMIN_COOKIE);
  return ok({ unlocked: false });
}
