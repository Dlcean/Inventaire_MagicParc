import { sql, ensureSchema } from "@/lib/db";
import { ok, fail, serverError, UUID_RE } from "@/lib/api";
import { denyUnlessAdmin } from "@/lib/admin-guard";
import { parseGiftCard, toGiftCard } from "@/lib/giftcards";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Ctx) {
  const { id } = await params;
  if (!UUID_RE.test(id)) return fail("Bon introuvable.", 404);
  try {
    const denied = await denyUnlessAdmin();
    if (denied) return denied;
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") return fail("Requête invalide.");
    const { data, errors } = parseGiftCard(body, true);
    if (errors.length) return fail(errors.join(" "));
    if (!Object.keys(data).length) return fail("Aucune modification.");
    const has = (k: string) => k in data;
    await ensureSchema();
    const [row] = await sql()`
      UPDATE gift_cards SET
        name      = CASE WHEN ${has("name")}      THEN ${data.name ?? null}::text      ELSE name END,
        quantity  = CASE WHEN ${has("quantity")}  THEN ${data.quantity ?? null}::int   ELSE quantity END,
        value_chf = CASE WHEN ${has("value_chf")} THEN ${data.value_chf ?? null}::numeric ELSE value_chf END,
        location  = CASE WHEN ${has("location")}  THEN ${data.location ?? null}::text  ELSE location END,
        notes     = CASE WHEN ${has("notes")}     THEN ${data.notes ?? null}::text     ELSE notes END,
        updated_at = NOW()
      WHERE id = ${id} RETURNING *`;
    return row ? ok(toGiftCard(row)) : fail("Bon introuvable.", 404);
  } catch (e) {
    return serverError(e);
  }
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const { id } = await params;
  if (!UUID_RE.test(id)) return fail("Bon introuvable.", 404);
  try {
    const denied = await denyUnlessAdmin();
    if (denied) return denied;
    await ensureSchema();
    const [row] = await sql()`DELETE FROM gift_cards WHERE id = ${id} RETURNING id`;
    return row ? ok({ deleted: true }) : fail("Bon introuvable.", 404);
  } catch (e) {
    return serverError(e);
  }
}
