/**
 * Limite de taille des fichiers envoyés (partagée client / serveur).
 * Vercel refuse toute requête de plus de 4,5 Mo AVANT qu'elle n'atteigne l'application :
 * on contrôle donc la taille dans le navigateur, avec un conseil adapté au type de fichier.
 */
export const MAX_UPLOAD_BYTES = 4.4 * 1024 * 1024;

export function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toLocaleString("fr-CH", { maximumFractionDigits: 1 })} Mo`;
}

export function tooLargeMessage(fileName: string, size: number): string {
  const name = fileName.toLowerCase();
  const head = `Fichier trop volumineux : ${formatMb(size)} (maximum ${formatMb(MAX_UPLOAD_BYTES)}).`;
  if (name.endsWith(".pdf")) {
    return `${head} Compresser le PDF (sur Mac : Aperçu → Exporter → Filtre Quartz « Reduce File Size » ; sinon un outil de compression PDF) ou le découper en plusieurs fichiers de quelques pages, puis les déposer un par un.`;
  }
  if (/\.(xlsx|xlsm|csv)$/.test(name)) {
    return `${head} Supprimer les feuilles, images et colonnes inutiles du classeur, ou l'enregistrer en CSV, ou le découper en plusieurs fichiers.`;
  }
  return `${head} Reprendre la photo en résolution plus basse ou la recadrer sur le bon de livraison.`;
}
