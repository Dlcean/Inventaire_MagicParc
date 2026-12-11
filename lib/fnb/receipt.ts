import "server-only";

import { syncPurchaseInfo, type PurchaseItem } from "./purchase-info";
import { ensureStockTracking, trackingMessages } from "./product-setup";
import { deltaByProduct } from "./delta";
import { m2oId, m2oName, odoo, type OdooMany2one } from "./odoo";
import { pickingOrigin as originFor } from "./origin";
import { currentVersion, importedLines } from "./session";
import { uomWarning } from "./uom";
import { hasProduct } from "./lines";
import type { ImportReport, Line, OdooAdjustment, Session } from "./types";

/**
 * Création et modification des réceptions Odoo (stock.picking de type « incoming »).
 *
 * Règles métier :
 *  - Traçabilité : origin = « AI-BL-<n° de bon> ». Un picking non annulé avec la même origin
 *    bloque un second import (anti-doublon, ex. double-clic ou rejeu réseau).
 *  - Le picking est créé puis confirmé ; la validation (button_validate, mouvement de stock réel)
 *    n'a lieu QUE si l'utilisateur l'a explicitement demandé.
 *  - Mode dry-run : tout est calculé et vérifié (produits, emplacements, type d'opération)
 *    mais rien n'est écrit dans Odoo.
 */

export class ImportError extends Error {}

type ReceiptContext = {
  pickingTypeId: number;
  locationId: number; // emplacement fournisseur
  locationDestId: number; // stock
  movesField: "move_ids" | "move_lines";
  qtyMode: "quantity_picked" | "quantity_done";
  /** Champ unité du mouvement : `product_uom` (≤ 18) ou `product_uom_id` (renommage possible en 19+). */
  uomField: "product_uom" | "product_uom_id";
  /** Champ « suivi du stock » du produit : is_storable (18+) ou type = product (≤ 17). */
  storableField: "is_storable" | "type";
  moveHasName: boolean;
};

let ctxCache: ReceiptContext | null = null;

/** Résout (une fois par instance) type d'opération, emplacements et particularités de version Odoo. */
export async function resolveReceiptContext(): Promise<ReceiptContext> {
  if (ctxCache) return ctxCache;

  const envTypeId = Number(process.env.RECEIPTS_PICKING_TYPE_ID);
  const types = await odoo.searchRead<{
    id: number;
    name: string;
    code: string;
    default_location_src_id: OdooMany2one;
    default_location_dest_id: OdooMany2one;
    warehouse_id: OdooMany2one;
  }>(
    "stock.picking.type",
    envTypeId ? [["id", "=", envTypeId]] : [["code", "=", "incoming"]],
    ["id", "name", "code", "default_location_src_id", "default_location_dest_id", "warehouse_id"],
    { limit: 1 },
  );
  const type = types[0];
  if (!type) throw new ImportError("Type d'opération « Réceptions » introuvable : vérifier RECEIPTS_PICKING_TYPE_ID.");
  if (type.code !== "incoming") throw new ImportError(`Le type d'opération ${type.id} (${type.name}) n'est pas une réception.`);

  let locationId = m2oId(type.default_location_src_id);
  if (!locationId) {
    const [sup] = await odoo.searchRead<{ id: number }>("stock.location", [["usage", "=", "supplier"]], ["id"], { limit: 1 });
    locationId = sup?.id;
  }
  let locationDestId = m2oId(type.default_location_dest_id);
  if (!locationDestId && m2oId(type.warehouse_id)) {
    const [wh] = await odoo.searchRead<{ lot_stock_id: OdooMany2one }>("stock.warehouse", [["id", "=", m2oId(type.warehouse_id)!]], ["lot_stock_id"]);
    locationDestId = m2oId(wh?.lot_stock_id);
  }
  if (!locationId || !locationDestId) throw new ImportError("Emplacements source/destination de la réception introuvables.");

  // Particularités de version : Odoo 17+ remplace quantity_done par quantity + picked.
  const moveFields = await odoo.fields("stock.move");
  const pickingFields = await odoo.fields("stock.picking");

  ctxCache = {
    pickingTypeId: type.id,
    locationId,
    locationDestId,
    movesField: "move_ids" in pickingFields ? "move_ids" : "move_lines",
    qtyMode: "picked" in moveFields ? "quantity_picked" : "quantity_done",
    moveHasName: "name" in moveFields,
    uomField: "product_uom" in moveFields || !("product_uom_id" in moveFields) ? "product_uom" : "product_uom_id",
    storableField: (await odoo.hasField("product.product", "is_storable")) ? "is_storable" : "type",
  };
  return ctxCache;
}

