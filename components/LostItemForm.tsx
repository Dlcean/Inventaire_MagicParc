"use client";
import { useState } from "react";
import { api } from "@/lib/client";
import { compressImage } from "@/lib/image";
import { todayCH, type LostItem } from "@/lib/lostitems";
import { PhotoPicker } from "./PhotoPicker";
import { useToast } from "./Toast";

const label = "mb-1.5 block text-sm font-bold uppercase tracking-wide text-pine";
const input =
  "h-14 w-full rounded-2xl border-2 border-mint bg-white px-4 text-forest outline-none placeholder:text-sage focus:border-teal";

export type LostItemDraft = Pick<
  LostItem,
  "name" | "photo_url" | "found_date" | "returned_date" | "returned_first_name" | "returned_last_name" | "returned_phone"
>;

export function LostItemForm({
  initial,
  submitLabel,
  onSave,
}: {
  initial?: LostItem;
  submitLabel: string;
  onSave: (d: LostItemDraft) => Promise<void>;
}) {
  const toast = useToast();
  const [name, setName] = useState(initial?.name ?? "");
  const [found, setFound] = useState(initial?.found_date ?? todayCH());
  const [returned, setReturned] = useState(initial?.returned_date ?? "");
  const [firstName, setFirstName] = useState(initial?.returned_first_name ?? "");
  const [lastName, setLastName] = useState(initial?.returned_last_name ?? "");
  const [phone, setPhone] = useState(initial?.returned_phone ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [photoRemoved, setPhotoRemoved] = useState(false);
  const [status, setStatus] = useState<"idle" | "upload" | "save">("idle");
  const [error, setError] = useState<string | null>(null);

  const isReturned = Boolean(returned);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (status !== "idle") return;
    if (!name.trim()) return setError("Indiquez le nom de l'objet.");
    if (phone.trim() && !/^\+?[0-9 ()./-]{6,25}$/.test(phone.trim()))
      return setError("Numéro de téléphone invalide (chiffres, espaces et + uniquement).");
    if (found && returned && returned < found) return setError("La date de récupération est avant la date où l'objet a été trouvé.");
    setError(null);
    try {
      let photo_url: string | null = photoRemoved ? null : (initial?.photo_url ?? null);
      if (file) {
        setStatus("upload");
        photo_url = await api.upload(await compressImage(file));
      }
      setStatus("save");
      await onSave({
        name: name.trim(),
        photo_url,
        found_date: found || null,
        returned_date: returned || null,
        returned_first_name: firstName.trim() || null,
        returned_last_name: lastName.trim() || null,
        returned_phone: phone.trim() || null,
      });
    } catch (err) {
      setError((err as Error).message);
      toast((err as Error).message, "error");
      setStatus("idle");
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <div
        className={`rounded-2xl border-2 px-4 py-3 text-center font-bold ${
          isReturned ? "border-green-700 bg-green-50 text-green-800" : "border-red-700 bg-red-50 text-red-800"
        }`}
        role="status"
      >
        {isReturned ? "✅ Objet récupéré" : "🔴 Objet encore perdu"}
      </div>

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
        <label htmlFor="lost-name" className={label}>Nom de l&apos;objet *</label>
        <input id="lost-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120}
          placeholder="Ex. Veste noire taille M, clés de voiture…" autoComplete="off" className={input} />
      </div>

      <div>
        <label htmlFor="lost-found" className={label}>Trouvé le</label>
        <input id="lost-found" type="date" value={found} max={todayCH()} onChange={(e) => setFound(e.target.value)}
          className={`${input} appearance-none`} />
      </div>

      <fieldset className="space-y-4 rounded-2xl border-2 border-mint bg-white/60 p-4">
        <legend className="px-1 text-sm font-bold uppercase tracking-wide text-pine">Récupération</legend>
        <div>
          <label htmlFor="lost-returned" className={label}>Récupéré le</label>
          <div className="flex gap-2">
            <input id="lost-returned" type="date" value={returned} min={found || undefined} max={todayCH()}
              onChange={(e) => setReturned(e.target.value)} className={`${input} appearance-none`} />
            {returned && (
              <button type="button" onClick={() => setReturned("")} aria-label="Effacer la date de récupération"
                className="h-14 shrink-0 rounded-2xl border-2 border-mint bg-white px-3 font-semibold text-pine active:bg-mint">
                Effacer
              </button>
            )}
          </div>
          {!returned && (
            <button type="button" onClick={() => setReturned(todayCH())}
              className="mt-2 text-sm font-semibold text-teal underline underline-offset-4">
              Récupéré aujourd&apos;hui
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="lost-first" className={label}>Prénom</label>
            <input id="lost-first" value={firstName} onChange={(e) => setFirstName(e.target.value)} maxLength={80}
              autoComplete="off" autoCapitalize="words" className={input} />
          </div>
          <div>
            <label htmlFor="lost-last" className={label}>Nom</label>
            <input id="lost-last" value={lastName} onChange={(e) => setLastName(e.target.value)} maxLength={80}
              autoComplete="off" autoCapitalize="words" className={input} />
          </div>
        </div>
        <div>
          <label htmlFor="lost-phone" className={label}>Téléphone</label>
          <div className="flex gap-2">
            <input id="lost-phone" type="tel" inputMode="tel" autoComplete="off" value={phone} maxLength={25}
              onChange={(e) => setPhone(e.target.value.replace(/[^0-9+ ()./-]/g, ""))}
              placeholder="Ex. +41 79 123 45 67" className={input} />
            {initial?.returned_phone && phone.trim() === initial.returned_phone && (
              <a href={`tel:${phone.replace(/[^0-9+]/g, "")}`}
                className="grid h-14 shrink-0 place-items-center rounded-2xl bg-teal px-4 font-bold text-white active:bg-pine">
                📞 Appeler
              </a>
            )}
          </div>
        </div>
        <p className="text-sm text-sage">Personne venue récupérer l&apos;objet (pour la recontacter si besoin).</p>
      </fieldset>

      {error && <p role="alert" className="rounded-2xl border-2 border-pine bg-white px-4 py-3 font-semibold text-pine">⚠ {error}</p>}

      <button type="submit" disabled={status !== "idle"}
        className="flex h-16 w-full items-center justify-center gap-2 rounded-2xl bg-teal text-lg font-bold text-white shadow-md active:bg-pine disabled:opacity-70">
        {status !== "idle" && <span className="size-5 animate-spin rounded-full border-[3px] border-white/40 border-t-white" />}
        {status === "upload" ? "Envoi de la photo…" : status === "save" ? "Enregistrement…" : submitLabel}
      </button>
    </form>
  );
}
