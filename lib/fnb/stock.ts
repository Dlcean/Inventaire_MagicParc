import "server-only";

import { m2oId, m2oName, odoo, type OdooDomain, type OdooMany2one } from "./odoo";
import { importedLines, listSessions } from "./session";
import type { StockOverview, StockRow } from "./types";

/**
 * Tableau de bord du stock F&B : quantités en stock lues en direct dans Odoo (lecture seule).
 *
 * Produits affichés :
 *  - tous les produits dont le suivi de l'inventaire est activé dans Odoo ;
 *  - les produits reçus via ce module (même sans suivi, pour signaler qu'il manque la case).
 *
 * Alerte : stock suivi entre 0 (exclu) et le seuil (exclu ; 30 par défaut, FNB_STOCK_ALERT_THRESHOLD).
 * Un stock à 0 ne déclenche PAS d'alerte : suivi pas encore initialisé ou volontairement non utilisé.
 */

export const DEFAULT_ALERT_THRESHOLD = (() => {
  const raw = process.env.FNB_STOCK_ALERT_THRESHOLD;
  const n = raw && raw.trim() ? Number(raw) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : 30;
})();

const MAX_PRODUCTS = 3000;

type OdooStockProduct = {
  id: number;
  display_name: string;
  default_code: string | false;
  uom_id: OdooMany2one;
  categ_id?: OdooMany2one;
  pos_categ_ids?: number[];
  pos_categ_id?: OdooMany2one;
  qty_available?: number;
  incoming_qty?: number;
  is_storable?: boolean;
  type?: string;
};

/** Dernière réception de chaque produit enregistrée via le module (date + quantité). */
async function receivedViaApp(): Promise<Map<number, { date: string; qty: number; supplier?: string }>> {
  const out = new Map<number, { date: string; qty: number; supplier?: string }>();
  const sessions = await listSessions(500); // du plus récent au plus ancien
  for (const s of sessions) {
    if (!s.odooPickingId) continue;
    const lines = importedLines(s) ?? s.lines;
    const date = s.deliveryDate ?? s.createdAt;
    for (const l of lines) {
      if (!l.matchedProductId || out.has(l.matchedProductId)) continue;
      const qty = lines.filter((x) => x.matchedProductId === l.matchedProductId).reduce((a, x) => a + x.qty, 0);
      out.set(l.matchedProductId, { date, qty, supplier: s.supplierName });
    }
  }
  return out;
}

export async function getStockOverview(threshold = DEFAULT_ALERT_THRESHOLD): Promise<StockOverview> {
  const storableField = (await odoo.hasField("product.product", "is_storable")) ? "is_storable" : "type";
  const hasIncoming = await odoo.hasField("product.product", "incoming_qty");
  // Catégorie PdV : pos_categ_ids (many2many, Odoo 17+) ou pos_categ_id (avant), si le Point de vente est installé.
  const posField = (await odoo.hasField("product.product", "pos_categ_ids"))
    ? "pos_categ_ids"
    : (await odoo.hasField("product.product", "pos_categ_id"))
      ? "pos_categ_id"
      : null;
  const fields = ["id", "display_name", "default_code", "uom_id", "categ_id", "qty_available", storableField,
    ...(hasIncoming ? ["incoming_qty"] : []), ...(posField ? [posField] : [])];
  const trackedDomain: OdooDomain = storableField === "is_storable" ? [["is_storable", "=", true]] : [["type", "=", "product"]];

  const [tracked, received] = await Promise.all([
    odoo.searchRead<OdooStockProduct>("product.product", trackedDomain, fields, { limit: MAX_PRODUCTS, order: "id" }),
    receivedViaApp(),
  ]);
  const seen = new Set(tracked.map((p) => p.id));
  const missingIds = [...received.keys()].filter((id) => !seen.has(id));
  const others = missingIds.length
    ? await odoo.searchRead<OdooStockProduct>("product.product", [["id", "in", missingIds]], fields)
    : [];

  const all = [...tracked, ...others];
  const posNames = new Map<number, string>();
  if (posField === "pos_categ_ids") {
    const ids = [...new Set(all.flatMap((p) => p.pos_categ_ids ?? []))];
    if (ids.length) {
      const cats = await odoo
        .searchRead<{ id: number; name: string }>("pos.category", [["id", "in", ids]], ["id", "name"])
        .catch(() => []); // droits insuffisants sur pos.category : colonne vide plutôt qu'une erreur
      for (const c of cats) posNames.set(c.id, c.name);
    }
  }
  const posCategoriesOf = (p: OdooStockProduct): string[] =>
    posField === "pos_categ_ids"
      ? (p.pos_categ_ids ?? []).map((id) => posNames.get(id)).filter((n): n is string => !!n)
      : p.pos_categ_id ? [m2oName(p.pos_categ_id) ?? ""].filter(Boolean) : [];

  const isTracked = (p: OdooStockProduct) => (storableField === "is_storable" ? p.is_storable === true : p.type === "product");

  const rows: StockRow[] = all.map((p) => {
    const tracksStock = isTracked(p);
    const qty = Number(p.qty_available ?? 0);
    const r = received.get(p.id);
    return {
      productId: p.id,
      name: p.display_name,
      defaultCode: p.default_code || undefined,
      category: m2oName(p.categ_id),
      posCategories: posCategoriesOf(p),
      uomId: m2oId(p.uom_id),
      uomName: m2oName(p.uom_id),
      tracksStock,
      qtyAvailable: tracksStock ? qty : undefined,
      incomingQty: tracksStock && hasIncoming ? Number(p.incoming_qty ?? 0) : undefined,
      status: !tracksStock ? "untracked" : qty <= 0 ? "zero" : qty < threshold ? "low" : "ok",
      lastReceivedAt: r?.date,
      lastReceivedQty: r?.qty,
      lastSupplier: r?.supplier,
      receivedViaApp: !!r,
    };
  });

  const order = { low: 0, ok: 1, zero: 2, untracked: 3 } as const;
  rows.sort((a, b) => order[a.status] - order[b.status] || (a.qtyAvailable ?? 0) - (b.qtyAvailable ?? 0) || a.name.localeCompare(b.name, "fr"));

  return {
    threshold,
    hasPosCategories: !!posField,
    generatedAt: new Date().toISOString(),
    truncated: tracked.length >= MAX_PRODUCTS,
    counts: {
      tracked: rows.filter((r) => r.tracksStock).length,
      low: rows.filter((r) => r.status === "low").length,
      zero: rows.filter((r) => r.status === "zero").length,
      untracked: rows.filter((r) => !r.tracksStock).length,
    },
    rows,
  };
}
