/**
 * Nettoyage d'une désignation de bon de livraison pour en faire un nom de produit Odoo lisible.
 * Prudent : on ne retire que le bruit évident (espaces, ponctuation en bordure, casse du premier mot),
 * jamais d'information (marque, contenance, format).
 */
export function cleanProductName(raw: string): string {
  let s = raw.replace(/\s+/g, " ").trim();
  s = s.replace(/^[\s\-–—*•·.,;:#]+|[\s\-–—*•·,;:#]+$/g, "");
  // « 1,5 L » → « 1.5L », « 33 cl » → « 33cl » : format homogène avec le catalogue.
  s = s.replace(/(\d),(\d)/g, "$1.$2").replace(/(\d)\s+(cl|ml|dl|l|kg|g)\b/gi, (_, d: string, u: string) => d + u.toLowerCase());
  // Désignations tout en majuscules (fréquent sur les bons) → première lettre en majuscule seulement.
  if (s.length > 3 && s === s.toUpperCase() && /[A-Z]/.test(s)) s = s.toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}
