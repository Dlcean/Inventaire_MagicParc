export type LostItem = {
  id: string;
  name: string;
  photo_url: string | null;
  found_date: string | null; // AAAA-MM-JJ
  returned_date: string | null; // AAAA-MM-JJ ; null = encore perdu
  returned_first_name: string | null;
  returned_last_name: string | null;
  returned_phone: string | null;
  created_at: string;
  updated_at: string;
};

export type LostItemInput = Pick<
  LostItem,
  "name" | "photo_url" | "found_date" | "returned_date" | "returned_first_name" | "returned_last_name" | "returned_phone"
>;

const clean = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseDate(v: unknown): string | null | "invalid" {
  const s = clean(v);
  if (!s) return null;
  if (!DATE_RE.test(s) || Number.isNaN(Date.parse(s + "T00:00:00Z"))) return "invalid";
  return s;
}

function isBlobUrl(v: string) {
  try {
    const u = new URL(v);
    return u.protocol === "https:" && u.hostname.endsWith(".blob.vercel-storage.com");
  } catch {
    return false;
  }
}

/** Validation (création complète ou modification partielle). */
export function parseLostItem(body: Record<string, unknown>, partial = false) {
  const out: Partial<LostItemInput> = {};
  const errors: string[] = [];
  const has = (k: string) => !partial || k in body;

  if (has("name")) {
    const n = clean(body.name);
    if (!n) errors.push("Le nom de l'objet est obligatoire.");
    else if (n.length > 120) errors.push("Nom trop long (120 caractères max).");
    else out.name = n;
  }
  if (has("photo_url")) {
    const p = clean(body.photo_url);
    if (p && !isBlobUrl(p)) errors.push("URL de photo invalide.");
    else out.photo_url = p || null;
  }
  for (const k of ["found_date", "returned_date"] as const) {
    if (has(k)) {
      const d = parseDate(body[k]);
      if (d === "invalid") errors.push("Date invalide.");
      else out[k] = d;
    }
  }
  for (const k of ["returned_first_name", "returned_last_name"] as const) {
    if (has(k)) {
      const v = clean(body[k]);
      if (v.length > 80) errors.push("Nom ou prénom trop long (80 caractères max).");
      else out[k] = v || null;
    }
  }
  if (has("returned_phone")) {
    const t = clean(body.returned_phone).replace(/\s+/g, " ");
    if (t && !/^\+?[0-9 ()./-]{6,25}$/.test(t)) errors.push("Numéro de téléphone invalide (chiffres, espaces et + uniquement).");
    else out.returned_phone = t || null;
  }
  if (out.found_date && out.returned_date && out.returned_date < out.found_date) {
    errors.push("La date de récupération ne peut pas être avant la date où l'objet a été trouvé.");
  }
  return { data: out, errors };
}

/** Postgres DATE → « AAAA-MM-JJ » (le driver peut renvoyer un Date ou une chaîne). */
function toIsoDate(v: unknown): string | null {
  if (!v) return null;
  if (v instanceof Date) {
    const y = v.getFullYear(), m = String(v.getMonth() + 1).padStart(2, "0"), d = String(v.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  return String(v).slice(0, 10);
}

export function toLostItem(row: Record<string, unknown>): LostItem {
  return { ...(row as LostItem), found_date: toIsoDate(row.found_date), returned_date: toIsoDate(row.returned_date) };
}

/** « 2026-12-08 » → « 08.12.2026 » (format suisse). */
export function formatDateCH(iso: string | null) {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y}`;
}

/** Date du jour au format AAAA-MM-JJ, heure suisse. */
export function todayCH() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Zurich" }).format(new Date());
}
