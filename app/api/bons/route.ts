import { sql, ensureSchema } from "@/lib/db";
import { ok, fail, serverError } from "@/lib/api";
import { denyUnlessAdmin } from "@/lib/admin-guard";
import { parseGiftCard, toGiftCard, type GiftCardInput } from "@/lib/giftcards";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const denied = await denyUnlessAdmin();
    if (denied) return denied;
    await ensureSchema();
    const rows = await sql()`SELECT * FROM gift_cards ORDER BY lower(name) ASC`;
    return ok(rows.map(toGiftCard));
  } catch (e) {
    return serverError(e);
  }
}

export async function POST(req: Request) {
  try {
    const denied = await denyUnlessAdmin();
    if (denied) return denied;
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") return fail("Requête invalide.");
    const { data, errors } = parseGiftCard(body);
    if (errors.length) return fail(errors.join(" "));
    const d = data as GiftCardInput;
    await ensureSchema();
    const [row] = await sql()`
      INSERT INTO gift_cards (name, quantity, value_chf, location, notes)
      VALUES (${d.name}, ${d.quantity}, ${d.value_chf}, ${d.location}, ${d.notes})
      RETURNING *`;
    return ok(toGiftCard(row), 201);
  } catch (e) {
    return serverError(e);
  }
}