export function pickingOrigin(session: Session): string {
  return originFor(session.deliveryNoteNumber, session.id);
}

/** Contrôles bloquants avant import. Retourne la liste des erreurs (vide si OK). */
export function validateLinesForImport(lines: Line[]): string[] {
  const errors: string[] = [];
  if (!lines.length) errors.push("Le bon ne contient aucune ligne.");
  lines.forEach((l, i) => {
    const label = `Ligne ${i + 1} (${l.rawDescription})`;
    if (!hasProduct(l)) errors.push(`${label} : aucun produit Odoo associé.`);
    if (!Number.isFinite(l.qty)) errors.push(`${label} : quantité invalide.`);
    else if (l.qty < 0) errors.push(`${label} : quantité négative interdite sur une réception.`);
  });
  return errors;
}

async function productUoms(
  productIds: number[],
  ctx?: ReceiptContext,
): Promise<Map<number, { uomId: number; uomName?: string; name: string; tracksStock: boolean; standardPrice?: number }>> {
  const extra = ctx ? [ctx.storableField] : [];
  const prods = await odoo.searchRead<{ id: number; display_name: string; uom_id: OdooMany2one; is_storable?: boolean; type?: string; standard_price?: number }>(
    "product.product",
    [["id", "in", productIds]],
    ["id", "display_name", "uom_id", "standard_price", ...extra],
  );
  return new Map(
    prods.map((p) => [
      p.id,
      {
        uomId: m2oId(p.uom_id)!,
        uomName: m2oName(p.uom_id),
        name: p.display_name,
        standardPrice: typeof p.standard_price === "number" ? p.standard_price : undefined,
        // Odoo 18+ : case « Suivre l'inventaire » (is_storable) ; ≤ 17 : type « Article stockable ».
        tracksStock: !ctx ? true : ctx.storableField === "is_storable" ? p.is_storable !== false : p.type === "product",
      },
    ]),
  );
}



function moveValues(ctx: ReceiptContext, m: { productId: number; qty: number; uomId: number; name: string }) {
  const v: Record<string, unknown> = {
    product_id: m.productId,
    product_uom_qty: m.qty,
    [ctx.uomField]: m.uomId,
    location_id: ctx.locationId,
    location_dest_id: ctx.locationDestId,
  };
  if (ctx.moveHasName) v.name = m.name;
  return v;
}

/** Valide un picking : renseigne les quantités faites puis appelle button_validate. */
async function validatePicking(ctx: ReceiptContext, pickingId: number, warnings: string[]): Promise<void> {
  const moves = await odoo.searchRead<{ id: number; product_uom_qty: number; state: string }>(
    "stock.move",
    [["picking_id", "=", pickingId], ["state", "not in", ["done", "cancel"]]],
    ["id", "product_uom_qty", "state"],
  );
  for (const mv of moves) {
    await odoo.write(
      "stock.move",
      [mv.id],
      ctx.qtyMode === "quantity_picked" ? { quantity: mv.product_uom_qty, picked: true } : { quantity_done: mv.product_uom_qty },
    );
  }
  const res = await odoo.callMethod<unknown>("stock.picking", "button_validate", [pickingId]);
  if (res && typeof res === "object") {
    // Odoo renvoie une action (assistant) au lieu de True : reliquat, transfert immédiat, etc.
    const model = (res as { res_model?: string }).res_model ?? "assistant";
    warnings.push(`Odoo demande une confirmation supplémentaire (${model}) : terminer la validation dans Odoo.`);
  }
}

