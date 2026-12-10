import { fail, handleError, ok } from "@/lib/fnb/api";
import { denyUnlessFnbAdmin } from "@/lib/fnb/guard";
import { createProduct, searchProducts } from "@/lib/fnb/matching";
import { CreateProductSchema } from "@/lib/fnb/validation";

export const dynamic = "force-dynamic";

/** GET ?q=... : recherche manuelle de produits (ProductSelector). */
export async function GET(req: Request) {
  const denied = await denyUnlessFnbAdmin();
  if (denied) return denied;
  try {
    const q = new URL(req.url).searchParams.get("q") ?? "";
    if (q.trim().length < 2) return fail("Saisir au moins 2 caractères");
    return ok(await searchProducts(q));
  } catch (err) {
    return handleError("odoo/products GET", err);
  }
}

/** POST : création d'un produit à la volée (formulaire minimal). */
export async function POST(req: Request) {
  const denied = await denyUnlessFnbAdmin();
  if (denied) return denied;
  try {
    const input = CreateProductSchema.parse(await req.json());
    return ok(await createProduct(input));
  } catch (err) {
    return handleError("odoo/products POST", err);
  }
}
