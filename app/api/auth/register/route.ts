import { sql, ensureSchema } from "@/lib/db";
import { hashPassword, normalizeEmail, passwordProblem } from "@/lib/password";
import { createSession } from "@/lib/session";
import { ok, fail, serverError, readJson } from "@/lib/api";

export const dynamic = "force-dynamic";

/** Domaines email autorisés (optionnel) : ALLOWED_EMAIL_DOMAINS="magicparc.ch,ofirex.ch" */
function domainAllowed(email: string) {
  const list = (process.env.ALLOWED_EMAIL_DOMAINS || "")
    .split(",")
    .map((d) => d.trim().toLowerCase().replace(/^@/, ""))
    .filter(Boolean);
  return list.length === 0 || list.includes(email.split("@")[1]);
}

export async function POST(req: Request) {
  try {
    const body = await readJson(req);
    const email = normalizeEmail(body?.email);
    if (!email) return fail("Adresse email invalide.");
    if (!domainAllowed(email)) return fail("Cette adresse email n'est pas autorisée. Utilisez votre email professionnel.");
    const problem = passwordProblem(body?.password);
    if (problem) return fail(problem);

    await ensureSchema();
    const hash = await hashPassword(body!.password as string);
    const [user] = await sql()`
      INSERT INTO users (email, password_hash) VALUES (${email}, ${hash})
      ON CONFLICT (email) DO NOTHING
      RETURNING id, email`;
    if (!user) return fail("Un compte existe déjà avec cet email. Connectez-vous ou utilisez « Mot de passe oublié ».", 409);

    await createSession(user.id);
    return ok({ email: user.email }, 201);
  } catch (e) {
    return serverError(e);
  }
}