async function readPicking(id: number) {
  const [p] = await odoo.searchRead<{ id: number; name: string; state: string }>("stock.picking", [["id", "=", id]], ["id", "name", "state"]);
  return p;
}

/**
 * Contrôles à faire AVANT toute écriture (y compris la création des nouveaux produits) :
 * lignes valides et pas de réception déjà existante pour ce bon.
 */
export async function preflightImport(session: Session): Promise<void> {
  if (session.odooPickingId) {
    throw new ImportError(`Ce bon est déjà importé (picking ${session.odooPickingName ?? session.odooPickingId}). Utiliser « Appliquer les modifications ».`);
  }
  const errors = validateLinesForImport(session.lines);
  if (errors.length) throw new ImportError(errors.join("\n"));
  const origin = pickingOrigin(session);
  const existing = await odoo.searchRead<{ id: number; name: string }>(
    "stock.picking",
    [["origin", "=", origin], ["state", "!=", "cancel"]],
    ["id", "name"],
    { limit: 1 },
  );
  if (existing.length) throw new ImportError(`Une réception ${existing[0].name} avec l'origine ${origin} existe déjà dans Odoo.`);
}

/**
 * Import d'une session dans Odoo : création du stock.picking (réception).
 * Les produits « à créer » doivent avoir été créés juste avant (materializeNewProducts) ;
 * en simulation, ils sont seulement annoncés.
 */
