import "server-only";

import { m2oId, m2oName, odoo, OdooError, type OdooMany2one } from "./odoo";
import type { ProductCandidate } from "./types";

/**
 * Création des produits d'achat et activation du suivi de l'inventaire.
 *
 * Règles (direction F&B) :
 *  - un produit créé depuis un bon : nom du bon (nettoyé), prix d'achat = prix unitaire du bon,
 *    prix de vente 0 (non forcé ; Odoo mettrait 1 par défaut), suivi de l'inventaire activé,
 *    PAS disponible au point de vente ni en commande autonome ;
 *  - toute marchandise qui passe par un bon importé est suivie en stock : le suivi est activé
 *    sur les produits existants qui ne l'avaient pas.
 *
 * Les champs sont choisis selon ce que la base Odoo expose (fields_get) : is_storable (Odoo 18+)
 * ou type = 'product' (≤ 17) ; available_in_pos (module Point de vente) ; self_order_available
 * (module Commande autonome). Un champ absent est simplement ignoré.
 */

type StorableMode = "is_storable" | "type";

async function storableMode(): Promise<StorableMode> {
  return (await odoo.hasField("product.product", "is_storable")) ? "is_storable" : "type";
}

/** Valeurs qui rendent un produit « suivi en stock » selon la version d'Odoo. */
function trackingValues(mode: StorableMode): Record<string, unknown> {
  return mode === "is_storable" ? { type: "consu", is_storable: true } : { type: "product" };
}

function isTracked(mode: StorableMode, p: { is_storable?: boolean; type?: string }): boolean {
  return mode === "is_storable" ? p.is_storable === true : p.type === "product";
}

/** Un service ou un combo ne peut pas être suivi en stock : on ne le touche pas. */
function canBeTracked(p: { type?: string }): boolean {
  return !p.type || p.type === "consu" || p.type === "product";
}

export type NewProductInput = {
  name: string;
  barcode?: string;
  defaultCode?: string;
  uomId?: number;
  standardPrice?: number;
};

/** Résumé des valeurs appliquées, affiché avant confirmation et renvoyé après création. */
export type NewProductDefaults = {
  tracksStock: true;
  listPrice: 0;
  availableInPos: false | null; // null = module Point de vente absent
  selfOrder: false | null; // null = module Commande autonome absent
};

export async function newProductDefaults(): Promise<NewProductDefaults> {
  const [pos, self] = await Promise.all([
    odoo.hasField("product.product", "available_in_pos"),
    odoo.hasField("product.product", "self_order_available"),
  ]);
  return { tracksStock: true, listPrice: 0, availableInPos: pos ? false : null, selfOrder: self ? false : null };
}

const READ_FIELDS = ["id", "name", "display_name", "barcode", "default_code", "uom_id", "standard_price", "type"];

/**
 * Crée un produit d'achat. On passe par product.product : Odoo crée le modèle (product.template)
 * avec les mêmes valeurs, et on obtient directement l'id de variante utilisé par les mouvements de stock.
 */
export async function createPurchaseProduct(input: NewProductInput): Promise<ProductCandidate & { tracksStock: boolean; defaults: NewProductDefaults }> {
  const mode = await storableMode();
  const defaults = await newProductDefaults();
  const values: Record<string, unknown> = {
    name: input.name.trim(),
    ...trackingValues(mode),
    list_price: 0,
    standard_price: input.standardPrice ?? 0,
  };
  if (defaults.availableInPos === false) values.available_in_pos = false;
  if (defaults.selfOrder === false) values.self_order_available = false;
  if (input.barcode) values.barcode = input.barcode;
  if (input.defaultCode) values.default_code = input.defaultCode;
  if (input.uomId) {
    values.uom_id = input.uomId;
    if (await odoo.hasField("product.product", "uom_po_id")) values.uom_po_id = input.uomId;
  }
  const id = await odoo.create("product.product", values);

  // Vérification : le produit doit être visible en inventaire (suivi activé), sinon on corrige.
  const tracked = await ensureStockTracking([id], { dryRun: false });
  const [p] = await odoo.searchRead<{
    id: number; name: string; display_name: string; barcode: string | false; default_code: string | false; uom_id: OdooMany2one; standard_price?: number;
  }>("product.product", [["id", "=", id]], READ_FIELDS);
  if (!p) throw new OdooError(`Produit ${id} créé mais illisible dans Odoo.`, false);
  return {
    id: p.id,
    name: p.display_name || p.name,
    barcode: p.barcode || undefined,
    defaultCode: p.default_code || undefined,
    uomId: m2oId(p.uom_id),
    uomName: m2oName(p.uom_id),
    standardPrice: p.standard_price,
    score: 1,
    tracksStock: tracked.failed.length === 0,
    defaults,
  };
}

