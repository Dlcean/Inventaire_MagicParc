import { sql, ensureSchema } from "@/lib/db";
import { parseItem, type ItemInput } from "@/lib/validate";
import { ok, fail, serverError } from "@/lib/api";
import { requireUser } from "@/lib/api";
import { isDepartment } from "@/lib/departments";

export const dynamic = "force-dynamic";

/** GET /api/items?department=F%26B&q=coca */
export async function GET(req: Request) {
  try {
    const auth = await requireUser();
    if (auth.denied) return auth.denied;
    await ensureSchema();
    const { searchParams } = new URL(req.url);
    const dep = searchParams.get("department");
    const q = (searchParams.get("q") || "").trim();
    const department = isDepartment(dep) ? dep : null;
    const pattern = q ? `%${q.replace(/[\\%_]/g, (c) => "\\" + c)}%` : null;

    const rows = await sql()`
      SELECT * FROM items
      WHERE (${department}::text IS NULL OR department = ${department})
        AND (${pattern}::text IS NULL OR name ILIKE ${pattern} OR brand ILIKE ${pattern})
      ORDER BY lower(name) ASC
      LIMIT 2000`;
    return ok(rows);
  } catch (e) {
    return serverError(e);
  }
}

/** POST /api/items — création */
export async function POST(req: Request) {
  try {
    const auth = await requireUser();
    if (auth.denied) return auth.denied;
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") return fail("Requête invalide.");
    const { data, errors } = parseItem(body);
    if (errors.length) return fail(errors.join(" "));
    const d = data as ItemInput;

    await ensureSchema();
    const [row] = await sql()`
      INSERT INTO items (name, brand, department, quantity, photo_url)
      VALUES (${d.name}, ${d.brand}, ${d.department}, ${d.quantity}, ${d.photo_url})
      RETURNING *`;
    return ok(row, 201);
  } catch (e) {
    return serverError(e);
  }
}
