/**
 * Traçabilité : origine du picking Odoo = « AI-BL-<n° de bon> ».
 * « BL-4521 » ou « BL 4521 » → AI-BL-4521 (évite AI-BL-BL-4521).
 * Sans numéro de bon : 8 premiers caractères de l'id de session.
 */
export function pickingOrigin(deliveryNoteNumber: string | undefined, sessionId: string): string {
  const ref = deliveryNoteNumber?.trim().replace(/^BL[\s\-_/:]*/i, "") || sessionId.slice(0, 8).toUpperCase();
  return `AI-BL-${ref}`;
}
