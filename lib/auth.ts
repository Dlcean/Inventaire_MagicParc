/**
 * Point d'entrée unique pour la protection de l'app.
 * Aujourd'hui : accès libre, sauf si la variable INVENTAIRE_PASSWORD est définie
 * (alors authentification HTTP Basic — identifiant libre, mot de passe = INVENTAIRE_PASSWORD).
 * Pour passer plus tard à une vraie authentification (comptes, PIN par employé…),
 * il suffit de remplacer cette fonction ; le middleware l'utilise pour toutes les routes.
 */
export function isAuthorized(authorizationHeader: string | null): boolean {
  const password = process.env.INVENTAIRE_PASSWORD;
  if (!password) return true;
  if (!authorizationHeader?.startsWith("Basic ")) return false;
  try {
    const decoded = atob(authorizationHeader.slice(6));
    const given = decoded.slice(decoded.indexOf(":") + 1);
    return given === password;
  } catch {
    return false;
  }
}
