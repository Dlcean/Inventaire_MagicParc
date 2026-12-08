"use client";
import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Header } from "@/components/Header";
import { ItemForm } from "@/components/ItemForm";
import { ItemPhoto } from "@/components/ItemPhoto";
import { QuantityStepper } from "@/components/QuantityStepper";
import { useToast } from "@/components/Toast";
import { api } from "@/lib/client";
import type { Item } from "@/lib/types";

const fmt = (d: string) =>
  new Intl.DateTimeFormat("fr-CH", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Zurich" }).format(new Date(d));

export default function ItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const toast = useToast();
  const [item, setItem] = useState<Item | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    api.get(id).then(setItem).catch(() => setNotFound(true));
  }, [id]);

  async function remove() {
    if (!item) return;
    setDeleting(true);
    try {
      await api.remove(item.id);
      toast(`« ${item.name} » supprimé`);
      router.push("/inventaire");
    } catch (e) {
      toast((e as Error).message, "error");
      setDeleting(false);
      setConfirmDelete(false);
    }
  }

  if (notFound) {
    return (
      <>
        <Header title="Article" backHref="/inventaire" />
        <main className="mx-auto max-w-xl px-4 pt-10 text-center">
          <p className="text-lg font-bold text-pine">Cet article n&apos;existe plus.</p>
          <Link href="/inventaire" className="mt-6 inline-flex h-14 items-center rounded-2xl bg-teal px-6 font-semibold text-white">
            Retour à l&apos;inventaire
          </Link>
        </main>
      </>
    );
  }

  if (!item) {
    return (
      <>
        <Header title="Article" backHref="/inventaire" />
        <main className="mx-auto max-w-xl space-y-4 px-4 pt-4">
          <div className="aspect-[4/3] animate-pulse rounded-2xl bg-mint/60" />
          <div className="h-8 w-2/3 animate-pulse rounded-xl bg-mint/60" />
          <div className="h-24 animate-pulse rounded-2xl bg-mint/60" />
        </main>
      </>
    );
  }

  if (editing) {
    return (
      <>
        <Header title="Modifier l'article" backHref={`/article/${item.id}`} />
        <main className="mx-auto max-w-xl px-4 pb-safe pt-4">
          <ItemForm
            initial={item}
            submitLabel="Enregistrer les modifications"
            onSaved={(saved) => {
              setItem(saved);
              setEditing(false);
              toast("Modifications enregistrées");
              window.scrollTo({ top: 0 });
            }}
            onCancel={() => setEditing(false)}
          />
        </main>
      </>
    );
  }

  return (
    <>
      <Header title={item.name} backHref="/inventaire" />
      <main className="mx-auto max-w-xl px-4 pb-safe pt-4">
        <ItemPhoto url={item.photo_url} alt={item.name} className="aspect-[4/3] w-full rounded-2xl border-2 border-mint" />

        <h2 className="mt-4 text-2xl font-extrabold leading-tight text-pine">{item.name}</h2>
        <dl className="mt-3 grid grid-cols-2 gap-3">
          <div className="rounded-2xl border border-mint bg-white p-3">
            <dt className="text-xs font-bold uppercase tracking-wide text-sage">Marque</dt>
            <dd className="mt-0.5 font-semibold text-forest">{item.brand || "—"}</dd>
          </div>
          <div className="rounded-2xl border border-mint bg-white p-3">
            <dt className="text-xs font-bold uppercase tracking-wide text-sage">Département</dt>
            <dd className="mt-0.5 font-semibold text-forest">{item.department}</dd>
          </div>
        </dl>

        {item.event && (
          <div className="mt-3 rounded-2xl border border-mint bg-white p-3">
            <p className="text-xs font-bold uppercase tracking-wide text-sage">Évènement lié</p>
            <p className="mt-0.5 font-semibold text-forest">📅 {item.event}</p>
          </div>
        )}
        {item.note && (
          <div className="mt-3 rounded-2xl border border-mint bg-white p-3">
            <p className="text-xs font-bold uppercase tracking-wide text-sage">Note</p>
            <p className="mt-0.5 whitespace-pre-wrap break-words text-forest">{item.note}</p>
          </div>
        )}

        <div className="mt-3 flex flex-col items-center gap-3 rounded-2xl border-2 border-pine bg-white p-4">
          <span className="text-xs font-bold uppercase tracking-wide text-pine">Quantité disponible</span>
          <QuantityStepper item={item} onChange={setItem} size="lg" />
        </div>

        <p className="mt-3 text-center text-sm text-sage">Dernière modification : {fmt(item.updated_at)}</p>

        <div className="mt-6 space-y-3">
          <button
            onClick={() => setEditing(true)}
            className="h-16 w-full rounded-2xl bg-teal text-lg font-bold text-white shadow-md active:bg-pine"
          >
            ✏️ Modifier l&apos;article
          </button>
          <button
            onClick={() => setConfirmDelete(true)}
            className="h-14 w-full rounded-2xl border-2 border-pine bg-white font-semibold text-pine active:bg-mint"
          >
            🗑️ Supprimer l&apos;article
          </button>
        </div>
      </main>

      {confirmDelete && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-forest/60 p-3 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="del-title">
          <div className="w-full max-w-md rounded-3xl bg-white p-5 pb-safe shadow-2xl">
            <h3 id="del-title" className="text-xl font-extrabold text-forest">Supprimer cet article ?</h3>
            <p className="mt-2 text-pine">
              « {item.name} » et sa photo seront définitivement supprimés. Cette action est irréversible.
            </p>
            <div className="mt-5 space-y-3">
              <button
                onClick={remove}
                disabled={deleting}
                className="h-14 w-full rounded-2xl bg-forest font-bold text-white active:bg-pine disabled:opacity-70"
              >
                {deleting ? "Suppression…" : "Oui, supprimer"}
              </button>
              <button
                onClick={() => setConfirmDelete(false)}
                disabled={deleting}
                className="h-14 w-full rounded-2xl border-2 border-mint bg-white font-semibold text-pine active:bg-mint"
              >
                Annuler
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
