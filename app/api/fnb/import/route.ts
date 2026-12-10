import { fail, handleError, ok } from "@/lib/fnb/api";
import { denyUnlessFnbAdmin } from "@/lib/fnb/guard";
import { rememberLines } from "@/lib/fnb/aliases";
import { applyAdjustment, importSession, planAdjustment, refreshPickingState } from "@/lib/fnb/receipt";
import { currentVersion, getSession, saveSession } from "@/lib/fnb/session";
import { ImportRequestSchema } from "@/lib/fnb/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * POST — deux modes :
 *
 *  { mode: "create", sessionId, dryRun, validate, confirmValidate }
 *    Crée la réception (stock.picking) dans Odoo. dryRun=true par défaut : simulation sans écriture.
 *    La validation du picking exige validate=true ET confirmValidate=true (double confirmation).
 *
 *  { mode: "adjust", sessionId, dryRun, strategy? }
 *    Applique dans Odoo le delta entre la version importée et la version courante :
 *      - picking non validé → mise à jour du picking (picking_update)
 *      - picking validé     → ajustement d'inventaire (inventory_adjustment)
 *                             ou réception complémentaire si uniquement des ajouts (complementary_receipt)
 */
export async function POST(req: Request) {
  const denied = await denyUnlessFnbAdmin();
  if (denied) return denied;
  try {
    const body = ImportRequestSchema.parse(await req.json());
    const session = await getSession(body.sessionId);
    if (!session) return fail("Session introuvable", 404);

    if (body.mode === "create") {
      if (body.validate && !body.confirmValidate) {
        return fail("La validation du picking nécessite une confirmation explicite (confirmValidate).");
      }
      const report = await importSession(session, {
        dryRun: body.dryRun,
        validate: body.validate,
        partnerId: session.supplierPartnerId,
      });
      if (!body.dryRun && report.pickingId) {
        session.status = "imported";
        session.odooPickingId = report.pickingId;
        session.odooPickingName = report.pickingName;
        session.odooPickingState = report.pickingState;
        session.importedVersion = currentVersion(session).version;
        session.markedModified = false;
        await saveSession(session);
        // Import validé par une personne : toutes les correspondances du bon sont mémorisées.
        await rememberLines(session.lines, session.supplierPartnerId);
      }
      console.info(`[import] session=${session.id} dryRun=${body.dryRun} picking=${report.pickingName ?? "-"}`);
      return ok({ report, session });
    }

    // mode "adjust"
    if (body.dryRun) {
      const plan = await planAdjustment(session, body.strategy);
      return ok({ plan, session });
    }
    const { plan, adjustment } = await applyAdjustment(session, { dryRun: false, strategy: body.strategy });
    session.adjustments = [...(session.adjustments ?? []), adjustment];
    session.importedVersion = adjustment.toVersion;
    session.status = "adjusted";
    session.markedModified = false;
    await refreshPickingState(session);
    await saveSession(session);
    console.info(`[import:adjust] session=${session.id} strategy=${adjustment.strategy} ids=${adjustment.odooIds.join(",")}`);
    return ok({ plan, adjustment, session });
  } catch (err) {
    return handleError("import", err);
  }
}
