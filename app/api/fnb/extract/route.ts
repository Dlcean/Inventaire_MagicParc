import { fail, handleError, ok } from "@/lib/fnb/api";
import { denyUnlessFnbAdmin } from "@/lib/fnb/guard";
import { detectSourceType, extractDeliveryNote } from "@/lib/fnb/claude";
import { MAX_UPLOAD_BYTES, tooLargeMessage } from "@/lib/fnb/upload-limits";
import { commitVersion, createSessionFromExtraction, getSession, newId, saveSession } from "@/lib/fnb/session";
import type { Line, Session } from "@/lib/fnb/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// L'extraction vision d'un PDF de plusieurs pages peut prendre du temps.
export const maxDuration = 300;

/**
 * POST multipart/form-data
 *  - file : PDF, image (jpg/png/webp) ou Excel (xlsx/csv)
 *  - sessionId (optionnel) : ré-upload d'un document modifié pour une session existante
 *    → nouvelle version de la session au lieu d'une nouvelle session.
 *
 * Réponse : { sessions: [{ id, supplierName, deliveryNoteNumber, lineCount }] }
 */
export async function POST(req: Request) {
  const denied = await denyUnlessFnbAdmin();
  if (denied) return denied;
  try {
    const form = await req.formData();
    const file = form.get("file");
    const sessionId = form.get("sessionId");
    if (!(file instanceof File)) return fail("Aucun fichier reçu");
    if (file.size === 0) return fail("Fichier vide");
    // Double contrôle (le navigateur vérifie déjà ; Vercel coupe à 4,5 Mo de toute façon).
    if (file.size > MAX_UPLOAD_BYTES) return fail(tooLargeMessage(file.name, file.size), 413);

    const sourceType = detectSourceType(file.name, file.type);
    if (!sourceType) return fail("Format non supporté : PDF, JPG, PNG, WEBP, XLSX ou CSV uniquement", 415);

    const buffer = Buffer.from(await file.arrayBuffer());
    const t0 = Date.now();
    const deliveries = await extractDeliveryNote({ buffer, fileName: file.name, mimeType: file.type, sourceType });
    console.info(`[extract] ${file.name} (${sourceType}) → ${deliveries.length} livraison(s) en ${Date.now() - t0} ms`);

    if (!deliveries.length || deliveries.every((d) => !d.lines.length)) {
      return fail("Aucune ligne de livraison détectée dans le document.", 422);
    }

    // --- Ré-upload : nouvelle version d'une session existante ---
    if (typeof sessionId === "string" && sessionId) {
      const session = await getSession(sessionId);
      if (!session) return fail("Session introuvable", 404);
      if (deliveries.length > 1) return fail("Le document contient plusieurs livraisons : ré-uploader un seul bon.", 422);
      const d = deliveries[0];
      const lines = carryOverMatches(
        session.lines,
        d.lines.map<Line>((l) => ({
          id: newId(),
          rawDescription: l.description,
          descriptionFr: l.descriptionFr,
          qty: l.qty,
          uom: l.uom,
          unitPrice: l.unitPrice,
          barcode: l.barcode,
          sku: l.sku,
          confidence: l.confidence ?? 0.8,
          status: "pending",
        })),
      );
      commitVersion(session, lines, "reupload", `Nouveau document : ${file.name}`);
      session.supplierName ||= d.supplierName;
      session.deliveryNoteNumber ||= d.deliveryNoteNumber;
      session.deliveryDate ||= d.deliveryDate;
      session.markedModified = true;
      await saveSession(session);
      return ok({ sessions: [summary(session)] });
    }

    // --- Nouveau document : une session par livraison ---
    const sessions: Session[] = [];
    for (const extraction of deliveries) {
      if (!extraction.lines.length) continue;
      const name = deliveries.length > 1 ? `${file.name} — ${extraction.deliveryNoteNumber ?? `livraison ${sessions.length + 1}`}` : file.name;
      sessions.push(await createSessionFromExtraction({ extraction, sourceType, originalFileName: name }));
    }
    return ok({ sessions: sessions.map(summary) });
  } catch (err) {
    return handleError("extract", err);
  }
}

function summary(s: Session) {
  return { id: s.id, supplierName: s.supplierName, deliveryNoteNumber: s.deliveryNoteNumber, lineCount: s.lines.length };
}

/** Reprend les rapprochements de la version précédente pour les lignes identiques (barcode, SKU ou description). */
function carryOverMatches(previous: Line[], next: Line[]): Line[] {
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
  return next.map((l) => {
    const prev = previous.find(
      (p) =>
        p.matchedProductId &&
        ((l.barcode && p.barcode === l.barcode) || (l.sku && p.sku === l.sku) || norm(p.rawDescription) === norm(l.rawDescription)),
    );
    if (!prev) return l;
    return {
      ...l,
      matchedProductId: prev.matchedProductId,
      matchedProductName: prev.matchedProductName,
      matchedUomId: prev.matchedUomId,
      matchedUomName: prev.matchedUomName,
      matchedStandardPrice: prev.matchedStandardPrice,
      matchMethod: prev.matchMethod,
      confidence: prev.confidence,
      status: prev.status,
    };
  });
}