export type TrackingResult = {
  /** Produits dont le suivi est (dryRun) ou a été activé. */
  enabled: Array<{ id: number; name: string }>;
  /** Produits impossibles à suivre (service, refus d'Odoo) : signalés, jamais bloquants. */
  failed: Array<{ id: number; name: string; reason: string }>;
  alreadyTracked: number;
};

/**
 * S'assure que le suivi de l'inventaire est activé sur ces produits.
 * dryRun : liste seulement ce qui serait activé. Sinon : écriture groupée, puis produit par produit
 * en cas de refus, puis relecture pour vérifier. Ne lève jamais d'erreur pour un produit isolé.
 */
export async function ensureStockTracking(productIds: number[], opts: { dryRun: boolean }): Promise<TrackingResult> {
  const result: TrackingResult = { enabled: [], failed: [], alreadyTracked: 0 };
  const ids = [...new Set(productIds)];
  if (!ids.length) return result;
  const mode = await storableMode();
  const fields = ["id", "display_name", "type", ...(mode === "is_storable" ? ["is_storable"] : [])];
  const read = () => odoo.searchRead<{ id: number; display_name: string; type?: string; is_storable?: boolean }>("product.product", [["id", "in", ids]], fields);

  const prods = await read();
  const todo = [];
  for (const p of prods) {
    if (isTracked(mode, p)) result.alreadyTracked++;
    else if (!canBeTracked(p)) result.failed.push({ id: p.id, name: p.display_name, reason: `type « ${p.type} » (service ou combo) : pas de stock possible` });
    else todo.push(p);
  }
  if (opts.dryRun || !todo.length) {
    result.enabled = todo.map((p) => ({ id: p.id, name: p.display_name }));
    return result;
  }

  const values = trackingValues(mode);
  try {
    await odoo.write("product.product", todo.map((p) => p.id), values);
  } catch {
    // Un produit refusé (ex. règle Odoo sur un article déjà utilisé) ne doit pas bloquer les autres.
    for (const p of todo) {
      try {
        await odoo.write("product.product", [p.id], values);
      } catch (err) {
        result.failed.push({ id: p.id, name: p.display_name, reason: err instanceof Error ? err.message : String(err) });
      }
    }
  }
  // Vérification par relecture.
  const failedIds = new Set(result.failed.map((f) => f.id));
  const after = new Map((await read()).map((p) => [p.id, p]));
  for (const p of todo) {
    if (failedIds.has(p.id)) continue;
    const a = after.get(p.id);
    if (a && isTracked(mode, a)) result.enabled.push({ id: p.id, name: p.display_name });
    else result.failed.push({ id: p.id, name: p.display_name, reason: "Odoo n'a pas enregistré le suivi" });
  }
  return result;
}

/** Messages lisibles pour le rapport d'import. */
export function trackingMessages(t: TrackingResult, dryRun: boolean): string[] {
  const out: string[] = [];
  const names = (l: Array<{ name: string }>) => l.slice(0, 8).map((x) => `« ${x.name} »`).join(", ") + (l.length > 8 ? ` et ${l.length - 8} autre(s)` : "");
  if (t.enabled.length) {
    out.push(
      dryRun
        ? `Suivi de l'inventaire : sera activé à l'import pour ${t.enabled.length} produit(s) — ${names(t.enabled)}.`
        : `Suivi de l'inventaire activé pour ${t.enabled.length} produit(s) — ${names(t.enabled)}.`,
    );
  }
  for (const f of t.failed) out.push(`Suivi de l'inventaire impossible pour « ${f.name} » (${f.reason}) : la réception est enregistrée, mais ce produit n'entre pas dans le stock. À vérifier dans Odoo.`);
  return out;
}
