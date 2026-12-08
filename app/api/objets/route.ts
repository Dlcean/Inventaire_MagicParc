import { sql, ensureSchema } from "@/lib/db";
import { ok, fail, serverError } from "@/lib/api";
import { parseLostItem, toLostItem, type LostItemInput } from "@/lib/lostitems";

export const dynamic = "force-dynamic";

/** Objets encore perdus d'abord, puis les plus récents. */
export async function GET() {
  try {
    await ensureSchema();
    const rows = await sql()`
      SELECT * FROM lost_items
      ORDER BY (returned_date IS NOT NULL), found_date DESC NULLS LAST, created_at DESC
      LIMIT 2000`;
    return ok(rows.map(toLostItem));
  } catch (e) {
    return serverError(e);
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") return fail("Requête invalide.");
    const { data, errors } = parseLostItem(body);
    if (errors.length) return fail(errors.join(" "));
    const d = data as LostItemInput;
    await ensureSchema();
    const [row] = await sql()`
      INSERT INTO lost_items (name, photo_url, found_date, found_by, returned_date, returned_first_name, returned_last_name, returned_phone,
        owner_contacted, owner_first_name, owner_last_name, owner_phone)
      VALUES (${d.name}, ${d.photo_url}, ${d.found_date}, ${d.found_by}, ${d.returned_date}, ${d.returned_first_name}, ${d.returned_last_name}, ${d.returned_phone},
        ${d.owner_contacted ?? false}, ${d.owner_first_name ?? null}, ${d.owner_last_name ?? null}, ${d.owner_phone ?? null})
      RETURNING *`;
    return ok(toLostItem(row), 201);
  } catch (e) {
    return serverError(e);
  }
}
