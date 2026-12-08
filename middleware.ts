import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE, hasValidAccess, isPublicPath } from "@/lib/auth";

/** Sans code valide : les pages redirigent vers /connexion, les API répondent 401. */
export async function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (isPublicPath(pathname) || (await hasValidAccess(req.cookies.get(ACCESS_COOKIE)?.value))) {
    return NextResponse.next();
  }
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Accès expiré. Saisissez à nouveau le code." }, { status: 401 });
  }
  const url = req.nextUrl.clone();
  url.pathname = "/connexion";
  url.search = pathname === "/" ? "" : `?suite=${encodeURIComponent(pathname + search)}`;
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|icons/|manifest.webmanifest|sw.js|favicon.ico|icon.png).*)"],
};
