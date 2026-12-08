import "server-only";
import { neon, neonConfig, type NeonQueryFunction } from "@neondatabase/serverless";
import { dbEnv, ConfigError } from "./env";

let client: NeonQueryFunction<false, false> | null = null;
let schemaReady: Promise<void> | null = null;

/** Client SQL (connexion HTTP Neon, adaptée au serverless Vercel). */
export function sql() {
  if (!client) {
    const env = dbEnv();
    if (!env)
      throw new ConfigError(
        "Base de données non connectée : dans Vercel, Storage → Neon → Connect Project, puis redéployez."
      );
    // Développement/tests en local : proxy HTTP compatible Neon devant un Postgres local
    if (process.env.NEON_FETCH_ENDPOINT) neonConfig.fetchEndpoint = process.env.NEON_FETCH_ENDPOINT;
    client = neon(env.value);
  }
  return client;
}

/** Crée la table au premier appel si elle n'existe pas (idempotent). */
export function ensureSchema() {
  if (!schemaReady) {
    const db = sql();
    schemaReady = (async () => {
      await db`CREATE TABLE IF NOT EXISTS items (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name TEXT NOT NULL,
        brand TEXT,
        department TEXT NOT NULL CHECK (department IN ('Opérations', 'Activités', 'F&B', 'Events', 'Autre')),
        quantity INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0),
        photo_url TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )`;
      await db`CREATE INDEX IF NOT EXISTS items_department_idx ON items (department)`;
      await db`ALTER TABLE items ADD COLUMN IF NOT EXISTS event TEXT`;
      await db`ALTER TABLE items ADD COLUMN IF NOT EXISTS note TEXT`;
      await db`CREATE TABLE IF NOT EXISTS gift_cards (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name TEXT NOT NULL,
        quantity INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0),
        value_chf NUMERIC(10,2) CHECK (value_chf >= 0),
        location TEXT,
        notes TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )`;
    })().catch((e) => {
      schemaReady = null;
      throw e;
    });
  }
  return schemaReady;
}
