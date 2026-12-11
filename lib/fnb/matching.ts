import "server-only";

import { findAliases, aliasKey } from "./aliases";
import { matchAgainstCatalog, scoreCandidates, type CatalogProduct } from "./claude";
import { m2oId, m2oName, odoo, type OdooDomain, type OdooMany2one } from "./odoo";
import type { Line, ProductCandidate } from "./types";

/**
 * Rapprochement des lignes extraites avec les produits Odoo (product.product).
 *
 * Ordre de priorité (cahier des charges) :
 *   1. barcode exact
 *   2. SKU exact : default_code interne, PUIS référence fournisseur (product.supplierinfo.product_code)
 *   3. mémoire : désignation déjà validée par une personne sur un bon précédent (même fournisseur d'abord)
 *   4. nom ilike + pré-score local, puis Claude score les 5 meilleurs candidats
 *   5. lignes encore sans produit : Claude cherche dans TOUT le catalogue Odoo (noms différents
 *      du bon : « coca 33cl » → « Coca-Cola Classic 33cl »)
 *   6. aucun match → statut "new_product" (création proposée dans l'UI)
 *
 * Les lignes déjà validées manuellement (status "manual") ne sont jamais écrasées.
 */

export const CONFIDENCE = {
  /** Au-dessus : vert, rapprochement automatique accepté. */
  HIGH: 0.85,
  /** Entre MEDIUM et HIGH : jaune, rapproché mais à vérifier. En dessous : rouge. */
  MEDIUM: 0.6,
  /**
   * Plancher de proposition automatique : entre PROPOSE et MEDIUM, le meilleur produit Odoo est
   * présélectionné (ligne orange « à vérifier ») plutôt que laissé vide. Il est plus rapide de
   * corriger quelques propositions fausses que de tout choisir à la main sur une grosse facture.
   */
  PROPOSE: 0.35,
} as const;

type OdooProduct = {
  id: number;
  name: string;
  display_name?: string;
  barcode: string | false;
  default_code: string | false;
  uom_id: OdooMany2one;
  standard_price?: number;
  product_tmpl_id?: OdooMany2one;
};

const PRODUCT_FIELDS = ["id", "name", "display_name", "barcode", "default_code", "uom_id", "standard_price", "product_tmpl_id"];

function toCandidate(p: OdooProduct, score: number): ProductCandidate {
  return {
    id: p.id,
    name: p.display_name || p.name,
    barcode: p.barcode || undefined,
    defaultCode: p.default_code || undefined,
    uomId: m2oId(p.uom_id),
    uomName: m2oName(p.uom_id),
    standardPrice: typeof p.standard_price === "number" ? p.standard_price : undefined,
    score,
  };
}

function applyMatch(line: Line, c: ProductCandidate, method: Line["matchMethod"], confidence: number, reason?: string): Line {
  return {
    ...line,
    matchReason: reason,
    matchedProductId: c.id,
    matchedProductName: c.name,
    matchedUomId: c.uomId,
    matchedUomName: c.uomName,
    matchedStandardPrice: c.standardPrice,
    matchMethod: method,
    confidence,
    status: confidence >= CONFIDENCE.MEDIUM ? "matched" : "pending",
  };
}

const STOP_WORDS = new Set(["les", "des", "pour", "avec", "sans", "the", "and", "und", "mit", "pce", "pcs", "carton", "ctn"]);

function tokens(s: string): string[] {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
}

/** Score lexical simple (recouvrement de tokens) utilisé pour présélectionner les candidats. */
function lexicalScore(a: string, b: string): number {
  const ta = new Set(tokens(a));
  const tb = new Set(tokens(b));
  if (!ta.size || !tb.size) return 0;
  let inter = 0;
  for (const t of ta) if (tb.has(t)) inter++;
  return inter / Math.max(ta.size, tb.size);
}

/** Recherche floue par nom : OR de `name ilike <token>` sur les mots significatifs. */
async function searchByName(description: string, limit = 25): Promise<OdooProduct[]> {
  const toks = [...new Set(tokens(description))].slice(0, 5);
  if (!toks.length) return [];
  const domain: OdooDomain = [];
  for (let i = 0; i < toks.length - 1; i++) domain.push("|");
  for (const t of toks) domain.push(["name", "ilike", t]);
  return odoo.searchRead<OdooProduct>("product.product", domain, PRODUCT_FIELDS, { limit });
}

