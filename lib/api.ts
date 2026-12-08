import { NextResponse } from "next/server";
import { ConfigError } from "./env";

export const ok = (data: unknown, status = 200) => NextResponse.json(data, { status });
export const fail = (message: string, status = 400) => NextResponse.json({ error: message }, { status });

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function serverError(e: unknown) {
  console.error(e);
  if (e instanceof ConfigError) return fail(e.message, 500);
  const msg = e instanceof Error ? e.message : String(e);
  if (/relation .* does not exist|permission denied/i.test(msg))
    return fail("Base de données inaccessible ou table manquante : " + msg, 500);
  if (/password authentication|ENOTFOUND|connect|fetch failed/i.test(msg))
    return fail("Connexion à la base de données impossible. Vérifiez la variable DATABASE_URL dans Vercel.", 500);
  if (/blob/i.test(msg)) return fail("Stockage des photos : " + msg, 500);
  return fail("Erreur serveur : " + msg, 500);
}
