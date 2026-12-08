import { destroySession } from "@/lib/session";
import { ok, serverError } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    await destroySession();
    return ok({ ok: true });
  } catch (e) {
    return serverError(e);
  }
}
