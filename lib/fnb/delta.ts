import type { Delta, DeltaChange, Line } from "./types";

/**
 * Calcul de delta entre deux jeux de lignes (avant / après).
 *
 * Règle métier : on compare des QUANTITÉS PAR ARTICLE, pas des lignes.
 * Un même produit sur deux lignes est additionné ; la clé est l'id produit Odoo si la
 * ligne est rapprochée, sinon la description normalisée. Ainsi, rapprocher une ligne
 * (sans changer la quantité) ne génère pas de faux « ajout / suppression ».
 */

function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

type Bucket = { key: string; productId?: number; description: string; qty: number };

function aggregate(lines: Line[], productKeys: boolean): Map<string, Bucket> {
  const map = new Map<string, Bucket>();
  for (const l of lines) {
    const key = productKeys && l.matchedProductId ? `p:${l.matchedProductId}` : `d:${normalize(l.rawDescription)}`;
    const b = map.get(key);
    if (b) b.qty += l.qty;
    else
      map.set(key, {
        key,
        productId: productKeys ? l.matchedProductId : undefined,
        description: l.matchedProductName ?? l.rawDescription,
        qty: l.qty,
      });
  }
  return map;
}

export function computeDelta(before: Line[], after: Line[]): Delta {
  // Si les deux côtés sont entièrement rapprochés, on compare par produit ; sinon par description
  // (évite qu'une ligne non rapprochée d'un côté apparaisse comme ajout + suppression).
  const allMatched = [...before, ...after].every((l) => l.matchedProductId);
  const a = aggregate(before, allMatched);
  const b = aggregate(after, allMatched);
  const added: DeltaChange[] = [];
  const removed: DeltaChange[] = [];
  const changed: DeltaChange[] = [];

  for (const [key, nb] of b) {
    const ob = a.get(key);
    if (!ob) added.push({ key, productId: nb.productId, description: nb.description, before: 0, after: nb.qty, diff: nb.qty });
    else if (!nearlyEqual(ob.qty, nb.qty))
      changed.push({ key, productId: nb.productId, description: nb.description, before: ob.qty, after: nb.qty, diff: round(nb.qty - ob.qty) });
  }
  for (const [key, ob] of a) {
    if (!b.has(key)) removed.push({ key, productId: ob.productId, description: ob.description, before: ob.qty, after: 0, diff: -ob.qty });
  }
  const netImpact = round([...added, ...removed, ...changed].reduce((s, c) => s + c.diff, 0));
  return { added, removed, changed, netImpact };
}

export function isEmptyDelta(d: Delta): boolean {
  return d.added.length === 0 && d.removed.length === 0 && d.changed.length === 0;
}

/** Delta exprimé par produit Odoo (requis pour appliquer un ajustement de stock). */
export function deltaByProduct(before: Line[], after: Line[]): Map<number, { diff: number; description: string }> {
  const sum = (lines: Line[]) => {
    const m = new Map<number, { qty: number; description: string }>();
    for (const l of lines) {
      if (!l.matchedProductId) continue;
      const cur = m.get(l.matchedProductId);
      m.set(l.matchedProductId, { qty: (cur?.qty ?? 0) + l.qty, description: l.matchedProductName ?? l.rawDescription });
    }
    return m;
  };
  const a = sum(before);
  const b = sum(after);
  const out = new Map<number, { diff: number; description: string }>();
  for (const id of new Set([...a.keys(), ...b.keys()])) {
    const diff = round((b.get(id)?.qty ?? 0) - (a.get(id)?.qty ?? 0));
    if (!nearlyEqual(diff, 0)) out.set(id, { diff, description: b.get(id)?.description ?? a.get(id)!.description });
  }
  return out;
}

const nearlyEqual = (x: number, y: number) => Math.abs(x - y) < 1e-6;
const round = (x: number) => Math.round(x * 1000) / 1000;
