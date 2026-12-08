"use client";
import Link from "next/link";
import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Header } from "@/components/Header";
import { LostItemForm } from "@/components/LostItemForm";
import { useToast } from "@/components/Toast";
import { objets } from "@/lib/client";
import type { LostItem } from "@/lib/lostitems";

export default function LostItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const toast = useToast();
  const [item, setItem] = useState<LostItem | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    objets.get(id).then(setItem).catch(() => setNotFound(true));
  }, [id]);

  async function remove() {
    if (!item) return;
    setDeleting(true);
    try {
      await objets.remove(item.id);
      toast(`« ${item.name} » supprimé`);
      router.push("/objets-trouves");
    } catch (e) {
      toast((e as Error).message, "error");
      setDeleting(false);
      setConfirm(false);
    }
  }

  return (
    <>
      <Header title={item?.name ?? "Objet trouvé"} backHref="/objets-trouves" />
      <main className="mx-auto max-w-xl px-4 pb-safe pt-4">
        {notFound && (
          <div className="pt-6 text-center">
            <p className="text-lg font-bold text-pine">Cet objet n&apos;existe plus.</p>
            <Link href="/objets-trouves" className="mt-6 inline-flex h-14 items-center rounded-2xl bg-teal px-6 font-semibold text-white">
              Retour aux objets trouvés
            </Link>
          </div>
        )}
        {!item && !notFound && <div className="h-96 animate-pulse rounded-2xl bg-mint/60" />}
        {item && (
          <>
            <LostItemForm
              key={item.updated_at}
              initial={item}
              submitLabel="Enregistrer les modifications"
              onSave={async (d) => {
                const saved = await objets.update(item.id, d);
                setItem(saved);
                toast(saved.returned_date ? "Enregistré — objet récupéré ✅" : "Modifications enregistrées");
                router.push("/objets-trouves");
              }}
            />
            <button
              onClick={() => setConfirm(true)}
              className="mt-3 mb-6 h-14 w-full rounded-2xl border-2 border-pine bg-white font-semibold text-pine active:bg-mint"
            >
              🗑️ Supprimer l&apos;objet
            </button>
          </>
        )}
      </main>

      {confirm && item && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-forest/60 p-3 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="del-lost">
          <div className="w-full max-w-md rounded-3xl bg-white p-5 pb-safe shadow-2xl">
            <h3 id="del-lost" className="text-xl font-extrabold text-forest">Supprimer cet objet ?</h3>
            <p className="mt-2 text-pine">« {item.name} » et sa photo seront définitivement supprimés. Cette action est irréversible.</p>
            <div className="mt-5 space-y-3">
              <button onClick={remove} disabled={deleting} className="h-14 w-full rounded-2xl bg-forest font-bold text-white active:bg-pine disabled:opacity-70">
                {deleting ? "Suppression…" : "Oui, supprimer"}
              </button>
              <button onClick={() => setConfirm(false)} disabled={deleting} className="h-14 w-full rounded-2xl border-2 border-mint bg-white font-semibold text-pine active:bg-mint">
                Annuler
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
