import { getUser } from "@/lib/session";
import { ok, fail, serverError } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await getUser();
    return user ? ok(user) : fail("Non connecté.", 401);
  } catch (e) {
    return serverError(e);
  }
}
