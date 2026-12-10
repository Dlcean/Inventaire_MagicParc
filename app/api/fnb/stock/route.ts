import { handleError, ok } from "@/lib/fnb/api";
import { denyUnlessFnbAdmin } from "@/lib/fnb/guard";
import { DEFAULT_ALERT_THRESHOLD, getStockOverview } from "@/lib/fnb/stock";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** GET ?threshold=30 : stock en direct depuis Odoo (lecture seule) + alertes sous le seuil. */
export async function GET(req: Request) {
  const denied = await denyUnlessFnbAdmin();
  if (denied) return denied;
  try {
    const raw = new URL(req.url).searchParams.get("threshold");
    const t = raw === null || raw.trim() === "" ? NaN : Number(raw);
    const threshold = Number.isFinite(t) && t >= 0 && t <= 100000 ? t : DEFAULT_ALERT_THRESHOLD;
    return ok(await getStockOverview(threshold));
  } catch (err) {
    return handleError("stock", err);
  }
}
