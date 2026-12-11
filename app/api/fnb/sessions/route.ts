import { hasProduct } from "@/lib/fnb/lines";
import { handleError, ok } from "@/lib/fnb/api";
import { denyUnlessFnbAdmin } from "@/lib/fnb/guard";
import { listSessions } from "@/lib/fnb/session";

export const dynamic = "force-dynamic";

/** GET : historique des sessions (les lignes sont omises pour alléger la liste). */
export async function GET() {
  const denied = await denyUnlessFnbAdmin();
  if (denied) return denied;
  try {
    const sessions = await listSessions();
    return ok(
      sessions.map(({ lines, versions, ...s }) => ({
        ...s,
        lineCount: lines.length,
        unmatchedCount: lines.filter((l) => !hasProduct(l)).length,
        versionCount: versions.length,
      })),
    );
  } catch (err) {
    return handleError("sessions GET", err);
  }
}
