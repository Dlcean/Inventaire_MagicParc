"use client";
import { useState } from "react";
import type { GiftCard } from "@/lib/giftcards";

const label = "mb-1.5 block text-sm font-bold uppercase tracking-wide text-pine";
const input =
  "h-14 w-full rounded-2xl border-2 border-mint bg-white px-4 text-forest outline-none placeholder:text-sage focus:border-teal";

export type GiftCardDraft = { name: string; quantity: number; value_chf: number | null; location: string | null; notes: string | null };

export function GiftCardForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial?: GiftCard;
  submitLabel: string;
  onSubmit: (d: GiftCardDraft) => Promise<void>;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [quantity, setQuantity] = useState(String(initial?.quantity ?? 1));
  const [value, setValue] = useState(initial?.value_chf != null ? String(initial.value_chf) : "");
  const [location, setLocation] = useState(initial?.location ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const q = parseInt(quantity, 10);
    const v = value.trim() === "" ? null : Number(value.replace(",", "."));
    if (!name.trim()) return setError("Indiquez le nom de l'article.");
    if (!Number.isInteger(q) || q < 0) return setError("Le nombre doit être un entier ≥ 0.");
    if (v !== null && (!Number.isFinite(v) || v < 0)) return setError("Valeur en CHF invalide.");
    setBusy(true);
    setError(null);
    try {
      await onSubmit({ name: name.trim(), quantity: q, value_chf: v, location: location.trim() || null, notes: notes.trim() || null });
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4 rounded-2xl border-2 border-teal bg-white p-4 shadow-sm">
      <div>
        <label htmlFor="gc-name" className={label}>Nom de l&apos;article *</label>
        <input id="gc-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120}
          placeholder="Ex. Bon partie de bowling" autoComplete="off" className={input} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="gc-qty" className={label}>Nombre *</label>
          <input id="gc-qty" type="number" inputMode="numeric" pattern="[0-9]*" min={0} value={quantity}
            onFocus={(e) => e.target.select()} onChange={(e) => setQuantity(e.target.value.replace(/\D/g, ""))}
            className={`${input} text-center text-xl font-bold tabular-nums`} />
        </div>
        <div>
          <label htmlFor="gc-value" className={label}>Valeur du bon</label>
          <div className="relative">
            <input id="gc-value" type="text" inputMode="decimal" value={value} placeholder="0.00"
              onChange={(e) => setValue(e.target.value.replace(/[^0-9.,]/g, ""))}
              className={`${input} pr-14 text-right font-bold tabular-nums`} />
            <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 font-bold text-pine">CHF</span>
          </div>
        </div>
      </div>
      <div>
        <label htmlFor="gc-loc" className={label}>Emplacement de stockage</label>
        <input id="gc-loc" value={location} onChange={(e) => setLocation(e.target.value)} maxLength={200}
          placeholder="Ex. Coffre bureau direction, tiroir 2" autoComplete="off" className={input} />
      </div>
      <div>
        <label htmlFor="gc-notes" className={label}>Notes</label>
        <textarea id="gc-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} maxLength={2000}
          placeholder="Ex. Numéros 120 à 145, validité 31.12.2027…"
          className="w-full resize-y rounded-2xl border-2 border-mint bg-white px-4 py-3 text-forest outline-none placeholder:text-sage focus:border-teal" />
      </div>
      {error && <p role="alert" className="rounded-xl border-2 border-pine px-3 py-2 font-semibold text-pine">⚠ {error}</p>}
      <div className="grid grid-cols-2 gap-3">
        <button type="button" onClick={onCancel} disabled={busy}
          className="h-14 rounded-2xl border-2 border-mint bg-white font-semibold text-pine active:bg-mint">
          Annuler
        </button>
        <button type="submit" disabled={busy}
          className="h-14 rounded-2xl bg-teal font-bold text-white active:bg-pine disabled:opacity-70">
          {busy ? "Enregistrement…" : submitLabel}
        </button>
      </div>
    </form>
  );
}
