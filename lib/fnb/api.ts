import "server-only";

import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { ClaudeExtractionError } from "./claude";
import { OdooError } from "./odoo";
import { ImportError } from "./receipt";
import type { ApiResult } from "./types";

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json<ApiResult<T>>({ ok: true, data }, init);
}

export function fail(error: string, status = 400, details?: unknown) {
  return NextResponse.json<ApiResult<never>>({ ok: false, error, details }, { status });
}

/** Traduit les erreurs connues en réponses HTTP lisibles (messages en français) et journalise le reste. */
export function handleError(route: string, err: unknown) {
  if (err instanceof ZodError) return fail("Requête invalide", 400, err.issues);
  if (err instanceof ImportError) return fail(err.message, 409);
  if (err instanceof ClaudeExtractionError) return fail(err.message, 422);
  if (err instanceof OdooError) {
    console.error(`[${route}] Odoo`, err.message, err.odooData ?? "");
    return fail(err.message, 502);
  }
  console.error(`[${route}] erreur inattendue`, err);
  const msg = err instanceof Error ? err.message : String(err);
  return fail(`Erreur interne : ${msg}`, 500);
}
