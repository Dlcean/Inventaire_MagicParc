import { isDepartment, type Department } from "./departments";

export type ItemInput = {
  name: string;
  brand: string | null;
  department: Department;
  quantity: number;
  photo_url: string | null;
  event: string | null;
  note: string | null;
};

const clean = (v: unknown) => (typeof v === "string" ? v.trim() : "");

function isBlobUrl(v: string) {
  try {
    const u = new URL(v);
    return u.protocol === "https:" && u.hostname.endsWith(".blob.vercel-storage.com");
  } catch {
    return false;
  }
}

/** Valide un article complet (création) ou partiel (modification). */
export function parseItem(body: Record<string, unknown>, partial = false) {
  const out: Partial<ItemInput> = {};
  const errors: string[] = [];

  if (!partial || "name" in body) {
    const name = clean(body.name);
    if (!name) errors.push("Le nom est obligatoire.");
    else if (name.length > 120) errors.push("Le nom est trop long (120 caractères max).");
    else out.name = name;
  }
  if (!partial || "brand" in body) {
    const brand = clean(body.brand);
    if (brand.length > 80) errors.push("La marque est trop longue (80 caractères max).");
    else out.brand = brand || null;
  }
  if (!partial || "department" in body) {
    if (!isDepartment(body.department)) errors.push("Choisissez un département.");
    else out.department = body.department;
  }
  if (!partial || "quantity" in body) {
    const q = Number(body.quantity);
    if (!Number.isInteger(q) || q < 0 || q > 1_000_000) errors.push("La quantité doit être un entier ≥ 0.");
    else out.quantity = q;
  }
  if (!partial || "event" in body) {
    const event = clean(body.event);
    if (event.length > 120) errors.push("Le nom de l'évènement est trop long (120 caractères max).");
    else out.event = event || null;
  }
  if (!partial || "note" in body) {
    const note = clean(body.note);
    if (note.length > 2000) errors.push("La note est trop longue (2000 caractères max).");
    else out.note = note || null;
  }
  if (!partial || "photo_url" in body) {
    const p = clean(body.photo_url);
    if (p && !isBlobUrl(p)) errors.push("URL de photo invalide.");
    else out.photo_url = p || null;
  }
  return { data: out, errors };
}
