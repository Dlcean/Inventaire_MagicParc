export type GiftCard = {
  id: string;
  name: string;
  quantity: number;
  value_chf: number | null;
  location: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type GiftCardInput = Pick<GiftCard, "name" | "quantity" | "value_chf" | "location" | "notes">;

const clean = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** Valide un bon cadeau (création) ou une modification partielle. */
export function parseGiftCard(body: Record<string, unknown>, partial = false) {
  const out: Partial<GiftCardInput> = {};
  const errors: string[] = [];
  if (!partial || "name" in body) {
    const name = clean(body.name);
    if (!name) errors.push("Le nom de l'article est obligatoire.");
    else if (name.length > 120) errors.push("Nom trop long (120 caractères max).");
    else out.name = name;
  }
  if (!partial || "quantity" in body) {
    const q = Number(body.quantity);
    if (!Number.isInteger(q) || q < 0 || q > 1_000_000) errors.push("Le nombre doit être un entier ≥ 0.");
    else out.quantity = q;
  }
  if (!partial || "value_chf" in body) {
    const raw = body.value_chf;
    if (raw === null || raw === undefined || raw === "") out.value_chf = null;
    else {
      const v = Number(String(raw).replace(",", "."));
      if (!Number.isFinite(v) || v < 0 || v > 99_999_999) errors.push("Valeur en CHF invalide.");
      else out.value_chf = Math.round(v * 100) / 100;
    }
  }
  if (!partial || "location" in body) {
    const l = clean(body.location);
    if (l.length > 200) errors.push("Emplacement trop long (200 caractères max).");
    else out.location = l || null;
  }
  if (!partial || "notes" in body) {
    const n = clean(body.notes);
    if (n.length > 2000) errors.push("Notes trop longues (2000 caractères max).");
    else out.notes = n || null;
  }
  return { data: out, errors };
}

/** Postgres renvoie NUMERIC en texte : conversion en nombre. */
export function toGiftCard(row: Record<string, unknown>): GiftCard {
  return { ...(row as GiftCard), value_chf: row.value_chf === null ? null : Number(row.value_chf) };
}

export const formatCHF = (v: number) =>
  new Intl.NumberFormat("fr-CH", { style: "currency", currency: "CHF" }).format(v);
