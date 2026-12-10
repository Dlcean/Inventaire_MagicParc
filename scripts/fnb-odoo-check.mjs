#!/usr/bin/env node
/**
 * Test de connexion Odoo hors application (étape 2 du plan).
 * Usage : npm run fnb:odoo-check   (lit .env.local)
 *
 * Affiche : version du serveur, uid du bot, types d'opération « Réceptions »
 * (→ valeur à mettre dans RECEIPTS_PICKING_TYPE_ID) et emplacements fournisseur.
 */
const { ODOO_URL, ODOO_USERNAME, ODOO_API_KEY } = process.env;
// Nom de base : si une adresse a été collée, on garde le sous-domaine Odoo Online.
const ODOO_DB = (process.env.ODOO_DB ?? "").trim().match(/^(?:https?:\/\/)?([^./:]+)\.odoo\.com/i)?.[1] ?? process.env.ODOO_DB;
for (const [k, v] of Object.entries({ ODOO_URL, ODOO_DB, ODOO_USERNAME, ODOO_API_KEY })) {
  if (!v) {
    console.error(`✗ Variable manquante : ${k}`);
    process.exit(1);
  }
}
const url = new URL(/^https?:\/\//i.test(ODOO_URL.trim()) ? ODOO_URL.trim() : `https://${ODOO_URL.trim()}`).origin; // retire /odoo, /web…
const SUPPORTED = { min: 16, max: 19 }; // Odoo 16 à 19 en JSON-RPC classique
const PLAN_HINT =
  "Si les identifiants sont corrects, vérifier l'abonnement : sur Odoo Online, l'API externe n'est disponible qu'avec le plan Custom.";
let reachable = false;

async function call(service, method, args) {
  const res = await fetch(`${url}/jsonrpc`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", method: "call", params: { service, method, args }, id: Date.now() }),
  });
  if (res.status === 403 || res.status === 404) throw new Error(`HTTP ${res.status} sur /jsonrpc — API externe inaccessible. ${PLAN_HINT}`);
  const json = await res.json();
  if (json.error) throw new Error(json.error.data?.message ?? json.error.message);
  return json.result;
}

try {
  const version = await call("common", "version", []);
  reachable = true;
  console.log(`✓ Odoo joignable — version ${version.server_version}`);
  const major = Number.parseInt(String(version.server_version_info?.[0] ?? version.server_version).replace(/^saas~/, ""), 10);
  if (major < SUPPORTED.min || major > SUPPORTED.max) {
    console.warn(`⚠ Version hors de la plage ciblée (${SUPPORTED.min} à ${SUPPORTED.max})${major > SUPPORTED.max ? " : envisager ODOO_API_MODE=json2" : ""}`);
  } else {
    console.log(`✓ Version dans la plage ciblée (${SUPPORTED.min} à ${SUPPORTED.max})`);
  }

  const uid = await call("common", "authenticate", [ODOO_DB, ODOO_USERNAME, ODOO_API_KEY, {}]);
  if (!uid) throw new Error(`Authentification refusée : vérifier ODOO_DB, ODOO_USERNAME et ODOO_API_KEY. ${PLAN_HINT}`);
  console.log(`✓ Authentifié : ${ODOO_USERNAME} (uid ${uid}) — l'API externe est ouverte (plan compatible)`);

  const exec = (model, method, args, kwargs = {}) => call("object", "execute_kw", [ODOO_DB, uid, ODOO_API_KEY, model, method, args, kwargs]);

  const types = await exec("stock.picking.type", "search_read", [[["code", "=", "incoming"]]], {
    fields: ["id", "name", "warehouse_id", "default_location_src_id", "default_location_dest_id"],
  });
  console.log("\nTypes d'opération « Réception » (RECEIPTS_PICKING_TYPE_ID) :");
  if (types.length === 1) console.log(`  → suggestion : RECEIPTS_PICKING_TYPE_ID=${types[0].id}`);
  for (const t of types) {
    console.log(`  id=${t.id}  ${t.name}  [entrepôt : ${t.warehouse_id?.[1] ?? "—"}]  ${t.default_location_src_id?.[1] ?? "?"} → ${t.default_location_dest_id?.[1] ?? "?"}`);
  }

  const count = await exec("product.product", "search_count", [[]]);
  console.log(`\n✓ Lecture produits OK : ${count} variante(s) de produit visibles par le bot`);

  const rights = {};
  for (const [model, op] of [["stock.picking", "create"], ["stock.quant", "write"], ["product.product", "create"]]) {
    // Odoo 18+ : has_access ; ≤ 17 : check_access_rights (supprimé en Odoo 19).
    try { rights[`${model}.${op}`] = await exec(model, "has_access", [op]); }
    catch { rights[`${model}.${op}`] = await exec(model, "check_access_rights", [op], { raise_exception: false }); }
  }
  console.log("\nDroits du bot :", rights);
  if (process.env.RECEIPTS_PICKING_TYPE_ID && !types.some((t) => t.id === Number(process.env.RECEIPTS_PICKING_TYPE_ID))) {
    console.warn(`\n⚠ RECEIPTS_PICKING_TYPE_ID=${process.env.RECEIPTS_PICKING_TYPE_ID} ne correspond à aucune réception ci-dessus`);
  }
} catch (err) {
  console.error(`✗ ${err.message}`);
  if (!reachable) console.error("  Serveur injoignable : vérifier ODOO_URL.");
  else if (!/plan Custom/.test(err.message)) console.error(`  ${PLAN_HINT}`);
  process.exit(1);
}
