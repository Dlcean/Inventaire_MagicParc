import { del } from "@vercel/blob";
import { sql, ensureSchema } from "@/lib/db";
import { ok, fail, serverError, UUID_RE } from "@/lib/api";
import { blobEnv } from "@/lib/env";
import { parseLostItem, toLostItem } from "@/lib/lostitems";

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
  if (!UUID_RE.test(id)) return fail("Objet introuvable.", 404);
  try {
    await ensureSchema();
    const [row] = await sql()`SELECT * FROM lost_items WHERE id = ${id}`;
    return row ? ok(toLostItem(row)) : fail("Objet introuvable.", 404);
  } catch (e) {
    return serverError(e);
  }
}

export async function PATCH(req: Request, { params }: Ctx) {
  const { id } = await params;
  if (!UUID_RE.test(id)) return fail("Objet introuvable.", 404);
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") return fail("Requête invalide.");
    const { data, errors } = parseLostItem(body, true);
    if (errors.length) return fail(errors.join(" "));
    if (!Object.keys(data).length) return fail("Aucune modification.");
    await ensureSchema();
    const db = sql();
    const [current] = await db`SELECT photo_url, found_date, returned_date FROM lost_items WHERE id = ${id}`;
    if (!current) return fail("Objet introuvable.", 404);

    const has = (k: string) => k in data;
    const cur = toLostItem(current);
    const found = has("found_date") ? data.found_date : cur.found_date;
    const returned = has("returned_date") ? data.returned_date : cur.returned_date;
    if (found && returned && returned < found) {
      return fail("La date de récupération ne peut pas être avant la date où l'objet a été trouvé.");
    }
    const [row] = await db`
      UPDATE lost_items SET
        name                = CASE WHEN ${has("name")}                THEN ${data.name ?? null}::text                ELSE name END,
        photo_url           = CASE WHEN ${has("photo_url")}           THEN ${data.photo_url ?? null}::text           ELSE photo_url END,
        found_date          = CASE WHEN ${has("found_date")}          THEN ${data.found_date ?? null}::date          ELSE found_date END,
        found_by            = CASE WHEN ${has("found_by")}            THEN ${data.found_by ?? null}::text            ELSE found_by END,
        returned_date       = CASE WHEN ${has("returned_date")}       THEN ${data.returned_date ?? null}::date       ELSE returned_date END,
        returned_first_name = CASE WHEN ${has("returned_first_name")} THEN ${data.returned_first_name ?? null}::text ELSE returned_first_name END,
        returned_last_name  = CASE WHEN ${has("returned_last_name")}  THEN ${data.returned_last_name ?? null}::text  ELSE returned_last_name END,
        returned_phone      = CASE WHEN ${has("returned_phone")}      THEN ${data.returned_phone ?? null}::text      ELSE returned_phone END,
        owner_contacted     = CASE WHEN ${has("owner_contacted")}     THEN ${data.owner_contacted ?? false}::boolean ELSE owner_contacted END,
        owner_first_name    = CASE WHEN ${has("owner_first_name")}    THEN ${data.owner_first_name ?? null}::text    ELSE owner_first_name END,
        owner_last_name     = CASE WHEN ${has("owner_last_name")}     THEN ${data.owner_last_name ?? null}::text     ELSE owner_last_name END,
        owner_phone         = CASE WHEN ${has("owner_phone")}         THEN ${data.owner_phone ?? null}::text         ELSE owner_phone END,
        updated_at = NOW()
      WHERE id = ${id} RETURNING *`;
    const item = toLostItem(row);
    if (has("photo_url") && current.photo_url && current.photo_url !== data.photo_url) await deleteBlob(current.photo_url);
    return ok(item);
  } catch (e) {
    return serverError(e);
  }
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const { id } = await params;
  if (!UUID_RE.test(id)) return fail("Objet introuvable.", 404);
  try {
    await ensureSchema();
    const [row] = await sql()`DELETE FROM lost_items WHERE id = ${id} RETURNING photo_url`;
    if (!row) return fail("Objet introuvable.", 404);
    await deleteBlob(row.photo_url);
    return ok({ deleted: true });
  } catch (e) {
    return serverError(e);
  }
}
