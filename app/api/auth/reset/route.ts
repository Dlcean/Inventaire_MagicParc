import { sql, ensureSchema } from "@/lib/db";
import { hashPassword, passwordProblem, sha256 } from "@/lib/password";
import { createSession } from "@/lib/session";
import { ok, fail, serverError, readJson } from "@/lib/api";

export const dynamic = "force-dynamic";

/** Nouveau mot de passe à partir du lien reçu par email. */
export async function POST(req: Request) {
  try {
    const body = await readJson(req);
    const token = typeof body?.token === "string" ? body.token : "";
    const problem = passwordProblem(body?.password);
    if (problem) return fail(problem);
    if (!token) return fail("Lien invalide.");

    await ensureSchema();
    const [reset] = await sql()`
      UPDATE password_resets SET used_at = NOW()
      WHERE token_hash = ${sha256(token)} AND used_at IS NULL AND expires_at > NOW()
      RETURNING user_id`;
    if (!reset) return fail("Ce lien a expiré ou a déjà été utilisé. Refaites une demande.", 410);

    const hash = await hashPassword(body!.password as string);
    await sql()`UPDATE users SET password_hash = ${hash}, failed_logins = 0, locked_until = NULL, updated_at = NOW() WHERE id = ${reset.user_id}`;
    await sql()`DELETE FROM sessions WHERE user_id = ${reset.user_id}`; // déconnecte tous les appareils
    await sql()`DELETE FROM password_resets WHERE user_id = ${reset.user_id} AND used_at IS NULL`;
    await createSession(reset.user_id);
    return ok({ ok: true });
  } catch (e) {
    return serverError(e);
  }
}