export async function importSession(
  session: Session,
  opts: { dryRun: boolean; validate: boolean; partnerId?: number },
): Promise<ImportReport> {
  if (session.odooPickingId) {
    throw new ImportError(`Ce bon est déjà importé (picking ${session.odooPickingName ?? session.odooPickingId}). Utiliser « Appliquer les modifications ».`);
  }
  const errors = validateLinesForImport(session.lines);
  if (errors.length) throw new ImportError(errors.join("\n"));

  const ctx = await resolveReceiptContext();
  const origin = pickingOrigin(session);
  const warnings: string[] = [];

  // Anti-doublon : une réception active avec la même origine existe déjà ?
  const existing = await odoo.searchRead<{ id: number; name: string }>(
    "stock.picking",
    [["origin", "=", origin], ["state", "!=", "cancel"]],
    ["id", "name"],
    { limit: 1 },
  );
  if (existing.length) {
    throw new ImportError(`Une réception ${existing[0].name} avec l'origine ${origin} existe déjà dans Odoo.`);
  }

  // Lignes à quantité nulle : ignorées (avertissement), jamais envoyées à Odoo.
  const lines = session.lines.filter((l) => {
    if (l.qty === 0) warnings.push(`« ${l.rawDescription} » ignorée (quantité 0).`);
    return l.qty > 0;
  });

  // Produits à créer : annoncés en simulation ; en import réel, ils ont déjà été créés par la route.
  const toCreate = lines.filter((l) => l.newProduct);
  if (toCreate.length && !opts.dryRun) throw new ImportError("Produits à créer non traités : relancer l'import.");
  const newMoves = toCreate.map((l) => ({
    productId: 0,
    productName: `${l.newProduct!.name} (nouveau)`,
    qty: l.qty,
    uomId: l.newProduct!.uomId ?? 0,
    name: l.newProduct!.name,
    unitCost: l.newProduct!.standardPrice,
    bonPrice: l.unitPrice,
  }));
  if (toCreate.length) {
    const names = [...new Set(toCreate.map((l) => `« ${l.newProduct!.name} »`))];
    warnings.push(`Sera créé dans Odoo à l'import (${names.length}) : ${names.join(", ")} — achat uniquement (case Vente décochée), fournisseur du bon dans l'onglet Achat, prix d'achat du bon, suivi de l'inventaire activé, hors commande autonome.`);
  }
  const existingLines = lines.filter((l) => !l.newProduct);

  const uoms = await productUoms([...new Set(existingLines.map((l) => l.matchedProductId!))], ctx);
  const purchaseItems: PurchaseItem[] = [];
  const moves = existingLines.map((l) => {
    const p = uoms.get(l.matchedProductId!);
    if (!p) throw new ImportError(`Produit Odoo ${l.matchedProductId} introuvable ou archivé.`);
    // Décision MVP : pas de conversion d'unité, avertissement seulement.
    const uomMsg = uomWarning(l.uom, p.uomName);
    if (uomMsg) warnings.push(`« ${l.rawDescription} » (${l.qty}) — ${uomMsg}`);
    // Onglet Achat : prix du bon repris seulement s'il est dans l'unité du produit Odoo.
    purchaseItems.push({ productId: l.matchedProductId!, productName: p.name, supplierCode: l.sku, price: uomMsg ? undefined : l.unitPrice });
    // Description du mouvement = nom officiel Odoo (la désignation du bon reste dans l'historique de l'app).
    // Prix : aucun prix n'est envoyé sur la réception ; Odoo valorise avec le prix d'achat de la fiche,
    // qui sert donc de prix par défaut quand le bon n'en a pas. Le prix du bon est montré pour comparaison.
    return {
      productId: l.matchedProductId!,
      productName: p.name,
      qty: l.qty,
      uomId: p.uomId,
      name: p.name,
      unitCost: p.standardPrice,
      bonPrice: l.unitPrice,
    };
  });
  // Toute marchandise qui passe par un bon est suivie en stock : activation AVANT la création
  // (et la validation) de la réception, pour que les quantités reçues entrent bien dans le stock.
  const tracking = await ensureStockTracking([...uoms.keys()], { dryRun: opts.dryRun });
  warnings.push(...trackingMessages(tracking, opts.dryRun));
  // Onglet Achat (fournisseur, prix d'achat fournisseur) ; l'onglet Vente n'est jamais touché.
  try {
    warnings.push(...(await syncPurchaseInfo(purchaseItems, { id: opts.partnerId, name: session.supplierName }, { dryRun: opts.dryRun })));
  } catch (err) {
    warnings.push(`Onglet Achat non mis à jour : ${err instanceof Error ? err.message : String(err)}`);
  }
  // Propositions automatiques peu sûres : à relire avant l'import (non bloquant).
  const unsure = existingLines.filter((l) => (l.matchMethod === "fuzzy" || l.matchMethod === "catalog") && l.confidence < 0.6);
  if (unsure.length) {
    warnings.push(`${unsure.length} produit(s) proposé(s) automatiquement avec une confiance faible : vérifier ${unsure.slice(0, 6).map((l) => `« ${l.rawDescription} » → « ${l.matchedProductName} »`).join(", ")}${unsure.length > 6 ? "…" : ""}.`);
  }
  moves.push(...newMoves);

  const report: ImportReport = {
    dryRun: opts.dryRun,
    validated: false,
    origin,
    pickingTypeId: ctx.pickingTypeId,
    locationId: ctx.locationId,
    locationDestId: ctx.locationDestId,
    partnerId: opts.partnerId,
    moves,
    warnings,
  };
  if (opts.dryRun) return report;

  const pickingValues: Record<string, unknown> = {
    picking_type_id: ctx.pickingTypeId,
    origin,
    location_id: ctx.locationId,
    location_dest_id: ctx.locationDestId,
    [ctx.movesField]: moves.map((m) => [0, 0, moveValues(ctx, m)]),
  };
  if (opts.partnerId) pickingValues.partner_id = opts.partnerId;
  if (session.deliveryDate) pickingValues.scheduled_date = `${session.deliveryDate} 08:00:00`;

  const pickingId = await odoo.create("stock.picking", pickingValues);
  report.pickingId = pickingId;
  await odoo.callMethod("stock.picking", "action_confirm", [pickingId]);

  if (opts.validate) {
    await validatePicking(ctx, pickingId, warnings);
  }
  const p = await readPicking(pickingId);
  report.pickingName = p?.name;
  report.pickingState = p?.state;
  report.validated = p?.state === "done";
  return report;
}

