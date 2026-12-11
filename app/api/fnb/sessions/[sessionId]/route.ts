import { hasProduct } from "@/lib/fnb/lines";
import { fail, handleError, ok } from "@/lib/fnb/api";
import { denyUnlessFnbAdmin } from "@/lib/fnb/guard";
import { rememberLines } from "@/lib/fnb/aliases";
import { refreshPickingState } from "@/lib/fnb/receipt";
import { commitVersion, deleteSession, getSession, saveSession } from "@/lib/fnb/session";
import { PatchSessionSchema } from "@/lib/fnb/validation";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ sessionId: string }> };

/** GET ?refresh=1 : relit l'état du picking dans Odoo. */
export async function GET(req: Request, { params }: Ctx) {
  const denied = await denyUnlessFnbAdmin();
  if (denied) return denied;
  try {
    const { sessionId } = await params;
    const session = await getSession(sessionId);
    if (!session) return fail("Session introuvable", 404);
    if (new URL(req.url).searchParams.get("refresh") === "1" && session.odooPickingId) {
      await refreshPickingState(session).catch((e) => console.warn("[sessions] refresh picking", e));
      await saveSession(session);
    }
    return ok(session);
  } catch (err) {
    return handleError("sessions GET id", err);
  }
}

/**
 * PATCH : édition manuelle (lignes, en-tête) et « Marquer comme modifié ».
 * Toute modification des lignes crée une nouvelle version avec son delta.
 * Une session importée reste importée : le delta vs la version importée est
 * appliqué dans Odoo via /api/import { mode: "adjust" }.
 */
export async function PATCH(req: Request, { params }: Ctx) {
  const denied = await denyUnlessFnbAdmin();
  if (denied) return denied;
  try {
    const { sessionId } = await params;
    const body = PatchSessionSchema.parse(await req.json());
    const session = await getSession(sessionId);
    if (!session) return fail("Session introuvable", 404);

    if (body.supplierName !== undefined && body.supplierName !== session.supplierName) {
      session.supplierName = body.supplierName || undefined;
      session.supplierPartnerId = undefined; // sera recalculé au prochain matching
    }
    if (body.deliveryNoteNumber !== undefined) {
      if (session.odooPickingId && body.deliveryNoteNumber !== session.deliveryNoteNumber) {
        return fail("Le n° de bon ne peut plus changer après import (il sert d'origine au picking Odoo).");
      }
      session.deliveryNoteNumber = body.deliveryNoteNumber || undefined;
    }
    if (body.deliveryDate !== undefined) session.deliveryDate = body.deliveryDate || undefined;
    if (body.markModified !== undefined) session.markedModified = body.markModified;

    if (body.lines) {
      commitVersion(session, body.lines, "manual_edit", body.note || "Édition manuelle");
      // Choix manuels = correspondances validées par une personne → mémorisées pour les prochains bons.
      await rememberLines(body.lines.filter((l) => l.status === "manual"), session.supplierPartnerId);
      if (session.status === "draft" || session.status === "matched") {
        session.status = body.lines.length && body.lines.every(hasProduct) ? "matched" : "draft";
      }
    } else if (body.note || body.markModified) {
      commitVersion(session, session.lines, "manual_edit", body.note || "Bon marqué comme modifié");
    }
    await saveSession(session);
    return ok(session);
  } catch (err) {
    return handleError("sessions PATCH", err);
  }
}

/** DELETE : uniquement les sessions non importées (traçabilité). */
export async function DELETE(_req: Request, { params }: Ctx) {
  const denied = await denyUnlessFnbAdmin();
  if (denied) return denied;
  try {
    const { sessionId } = await params;
    const session = await getSession(sessionId);
    if (!session) return fail("Session introuvable", 404);
    if (session.odooPickingId) return fail("Impossible de supprimer un bon déjà importé dans Odoo.", 409);
    await deleteSession(sessionId);
    return ok(null);
  } catch (err) {
    return handleError("sessions DELETE", err);
  }
}
