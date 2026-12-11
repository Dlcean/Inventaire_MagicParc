#!/usr/bin/env node
/**
 * Faux serveur Odoo (JSON-RPC) pour développer et tester SANS accès à magicparc.odoo.com.
 * Données en mémoire, réinitialisées à chaque démarrage. Catalogue aligné sur samples/fnb/.
 *
 * Usage :
 *   npm run fnb:mock-odoo        (port 8069, version 18.0)
 *   MOCK_ODOO_VERSION=16.0 npm run fnb:mock-odoo
 * Puis dans .env.local : ODOO_URL=http://localhost:8069 (DB, identifiant et clé : n'importe quelles valeurs).
 *
 * GET /__db renvoie toute la base simulée ; GET /__state renvoie l'état (pickings, mouvements, quants) et la liste des appels reçus.
 */
import http from "node:http";

const PORT = Number(process.env.MOCK_ODOO_PORT ?? 8069);
const VERSION = process.env.MOCK_ODOO_VERSION ?? "18.0";
// Accepte aussi les versions SaaS d'Odoo Online (« saas~19.2+e »).
const MAJOR = Number.parseInt(VERSION.replace(/^saas~/, ""), 10);
// Simule le contrôle du nom de base d'Odoo : MOCK_ODOO_DB=magicparc refuse tout autre nom.
const EXPECTED_DB = process.env.MOCK_ODOO_DB;

const UNITS = [1, "Units"];
const KG = [2, "kg"];
// Options pour se rapprocher d'une base réelle :
//   MOCK_ODOO_NO_PURCHASE=1          module Achats absent (pas de product.supplierinfo ni de supplier_rank)
//   MOCK_ODOO_MOVE_UOM=product_uom_id nom du champ unité sur stock.move
const NO_PURCHASE = process.env.MOCK_ODOO_NO_PURCHASE === "1";
// MOCK_ODOO_NO_POS=1 : modules Point de vente / Commande autonome absents
const NO_POS = process.env.MOCK_ODOO_NO_POS === "1";
const MOVE_UOM = process.env.MOCK_ODOO_MOVE_UOM ?? "product_uom";
const tracking = (tracked) => (MAJOR >= 18 ? { is_storable: tracked, type: "consu" } : { type: tracked ? "product" : "consu" });
const product = (id, name, extra = {}) => ({
  id, name, display_name: extra.default_code ? `[${extra.default_code}] ${name}` : name,
  barcode: false, default_code: false, uom_id: UNITS, standard_price: 0, product_tmpl_id: [id, name], active: true, categ_id: [1, "All"], sale_ok: true, purchase_ok: true,
  ...tracking(extra.tracked ?? true), ...extra,
});