export async function matchLines(lines: Line[], opts: { supplierPartnerId?: number; useClaude?: boolean } = {}): Promise<Line[]> {
  const useClaude = opts.useClaude ?? true;
  // Une ligne choisie manuellement (ou un produit créé) n'est jamais re-rapprochée.
  const toMatch = lines.filter((l) => !(l.status === "manual" && (l.matchedProductId || l.newProduct)));
  const result = new Map(lines.map((l) => [l.id, l]));

  // --- 1. Barcodes (une seule requête pour toutes les lignes) ---
  const barcodes = [...new Set(toMatch.map((l) => l.barcode).filter((b): b is string => !!b))];
  const byBarcode = new Map<string, OdooProduct>();
  if (barcodes.length) {
    const prods = await odoo.searchRead<OdooProduct>("product.product", [["barcode", "in", barcodes]], PRODUCT_FIELDS);
    for (const p of prods) if (p.barcode) byBarcode.set(p.barcode, p);
  }

  // --- 2a. default_code interne ---
  const skus = [...new Set(toMatch.map((l) => l.sku).filter((s): s is string => !!s))];
  const byCode = new Map<string, OdooProduct>();
  const bySupplierCode = new Map<string, OdooProduct>();
  if (skus.length) {
    const prods = await odoo.searchRead<OdooProduct>("product.product", [["default_code", "in", skus]], PRODUCT_FIELDS);
    for (const p of prods) if (p.default_code) byCode.set(p.default_code, p);

    // --- 2b. référence fournisseur (product.supplierinfo.product_code) ---
    const missing = skus.filter((s) => !byCode.has(s));
    // Références fournisseur : table fournie par le module Achats. Sans lui, étape simplement sautée.
    if (missing.length && (await supplierInfoAvailable())) {
      const domain: OdooDomain = [["product_code", "in", missing]];
      if (opts.supplierPartnerId) domain.push(["partner_id", "=", opts.supplierPartnerId]);
      const infos = await odoo.searchRead<{ product_code: string; product_id: OdooMany2one; product_tmpl_id: OdooMany2one }>(
        "product.supplierinfo",
        domain,
        ["product_code", "product_id", "product_tmpl_id"],
      );
      const tmplIds = infos.filter((i) => !m2oId(i.product_id)).map((i) => m2oId(i.product_tmpl_id)!).filter(Boolean);
      const productIds = infos.map((i) => m2oId(i.product_id)).filter((x): x is number => !!x);
      const variants = await odoo.searchRead<OdooProduct>(
        "product.product",
        tmplIds.length && productIds.length
          ? ["|", ["id", "in", productIds], ["product_tmpl_id", "in", tmplIds]]
          : productIds.length
            ? [["id", "in", productIds]]
            : [["product_tmpl_id", "in", tmplIds]],
        PRODUCT_FIELDS,
      );
      for (const info of infos) {
        const pid = m2oId(info.product_id);
        const tid = m2oId(info.product_tmpl_id);
        const variant = variants.find((v) => (pid ? v.id === pid : m2oId(v.product_tmpl_id) === tid));
        if (variant && !bySupplierCode.has(info.product_code)) bySupplierCode.set(info.product_code, variant);
      }
    }
  }

  // --- Application des matchs exacts ---
  const fuzzy: Line[] = [];
  for (const line of toMatch) {
    const bc = line.barcode ? byBarcode.get(line.barcode) : undefined;
    const code = line.sku ? byCode.get(line.sku) : undefined;
    const sup = line.sku ? bySupplierCode.get(line.sku) : undefined;
    if (bc) result.set(line.id, applyMatch(line, toCandidate(bc, 1), "barcode", 1));
    else if (code) result.set(line.id, applyMatch(line, toCandidate(code, 0.97), "sku", 0.97));
    else if (sup) result.set(line.id, applyMatch(line, toCandidate(sup, 0.95), "sku", 0.95));
    else fuzzy.push(line);
  }

  // --- 3. Mémoire des correspondances validées ---
  const remembered = await applyMemory(fuzzy, opts.supplierPartnerId);
  for (const [id, l] of remembered) result.set(id, l);
  fuzzy.splice(0, fuzzy.length, ...fuzzy.filter((l) => !remembered.has(l.id)));

  // --- 3. Recherche floue par nom + scoring Claude ---
  const candidatesByLine = new Map<string, ProductCandidate[]>();
  await Promise.all(
    fuzzy.map(async (line) => {
      // Bon dans une autre langue : on cherche aussi avec la traduction française (catalogue Odoo en français).
      const texts = [line.rawDescription, line.descriptionFr].filter((x): x is string => !!x);
      const found = (await Promise.all(texts.map((t) => searchByName(t)))).flat();
      const prods = [...new Map(found.map((p) => [p.id, p])).values()];
      const top = prods
        .map((p) => toCandidate(p, Math.max(...texts.map((t) => lexicalScore(t, p.display_name || p.name)))))
        .sort((a, b) => b.score - a.score)
        .slice(0, 5);
      candidatesByLine.set(line.id, top);
    }),
  );

  let claudeScores = new Map<string, Array<{ productId: number; score: number }>>();
  if (useClaude && fuzzy.length) {
    try {
      claudeScores = await scoreCandidates(
        fuzzy.map((l) => ({
          lineId: l.id,
          description: l.rawDescription,
          descriptionFr: l.descriptionFr,
          uom: l.uom,
          candidates: (candidatesByLine.get(l.id) ?? []).map((c) => ({ id: c.id, name: c.name, defaultCode: c.defaultCode, uomName: c.uomName })),
        })),
      );
    } catch (err) {
      // Le scoring IA est un plus : en cas d'échec on garde le score lexical.
      console.error("[matching] scoring Claude indisponible, repli sur score lexical", err);
    }
  }

  const scored = new Map<string, ProductCandidate[]>();
  for (const line of fuzzy) {
    let cands = candidatesByLine.get(line.id) ?? [];
    const scores = claudeScores.get(line.id);
    if (scores) {
      const s = new Map(scores.map((x) => [x.productId, x.score]));
      cands = cands.map((c) => ({ ...c, score: s.get(c.id) ?? c.score * 0.5 })).sort((a, b) => b.score - a.score);
    }
    scored.set(line.id, cands);
  }

  // --- 5. Reconnaissance sur tout le catalogue pour les lignes encore sans bon candidat ---
  const weak = fuzzy.filter((l) => !((scored.get(l.id) ?? [])[0]?.score >= CONFIDENCE.MEDIUM));
  const catalogMatches = useClaude && weak.length ? await recognizeInCatalog(weak) : new Map<string, ProductCandidate & { reason: string }>();

  for (const line of fuzzy) {
    let cands = scored.get(line.id) ?? [];
    const best = cands[0];
    const cat = catalogMatches.get(line.id);
    if (best && best.score >= CONFIDENCE.MEDIUM) {
      result.set(line.id, { ...applyMatch(line, best, "fuzzy", best.score), candidates: cands });
    } else if (cat && cat.score >= CONFIDENCE.MEDIUM) {
      const { reason, ...c } = cat;
      cands = [c, ...cands.filter((x) => x.id !== c.id)].slice(0, 6);
      result.set(line.id, { ...applyMatch(line, c, "catalog", c.score, reason), candidates: cands });
    } else if (Math.max(best?.score ?? 0, cat?.score ?? 0) >= CONFIDENCE.PROPOSE) {
      // Proposition par défaut (confiance faible, statut « pending ») : l'utilisateur corrige si besoin.
      if (cat && cat.score > (best?.score ?? 0)) {
        const { reason, ...c } = cat;
        cands = [c, ...cands.filter((x) => x.id !== c.id)].slice(0, 6);
        result.set(line.id, { ...applyMatch(line, c, "catalog", c.score, reason), candidates: cands });
      } else {
        result.set(line.id, { ...applyMatch(line, best!, "fuzzy", best!.score, "Proposition automatique : à vérifier"), candidates: cands });
      }
    } else {
      // --- 4. Aucun match satisfaisant → création proposée ---
      result.set(line.id, {
        ...line,
        matchedProductId: undefined,
        matchedProductName: undefined,
        matchedUomId: undefined,
        matchedUomName: undefined,
        matchedStandardPrice: undefined,
        matchMethod: undefined,
        matchReason: cat?.reason,
        candidates: cat && cat.score > 0 ? [cat, ...cands.filter((x) => x.id !== cat.id)].slice(0, 6) : cands,
        confidence: best?.score ?? 0,
        status: cands.length ? "pending" : "new_product",
      });
    }
  }

  return lines.map((l) => result.get(l.id)!);
}

