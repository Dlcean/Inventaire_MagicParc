"use client";
/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Header } from "@/components/Header";
import { useToast } from "@/components/Toast";
import { objets } from "@/lib/client";
import { formatDateCH, type LostItem } from "@/lib/lostitems";

type Filter = "tous" | "perdus" | "recuperes";
/** Numéro réduit à ses chiffres, sans indicatif suisse : « +41 79… », « 0041 79… » et « 079… » → « 79… » */
function phoneKey(s: string) {
  let d = s.replace(/\D/g, "");
  if (d.startsWith("0041")) d = d.slice(4);
  else if (d.startsWith("41") && d.length >= 11) d = d.slice(2);
  else if (d.startsWith("0")) d = d.slice(1);
  return d;
}
const owner = (i: LostItem) => [i.owner_first_name, i.owner_last_name].filter(Boolean).join(" ");
const normalize = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export default function LostItemsPage() {
  const toast = useToast();
  const [items, setItems] = useState<LostItem[] | null>(null);
  const [filter, setFilter] = useState<Filter>("tous");
  const [query, setQuery] = useState("");

  const load = useCallback(
    async (silent = false) => {
      try {
        setItems(await objets.list());
      } catch (e) {
        if (!silent) toast((e as Error).message, "error");
      }
    },
    [toast]
  );

  useEffect(() => {
    load();
    const onVisible = () => document.visibilityState === "visible" && load(true);
    document.addEventListener("visibilitychange", onVisible);
    const timer = setInterval(() => document.visibilityState === "visible" && load(true), 20_000);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(timer);
    };
  }, [load]);

  const counts = useMemo(() => {
    const l = items ?? [];
    const recuperes = l.filter((i) => i.returned_date).length;
    return { tous: l.length, perdus: l.length - recuperes, recuperes };
  }, [items]);

  const visible = useMemo(() => {
    const q = normalize(query.trim());
    const qPhone = /\d/.test(q) ? phoneKey(q) : "";
    return (items ?? []).filter(
      (i) =>
        (filter === "tous" || (filter === "perdus" ? !i.returned_date : !!i.returned_date)) &&
        (!q ||
          normalize(i.name).includes(q) ||
          normalize(i.found_by ?? "").includes(q) ||
          normalize(`${i.returned_first_name ?? ""} ${i.returned_last_name ?? ""}`).includes(q) ||
          normalize(`${i.owner_first_name ?? ""} ${i.owner_last_name ?? ""}`).includes(q) ||
          (qPhone !== "" && phoneKey(i.owner_phone ?? "").includes(qPhone)) ||
          (qPhone !== "" && phoneKey(i.returned_phone ?? "").includes(qPhone)))
    );
  }, [items, filter, query]);

  const FILTERS: { id: Filter; label: string }[] = [
    { id: "tous", label: "Tous" },
    { id: "perdus", label: "🔴 Perdus" },
    { id: "recuperes", label: "✅ Récupérés" },
  ];

  return (
    <>
      <Header tab="objets" />
      <main className="mx-auto max-w-3xl px-3 pb-32 pt-4">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Rechercher objet, employé, personne, téléphone…"
          aria-label="Rechercher"
          className="h-14 w-full rounded-2xl border-2 border-mint bg-white px-4 text-forest outline-none placeholder:text-sage focus:border-teal"
        />
        <div className="mt-3 grid grid-cols-3 gap-2" role="tablist" aria-label="Filtrer">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              role="tab"
              aria-selected={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={`flex h-14 flex-col items-center justify-center rounded-2xl border-2 px-1 text-sm font-semibold leading-tight ${
                filter === f.id ? "border-pine bg-pine text-white" : "border-mint bg-white text-pine active:bg-mint"
              }`}
            >
              {f.label}
              <span className={`text-xs ${filter === f.id ? "text-mint" : "text-sage"}`}>{counts[f.id]}</span>
            </button>
          ))}
        </div>

        <section className="mt-4">
          {items === null && (
            <ul className="space-y-3">
              {[0, 1, 2].map((i) => <li key={i} className="h-24 animate-pulse rounded-2xl bg-mint/60" />)}
            </ul>
          )}
          {items && visible.length === 0 && (
            <div className="rounded-2xl border-2 border-dashed border-sage bg-white p-8 text-center">
              <p className="text-lg font-bold text-pine">{items.length === 0 ? "Aucun objet trouvé enregistré" : "Aucun résultat"}</p>
              <p className="mt-1 text-sage">{items.length === 0 ? "Ajoutez le premier avec le bouton ci-dessous." : "Modifiez la recherche ou le filtre."}</p>
            </div>
          )}
          <ul className="space-y-3">
            {visible.map((i) => {
              const back = !!i.returned_date;
              const person = [i.returned_first_name, i.returned_last_name].filter(Boolean).join(" ");
              return (
                <li key={i.id}>
                  <Link
                    href={`/objets-trouves/${i.id}`}
                    className={`flex items-center gap-3 rounded-2xl border-2 border-l-[10px] p-3 shadow-sm active:opacity-80 ${
                      back ? "border-green-600 bg-green-50" : "border-red-600 bg-red-50"
                    }`}
                  >
                    {i.photo_url ? (
                      <img src={i.photo_url} alt={i.name} loading="lazy" className="size-16 shrink-0 rounded-xl object-cover" />
                    ) : (
                      <div className="grid size-16 shrink-0 place-items-center rounded-xl bg-white text-2xl" aria-hidden>🧳</div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-base font-bold text-forest">{i.name}</p>
                      <p className="truncate text-sm text-pine">
                        Trouvé le {formatDateCH(i.found_date)}
                        {i.found_by ? ` par ${i.found_by}` : ""}
                      </p>
                      <p className={`text-sm font-bold ${back ? "text-green-800" : "text-red-800"}`}>
                        {back ? `✅ Récupéré le ${formatDateCH(i.returned_date)}${person ? ` · ${person}` : ""}` : "🔴 Encore perdu"}
                      </p>
                      {!back && i.owner_contacted && (
                        <p className="truncate text-sm font-semibold text-pine">
                          ☎️ {owner(i) ? `Propriétaire : ${owner(i)}` : "Le propriétaire a contacté"}
                        </p>
                      )}
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      </main>

      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 bg-gradient-to-t from-paper via-paper/90 to-transparent pb-safe pt-6">
        <div className="mx-auto max-w-3xl px-3">
          <Link
            href="/objets-trouves/nouveau"
            className="pointer-events-auto flex h-16 w-full items-center justify-center gap-2 rounded-2xl bg-teal text-lg font-bold text-white shadow-lg active:bg-pine"
          >
            <span className="text-2xl leading-none">+</span> Ajouter un objet trouvé
          </Link>
        </div>
      </div>
    </>
  );
}