const db = {
  "product.product": [
    product(10, "Coca-Cola canette 33cl", { barcode: "5449000000996", default_code: "COCA33", pos_categ_ids: [1], categ_id: [2, "Boissons sans alcool"] }),
    product(11, "Fanta Orange canette 33cl", { default_code: "FANTA33" }),
    product(12, "Eau minérale Henniez bleue 50cl", { pos_categ_ids: [1, 3] }),
    product(13, "Rivella rouge 1.5L"),
    product(14, "Bière blonde pression (fût 20L)", { sale_ok: false }), // consommation interne (non revendu tel quel)
    product(15, "Jus de pomme 20cl", { tracked: false, standard_price: 0.85, purchase_ok: false }), // suivi de stock désactivé
    product(20, "Frites surgelées 9mm 2.5kg"),
    product(21, "Pain hot-dog 60g", { default_code: "AE-1201" }),
    product(22, "Saucisse de veau", { uom_id: KG, pos_categ_ids: [2], categ_id: [4, "Alimentation"] }),
    product(23, "Ketchup seau 5kg"),
    // Catalogue de vente (caisse) : noms différents de ceux des fournisseurs
    // lock_tracking : simule le refus d'Odoo de changer le type d'un article déjà utilisé
    product(30, "Thé froid saveur pêche 50cl", { tracked: false, lock_tracking: true, categ_id: [2, "Boissons sans alcool"] }),
    product(31, "Aperol Spritz", { tracked: false, categ_id: [3, "Cocktails"] }),
  ],
  "product.supplierinfo": [
    { id: 1, product_code: "SUP-777", product_id: false, product_tmpl_id: [20, "Frites surgelées 9mm 2.5kg"], partner_id: [51, "Alimentation Exemple Sàrl"] },
    { id: 2, product_code: "BL-HEN50", product_id: [12, "Henniez"], product_tmpl_id: [12, "Henniez"], partner_id: [50, "Boissons du Léman SA"], price: 0.9 },
  ],
  "res.partner": [
    { id: 50, name: "Boissons du Léman SA", is_company: true, supplier_rank: 5 },
    { id: 51, name: "Alimentation Exemple Sàrl", is_company: true, supplier_rank: 3 },
  ],
  "stock.picking.type": [
    { id: 1, name: "Receipts", code: "incoming", default_location_src_id: [4, "Partners/Vendors"], default_location_dest_id: [8, "WH/Stock"], warehouse_id: [1, "Magic Parc"] },
    { id: 2, name: "Delivery Orders", code: "outgoing", default_location_src_id: [8, "WH/Stock"], default_location_dest_id: [5, "Partners/Customers"], warehouse_id: [1, "Magic Parc"] },
  ],
  "stock.location": [{ id: 4, name: "Vendors", usage: "supplier" }, { id: 8, name: "Stock", usage: "internal" }],
  "stock.warehouse": [{ id: 1, name: "Magic Parc", lot_stock_id: [8, "WH/Stock"] }],
  "stock.picking": [],
  "stock.move": [],
  "stock.quant": [
    { id: 1, product_id: [10, "Coca"], location_id: [8, "WH/Stock"], quantity: 100 },
    { id: 2, product_id: [12, "Henniez"], location_id: [8, "WH/Stock"], quantity: 18 },
    { id: 3, product_id: [22, "Saucisse de veau"], location_id: [8, "WH/Stock"], quantity: 42.5 },
  ],
  "pos.category": [{ id: 1, name: "Boissons" }, { id: 2, name: "Snacks" }, { id: 3, name: "Bar" }],
  "uom.uom": [{ id: 1, name: "Units" }, { id: 2, name: "kg" }, { id: 3, name: "L" }],
};

// Champs exposés par fields_get selon la version (l'application s'y adapte). Tout champ absent
// de cette liste est refusé en lecture comme en écriture, comme le fait Odoo (« Invalid field »).
const BOOL_LABELS = { sale_ok: "Peut être vendu", purchase_ok: "Peut être acheté", available_in_pos: "Disponible dans le PdV", self_order_available: "Disponible en commande autonome", is_storable: "Suivre l'inventaire", active: "Actif" };
const f = (...names) =>
  Object.fromEntries(names.filter(Boolean).map((n) => [n, n in BOOL_LABELS ? { type: "boolean", string: BOOL_LABELS[n] } : { type: "char", string: n }]));
const FIELDS = {
  "stock.move": f("id", "name", "state", "picking_id", "product_id", "product_uom_qty", MOVE_UOM, "location_id", "location_dest_id",
    ...(MAJOR >= 17 ? ["quantity", "picked"] : ["quantity_done"])),
  "stock.picking": f("id", "name", "state", "origin", "partner_id", "picking_type_id", "location_id", "location_dest_id", "scheduled_date", "move_ids"),
  "product.product": f("id", "name", "display_name", "barcode", "default_code", "uom_id", "standard_price", "product_tmpl_id", "active", "type", "categ_id", "qty_available", "incoming_qty", "list_price", "sale_ok", !NO_PURCHASE && "purchase_ok",
    !NO_POS && "available_in_pos", !NO_POS && MAJOR >= 17 && "self_order_available", !NO_POS && (MAJOR >= 17 ? "pos_categ_ids" : "pos_categ_id"),
    MAJOR >= 18 && "is_storable", MAJOR < 19 && "uom_po_id"),
  "product.supplierinfo": { ...f("id", "product_code", "product_name", "price", "min_qty"), partner_id: { type: "many2one", string: "Fournisseur" },
    product_tmpl_id: { type: "many2one", string: "Modèle" }, product_id: { type: "many2one", string: "Variante" } },
  "res.partner": f("id", "name", "display_name", "is_company", !NO_PURCHASE && "supplier_rank"),
};

function checkFields(model, names) {
  const known = FIELDS[model];
  if (!known) return;
  for (const n of names) if (!(n in known)) throw new Error(`Invalid field '${n}' on model '${model}'`);
}