/** Étape 3 : applique les correspondances mémorisées dont le produit existe toujours (actif) dans Odoo. */
async function applyMemory(lines: Line[], supplierId?: number): Promise<Map<string, Line>> {
  const out = new Map<string, Line>();
  if (!lines.length) return out;
  let aliases;
  try {
    aliases = await findAliases(lines.map((l) => l.rawDescription), supplierId);
  } catch (err) {
    console.warn("[matching] mémoire indisponible :", err instanceof Error ? err.message : err);
    return out;
  }
  if (!aliases.size) return out;
  const ids = [...new Set([...aliases.values()].map((a) => a.productId))];
  const prods = await odoo.searchRead<OdooProduct>("product.product", [["id", "in", ids]], PRODUCT_FIELDS);
  const byId = new Map(prods.map((p) => [p.id, p]));
  for (const line of lines) {
    const a = aliases.get(aliasKey(line.rawDescription));
    const p = a && byId.get(a.productId);
    if (!a || !p) continue;
    const sameSupplier = !!supplierId && a.supplierId === supplierId;
    const conf = sameSupplier ? 0.98 : 0.9;
    const reason = `Déjà validé${sameSupplier ? " pour ce fournisseur" : ""} le ${a.updatedAt.slice(0, 10)}`;
    out.set(line.id, applyMatch(line, toCandidate(p, conf), "memory", conf, reason));
  }
  return out;
}

