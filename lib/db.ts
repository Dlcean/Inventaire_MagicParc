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
        department TEXT NOT NULL CHECK (department IN ('Opérations', 'Activités', 'F&B', 'Events', 'Technique', 'Autre')),
        quantity INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0),
        photo_url TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )`;
      await db`CREATE INDEX IF NOT EXISTS items_department_idx ON items (department)`;
      // Ajout du département « Technique » sur une base existante (une seule fois)
      await db`DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'items_department_check' AND pg_get_constraintdef(oid) LIKE '%Technique%'
        ) THEN
          ALTER TABLE items DROP CONSTRAINT IF EXISTS items_department_check;
          ALTER TABLE items ADD CONSTRAINT items_department_check
            CHECK (department IN ('Opérations', 'Activités', 'F&B', 'Events', 'Technique', 'Autre'));
        END IF;
      EXCEPTION WHEN duplicate_object THEN NULL;
      END $$`;
      await db`CREATE TABLE IF NOT EXISTS lost_items (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name TEXT NOT NULL,
        photo_url TEXT,
        found_date DATE,
        returned_date DATE,
        returned_first_name TEXT,
        returned_last_name TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )`;
      await db`ALTER TABLE lost_items ADD COLUMN IF NOT EXISTS returned_phone TEXT`;
      await db`ALTER TABLE lost_items ADD COLUMN IF NOT EXISTS owner_contacted BOOLEAN NOT NULL DEFAULT FALSE`;
      await db`ALTER TABLE lost_items ADD COLUMN IF NOT EXISTS owner_first_name TEXT`;
      await db`ALTER TABLE lost_items ADD COLUMN IF NOT EXISTS owner_last_name TEXT`;
      await db`ALTER TABLE lost_items ADD COLUMN IF NOT EXISTS owner_phone TEXT`;
      await db`ALTER TABLE lost_items ADD COLUMN IF NOT EXISTS found_by TEXT`;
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
      // Module Gestion des Stocks F&B : une ligne par bon de livraison (document JSON versionné)
      await db`CREATE TABLE IF NOT EXISTS fnb_sessions (
        id UUID PRIMARY KEY,
        data JSONB NOT NULL,
        status TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`;
      await db`CREATE INDEX IF NOT EXISTS fnb_sessions_created_idx ON fnb_sessions (created_at DESC)`;
      // Mémoire « désignation du bon → produit Odoo » (réconciliation des noms)
      await db`CREATE TABLE IF NOT EXISTS fnb_product_aliases (
        supplier_id INTEGER NOT NULL DEFAULT 0,
        alias_key TEXT NOT NULL,
        raw_description TEXT NOT NULL,
        product_id INTEGER NOT NULL,
        product_name TEXT NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (supplier_id, alias_key)
      )`;
      await db`CREATE INDEX IF NOT EXISTS fnb_product_aliases_key_idx ON fnb_product_aliases (alias_key)`;
    })().catch((e) => {
      schemaReady = null;
      throw e;
    });
  }
  return schemaReady;
}
