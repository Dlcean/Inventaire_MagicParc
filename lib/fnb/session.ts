import "server-only";

import { promises as fs } from "node:fs";
import path from "node:path";
import { ensureSchema, sql } from "@/lib/db";
import { dbEnv } from "@/lib/env";
import { computeDelta, isEmptyDelta } from "./delta";
import type { ExtractionResult, Line, Session, SourceType, Version } from "./types";

/**
 * Persistance des sessions (un bon de livraison = une session) du module Gestion des Stocks F&B.
 *
 * - Production : la base Postgres (Neon) déjà utilisée par l'application, table `fnb_sessions`
 *   (document JSON par session ; créée automatiquement par ensureSchema()).
 * - Développement local sans DATABASE_URL : fichier JSON dans .data/ (ignoré par git).
 *   Ce repli est refusé sur Vercel.
 */

interface Store {
  get(id: string): Promise<Session | null>;
  put(session: Session): Promise<void>;
  remove(id: string): Promise<void>;
  list(limit: number): Promise<Session[]>;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

class PgStore implements Store {
  async get(id: string) {
    if (!UUID_RE.test(id)) return null;
    await ensureSchema();
    const rows = (await sql()`SELECT data FROM fnb_sessions WHERE id = ${id}`) as Array<{ data: Session }>;
    return rows[0]?.data ?? null;
  }
  async put(s: Session) {
    await ensureSchema();
    await sql()`INSERT INTO fnb_sessions (id, data, status, created_at, updated_at)
      VALUES (${s.id}, ${JSON.stringify(s)}::jsonb, ${s.status}, ${s.createdAt}, ${s.updatedAt})
      ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, status = EXCLUDED.status, updated_at = EXCLUDED.updated_at`;
  }
  async remove(id: string) {
    if (!UUID_RE.test(id)) return;
    await ensureSchema();
    await sql()`DELETE FROM fnb_sessions WHERE id = ${id}`;
  }
  async list(limit: number) {
    await ensureSchema();
    const rows = (await sql()`SELECT data FROM fnb_sessions ORDER BY created_at DESC LIMIT ${limit}`) as Array<{ data: Session }>;
    return rows.map((r) => r.data);
  }
}

class FileStore implements Store {
  private file = path.join(process.cwd(), ".data", "fnb-sessions.json");
  private async readAll(): Promise<Record<string, Session>> {
    try {
      return JSON.parse(await fs.readFile(this.file, "utf8")) as Record<string, Session>;
    } catch {
      return {};
    }
  }
  private async writeAll(data: Record<string, Session>) {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    await fs.writeFile(this.file, JSON.stringify(data, null, 2));
  }
  async get(id: string) {
    return (await this.readAll())[id] ?? null;
  }
  async put(s: Session) {
    const all = await this.readAll();
    all[s.id] = s;
    await this.writeAll(all);
  }
  async remove(id: string) {
    const all = await this.readAll();
    delete all[id];
    await this.writeAll(all);
  }
  async list(limit: number) {
    return Object.values(await this.readAll())
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);
  }
}

let store: Store | null = null;
function getStore(): Store {
  if (store) return store;
  if (dbEnv() || process.env.VERCEL) {
    // Sur Vercel sans base, sql() lève une erreur explicite (ConfigError).
    store = new PgStore();
  } else {
    console.warn("[fnb/session] DATABASE_URL absente : stockage local dans .data/fnb-sessions.json (dev uniquement)");
    store = new FileStore();
  }
  return store;
}

// ---------------------------------------------------------------------------
// API publique
// ---------------------------------------------------------------------------

export const newId = () => crypto.randomUUID();
const now = () => new Date().toISOString();

export async function getSession(id: string): Promise<Session | null> {
  return getStore().get(id);
}

export async function listSessions(limit = 200): Promise<Session[]> {
  return getStore().list(limit);
}

export async function saveSession(session: Session): Promise<Session> {
  session.updatedAt = now();
  await getStore().put(session);
  return session;
}

export async function deleteSession(id: string): Promise<void> {
  await getStore().remove(id);
}

/** Crée une session à partir d'une extraction Claude (version 1). */
export async function createSessionFromExtraction(params: {
  extraction: ExtractionResult;
  sourceType: SourceType;
  originalFileName: string;
}): Promise<Session> {
  const { extraction, sourceType, originalFileName } = params;
  const lines: Line[] = extraction.lines.map((l) => ({
    id: newId(),
    rawDescription: l.description,
    descriptionFr: l.descriptionFr,
    qty: l.qty,
    uom: l.uom,
    unitPrice: l.unitPrice,
    barcode: l.barcode,
    sku: l.sku,
    confidence: l.confidence ?? 0.8,
    status: "pending",
  }));
  const createdAt = now();
  const session: Session = {
    id: newId(),
    createdAt,
    updatedAt: createdAt,
    status: "draft",
    sourceType,
    originalFileName,
    supplierName: extraction.supplierName,
    deliveryNoteNumber: extraction.deliveryNoteNumber,
    deliveryDate: extraction.deliveryDate,
    lines,
    versions: [{ version: 1, createdAt, lines: structuredClone(lines), origin: "extraction", note: "Extraction initiale" }],
  };
  await getStore().put(session);
  return session;
}

export function currentVersion(session: Session): Version {
  return session.versions[session.versions.length - 1];
}

/**
 * Enregistre une nouvelle version des lignes.
 * Le delta est calculé par rapport à la version précédente.
 * Si rien n'a changé (ni lignes ni note), aucune version n'est créée.
 */
export function commitVersion(session: Session, lines: Line[], origin: NonNullable<Version["origin"]>, note?: string): Version | null {
  const prev = currentVersion(session);
  const delta = computeDelta(prev.lines, lines);
  const linesChanged = JSON.stringify(stripVolatile(prev.lines)) !== JSON.stringify(stripVolatile(lines));
  session.lines = lines;
  if (!linesChanged && !note) return null;
  const version: Version = {
    version: prev.version + 1,
    createdAt: now(),
    lines: structuredClone(lines),
    note,
    origin,
    delta: isEmptyDelta(delta) ? undefined : delta,
  };
  session.versions.push(version);
  return version;
}

/** Lignes de la version importée dans Odoo (base de calcul des ajustements). */
export function importedLines(session: Session): Line[] | null {
  if (!session.importedVersion) return null;
  return session.versions.find((v) => v.version === session.importedVersion)?.lines ?? null;
}

// Les candidats de matching ne font pas partie du contenu « métier » d'une version.
function stripVolatile(lines: Line[]) {
  return lines.map(({ candidates: _c, ...rest }) => rest);
}