/** Catalogue complet (id + nom) mis en cache quelques minutes : relu par Claude pour les noms éloignés. */
const CATALOG_MAX = 5000;
const CATALOG_TTL_MS = 10 * 60 * 1000;
let catalogCache: { at: number; products: Array<CatalogProduct & { p: OdooProduct }> } | null = null;

async function loadCatalog(): Promise<Array<CatalogProduct & { p: OdooProduct }>> {
  if (catalogCache && Date.now() - catalogCache.at < CATALOG_TTL_MS) return catalogCache.products;
  const prods = await odoo.searchRead<OdooProduct & { categ_id?: OdooMany2one }>(
    "product.product",
    [],
    [...PRODUCT_FIELDS, "categ_id"],
    { limit: CATALOG_MAX + 1, order: "id" },
  );
  if (prods.length > CATALOG_MAX) {
    console.warn(`[matching] catalogue > ${CATALOG_MAX} produits : reconnaissance globale désactivée`);
    catalogCache = { at: Date.now(), products: [] };
    return [];
  }
  const products = prods.map((p) => ({
    id: p.id,
    name: p.display_name || p.name,
    defaultCode: p.default_code || undefined,
    category: m2oName(p.categ_id),
    p,
  }));
  catalogCache = { at: Date.now(), products };
  return products;
}

async function recognizeInCatalog(lines: Line[]): Promise<Map<string, ProductCandidate & { reason: string }>> {
  const out = new Map<string, ProductCandidate & { reason: string }>();
  try {
    const catalog = await loadCatalog();
    if (!catalog.length) return out;
    const matches = await matchAgainstCatalog(
      lines.map((l) => ({ lineId: l.id, description: l.rawDescription, descriptionFr: l.descriptionFr, uom: l.uom, qty: l.qty })),
      catalog.map(({ p: _p, ...c }) => c),
    );
    const byId = new Map(catalog.map((c) => [c.id, c.p]));
    for (const [lineId, m] of matches) {
      const p = m.productId ? byId.get(m.productId) : undefined;
      if (p) out.set(lineId, { ...toCandidate(p, m.confidence), reason: m.reason });
    }
  } catch (err) {
    console.error("[matching] reconnaissance catalogue indisponible", err);
  }
  return out;
}

let supplierInfoCache: boolean | undefined;
/** Le modèle product.supplierinfo (module Achats) est-il disponible et lisible par le bot ? */
async function supplierInfoAvailable(): Promise<boolean> {
  if (supplierInfoCache !== undefined) return supplierInfoCache;
  try {
    await odoo.fields("product.supplierinfo");
    supplierInfoCache = true;
  } catch (err) {
    console.warn("[matching] product.supplierinfo indisponible (module Achats ?) :", err instanceof Error ? err.message : err);
    supplierInfoCache = false;
  }
  return supplierInfoCache;
}

/** Recherche du fournisseur (res.partner) par nom. */
export async function findSupplier(name?: string): Promise<{ id: number; name: string } | undefined> {
  if (!name) return undefined;
  // supplier_rank n'existe qu'avec les modules Achats / Facturation : tri seulement s'il est présent.
  const hasRank = await odoo.hasField("res.partner", "supplier_rank");
  const partners = await odoo.searchRead<{ id: number; name: string }>(
    "res.partner",
    [["name", "ilike", name], ["is_company", "=", true]],
    ["id", "name"],
    { limit: 5, ...(hasRank ? { order: "supplier_rank desc" } : {}) },
  );
  return partners[0] ? { id: partners[0].id, name: partners[0].name } : undefined;
}

/** Recherche manuelle de produits (ProductSelector). */
export async function searchProducts(query: string, limit = 15): Promise<ProductCandidate[]> {
  const q = query.trim();
  if (!q) return [];
  const prods = await odoo.searchRead<OdooProduct>(
    "product.product",
    ["|", "|", ["name", "ilike", q], ["default_code", "ilike", q], ["barcode", "=", q]],
    PRODUCT_FIELDS,
    { limit },
  );
  return prods.map((p) => toCandidate(p, lexicalScore(q, p.name)));
}

export async function listUoms(): Promise<Array<{ id: number; name: string }>> {
  const uoms = await odoo.searchRead<{ id: number; name: string }>("uom.uom", [], ["id", "name"], { order: "name" });
  return uoms;
}

/** Création d'un produit d'achat : voir product-setup.ts (règles F&B : prix d'achat, suivi, pas de PdV). */
export { createPurchaseProduct as createProduct } from "./product-setup";
