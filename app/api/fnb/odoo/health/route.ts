import { handleError, ok } from "@/lib/fnb/api";
import { denyUnlessFnbAdmin } from "@/lib/fnb/guard";
import { odoo } from "@/lib/fnb/odoo";

export const dynamic = "force-dynamic";

/** Test de connexion Odoo : version, authentification, types d'opération « Réceptions ». */
export async function GET() {
  const denied = await denyUnlessFnbAdmin();
  if (denied) return denied;
  try {
    const health = await odoo.healthCheck();
    return ok({ ...health, configuredPickingTypeId: Number(process.env.RECEIPTS_PICKING_TYPE_ID) || null });
  } catch (err) {
    return handleError("odoo/health", err);
  }
}
