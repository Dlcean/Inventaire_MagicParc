import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE, FNB_ADMIN_COOKIE, hasValidAccess, hasValidFnbAdmin, isFnbAdminFreePath, isPublicPath } from "@/lib/auth";

/** Sans code valide : les pages redirigent vers /connexion, les API répondent 401. */
export async function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (isPublicPath(pathname)) return NextResponse.next();

  if (await hasValidAccess(req.cookies.get(ACCESS_COOKIE)?.value)) {
    // Module Gestion des Stocks F&B : en plus du code d'équipe, mot de passe administrateur
    // obligatoire pour toutes ses API (vérifié aussi dans chaque route).
    if (pathname.startsWith("/api/fnb/") && !isFnbAdminFreePath(pathname)) {
      if (!(await hasValidFnbAdmin(req.cookies.get(FNB_ADMIN_COOKIE)?.value))) {
        return NextResponse.json(
          { ok: false, error: "Module verrouillé : mot de passe administrateur requis." },
          { status: 403 }
        );
      }
    }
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
