import { sql, ensureSchema } from "@/lib/db";
import { verifyPassword, normalizeEmail } from "@/lib/password";
import { createSession } from "@/lib/session";
import { ok, fail, serverError, readJson } from "@/lib/api";

export const dynamic = "force-dynamic";

const MAX_FAILS = 8;
const LOCK_MINUTES = 15;
const WRONG = "Email ou mot de passe incorrect.";

export async function POST(req: Request) {
  try {
    const body = await readJson(req);
    const email = normalizeEmail(body?.email);
    const password = typeof body?.password === "string" ? body.password : "";
    if (!email || !password) return fail(WRONG, 401);

    await ensureSchema();
    const [user] = await sql()`SELECT id, email, password_hash, failed_logins, locked_until FROM users WHERE email = ${email}`;
    if (!user) return fail(WRONG, 401);

    if (user.locked_until && new Date(user.locked_until) > new Date()) {
      return fail(`Trop de tentatives. Réessayez dans ${LOCK_MINUTES} minutes ou réinitialisez votre mot de passe.`, 429);
    }

    if (!(await verifyPassword(password, user.password_hash))) {
      const fails = user.failed_logins + 1;
      await sql()`
        UPDATE users SET failed_logins = ${fails >= MAX_FAILS ? 0 : fails},
          locked_until = ${fails >= MAX_FAILS ? new Date(Date.now() + LOCK_MINUTES * 60_000).toISOString() : null}
        WHERE id = ${user.id}`;
      return fail(WRONG, 401);
    }

    await sql()`UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ${user.id}`;
    await createSession(user.id);
    return ok({ email: user.email });
  } catch (e) {
    return serverError(e);
  }
}
