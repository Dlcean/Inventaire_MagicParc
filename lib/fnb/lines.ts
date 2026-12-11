import type { Line } from "./types";

/**
 * Une ligne est « résolue » quand elle pointe un produit Odoo existant OU un produit à créer
 * (créé dans Odoo seulement au moment de l'import du bon).
 */
export function hasProduct(l: Pick<Line, "matchedProductId" | "newProduct">): boolean {
  return !!l.matchedProductId || !!l.newProduct;
}
