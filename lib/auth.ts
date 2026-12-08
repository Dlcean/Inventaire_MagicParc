/**
 * Authentification : comptes email + mot de passe, session en cookie httpOnly.
 * Ce fichier ne dépend que de l'API Web (utilisable dans le middleware Edge).
 * La validation réelle de la session se fait côté serveur (lib/session.ts) à chaque appel d'API.
 */
export const SESSION_COOKIE = "imp_session";

/** Pages et API accessibles sans être connecté. */
export const PUBLIC_PATHS = [
  "/connexion",
  "/inscription",
  "/mot-de-passe-oublie",
  "/reinitialiser",
  "/api/auth/",
  "/api/diagnostic",
];

export function isPublicPath(pathname: string) {
  return PUBLIC_PATHS.some((p) => (p.endsWith("/") ? pathname.startsWith(p) : pathname === p));
}
