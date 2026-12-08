/**
 * Accès à l'application : lien + code secret commun à l'équipe.
 * Le code est défini dans Vercel (variable d'environnement ACCESS_CODE), jamais dans le code source.
 * Après saisie du bon code, le navigateur reçoit un cookie de session signé (HMAC du code).
 * L'accès est perdu dès que l'app / l'onglet est fermé (cookie de session + AccessGuard côté client).
 * Changer ACCESS_CODE dans Vercel déconnecte immédiatement tous les appareils.
 * Utilise uniquement l'API Web Crypto : compatible avec le middleware (Edge).
 */
export const ACCESS_COOKIE = "imp_acces";
export const SESSION_FLAG = "imp_session_ouverte"; // clé sessionStorage (effacée à la fermeture)

/** Pages et API accessibles sans code. */
const PUBLIC_PATHS = ["/connexion", "/api/acces", "/api/diagnostic"];
export const isPublicPath = (pathname: string) => PUBLIC_PATHS.includes(pathname);

export function accessCode(): string | null {
  const c = process.env.ACCESS_CODE?.trim();
  return c ? c : null;
}

async function hmacHex(key: string, message: string) {
  const enc = new TextEncoder();
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", k, enc.encode(message));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Valeur du cookie d'accès pour le code actuel. */
export async function accessToken(code: string) {
  return hmacHex(code, "inventaire-magic-parc:acces:v1");
}

/** Comparaison à durée constante (évite de deviner le code caractère par caractère). */
export function safeEqual(a: string, b: string) {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  let diff = ea.length ^ eb.length;
  for (let i = 0; i < Math.max(ea.length, eb.length); i++) diff |= (ea[i] ?? 0) ^ (eb[i] ?? 0);
  return diff === 0;
}

export async function hasValidAccess(cookieValue: string | undefined) {
  const code = accessCode();
  if (!code || !cookieValue) return false;
  return safeEqual(cookieValue, await accessToken(code));
}

/* ---------- Accès administrateur (onglet Bons Cadeaux) ----------
 * Mot de passe DISTINCT du code d'équipe : variable ADMIN_CODE dans Vercel.
 * Le code d'équipe ne donne jamais accès aux bons cadeaux.
 */
export const ADMIN_COOKIE = "imp_admin";

export function adminCode(): string | null {
  const c = process.env.ADMIN_CODE?.trim();
  return c ? c : null;
}

export async function adminToken(code: string) {
  return hmacHex(code, "inventaire-magic-parc:admin:v1");
}

export async function hasValidAdmin(cookieValue: string | undefined) {
  const code = adminCode();
  if (!code || !cookieValue) return false;
  return safeEqual(cookieValue, await adminToken(code));
}
