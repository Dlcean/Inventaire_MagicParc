import "server-only";
import { cookies } from "next/headers";
import { sql, ensureSchema } from "./db";
import { newToken, sha256 } from "./password";
import { SESSION_COOKIE } from "./auth";

const SESSION_DAYS = 30;

export type SessionUser = { id: string; email: string };

export async function createSession(userId: string) {
  const { token, hash } = newToken();
  const expires = new Date(Date.now() + SESSION_DAYS * 86400_000);
  await sql()`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (${hash}, ${userId}, ${expires.toISOString()})`;
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires,
  });
}

/** Utilisateur connecté, ou null. */
export async function getUser(): Promise<SessionUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  await ensureSchema();
  const [row] = await sql()`
    SELECT u.id, u.email FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ${sha256(token)} AND s.expires_at > NOW()`;
  return (row as SessionUser) ?? null;
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await sql()`DELETE FROM sessions WHERE token_hash = ${sha256(token)}`;
  jar.delete(SESSION_COOKIE);
}

/** Déconnecte toutes les sessions d'un utilisateur (sauf, éventuellement, la session actuelle). */
export async function destroyOtherSessions(userId: string, keepCurrent = true) {
  const token = keepCurrent ? (await cookies()).get(SESSION_COOKIE)?.value : undefined;
  const keep = token ? sha256(token) : "";
  await sql()`DELETE FROM sessions WHERE user_id = ${userId} AND token_hash <> ${keep}`;
}
