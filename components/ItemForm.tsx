"use client";
import { useState } from "react";
import { DEPARTMENTS, type Department } from "@/lib/departments";
import { api } from "@/lib/client";
import { compressImage } from "@/lib/image";
import type { Item } from "@/lib/types";
import { PhotoPicker } from "./PhotoPicker";
import { useToast } from "./Toast";

type Props = {
  initial?: Item;
  submitLabel: string;
  onSaved: (item: Item) => void;
  onCancel?: () => void;
};

const label = "mb-1.5 block text-sm font-bold uppercase tracking-wide text-pine";
const input =
  "h-14 w-full rounded-2xl border-2 border-mint bg-white px-4 text-forest outline-none placeholder:text-sage focus:border-teal";

export function ItemForm({ initial, submitLabel, onSaved, onCancel }: Props) {
  const toast = useToast();
  const [name, setName] = useState(initial?.name ?? "");
  const [brand, setBrand] = useState(initial?.brand ?? "");
  const [department, setDepartment] = useState<Department | "">(initial?.department ?? "");
  const [quantity, setQuantity] = useState(String(initial?.quantity ?? 1));
  const [event, setEvent] = useState(initial?.event ?? "");
  const [note, setNote] = useState(initial?.note ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [photoRemoved, setPhotoRemoved] = useState(false);
  const [status, setStatus] = useState<"idle" | "upload" | "save">("idle");
  const [errors, setErrors] = useState<Record<string, string>>({});

  function validate() {
    const e: Record<string, string> = {};
    if (!name.trim()) e.name = "Indiquez le nom de l'article.";
    if (!department) e.department = "Choisissez un département.";
    const q = parseInt(quantity, 10);
    if (!Number.isInteger(q) || q < 0) e.quantity = "Nombre entier ≥ 0.";
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    if (status !== "idle") return;
    if (!validate()) {
      toast("Complétez les champs obligatoires.", "error");
      return;
    }
    try {
      let photo_url: string | null = photoRemoved ? null : (initial?.photo_url ?? null);
      if (file) {
        setStatus("upload");
        photo_url = await api.upload(await compressImage(file));
      }
      setStatus("save");
      const payload = {
        name: name.trim(),
        brand: brand.trim() || null,
        department: department as Department,
        quantity: parseInt(quantity, 10),
        photo_url,
        event: event.trim() || null,
        note: note.trim() || null,
      };
      const saved = initial ? await api.update(initial.id, payload) : await api.create(payload);
      onSaved(saved);
    } catch (e) {
      toast((e as Error).message, "error");
      setStatus("idle");
    }
  }

  const busy = status !== "idle";

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <PhotoPicker
        currentUrl={initial?.photo_url ?? null}
        file={file}
        removed={photoRemoved}
        onPick={(f) => {
          setFile(f);
          if (f) setPhotoRemoved(false);
        }}
        onRemove={() => setPhotoRemoved(true)}
      />

      <div>
        <label htmlFor="name" className={label}>
          Nom de l&apos;article *
        </label>
        <input
          id="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Ex. Boules de bowling 12 lb"
          autoComplete="off"
          enterKeyHint="next"
          maxLength={120}
          aria-invalid={!!errors.name}
          className={`${input} ${errors.name ? "border-pine" : ""}`}
        />
        {errors.name && <p className="mt-1 text-sm font-semibold text-pine">⚠ {errors.name}</p>}
      </div>

      <div>
        <label htmlFor="department" className={label}>
          Département *
        </label>
        <div className="relative">
          <select
            id="department"
            value={department}
            onChange={(e) => setDepartment(e.target.value as Department)}
            aria-invalid={!!errors.department}
            className={`${input} appearance-none pr-12 ${department ? "" : "text-sage"} ${errors.department ? "border-pine" : ""}`}
          >
            <option value="" disabled>
              Choisir un département…
            </option>
            {DEPARTMENTS.map((d) => (
              <option key={d} value={d} className="text-forest">
                {d}
              </option>
            ))}
          </select>
          <span aria-hidden className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-pine">
            ▼
          </span>
        </div>
        {errors.department && <p className="mt-1 text-sm font-semibold text-pine">⚠ {errors.department}</p>}
      </div>

      <div>
        <label htmlFor="brand" className={label}>
          Marque <span className="font-normal normal-case text-sage">(recommandé)</span>
        </label>
        <input
          id="brand"
          value={brand}
          onChange={(e) => setBrand(e.target.value)}
          placeholder="Ex. Brunswick"
          autoComplete="off"
          maxLength={80}
          className={input}
        />
      </div>

      <div>
        <label htmlFor="quantity" className={label}>
          Quantité disponible *
        </label>
        <div className="flex items-center gap-3">
          <button
            type="button"
            aria-label="Diminuer"
            onClick={() => setQuantity((q) => String(Math.max(0, (parseInt(q, 10) || 0) - 1)))}
            className="grid size-14 shrink-0 place-items-center rounded-2xl border-2 border-pine bg-white text-2xl font-bold text-pine active:bg-mint"
          >
            −
          </button>
          <input
            id="quantity"
            type="number"
            inputMode="numeric"
            pattern="[0-9]*"
            min={0}
            value={quantity}
            onFocus={(e) => e.target.select()}
            onChange={(e) => setQuantity(e.target.value.replace(/\D/g, ""))}
            aria-invalid={!!errors.quantity}
            className={`${input} text-center text-2xl font-bold tabular-nums`}
          />
          <button
            type="button"
            aria-label="Augmenter"
            onClick={() => setQuantity((q) => String((parseInt(q, 10) || 0) + 1))}
            className="grid size-14 shrink-0 place-items-center rounded-2xl bg-teal text-2xl font-bold text-white active:bg-pine"
          >
            +
          </button>
        </div>
        {errors.quantity && <p className="mt-1 text-sm font-semibold text-pine">⚠ {errors.quantity}</p>}
      </div>

      <div>
        <label htmlFor="event" className={label}>
          Évènement lié <span className="font-normal normal-case text-sage">(si l&apos;article est lié à un évènement)</span>
        </label>
        <input
          id="event"
          value={event}
          onChange={(e) => setEvent(e.target.value)}
          placeholder="Ex. Soirée entreprise Nestlé 12.12"
          autoComplete="off"
          maxLength={120}
          className={input}
        />
      </div>

      <div>
        <label htmlFor="note" className={label}>
          Note <span className="font-normal normal-case text-sage">(optionnel)</span>
        </label>
        <textarea
          id="note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Ex. 2 pièces abîmées, rangé dans le local technique…"
          rows={4}
          maxLength={2000}
          className="w-full resize-y rounded-2xl border-2 border-mint bg-white px-4 py-3 text-forest outline-none placeholder:text-sage focus:border-teal"
        />
      </div>

      <div className="space-y-3 pt-2">
        <button
          type="submit"
          disabled={busy}
          className="flex h-16 w-full items-center justify-center gap-2 rounded-2xl bg-teal text-lg font-bold text-white shadow-md active:bg-pine disabled:opacity-70"
        >
          {busy && <span className="size-5 animate-spin rounded-full border-[3px] border-white/40 border-t-white" />}
          {status === "upload" ? "Envoi de la photo…" : status === "save" ? "Enregistrement…" : submitLabel}
        </button>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="h-14 w-full rounded-2xl border-2 border-mint bg-white font-semibold text-pine active:bg-mint"
          >
            Annuler
          </button>
        )}
      </div>
    </form>
  );
}
