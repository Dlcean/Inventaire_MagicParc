import "server-only";

import { promises as fs } from "node:fs";
import path from "node:path";
import { ensureSchema, sql } from "@/lib/db";
import { dbEnv } from "@/lib/env";
import type { Line } from "./types";

/**
 * Mémoire des correspondances « désignation du bon → produit Odoo ».
 *
 * Quand une personne valide un rapprochement (choix manuel ou import dans Odoo), la désignation
 * telle qu'écrite par le fournisseur est mémorisée avec le produit Odoo choisi. Au prochain bon,
 * « coca 33cl » est directement reconnu comme le produit Odoo retenu la dernière fois, sans IA.
 *
 * Clé : fournisseur (id res.partner, ou 0 si inconnu) + désignation normalisée.
 * La recherche essaie d'abord le même fournisseur, puis n'importe quel fournisseur.
 */

export type ProductAlias = {
  supplierId: number;
  aliasKey: string;
  rawDescription: string;
  productId: number;
  productName: string;
  updatedAt: string;
};

/** Normalisation : minuscules, sans accents, ponctuation → espace, « 33 cl » → « 33cl ». */
export function aliasKey(description: string): string {
  return description
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/(\d)\s+(cl|ml|l|dl|kg|g|x)\b/g, "$1$2")
    .trim()
    .replace(/\s+/g, " ");
}

interface AliasStore {
  find(keys: string[]): Promise<ProductAlias[]>;
  upsert(aliases: ProductAlias[]): Promise<void>;
}

class PgAliasStore implements AliasStore {
  async find(keys: string[]) {
    if (!keys.length) return [];
    await ensureSchema();
    const rows = (await sql()`SELECT supplier_id, alias_key, raw_description, product_id, product_name, updated_at
      FROM fnb_product_aliases WHERE alias_key = ANY(${keys}) ORDER BY updated_at DESC`) as Array<{
      supplier_id: number;
      alias_key: string;
      raw_description: string;
      product_id: number;
      product_name: string;
      updated_at: string | Date;
    }>;
    return rows.map((r) => ({
      supplierId: Number(r.supplier_id),
      aliasKey: r.alias_key,
      rawDescription: r.raw_description,
      productId: Number(r.product_id),
      productName: r.product_name,
      updatedAt: new Date(r.updated_at).toISOString(),
    }));
  }
  async upsert(aliases: ProductAlias[]) {
    if (!aliases.length) return;
    await ensureSchema();
    for (const a of aliases) {
      await sql()`INSERT INTO fnb_product_aliases (supplier_id, alias_key, raw_description, product_id, product_name, updated_at)
        VALUES (${a.supplierId}, ${a.aliasKey}, ${a.rawDescription}, ${a.productId}, ${a.productName}, ${a.updatedAt})
        ON CONFLICT (supplier_id, alias_key) DO UPDATE SET raw_description = EXCLUDED.raw_description,
          product_id = EXCLUDED.product_id, product_name = EXCLUDED.product_name, updated_at = EXCLUDED.updated_at`;
    }
  }
}

class FileAliasStore implements AliasStore {
  private file = path.join(process.cwd(), ".data", "fnb-aliases.json");
  private async readAll(): Promise<ProductAlias[]> {
    try {
      return JSON.parse(await fs.readFile(this.file, "utf8")) as ProductAlias[];
    } catch {
      return [];
    }
  }
  async find(keys: string[]) {
    const set = new Set(keys);
    return (await this.readAll()).filter((a) => set.has(a.aliasKey)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  async upsert(aliases: ProductAlias[]) {
    const all = await this.readAll();
    for (const a of aliases) {
      const i = all.findIndex((x) => x.supplierId === a.supplierId && x.aliasKey === a.aliasKey);
      if (i >= 0) all[i] = a;
      else all.push(a);
    }
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    await fs.writeFile(this.file, JSON.stringify(all, null, 2));
  }
}

let store: AliasStore | null = null;
function getStore(): AliasStore {
  if (!store) store = dbEnv() || process.env.VERCEL ? new PgAliasStore() : new FileAliasStore();
  return store;
}

/** Retourne, pour chaque désignation normalisée, l'alias le plus pertinent (même fournisseur d'abord). */
export async function findAliases(descriptions: string[], supplierId?: number): Promise<Map<string, ProductAlias>> {
  const keys = [...new Set(descriptions.map(aliasKey).filter(Boolean))];
  const out = new Map<string, ProductAlias>();
  if (!keys.length) return out;
  const found = await getStore().find(keys); // trié du plus récent au plus ancien
  for (const key of keys) {
    const forKey = found.filter((a) => a.aliasKey === key);
    const best = (supplierId ? forKey.find((a) => a.supplierId === supplierId) : undefined) ?? forKey[0];
    if (best) out.set(key, best);
  }
  return out;
}

/**
 * Mémorise les lignes confirmées par une personne. Les correspondances déjà issues de la mémoire,
 * du code-barres ou de la référence n'apportent rien de nouveau mais sont rafraîchies (date).
 * N'échoue jamais : la mémoire est un confort, pas une condition de l'import.
 */
export async function rememberLines(lines: Line[], supplierId?: number): Promise<number> {
  const now = new Date().toISOString();
  const aliases = new Map<string, ProductAlias>();
  for (const l of lines) {
    if (!l.matchedProductId || !l.matchedProductName) continue;
    const key = aliasKey(l.rawDescription);
    if (!key) continue;
    aliases.set(key, {
      supplierId: supplierId ?? 0,
      aliasKey: key,
      rawDescription: l.rawDescription,
      productId: l.matchedProductId,
      productName: l.matchedProductName,
      updatedAt: now,
    });
  }
  try {
    await getStore().upsert([...aliases.values()]);
    return aliases.size;
  } catch (err) {
    console.warn("[aliases] mémorisation impossible :", err instanceof Error ? err.message : err);
    return 0;
  }
}
