import { sql } from "@/lib/db";
import { hashPassword, verifyPassword, passwordProblem } from "@/lib/password";
import { destroyOtherSessions } from "@/lib/session";
import { ok, fail, serverError, readJson, requireUser } from "@/lib/api";

export const dynamic = "force-dynamic";

/** Changement de mot de passe quand on est connecté (connaît l'ancien). */
export async function POST(req: Request) {
  try {
    const auth = await requireUser();
    if (auth.denied) return auth.denied;
    const body = await readJson(req);
    const current = typeof body?.current === "string" ? body.current : "";
    const problem = passwordProblem(body?.password);
    if (problem) return fail(problem);

    const [row] = await sql()`SELECT password_hash FROM users WHERE id = ${auth.user.id}`;
    if (!row || !(await verifyPassword(current, row.password_hash))) return fail("Mot de passe actuel incorrect.", 401);

    const hash = await hashPassword(body!.password as string);
    await sql()`UPDATE users SET password_hash = ${hash}, updated_at = NOW() WHERE id = ${auth.user.id}`;
    await destroyOtherSessions(auth.user.id); // déconnecte les autres appareils
    return ok({ ok: true });
  } catch (e) {
    return serverError(e);
  }
}