// ---------------------------------------------------------------------------
// Modifications après import
// ---------------------------------------------------------------------------

export type AdjustmentStrategy = OdooAdjustment["strategy"];

export type AdjustmentPlan = {
  pickingState: string;
  strategy: AdjustmentStrategy;
  allowedStrategies: AdjustmentStrategy[];
  changes: Array<{ productId: number; description: string; diff: number }>;
  warnings: string[];
};

/** Détermine la stratégie applicable selon l'état du picking Odoo. */
export async function planAdjustment(session: Session, requested?: AdjustmentStrategy): Promise<AdjustmentPlan> {
  if (!session.odooPickingId) throw new ImportError("Ce bon n'est pas encore importé : il suffit de modifier le brouillon.");
  const base = importedLines(session);
  if (!base) throw new ImportError("Version importée introuvable dans l'historique.");
  const unmatched = session.lines.filter((l) => !hasProduct(l));
  if (unmatched.length) throw new ImportError(`${unmatched.length} ligne(s) sans produit Odoo : terminer la réconciliation.`);
  const neg = session.lines.filter((l) => l.qty < 0);
  if (neg.length) throw new ImportError("Quantités négatives interdites : supprimer la ligne ou mettre 0.");

  const picking = await readPicking(session.odooPickingId);
  if (!picking) throw new ImportError("Le picking Odoo n'existe plus.");
  const changes = [...deltaByProduct(base, session.lines)].map(([productId, v]) => ({ productId, ...v }));
  const warnings: string[] = [];
  for (const l of session.lines.filter((x) => x.newProduct)) {
    warnings.push(`« ${l.newProduct!.name} » sera créé dans Odoo au moment d'appliquer, puis ajouté (+${l.qty}).`);
  }

  let allowed: AdjustmentStrategy[];
  if (picking.state === "cancel") throw new ImportError(`Le picking ${picking.name} est annulé dans Odoo.`);
  if (picking.state !== "done") {
    allowed = ["picking_update"];
  } else {
    allowed = ["inventory_adjustment"];
    if (changes.every((c) => c.diff > 0)) allowed.push("complementary_receipt");
    else warnings.push("Des quantités diminuent : pour un vrai retour fournisseur, utiliser « Retour » sur la réception dans Odoo ; sinon l'ajustement d'inventaire corrige le stock.");
  }
  const strategy = requested && allowed.includes(requested) ? requested : allowed[0];
  return { pickingState: picking.state, strategy, allowedStrategies: allowed, changes, warnings };
}

