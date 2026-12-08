import { cookies } from "next/headers";
import { ACCESS_COOKIE, ADMIN_COOKIE, accessCode, accessToken, safeEqual } from "@/lib/auth";
import { ok, fail } from "@/lib/api";

export const dynamic = "force-dynamic";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** POST { code } → cookie d'accès. */
export async function POST(req: Request) {
  const code = accessCode();
  if (!code) return fail("Le code d'accès n'est pas encore configuré (variable ACCESS_CODE dans Vercel).", 503);

  const body = await req.json().catch(() => null);
  const given = typeof body?.code === "string" ? body.code.trim() : "";
  if (!given || !safeEqual(given, code)) {
    await sleep(700); // ralentit les essais en série
    return fail("Code incorrect.", 401);
  }

  (await cookies()).set(ACCESS_COOKIE, await accessToken(code), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    // Pas de maxAge : cookie de session, supprimé à la fermeture du navigateur / de l'app.
    // (Complété côté client par AccessGuard, car certains navigateurs restaurent les cookies de session.)
  });
  return ok({ ok: true });
}

/** DELETE → retire l'accès sur cet appareil. */
export async function DELETE() {
  const jar = await cookies();
  jar.delete(ACCESS_COOKIE);
  jar.delete(ADMIN_COOKIE);
  return ok({ ok: true });
}