const calls = [];
let seq = 1000;

function nameOf(model, id) {
  return db[model]?.find((r) => r.id === id)?.name ?? `#${id}`;
}
const M2O = { product_tmpl_id: "product.product", [MOVE_UOM]: "uom.uom", product_id: "product.product", uom_id: "uom.uom", uom_po_id: "uom.uom", product_uom: "uom.uom", location_id: "stock.location", location_dest_id: "stock.location", partner_id: "res.partner", picking_type_id: "stock.picking.type" };
/** Les many2one sont lus sous la forme [id, nom], comme dans Odoo. */
function normalize(vals) {
  const out = { ...vals };
  for (const [k, model] of Object.entries(M2O)) if (typeof out[k] === "number") out[k] = [out[k], nameOf(model, out[k])];
  return out;
}

function leaf(rec, [field, op, value]) {
  let x = rec[field];
  if (Array.isArray(x)) x = x[0];
  switch (op) {
    case "=": return x === value || (value === false && !x);
    case "!=": return x !== value;
    case "in": return value.includes(x);
    case "not in": return !value.includes(x);
    case "ilike": return String(x || "").toLowerCase().includes(String(value).toLowerCase());
    default: throw new Error(`opérateur non géré par le mock : ${op}`);
  }
}
/** Domaine Odoo en notation polonaise (|, &, !), ET implicite entre les feuilles. */
function match(rec, domain) {
  let i = 0;
  const next = () => {
    const t = domain[i++];
    if (t === "|") { const a = next(); const b = next(); return a || b; }
    if (t === "&") { const a = next(); const b = next(); return a && b; }
    if (t === "!") return !next();
    return leaf(rec, t);
  };
  let ok = true;
  while (i < domain.length) ok = next() && ok;
  return ok;
}

function addMoves(pickingId, commands = []) {
  for (const [cmd, , vals] of commands) {
    if (cmd !== 0) continue;
    checkFields("stock.move", Object.keys(vals));
    db["stock.move"].push({ id: ++seq, state: "draft", ...normalize(vals), picking_id: [pickingId, nameOf("stock.picking", pickingId)] });
  }
}

function execute(model, method, args, kw) {
  calls.push(`${model}.${method}`);
  if (NO_PURCHASE && model === "product.supplierinfo") throw new Error(`Object ${model} doesn't exist`);
  const rows = (db[model] ??= []);
  switch (method) {
    case "fields_get": return FIELDS[model] ?? {};
    // Comme le vrai Odoo : has_access dès la 18, check_access_rights jusqu'à la 18 (supprimé en 19).
    case "has_access":
      if (MAJOR < 18) throw new Error(`The method '${model}.has_access' does not exist`);
      return true;
    case "check_access_rights":
      if (MAJOR >= 19) throw new Error(`The method '${model}.check_access_rights' does not exist`);
      return true;
    case "search_count": return rows.filter((r) => match(r, args[0])).length;
    case "search_read": {
      checkFields(model, kw.fields ?? []);
      if (kw.order) {
        const f = String(kw.order).split(" ")[0];
        checkFields(model, [f]);
        // Comme Odoo : tri impossible sur un champ calculé non stocké.
        if (["display_name", "qty_available", "incoming_qty"].includes(f)) throw new Error(`Cannot convert ${model}.${f} to SQL because it is not stored`);
      }
      let r = rows.filter((x) => match(x, args[0]));
      if (kw.limit) r = r.slice(0, kw.limit);
      // Champs calculés du stock (comme Odoo) : quants + mouvements entrants validés / en attente.
      if (model === "product.product") r = r.map((p) => ({ ...p, ...stockOf(p) }));
      return r;
    }
    case "create": {
      const vals = Array.isArray(args[0]) ? args[0][0] : args[0];
      checkFields(model, Object.keys(vals).filter((k) => k !== "move_ids"));
      const id = ++seq;
      if (model === "stock.picking") {
        const { move_ids, ...rest } = vals;
        rows.push({ id, ...normalize(rest), name: `WH/IN/${String(id).padStart(5, "0")}`, state: "draft" });
        addMoves(id, move_ids);
      } else {
        const rec = { id, ...normalize(vals) };
        rec.name ??= `${model}#${id}`;
        rec.display_name ??= rec.default_code ? `[${rec.default_code}] ${rec.name}` : rec.name;
        if (model === "product.product") {
          rec.uom_id ??= UNITS;
          rec.list_price ??= 1; // comme Odoo : prix de vente 1 par défaut
          rec.categ_id ??= [1, "All"];
          rec.product_tmpl_id ??= [id, rec.name];
          rec.sale_ok ??= true; // comme Odoo : « Peut être vendu » coché par défaut
          if (!NO_PURCHASE) rec.purchase_ok ??= true;
          // Comme le module Commande autonome : case cochée d'office, même si la création demande False.
          if (!NO_POS && MAJOR >= 17) rec.self_order_available = true;
        }
        rows.push(rec);
      }
      return id;
    }
    case "write": {
      for (const id of args[0]) {
        const rec = rows.find((x) => x.id === id);
        if (!rec) throw new Error(`${model} ${id} introuvable`);
        const { move_ids, ...rest } = args[1];
        checkFields(model, Object.keys(rest));
        if (rec.lock_tracking && ("is_storable" in rest || "type" in rest)) throw new Error("You can not change the type of a product that was already used.");
        Object.assign(rec, normalize(rest));
        if (move_ids) addMoves(id, move_ids);
      }
      return true;
    }
    case "action_confirm":
    case "button_validate": {
      const state = method === "action_confirm" ? "assigned" : "done";
      for (const id of args[0]) {
        rows.find((x) => x.id === id).state = state;
        db["stock.move"].filter((m) => m.picking_id[0] === id).forEach((m) => (m.state = state));
      }
      return true;
    }
    case "action_apply_inventory": {
      for (const id of args[0]) {
        const q = rows.find((x) => x.id === id);
        if (q && q.inventory_quantity !== undefined) q.quantity = q.inventory_quantity;
      }
      return true;
    }
    default:
      throw new Error(`méthode non gérée par le mock : ${model}.${method}`);
  }
}

