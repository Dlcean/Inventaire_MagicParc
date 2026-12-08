"use client";
import { useState } from "react";
import { api } from "@/lib/client";
import { compressImage } from "@/lib/image";
import { PHONE_RE, todayCH, type LostItem } from "@/lib/lostitems";
import { PhotoPicker } from "./PhotoPicker";
import { useToast } from "./Toast";

const LAST_EMPLOYEE_KEY = "imp:dernier-employe";
const label = "mb-1.5 block text-sm font-bold uppercase tracking-wide text-pine";
const input =
  "h-14 w-full rounded-2xl border-2 border-mint bg-white px-4 text-forest outline-none placeholder:text-sage focus:border-teal";

export type LostItemDraft = Pick<
  LostItem,
  | "name"
  | "photo_url"
  | "found_date"
  | "found_by"
  | "returned_date"
  | "returned_first_name"
  | "returned_last_name"
  | "returned_phone"
  | "owner_contacted"
  | "owner_first_name"
  | "owner_last_name"
  | "owner_phone"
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
  // Nouvel objet : on propose le dernier employé saisi sur ce téléphone
  const [foundBy, setFoundBy] = useState(() => {
    if (initial) return initial.found_by ?? "";
    try {
      return localStorage.getItem(LAST_EMPLOYEE_KEY) ?? "";
    } catch {
      return "";
    }
  });
  const [foundByError, setFoundByError] = useState(false);
  const [returned, setReturned] = useState(initial?.returned_date ?? "");
  const [firstName, setFirstName] = useState(initial?.returned_first_name ?? "");
  const [lastName, setLastName] = useState(initial?.returned_last_name ?? "");
  const [phone, setPhone] = useState(initial?.returned_phone ?? "");
  const [contacted, setContacted] = useState(initial?.owner_contacted ?? false);
  const [ownerFirst, setOwnerFirst] = useState(initial?.owner_first_name ?? "");
  const [ownerLast, setOwnerLast] = useState(initial?.owner_last_name ?? "");
  const [ownerPhone, setOwnerPhone] = useState(initial?.owner_phone ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [photoRemoved, setPhotoRemoved] = useState(false);
  const [status, setStatus] = useState<"idle" | "upload" | "save">("idle");
  const [error, setError] = useState<string | null>(null);

  // Section « Récupération » visible seulement si la case est cochée
  const [isReturned, setIsReturned] = useState(Boolean(initial?.returned_date));

  function toggleReturned(checked: boolean) {
    setIsReturned(checked);
    if (checked && !returned) setReturned(todayCH()); // date du jour proposée
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (status !== "idle") return;
    if (!name.trim()) return setError("Indiquez le nom de l'objet.");
    if (!foundBy.trim()) {
      setFoundByError(true);
      document.getElementById("lost-found-by")?.focus();
      return setError("Indiquez l'employé qui a trouvé l'objet.");
    }
    if (isReturned && phone.trim() && !PHONE_RE.test(phone.trim()))
      return setError("Numéro de téléphone invalide (chiffres, espaces et + uniquement).");
    if (contacted && ownerPhone.trim() && !PHONE_RE.test(ownerPhone.trim()))
      return setError("Numéro de téléphone du propriétaire invalide.");
    if (isReturned && !returned) return setError("Indiquez la date de récupération.");
    if (isReturned && found && returned && returned < found) return setError("La date de récupération est avant la date où l'objet a été trouvé.");
    setError(null);
    try {
      let photo_url: string | null = photoRemoved ? null : (initial?.photo_url ?? null);
      if (file) {
        setStatus("upload");
        photo_url = await api.upload(await compressImage(file));
      }
      setStatus("save");
      try {
        localStorage.setItem(LAST_EMPLOYEE_KEY, foundBy.trim());
      } catch {}
      await onSave({
        name: name.trim(),
        photo_url,
        found_date: found || null,
        found_by: foundBy.trim(),
        // Case « L'objet a été récupéré » décochée : rien n'est enregistré pour la récupération
        returned_date: isReturned ? returned || null : null,
        returned_first_name: isReturned ? firstName.trim() || null : null,
        returned_last_name: isReturned ? lastName.trim() || null : null,
        returned_phone: isReturned ? phone.trim() || null : null,
        // Coordonnées du propriétaire enregistrées uniquement si la case est cochée
        owner_contacted: contacted,
        owner_first_name: contacted ? ownerFirst.trim() || null : null,
        owner_last_name: contacted ? ownerLast.trim() || null : null,
        owner_phone: contacted ? ownerPhone.trim() || null : null,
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

      <div>
        <label htmlFor="lost-found-by" className={label}>Trouvé par (employé) *</label>
        <input
          id="lost-found-by"
          value={foundBy}
          onChange={(e) => {
            setFoundBy(e.target.value);
            if (e.target.value.trim()) setFoundByError(false);
          }}
          maxLength={80}
          required
          aria-required="true"
          aria-invalid={foundByError}
          placeholder="Prénom de l'employé"
          autoComplete="off"
          autoCapitalize="words"
          className={`${input} ${foundByError ? "border-red-600 bg-red-50" : ""}`}
        />
        {foundByError && <p className="mt-1 text-sm font-semibold text-red-700">⚠ Champ obligatoire</p>}
      </div>

      <div>
        <label className="flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl border-2 border-mint bg-white px-4 py-3 active:bg-mint">
          <input
            id="owner-contacted"
            type="checkbox"
            checked={contacted}
            onChange={(e) => setContacted(e.target.checked)}
            className="size-6 shrink-0 accent-teal"
          />
          <span className="font-semibold text-forest">Nous avons été contactés par le propriétaire de l&apos;objet</span>
        </label>
        {contacted && (
          <fieldset className="mt-3 space-y-4 rounded-2xl border-2 border-sage bg-white/60 p-4" id="owner-section">
            <legend className="px-1 text-sm font-bold uppercase tracking-wide text-pine">Personne de contact</legend>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="owner-first" className={label}>Prénom</label>
                <input id="owner-first" value={ownerFirst} onChange={(e) => setOwnerFirst(e.target.value)} maxLength={80}
                  autoComplete="off" autoCapitalize="words" className={input} />
              </div>
              <div>
                <label htmlFor="owner-last" className={label}>Nom</label>
                <input id="owner-last" value={ownerLast} onChange={(e) => setOwnerLast(e.target.value)} maxLength={80}
                  autoComplete="off" autoCapitalize="words" className={input} />
              </div>
            </div>
            <div>
              <label htmlFor="owner-phone" className={label}>Numéro de téléphone</label>
              <div className="flex gap-2">
                <input id="owner-phone" type="tel" inputMode="tel" autoComplete="off" value={ownerPhone} maxLength={25}
                  onChange={(e) => setOwnerPhone(e.target.value.replace(/[^0-9+ ()./-]/g, ""))}
                  placeholder="Ex. 079 123 45 67" className={input} />
                {initial?.owner_phone && ownerPhone.trim() === initial.owner_phone && (
                  <a href={`tel:${ownerPhone.replace(/[^0-9+]/g, "")}`}
                    className="grid h-14 shrink-0 place-items-center rounded-2xl bg-teal px-4 font-bold text-white active:bg-pine">
                    📞 Appeler
                  </a>
                )}
              </div>
            </div>
          </fieldset>
        )}
      </div>

      <div>
        <label className="flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl border-2 border-mint bg-white px-4 py-3 active:bg-mint">
          <input
            id="returned-check"
            type="checkbox"
            checked={isReturned}
            onChange={(e) => toggleReturned(e.target.checked)}
            className="size-6 shrink-0 accent-teal"
          />
          <span className="font-semibold text-forest">L&apos;objet a été récupéré</span>
        </label>
        {isReturned && (
      <fieldset id="returned-section" className="mt-3 space-y-4 rounded-2xl border-2 border-sage bg-white/60 p-4">
        <legend className="px-1 text-sm font-bold uppercase tracking-wide text-pine">Récupération</legend>
        <div>
          <label htmlFor="lost-returned" className={label}>Récupéré le</label>
          <div className="flex gap-2">
            <input id="lost-returned" type="date" value={returned} min={found || undefined} max={todayCH()}
              onChange={(e) => setReturned(e.target.value)} className={`${input} appearance-none`} />
          </div>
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
        )}
      </div>

      {error && <p role="alert" className="rounded-2xl border-2 border-pine bg-white px-4 py-3 font-semibold text-pine">⚠ {error}</p>}

      <button type="submit" disabled={status !== "idle"}
        className="flex h-16 w-full items-center justify-center gap-2 rounded-2xl bg-teal text-lg font-bold text-white shadow-md active:bg-pine disabled:opacity-70">
        {status !== "idle" && <span className="size-5 animate-spin rounded-full border-[3px] border-white/40 border-t-white" />}
        {status === "upload" ? "Envoi de la photo…" : status === "save" ? "Enregistrement…" : submitLabel}
      </button>
    </form>
  );
}
