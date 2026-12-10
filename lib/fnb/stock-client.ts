/** Seuil d'alerte choisi dans le tableau de bord (mémorisé sur cet appareil). */
export const THRESHOLD_KEY = "fnb-stock-threshold";
export const STOCK_REFRESH_MS = 30_000;

export function storedThreshold(): number | undefined {
  if (typeof window === "undefined") return undefined;
  const n = Number(window.localStorage.getItem(THRESHOLD_KEY));
  return window.localStorage.getItem(THRESHOLD_KEY) !== null && Number.isFinite(n) && n >= 0 ? n : undefined;
}

export function stockUrl(threshold?: number) {
  return threshold === undefined ? "/api/fnb/stock" : `/api/fnb/stock?threshold=${threshold}`;
}
