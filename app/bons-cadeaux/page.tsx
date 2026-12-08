"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Header } from "@/components/Header";
import { PasswordField, SubmitButton, FormError } from "@/components/AuthUI";
import { GiftCardForm, type GiftCardDraft } from "@/components/GiftCardForm";
import { useToast } from "@/components/Toast";
import { admin, bons } from "@/lib/client";
import { formatCHF, type GiftCard } from "@/lib/giftcards";

type State = "loading" | "locked" | "unlocked";

function isLockedError(e: unknown) {
  return e instanceof Error && /verrouillé|administrateur requis/i.test(e.message);
}

export default function GiftCardsPage() {
  const toast = useToast();
  const [state, setState] = useState<State>("loading");
  const [cards, setCards] = useState<GiftCard[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<GiftCard | null>(null);

  const load = useCallback(async () => {
    try {
      setCards(await bons.list());
    } catch (e) {
      if (isLockedError(e)) setState("locked");
      else toast((e as Error).message, "error");
    }
  }, [toast]);

  // Statut au chargement + reverrouillage automatique en quittant l'onglet
  useEffect(() => {
    admin
      .status()
      .then((s) => {
        setState(s.unlocked ? "unlocked" : "locked");
        if (s.unlocked) load();
      })
      .catch(() => setState("locked"));
    return () => {
      fetch("/api/admin", { method: "DELETE", keepalive: true }).catch(() => {});
    };
  }, [load]);

  async function lock() {
    await admin.lock().catch(() => {});
    setCards(null);
    setAdding(false);
    setEditing(null);
    setState("locked");
  }

  const handleError = (e: unknown) => {
    if (isLockedError(e)) {
      setState("locked");
      toast("Session administrateur expirée.", "error");
    }
    throw e;
  };

  async function create(d: GiftCardDraft) {
    const c = await bons.create(d).catch(handleError);
    setCards((l) => [...(l ?? []), c].sort((a, b) => a.name.localeCompare(b.name, "fr")));
    setAdding(false);
    toast(`« ${c.name} » ajouté`);
  }

  async function update(id: string, d: GiftCardDraft) {
    const c = await bons.update(id, d).catch(handleError);
    setCards((l) => l?.map((x) => (x.id === id ? c : x)) ?? null);
    setEditing(null);
    toast("Modifications enregistrées");
  }

  async function confirmDelete() {
    if (!toDelete) return;
    try {
      await bons.remove(toDelete.id);
      setCards((l) => l?.filter((x) => x.id !== toDelete.id) ?? null);
      toast(`« ${toDelete.name} » supprimé`);
    } catch (e) {
      if (isLockedError(e)) setState("locked");
      toast((e as Error).message, "error");
    } finally {
      setToDelete(null);
    }
  }

  const totals = useMemo(() => {
    const list = cards ?? [];
    return {
      count: list.reduce((s, c) => s + c.quantity, 0),
      value: list.reduce((s, c) => s + c.quantity * (c.value_chf ?? 0), 0),
    };
  }, [cards]);

  return (
    <>
      <Header tab="bons" />
      <main className="mx-auto max-w-3xl px-3 pb-safe pt-4">
        {state === "loading" && <div className="h-64 animate-pulse rounded-2xl bg-mint/60" />}

        {state === "locked" && <LockScreen onUnlocked={() => { setState("unlocked"); load(); }} />}

        {state === "unlocked" && (
          <div className="space-y-4 pb-10">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-2xl font-extrabold text-pine">Bons cadeaux</h2>
              <button onClick={lock} className="h-11 rounded-xl border-2 border-pine bg-white px-3 text-sm font-bold text-pine active:bg-mint">
                🔒 Verrouiller
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl border border-mint bg-white p-3">
                <p className="text-xs font-bold uppercase tracking-wide text-sage">Bons en stock</p>
                <p className="mt-0.5 text-2xl font-extrabold tabular-nums text-forest">{cards ? totals.count : "…"}</p>
              </div>
              <div className="rounded-2xl border border-mint bg-white p-3">
                <p className="text-xs font-bold uppercase tracking-wide text-sage">Valeur totale</p>
                <p className="mt-0.5 text-2xl font-extrabold tabular-nums text-forest">{cards ? formatCHF(totals.value) : "…"}</p>
              </div>
            </div>

            {adding ? (
              <GiftCardForm submitLabel="Ajouter" onSubmit={create} onCancel={() => setAdding(false)} />
            ) : (
              <button onClick={() => { setAdding(true); setEditing(null); }}
                className="flex h-16 w-full items-center justify-center gap-2 rounded-2xl bg-teal text-lg font-bold text-white shadow-md active:bg-pine">
                <span className="text-2xl leading-none">+</span> Ajouter un bon cadeau
              </button>
            )}

            {cards === null && <div className="h-32 animate-pulse rounded-2xl bg-mint/60" />}
            {cards?.length === 0 && !adding && (
              <div className="rounded-2xl border-2 border-dashed border-sage bg-white p-8 text-center">
                <p className="text-lg font-bold text-pine">Aucun bon cadeau</p>
                <p className="mt-1 text-sage">Ajoutez la première fiche avec le bouton ci-dessus.</p>
              </div>
            )}

            <ul className="space-y-3">
              {cards?.map((c) =>
                editing === c.id ? (
                  <li key={c.id}>
                    <GiftCardForm initial={c} submitLabel="Enregistrer" onSubmit={(d) => update(c.id, d)} onCancel={() => setEditing(null)} />
                  </li>
                ) : (
                  <li key={c.id} className="rounded-2xl border border-mint border-l-4 border-l-teal bg-white p-4 shadow-sm">
                    <div className="flex items-start justify-between gap-3">
                      <p className="min-w-0 break-words text-lg font-bold leading-tight text-forest">{c.name}</p>
                      <span className="shrink-0 rounded-full bg-mint px-3 py-1 text-sm font-bold tabular-nums text-pine">× {c.quantity}</span>
                    </div>
                    <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                      <div>
                        <dt className="text-xs font-bold uppercase tracking-wide text-sage">Valeur du bon</dt>
                        <dd className="font-semibold tabular-nums text-forest">{c.value_chf != null ? formatCHF(c.value_chf) : "—"}</dd>
                      </div>
                      <div>
                        <dt className="text-xs font-bold uppercase tracking-wide text-sage">Total</dt>
                        <dd className="font-semibold tabular-nums text-forest">{c.value_chf != null ? formatCHF(c.value_chf * c.quantity) : "—"}</dd>
                      </div>
                      <div className="col-span-2">
                        <dt className="text-xs font-bold uppercase tracking-wide text-sage">Emplacement</dt>
                        <dd className="font-semibold text-forest">{c.location || "—"}</dd>
                      </div>
                      {c.notes && (
                        <div className="col-span-2">
                          <dt className="text-xs font-bold uppercase tracking-wide text-sage">Notes</dt>
                          <dd className="whitespace-pre-wrap break-words text-forest">{c.notes}</dd>
                        </div>
                      )}
                    </dl>
                    <div className="mt-4 grid grid-cols-2 gap-3">
                      <button onClick={() => { setEditing(c.id); setAdding(false); }}
                        className="h-12 rounded-xl bg-teal font-bold text-white active:bg-pine">✏️ Modifier</button>
                      <button onClick={() => setToDelete(c)}
                        className="h-12 rounded-xl border-2 border-pine bg-white font-semibold text-pine active:bg-mint">🗑️ Supprimer</button>
                    </div>
                  </li>
                )
              )}
            </ul>
          </div>
        )}
      </main>

      {toDelete && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-forest/60 p-3 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="del-gc">
          <div className="w-full max-w-md rounded-3xl bg-white p-5 pb-safe shadow-2xl">
            <h3 id="del-gc" className="text-xl font-extrabold text-forest">Supprimer ce bon cadeau ?</h3>
            <p className="mt-2 text-pine">« {toDelete.name} » sera définitivement supprimé. Cette action est irréversible.</p>
            <div className="mt-5 space-y-3">
              <button onClick={confirmDelete} className="h-14 w-full rounded-2xl bg-forest font-bold text-white active:bg-pine">Oui, supprimer</button>
              <button onClick={() => setToDelete(null)} className="h-14 w-full rounded-2xl border-2 border-mint bg-white font-semibold text-pine active:bg-mint">Annuler</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function LockScreen({ onUnlocked }: { onUnlocked: () => void }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!password) return setError("Saisissez le mot de passe administrateur.");
    setBusy(true);
    setError(null);
    try {
      await admin.unlock(password);
      setPassword("");
      onUnlocked();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <form onSubmit={submit} className="w-full max-w-md space-y-5 rounded-3xl border-2 border-mint bg-white p-6 text-center shadow-md">
        <div>
          <span aria-hidden className="mx-auto grid size-16 place-items-center rounded-2xl bg-forest text-3xl">🔒</span>
          <h2 className="mt-3 text-2xl font-extrabold text-forest">Accès administrateur</h2>
          <p className="mt-1 text-pine">Cet onglet est protégé par un mot de passe administrateur, différent du code de l&apos;équipe.</p>
        </div>
        <div className="text-left">
          <PasswordField id="admin-password" label="Mot de passe administrateur" value={password} onChange={setPassword} autoComplete="current-password" />
        </div>
        <FormError message={error} />
        <SubmitButton busy={busy}>{busy ? "Vérification…" : "Déverrouiller"}</SubmitButton>
      </form>
    </div>
  );
}
