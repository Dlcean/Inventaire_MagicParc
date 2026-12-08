import { NextResponse } from "next/server";
import { dbEnv, blobEnv } from "@/lib/env";
import { sql, ensureSchema } from "@/lib/db";

export const dynamic = "force-dynamic";

/** GET /api/diagnostic — état de la configuration (n'affiche jamais les secrets). */
export async function GET() {
  const db = dbEnv();
  const blob = blobEnv();
  let database = "non connectée (variable DATABASE_URL absente)";
  if (db) {
    try {
      await ensureSchema();
      const [{ n }] = await sql()`SELECT count(*)::int AS n FROM items`;
      database = `OK — ${n} article(s) (variable ${db.name})`;
    } catch (e) {
      database = `ERREUR (variable ${db.name}) : ${e instanceof Error ? e.message : String(e)}`;
    }
  }
  return NextResponse.json({
    base_de_donnees: database,
    stockage_photos: blob ? `OK (variable ${blob.name})` : "non connecté (variable BLOB_READ_WRITE_TOKEN absente)",
  });
}