/** Applique (ou simule) la modification dans Odoo. Retourne l'entrée d'historique. */
export async function applyAdjustment(session: Session, opts: { dryRun: boolean; strategy?: AdjustmentStrategy }): Promise<{ plan: AdjustmentPlan; adjustment: OdooAdjustment }> {
  const plan = await planAdjustment(session, opts.strategy);
  const ctx = await resolveReceiptContext();
  const odooIds: number[] = [];
  const fromVersion = session.importedVersion!;
  const toVersion = currentVersion(session).version;

  if (!plan.changes.length) throw new ImportError("Aucun écart de quantité par rapport à la version importée.");

  if (!opts.dryRun) {
    // Produits ajoutés après l'import : suivi activé avant toute écriture de stock.
    const tracking = await ensureStockTracking(plan.changes.map((c) => c.productId), { dryRun: false });
    plan.warnings.push(...trackingMessages(tracking, false));
    if (plan.strategy === "picking_update") {
      // Picking non validé : on met à jour les mouvements existants / en ajoute / met à 0.
      const moves = await odoo.searchRead<{ id: number; product_id: OdooMany2one; product_uom_qty: number }>(
        "stock.move",
        [["picking_id", "=", session.odooPickingId!], ["state", "not in", ["done", "cancel"]]],
        ["id", "product_id", "product_uom_qty"],
      );
      const uoms = await productUoms(plan.changes.map((c) => c.productId));
      const toCreate: unknown[] = [];
      for (const c of plan.changes) {
        const mv = moves.find((m) => m.product_id && m.product_id[0] === c.productId);
        if (mv) {
          const qty = Math.max(0, mv.product_uom_qty + c.diff);
          await odoo.write("stock.move", [mv.id], { product_uom_qty: qty });
          odooIds.push(mv.id);
          if (qty === 0) plan.warnings.push(`« ${c.description} » mis à 0 : le mouvement sera annulé à la validation.`);
        } else if (c.diff > 0) {
          const u = uoms.get(c.productId);
          if (!u) throw new ImportError(`Produit ${c.productId} introuvable.`);
          toCreate.push([0, 0, moveValues(ctx, { productId: c.productId, qty: c.diff, uomId: u.uomId, name: c.description })]);
        }
      }
      if (toCreate.length) await odoo.write("stock.picking", [session.odooPickingId!], { [ctx.movesField]: toCreate });
    } else if (plan.strategy === "inventory_adjustment") {
      // Picking validé : correction du stock par ajustement d'inventaire (quant à l'emplacement de réception).
      for (const c of plan.changes) {
        const quants = await odoo.searchRead<{ id: number; quantity: number }>(
          "stock.quant",
          [["product_id", "=", c.productId], ["location_id", "=", ctx.locationDestId]],
          ["id", "quantity"],
        );
        if (quants.length > 1) plan.warnings.push(`« ${c.description} » : plusieurs quants (lots/colis) — vérifier l'ajustement dans Odoo.`);
        const current = quants.reduce((s, q) => s + q.quantity, 0);
        const target = current + c.diff;
        if (target < 0) plan.warnings.push(`« ${c.description} » : le stock deviendrait négatif (${target}).`);
        const quantId = await odoo.create(
          "stock.quant",
          { product_id: c.productId, location_id: ctx.locationDestId, inventory_quantity: target },
          { inventory_mode: true },
        );
        odooIds.push(quantId);
      }
      if (odooIds.length) await odoo.callMethod("stock.quant", "action_apply_inventory", odooIds);
    } else {
      // Réception complémentaire pour les quantités supplémentaires.
      const uoms = await productUoms(plan.changes.map((c) => c.productId));
      const n = (session.adjustments?.filter((a) => !a.dryRun).length ?? 0) + 1;
      const pickingId = await odoo.create("stock.picking", {
        picking_type_id: ctx.pickingTypeId,
        origin: `${pickingOrigin(session)}-COMPL${n}`,
        location_id: ctx.locationId,
        location_dest_id: ctx.locationDestId,
        ...(session.supplierPartnerId ? { partner_id: session.supplierPartnerId } : {}),
        [ctx.movesField]: plan.changes.map((c) => [
          0,
          0,
          moveValues(ctx, { productId: c.productId, qty: c.diff, uomId: uoms.get(c.productId)!.uomId, name: c.description }),
        ]),
      });
      await odoo.callMethod("stock.picking", "action_confirm", [pickingId]);
      odooIds.push(pickingId);
    }
  }

  const summary = plan.changes.map((c) => `${c.description} ${c.diff > 0 ? "+" : ""}${c.diff}`).join(", ");
  return {
    plan,
    adjustment: {
      createdAt: new Date().toISOString(),
      strategy: plan.strategy,
      fromVersion,
      toVersion,
      odooIds,
      dryRun: opts.dryRun,
      summary,
    },
  };
}

export async function refreshPickingState(session: Session): Promise<void> {
  if (!session.odooPickingId) return;
  const p = await readPicking(session.odooPickingId);
  if (p) {
    session.odooPickingState = p.state;
    session.odooPickingName = p.name;
  }
}
