import type { ApiResult } from "./types";

/** Événement émis quand une API du module répond « verrouillé » (403) : la page réaffiche l'écran de mot de passe. */
export const FNB_LOCKED_EVENT = "fnb:locked";

/** Appel API côté navigateur : renvoie data ou lève une Error avec le message serveur (français). */
export async function api<T>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {};
  let res: Response;
  try {
    res = await fetch(url, {
      cache: "no-store",
      ...rest,
      headers: json !== undefined ? { "Content-Type": "application/json", ...rest.headers } : rest.headers,
      body: json !== undefined ? JSON.stringify(json) : rest.body,
    });
  } catch {
    throw new Error("Pas de connexion. Vérifiez le réseau et réessayez.");
  }
  if (res.status === 401 && url !== "/api/fnb/admin") {
    // Code d'équipe expiré : même comportement que le reste de l'application.
    const here = window.location.pathname + window.location.search;
    window.location.href = "/connexion" + (here === "/" ? "" : `?suite=${encodeURIComponent(here)}`);
    throw new Error("Accès expiré. Saisissez à nouveau le code.");
  }
  const body = (await res.json().catch(() => null)) as (ApiResult<T> & { error?: string }) | null;
  if (res.status === 403) {
    window.dispatchEvent(new Event(FNB_LOCKED_EVENT));
    throw new Error(body?.error ?? "Module verrouillé : mot de passe administrateur requis.");
  }
  if (!body && res.status === 413) {
    // Rejet par la plateforme Vercel (> 4,5 Mo) : la réponse n'est pas au format de l'application.
    throw new Error("Fichier trop volumineux pour être envoyé (maximum 4,4 Mo). Compresser le fichier ou le découper en plusieurs parties.");
  }
  if (!body && (res.status === 504 || res.status === 502)) {
    throw new Error("Le traitement a pris trop de temps. Réessayer ; si le problème persiste, découper le document.");
  }
  if (!body) throw new Error(`Erreur du serveur de l'application (HTTP ${res.status}). Réessayer ; si cela persiste, consulter les journaux Vercel (onglet Logs).`);
  if (!body.ok) throw new Error(body.error ?? "Une erreur est survenue.");
  return body.data;
}

export const fnbAdmin = {
  status: () => api<{ unlocked: boolean; configured: boolean }>("/api/fnb/admin"),
  unlock: (password: string) => api<{ unlocked: boolean }>("/api/fnb/admin", { method: "POST", json: { password } }),
  lock: () => api<{ unlocked: boolean }>("/api/fnb/admin", { method: "DELETE" }),
};
