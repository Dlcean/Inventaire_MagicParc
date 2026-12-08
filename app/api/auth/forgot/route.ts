import { sql, ensureSchema } from "@/lib/db";
import { newToken, normalizeEmail } from "@/lib/password";
import { sendMail } from "@/lib/mail";
import { ok, fail, serverError, readJson } from "@/lib/api";

export const dynamic = "force-dynamic";

const VALID_MINUTES = 60;
// Réponse identique que le compte existe ou non (on ne révèle pas quels emails sont inscrits)
const DONE = "Si un compte existe avec cet email, un lien de réinitialisation vient d'être envoyé. Pensez à vérifier les spams.";

export async function POST(req: Request) {
  try {
    const body = await readJson(req);
    const email = normalizeEmail(body?.email);
    if (!email) return fail("Adresse email invalide.");

    await ensureSchema();
    const [user] = await sql()`SELECT id, email FROM users WHERE email = ${email}`;
    if (!user) return ok({ message: DONE });

    // Limite : 3 demandes par heure et par compte
    const [{ n }] = await sql()`
      SELECT count(*)::int AS n FROM password_resets WHERE user_id = ${user.id} AND created_at > NOW() - INTERVAL '1 hour'`;
    if (n >= 3) return ok({ message: DONE });

    const { token, hash } = newToken();
    const expires = new Date(Date.now() + VALID_MINUTES * 60_000).toISOString();
    await sql()`INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (${hash}, ${user.id}, ${expires})`;

    const origin = process.env.APP_URL || new URL(req.url).origin;
    const link = `${origin}/reinitialiser?jeton=${token}`;
    const text = `Bonjour,

Une demande de réinitialisation du mot de passe a été faite pour votre compte Inventaire Magic Parc (${user.email}).

Pour choisir un nouveau mot de passe, ouvrez ce lien (valable ${VALID_MINUTES} minutes) :
${link}

Si vous n'êtes pas à l'origine de cette demande, ignorez cet email : votre mot de passe reste inchangé.

Inventaire Magic Parc`;
    const html = `<div style="font-family:Arial,sans-serif;color:#002f29;max-width:480px">
  <h2 style="color:#014c45">Inventaire Magic Parc</h2>
  <p>Une demande de réinitialisation du mot de passe a été faite pour <b>${user.email}</b>.</p>
  <p><a href="${link}" style="display:inline-block;background:#2a7e74;color:#fff;padding:14px 22px;border-radius:12px;text-decoration:none;font-weight:bold">Choisir un nouveau mot de passe</a></p>
  <p style="color:#2a7e74;font-size:14px">Ce lien est valable ${VALID_MINUTES} minutes. Si vous n'êtes pas à l'origine de cette demande, ignorez cet email.</p>
</div>`;

    try {
      await sendMail(user.email, "Réinitialisation de votre mot de passe — Inventaire Magic Parc", text, html);
    } catch (e) {
      console.error("Envoi email impossible :", e);
      return fail("L'email n'a pas pu être envoyé (service d'envoi non configuré). Contactez le responsable de l'application.", 503);
    }
    return ok({ message: DONE });
  } catch (e) {
    return serverError(e);
  }
}