function stockOf(p) {
  const tracked = MAJOR >= 18 ? p.is_storable : p.type === "product";
  if (!tracked) return { qty_available: 0, incoming_qty: 0 };
  const moves = (db["stock.move"] ?? []).filter((m) => m.product_id?.[0] === p.id);
  const quants = (db["stock.quant"] ?? []).filter((q) => q.product_id?.[0] === p.id).reduce((a, q) => a + (q.quantity ?? 0), 0);
  const done = moves.filter((m) => m.state === "done").reduce((a, m) => a + m.product_uom_qty, 0);
  const incoming = moves.filter((m) => m.state !== "done" && m.state !== "cancel").reduce((a, m) => a + m.product_uom_qty, 0);
  return { qty_available: quants + done, incoming_qty: incoming };
}

http
  .createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      res.setHeader("Content-Type", "application/json");
      if (req.url === "/__db") {
        res.end(JSON.stringify(db));
        return;
      }
      if (req.url === "/__state") {
        res.end(JSON.stringify({ calls, pickings: db["stock.picking"], moves: db["stock.move"], quants: db["stock.quant"] }, null, 2));
        return;
      }
      let id = null;
      try {
        const payload = JSON.parse(body || "{}");
        id = payload.id;
        const { service, method, args } = payload.params ?? {};
        const dbName = service === "common" && method === "authenticate" ? args?.[0] : service === "object" ? args?.[0] : undefined;
        if (EXPECTED_DB && dbName !== undefined && dbName !== EXPECTED_DB) {
          throw new Error(`connection to server failed: FATAL: database "${dbName}" does not exist`);
        }
        let result;
        if (service === "common") {
          result = method === "version" ? { server_version: VERSION, server_version_info: [VERSION.startsWith("saas~") ? `saas~${MAJOR}` : MAJOR, 2, 0, "final", 0, "e"] } : 2;
        } else if (service === "object" && method === "execute_kw") {
          const [, , , model, m, a = [], kw = {}] = args;
          result = execute(model, m, a, kw);
        } else {
          throw new Error(`service non géré : ${service}.${method}`);
        }
        res.end(JSON.stringify({ jsonrpc: "2.0", id, result }));
      } catch (e) {
        res.end(JSON.stringify({ jsonrpc: "2.0", id, error: { code: 200, message: "Odoo Server Error", data: { name: "mock", message: e.message } } }));
      }
    });
  })
  .listen(PORT, () => console.log(`Faux Odoo ${VERSION} sur http://localhost:${PORT} (état : /__state)`));
