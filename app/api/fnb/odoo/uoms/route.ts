import { handleError, ok } from "@/lib/fnb/api";
import { denyUnlessFnbAdmin } from "@/lib/fnb/guard";
import { listUoms } from "@/lib/fnb/matching";

export const dynamic = "force-dynamic";

export async function GET() {
  const denied = await denyUnlessFnbAdmin();
  if (denied) return denied;
  try {
    return ok(await listUoms());
  } catch (err) {
    return handleError("odoo/uoms", err);
  }
}
