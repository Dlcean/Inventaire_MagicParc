import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDate(iso?: string) {
  if (!iso) return "—";
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  return iso.length === 10
    ? d.toLocaleDateString("fr-CH")
    : d.toLocaleString("fr-CH", { dateStyle: "short", timeStyle: "short" });
}

export function formatQty(n: number) {
  return n.toLocaleString("fr-CH", { maximumFractionDigits: 3 });
}
