import { hasProduct } from "@/lib/fnb/lines";
import { fail, handleError, ok } from "@/lib/fnb/api";
import { denyUnlessFnbAdmin } from "@/lib/fnb/guard";
import { findSupplier, matchLines } from "@/lib/fnb/matching";
import { commitVersion, getSession, saveSession } from "@/lib/fnb/session";
import { MatchRequestSchema } from "@/lib/fnb/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * POST { sessionId, useClaude? }
 * Rapproche toutes les lignes non validées manuellement avec les produits Odoo,
 * identifie le fournisseur (res.partner) et enregistre une nouvelle version.
 */
export async function POST(req: Request) {
  const denied = await denyUnlessFnbAdmin();
  if (denied) return denied;
  try {
    const { sessionId, useClaude } = MatchRequestSchema.parse(await req.json());
    const session = await getSession(sessionId);
    if (!session) return fail("Session introuvable", 404);

    if (!session.supplierPartnerId && session.supplierName) {
      const partner = await findSupplier(session.supplierName);
      session.supplierPartnerId = partner?.id;
    }

    const lines = await matchLines(session.lines, { supplierPartnerId: session.supplierPartnerId, useClaude });
    commitVersion(session, lines, "matching", "Rapprochement automatique Odoo");

    if (session.status === "draft" || session.status === "matched") {
      session.status = lines.every(hasProduct) ? "matched" : "draft";
    }
    await saveSession(session);

    const stats = {
      total: lines.length,
      matched: lines.filter(hasProduct).length,
      toReview: lines.filter((l) => l.matchedProductId && l.confidence < 0.85).length,
      unmatched: lines.filter((l) => !hasProduct(l)).length,
    };
    return ok({ session, stats });
  } catch (err) {
    return handleError("match", err);
  }
}
