/**
 * Comparaison « unité du bon » ↔ « unité Odoo du produit ».
 *
 * Décision MVP : la quantité est toujours enregistrée dans l'unité Odoo du produit, sans conversion.
 * Quand l'unité imprimée sur le bon ne correspond pas, on affiche un avertissement clair pour que
 * l'utilisateur corrige la quantité à la main (ex. 2 cartons de 24 → 48 unités).
 * La conversion automatique via product.packaging est prévue en V2.
 */

const FAMILIES: Record<string, string[]> = {
  unit: ["u", "un", "unit", "units", "unite", "unites", "pce", "pces", "pc", "pcs", "piece", "pieces", "stk", "stuck", "st", "ea", "each", "x",
    "bouteille", "bouteilles", "btl", "bt", "canette", "canettes", "can"],
  kg: ["kg", "kgs", "kilo", "kilos", "kilogramme", "kilogrammes"],
  g: ["g", "gr", "grs", "gramme", "grammes"],
  l: ["l", "lt", "ltr", "litre", "litres", "liter"],
  cl: ["cl"],
  ml: ["ml"],
};

function family(label: string): string | null {
  const k = label
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z]/g, "");
  if (!k) return null;
  for (const [fam, words] of Object.entries(FAMILIES)) if (words.includes(k)) return fam;
  return null;
}

/**
 * Renvoie un message d'avertissement si l'unité du bon diffère de l'unité Odoo, sinon null.
 * Pas d'unité sur le bon ou unité Odoo inconnue → pas d'avertissement.
 */
export function uomWarning(lineUom: string | undefined, odooUomName: string | undefined): string | null {
  if (!lineUom?.trim() || !odooUomName?.trim()) return null;
  const a = family(lineUom);
  const b = family(odooUomName);
  if (a && b && a === b) return null;
  return `Unité du bon « ${lineUom.trim()} » ≠ unité Odoo « ${odooUomName.trim()} » : saisir la quantité en ${odooUomName.trim()} (pas de conversion automatique).`;
}
