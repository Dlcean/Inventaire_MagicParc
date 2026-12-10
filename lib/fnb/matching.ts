import "server-only";

import { scoreCandidates } from "./claude";
import { m2oId, m2oName, odoo, type OdooDomain, type OdooMany2one } from "./odoo";
import type { Line, ProductCandidate } from "./types";

/**
 * Rapprochement des lignes extraites avec les produits Odoo (product.product).
 *
 * Ordre de priorité (cahier des charges) :
 *   1. barcode exact
 *   2. SKU exact : default_code interne, PUIS référence fournisseur (product.supplierinfo.product_code)
 *   3. nom ilike + pré-score local, puis Claude score les 5 meilleurs candidats
 *   4. aucun match → statut "new_product" (création proposée dans l'UI)
 *
 * Les lignes déjà validées manuellement (status "manual") ne sont jamais écrasées.
 */

export const CONFIDENCE = {
  /** Au-dessus : vert, rapprochement automatique accepté. */
  HIGH: 0.85,
  /** Entre MEDIUM et HIGH : jaune, rapproché mais à vérifier. En dessous : rouge. */
  MEDIUM: 0.6,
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
    score,
  };
}

function applyMatch(line: Line, c: ProductCandidate, method: Line["matchMethod"], confidence: number): Line {
  return {
    ...line,
    matchedProductId: c.id,
    matchedProductName: c.name,
    matchedUomId: c.uomId,
    matchedUomName: c.uomName,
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
  const toMatch = lines.filter((l) => !(l.status === "manual" && l.matchedProductId));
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

  // --- 3. Recherche floue par nom + scoring Claude ---
  const candidatesByLine = new Map<string, ProductCandidate[]>();
  await Promise.all(
    fuzzy.map(async (line) => {
      const prods = await searchByName(line.rawDescription);
      const top = prods
        .map((p) => toCandidate(p, lexicalScore(line.rawDescription, p.display_name || p.name)))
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
          uom: l.uom,
          candidates: (candidatesByLine.get(l.id) ?? []).map((c) => ({ id: c.id, name: c.name, defaultCode: c.defaultCode, uomName: c.uomName })),
        })),
      );
    } catch (err) {
      // Le scoring IA est un plus : en cas d'échec on garde le score lexical.
      console.error("[matching] scoring Claude indisponible, repli sur score lexical", err);
    }
  }

  for (const line of fuzzy) {
    let cands = candidatesByLine.get(line.id) ?? [];
    const scores = claudeScores.get(line.id);
    if (scores) {
      const s = new Map(scores.map((x) => [x.productId, x.score]));
      cands = cands.map((c) => ({ ...c, score: s.get(c.id) ?? c.score * 0.5 })).sort((a, b) => b.score - a.score);
    }
    const best = cands[0];
    if (best && best.score >= CONFIDENCE.MEDIUM) {
      result.set(line.id, { ...applyMatch(line, best, "fuzzy", best.score), candidates: cands });
    } else {
      // --- 4. Aucun match satisfaisant → création proposée ---
      result.set(line.id, {
        ...line,
        matchedProductId: undefined,
        matchedProductName: undefined,
        matchedUomId: undefined,
        matchedUomName: undefined,
        matchMethod: undefined,
        candidates: cands,
        confidence: best?.score ?? 0,
        status: cands.length ? "pending" : "new_product",
      });
    }
  }

  return lines.map((l) => result.get(l.id)!);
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

/**
 * Création minimale d'un produit stockable.
 * S'adapte à la version d'Odoo : Odoo 18+ utilise `is_storable`, les versions antérieures `type = 'product'`.
 */
export async function createProduct(input: {
  name: string;
  barcode?: string;
  defaultCode?: string;
  uomId?: number;
  standardPrice?: number;
}): Promise<ProductCandidate> {
  const values: Record<string, unknown> = { name: input.name.trim() };
  if (await odoo.hasField("product.product", "is_storable")) {
    values.type = "consu";
    values.is_storable = true;
  } else {
    values.type = "product";
  }
  if (input.barcode) values.barcode = input.barcode;
  if (input.defaultCode) values.default_code = input.defaultCode;
  if (input.uomId) {
    values.uom_id = input.uomId;
    if (await odoo.hasField("product.product", "uom_po_id")) values.uom_po_id = input.uomId;
  }
  if (input.standardPrice !== undefined) values.standard_price = input.standardPrice;
  const id = await odoo.create("product.product", values);
  const [p] = await odoo.searchRead<OdooProduct>("product.product", [["id", "=", id]], PRODUCT_FIELDS);
  return toCandidate(p, 1);
}
