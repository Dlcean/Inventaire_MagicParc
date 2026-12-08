import { del } from "@vercel/blob";
import { sql, ensureSchema } from "@/lib/db";
import { parseItem } from "@/lib/validate";
import { ok, fail, serverError, UUID_RE } from "@/lib/api";
import { requireUser } from "@/lib/api";
import { blobEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

async function deleteBlob(url: string | null | undefined) {
  if (!url) return;
  try {
    const token = blobEnv();
    if (token) await del(url, { token: token.value });
  } catch (e) {
    console.warn("Suppression photo impossible :", e);
  }
}

export async function GET(_req: Request, { params }: Ctx) {
  const { id } = await params;
  if (!UUID_RE.test(id)) return fail("Article introuvable.", 404);
  try {
    const auth = await requireUser();
    if (auth.denied) return auth.denied;
    await ensureSchema();
    const [row] = await sql()`SELECT * FROM items WHERE id = ${id}`;
    return row ? ok(row) : fail("Article introuvable.", 404);
  } catch (e) {
    return serverError(e);
  }
}

/**
 * PATCH /api/items/:id
 * - { delta: 1 | -1 | n } : ajustement atomique de la quantité (sûr si plusieurs employés en même temps)
 * - sinon : modification partielle des champs (name, brand, department, quantity, photo_url)
 */
export async function PATCH(req: Request, { params }: Ctx) {
  const { id } = await params;
  if (!UUID_RE.test(id)) return fail("Article introuvable.", 404);
  try {
    const auth = await requireUser();
    if (auth.denied) return auth.denied;
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") return fail("Requête invalide.");
    await ensureSchema();
    const db = sql();

    if ("delta" in body) {
      const delta = Number(body.delta);
      if (!Number.isInteger(delta) || Math.abs(delta) > 100_000) return fail("Ajustement invalide.");
      const [row] = await db`
        UPDATE items SET quantity = GREATEST(0, quantity + ${delta}), updated_at = NOW()
        WHERE id = ${id} RETURNING *`;
      return row ? ok(row) : fail("Article introuvable.", 404);
    }

    const { data, errors } = parseItem(body, true);
    if (errors.length) return fail(errors.join(" "));
    if (Object.keys(data).length === 0) return fail("Aucune modification.");

    const [current] = await db`SELECT photo_url FROM items WHERE id = ${id}`;
    if (!current) return fail("Article introuvable.", 404);

    const has = (k: string) => k in data;
    const [row] = await db`
      UPDATE items SET
        name       = CASE WHEN ${has("name")}       THEN ${data.name ?? null}::text       ELSE name END,
        brand      = CASE WHEN ${has("brand")}      THEN ${data.brand ?? null}::text      ELSE brand END,
        department = CASE WHEN ${has("department")} THEN ${data.department ?? null}::text ELSE department END,
        quantity   = CASE WHEN ${has("quantity")}   THEN ${data.quantity ?? null}::int    ELSE quantity END,
        photo_url  = CASE WHEN ${has("photo_url")}  THEN ${data.photo_url ?? null}::text  ELSE photo_url END,
        updated_at = NOW()
      WHERE id = ${id} RETURNING *`;

    // Photo remplacée ou retirée : on supprime l'ancienne du stockage
    if (has("photo_url") && current.photo_url && current.photo_url !== data.photo_url) {
      await deleteBlob(current.photo_url);
    }
    return ok(row);
  } catch (e) {
    return serverError(e);
  }
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const { id } = await params;
  if (!UUID_RE.test(id)) return fail("Article introuvable.", 404);
  try {
    const auth = await requireUser();
    if (auth.denied) return auth.denied;
    await ensureSchema();
    const [row] = await sql()`DELETE FROM items WHERE id = ${id} RETURNING photo_url`;
    if (!row) return fail("Article introuvable.", 404);
    await deleteBlob(row.photo_url);
    return ok({ deleted: true });
  } catch (e) {
    return serverError(e);
  }
}
