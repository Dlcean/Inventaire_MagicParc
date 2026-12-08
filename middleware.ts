import { NextResponse, type NextRequest } from "next/server";
import { isAuthorized } from "@/lib/auth";

export function middleware(req: NextRequest) {
  if (isAuthorized(req.headers.get("authorization"))) return NextResponse.next();
  return new NextResponse("Authentification requise", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="Inventaire Magic Parc", charset="UTF-8"' },
  });
}

export const config = {
  // Le manifest, le service worker et les icônes restent publics pour l'installation PWA.
  matcher: ["/((?!_next/static|_next/image|icons/|manifest.webmanifest|sw.js|favicon.ico|icon.png|api/diagnostic).*)"],
};
