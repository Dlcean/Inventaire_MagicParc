import "server-only";

import { m2oId, odoo, type OdooMany2one } from "./odoo";

/**
 * Onglet Achat des fiches produit, mis à jour à l'import d'un bon.
 *
 * Règle métier : on ne part JAMAIS du principe qu'un produit est destiné à la vente.
 *  - La case Vente (sale_ok) et l'onglet Vente ne sont jamais modifiés ici : seule la fiche Odoo
 *    existante dit si le produit est revendu (ex. une bouteille de gin pour les cocktails ne l'est pas).
 *  - Onglet Achat : case Achat cochée si besoin, fournisseur du bon ajouté s'il manque,
 *    prix d'achat fournisseur mis à jour quand le bon en donne un (dans l'unité du produit).
 * Rien ici ne bloque l'import : un refus d'Odoo est signalé dans le rapport.
 */

export type PurchaseItem = {
  productId: number;
  productName: string;
  /** Référence article du fournisseur (imprimée sur le bon). */
  supplierCode?: string;
  /** Prix unitaire du bon, seulement si l'unité du bon correspond à celle du produit. */
  price?: number;
};

type SupplierInfoModel = { partnerField: "partner_id" | "name"; hasProductId: boolean; hasCode: boolean };

async function supplierInfoModel(): Promise<SupplierInfoModel | null> {
  try {
    const f = await odoo.fields("product.supplierinfo");
    // Odoo ≥ 13 : partner_id ; avant : le fournisseur s'appelait « name » (many2one).
    const partnerField = "partner_id" in f ? "partner_id" : f.name?.type === "many2one" ? "name" : null;
    if (!partnerField || !("product_tmpl_id" in f)) return null;
    return { partnerField, hasProductId: "product_id" in f, hasCode: "product_code" in f };
  } catch {
    return null; // module Achats absent ou droits insuffisants
  }
}

const fmt = (n: number) => n.toFixed(2);
const list = (names: string[]) => names.map((n) => `« ${n} »`).join(", ");

