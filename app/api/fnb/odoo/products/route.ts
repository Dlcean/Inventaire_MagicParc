import { fail, handleError, ok } from "@/lib/fnb/api";
import { denyUnlessFnbAdmin } from "@/lib/fnb/guard";
import { searchProducts } from "@/lib/fnb/matching";
import { createPurchaseProduct, newProductDefaults } from "@/lib/fnb/product-setup";
import { CreateProductSchema } from "@/lib/fnb/validation";

export const dynamic = "force-dynamic";

/**
 * GET ?q=... : recherche manuelle de produits (ProductSelector).
 * GET ?defaults=1 : valeurs appliquées à un produit créé (résumé affiché avant confirmation).
 */
export async function GET(req: Request) {
  const denied = await denyUnlessFnbAdmin();
  if (denied) return denied;
  try {
    if (new URL(req.url).searchParams.get("defaults") === "1") return ok(await newProductDefaults());
    const q = new URL(req.url).searchParams.get("q") ?? "";
    if (q.trim().length < 2) return fail("Saisir au moins 2 caractères");
    return ok(await searchProducts(q));
  } catch (err) {
    return handleError("odoo/products GET", err);
  }
}

/** POST : création d'un produit d'achat (prix d'achat, suivi de l'inventaire, hors point de vente). */
export async function POST(req: Request) {
  const denied = await denyUnlessFnbAdmin();
  if (denied) return denied;
  try {
    const input = CreateProductSchema.parse(await req.json());
    return ok(await createPurchaseProduct(input));
  } catch (err) {
    return handleError("odoo/products POST", err);
  }
}