export async function syncPurchaseInfo(
  items: PurchaseItem[],
  supplier: { id?: number; name?: string },
  opts: { dryRun: boolean },
): Promise<string[]> {
  const msgs: string[] = [];
  if (!items.length) return msgs;
  const verb = opts.dryRun ? "sera" : "a été";

  const productFields = await odoo.fields("product.product");
  const hasSale = "sale_ok" in productFields;
  const hasPurchase = "purchase_ok" in productFields;
  const ids = [...new Set(items.map((i) => i.productId))];
  const products = await odoo.searchRead<{ id: number; display_name: string; product_tmpl_id: OdooMany2one; sale_ok?: boolean; purchase_ok?: boolean; standard_price?: number }>(
    "product.product",
    [["id", "in", ids]],
    ["id", "display_name", "product_tmpl_id", "standard_price", ...(hasSale ? ["sale_ok"] : []), ...(hasPurchase ? ["purchase_ok"] : [])],
  );
  const byId = new Map(products.map((p) => [p.id, p]));

  // Case Achat : cochée sur tout produit reçu d'un fournisseur. La case Vente n'est jamais touchée.
  if (hasPurchase) {
    const off = products.filter((p) => p.purchase_ok === false);
    if (off.length) {
      if (!opts.dryRun) {
        try {
          await odoo.write("product.product", off.map((p) => p.id), { purchase_ok: true });
        } catch (err) {
          msgs.push(`Case Achat non cochée (refus d'Odoo : ${err instanceof Error ? err.message : String(err)}).`);
        }
      }
      msgs.push(`Case Achat ${opts.dryRun ? "sera cochée" : "cochée"} sur ${list(off.map((p) => p.display_name))}.`);
    }
  }
  if (hasSale) {
    const internal = products.filter((p) => p.sale_ok === false).map((p) => p.display_name);
    if (internal.length) msgs.push(`Non destinés à la revente dans Odoo (onglet Vente non modifié) : ${list(internal.slice(0, 8))}${internal.length > 8 ? "…" : ""}.`);
  }

  const model = await supplierInfoModel();
  if (!model) {
    msgs.push("Module Achats absent d'Odoo : fournisseur et prix d'achat fournisseur non renseignés.");
    return msgs;
  }
  if (!supplier.id) {
    msgs.push(`Fournisseur ${supplier.name ? `« ${supplier.name} » ` : ""}introuvable dans Odoo : onglet Achat non complété (fournisseur à créer dans Odoo puis bon à relancer, ou à ajouter à la main).`);
    return msgs;
  }

  // Une ligne par modèle de produit (l'onglet Achat est sur le modèle).
  const byTmpl = new Map<number, { item: PurchaseItem; name: string; standardPrice?: number }>();
  for (const it of items) {
    const p = byId.get(it.productId);
    const tmpl = p ? m2oId(p.product_tmpl_id) : undefined;
    if (!p || !tmpl) continue;
    const prev = byTmpl.get(tmpl);
    byTmpl.set(tmpl, {
      item: { ...it, price: it.price ?? prev?.item.price, supplierCode: it.supplierCode ?? prev?.item.supplierCode },
      name: p.display_name,
      standardPrice: p.standard_price,
    });
  }
  const tmplIds = [...byTmpl.keys()];
  if (!tmplIds.length) return msgs;

  const pf = model.partnerField;
  const existing = await odoo.searchRead<Record<string, unknown> & { id: number; product_tmpl_id: OdooMany2one; price?: number; product_code?: string | false }>(
    "product.supplierinfo",
    [["product_tmpl_id", "in", tmplIds], [pf, "=", supplier.id]],
    ["id", "product_tmpl_id", "price", ...(model.hasCode ? ["product_code"] : [])],
  );
  const infoByTmpl = new Map<number, (typeof existing)[number]>();
  for (const e of existing) {
    const t = m2oId(e.product_tmpl_id);
    if (t && !infoByTmpl.has(t)) infoByTmpl.set(t, e);
  }

  const added: string[] = [];
  const repriced: string[] = [];
  const failed: string[] = [];
  for (const [tmpl, { item, name, standardPrice }] of byTmpl) {
    const info = infoByTmpl.get(tmpl);
    try {
      if (!info) {
        // Prix fournisseur : celui du bon, sinon le prix d'achat de la fiche (jamais 0 inventé).
        const price = item.price ?? (standardPrice && standardPrice > 0 ? standardPrice : undefined);
        const vals: Record<string, unknown> = { [pf]: supplier.id, product_tmpl_id: tmpl, min_qty: 0 };
        if (price !== undefined) vals.price = price;
        if (item.supplierCode && model.hasCode) vals.product_code = item.supplierCode;
        if (!opts.dryRun) await odoo.create("product.supplierinfo", vals);
        added.push(`${name}${price !== undefined ? ` (${fmt(price)})` : ""}`);
      } else {
        const vals: Record<string, unknown> = {};
        if (item.price !== undefined && Math.abs((info.price ?? 0) - item.price) > 0.0001) vals.price = item.price;
        if (item.supplierCode && model.hasCode && !info.product_code) vals.product_code = item.supplierCode;
        if (Object.keys(vals).length) {
          if (!opts.dryRun) await odoo.write("product.supplierinfo", [info.id], vals);
          if ("price" in vals) repriced.push(`${name} : ${fmt(info.price ?? 0)} → ${fmt(item.price!)}`);
        }
      }
    } catch (err) {
      failed.push(`${name} (${err instanceof Error ? err.message : String(err)})`);
    }
  }
  const who = supplier.name ? `« ${supplier.name} »` : `#${supplier.id}`;
  if (added.length) msgs.push(`Onglet Achat : fournisseur ${who} ${verb} ajouté sur ${added.length} produit(s) — ${list(added)}.`);
  if (repriced.length) msgs.push(`Onglet Achat : prix d'achat fournisseur ${opts.dryRun ? "sera mis" : "mis"} à jour — ${repriced.join(", ")}.`);
  if (failed.length) msgs.push(`Onglet Achat non mis à jour pour ${failed.join(", ")}.`);
  return msgs;
}
