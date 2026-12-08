"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Header } from "@/components/Header";
import { ItemCard } from "@/components/ItemCard";
import { useToast } from "@/components/Toast";
import { api } from "@/lib/client";
import { DEPARTMENTS, type Department } from "@/lib/departments";
import type { Item } from "@/lib/types";

const FILTER_KEY = "inventaire-mp:departement";
const normalize = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export default function InventoryPage() {
  const toast = useToast();
  const [items, setItems] = useState<Item[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [department, setDepartment] = useState<Department | "Tous">("Tous");
  const [query, setQuery] = useState("");

  const load = useCallback(
    async (silent = false) => {
      try {
        setItems(await api.list());
        setLoadError(false);
      } catch (e) {
        setLoadError(true);
        if (!silent) toast((e as Error).message, "error");
      }
    },
    [toast]
  );

  // Chargement + rafraîchissement automatique (retour sur l'app, et toutes les 20 s)
  useEffect(() => {
    try {
      const saved = localStorage.getItem(FILTER_KEY);
      if (saved && (DEPARTMENTS as readonly string[]).includes(saved)) setDepartment(saved as Department);
    } catch {}
    load();
    const onVisible = () => document.visibilityState === "visible" && load(true);
    document.addEventListener("visibilitychange", onVisible);
    const timer = setInterval(() => document.visibilityState === "visible" && load(true), 20_000);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(timer);
    };
  }, [load]);

  function pickDepartment(d: Department | "Tous") {
    setDepartment(d);
    try {
      localStorage.setItem(FILTER_KEY, d);
    } catch {}
  }

  const updateItem = useCallback((updated: Item) => {
    setItems((list) => list?.map((i) => (i.id === updated.id ? updated : i)) ?? null);
  }, []);

  const counts = useMemo(() => {
    const c: Record<string, number> = { Tous: items?.length ?? 0 };
    for (const i of items ?? []) c[i.department] = (c[i.department] ?? 0) + 1;
    return c;
  }, [items]);

  const visible = useMemo(() => {
    const q = normalize(query.trim());
    return (items ?? []).filter(
      (i) =>
        (department === "Tous" || i.department === department) &&
        (!q ||
          normalize(i.name).includes(q) ||
          normalize(i.brand ?? "").includes(q) ||
          normalize(i.event ?? "").includes(q))
    );
  }, [items, department, query]);

  return (
    <>
      <Header tab="inventaire" />
      <main className="mx-auto max-w-3xl px-3 pb-32 pt-4">
        <div className="relative">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher nom, marque, évènement…"
            enterKeyHint="search"
            aria-label="Rechercher"
            className="h-14 w-full rounded-2xl border-2 border-mint bg-white pl-12 pr-4 text-forest outline-none placeholder:text-sage focus:border-teal"
          />
          <svg aria-hidden viewBox="0 0 24 24" className="absolute left-4 top-1/2 size-5 -translate-y-1/2 text-sage" fill="none" stroke="currentColor" strokeWidth="2.5">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" strokeLinecap="round" />
          </svg>
        </div>

        <div className="mt-3 grid grid-cols-4 gap-2" role="tablist" aria-label="Filtrer par département">
          {(["Tous", ...DEPARTMENTS] as const).map((d) => {
            const active = department === d;
            return (
              <button
                key={d}
                role="tab"
                aria-selected={active}
                onClick={() => pickDepartment(d)}
                className={`flex h-14 flex-col items-center justify-center rounded-2xl border-2 px-0.5 text-[13px] font-semibold leading-tight ${
                  active ? "border-pine bg-pine text-white" : "border-mint bg-white text-pine active:bg-mint"
                }`}
              >
                {d}
                <span className={`text-xs ${active ? "text-mint" : "text-sage"}`}>{counts[d] ?? 0}</span>
              </button>
            );
          })}
        </div>

        <section className="mt-4" aria-live="polite">
          {items === null && !loadError && (
            <ul className="space-y-3">
              {Array.from({ length: 5 }).map((_, i) => (
                <li key={i} className="h-[136px] animate-pulse rounded-2xl bg-mint/60" />
              ))}
            </ul>
          )}

          {loadError && items === null && (
            <div className="rounded-2xl border-2 border-sage bg-white p-6 text-center">
              <p className="font-semibold text-pine">Impossible de charger l&apos;inventaire.</p>
              <button onClick={() => load()} className="mt-4 h-12 rounded-2xl bg-teal px-6 font-semibold text-white active:bg-pine">
                Réessayer
              </button>
            </div>
          )}

          {items && visible.length === 0 && (
            <div className="rounded-2xl border-2 border-dashed border-sage bg-white p-8 text-center">
              <p className="text-lg font-bold text-pine">
                {items.length === 0 ? "L'inventaire est vide" : "Aucun article trouvé"}
              </p>
              <p className="mt-1 text-sage">
                {items.length === 0 ? "Ajoutez le premier article avec le bouton ci-dessous." : "Modifiez la recherche ou le filtre."}
              </p>
            </div>
          )}

          {visible.length > 0 && (
            <ul className="space-y-3">
              {visible.map((item) => (
                <ItemCard key={item.id} item={item} onChange={updateItem} />
              ))}
            </ul>
          )}
        </section>
      </main>

      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 bg-gradient-to-t from-paper via-paper/90 to-transparent pb-safe pt-6">
        <div className="mx-auto max-w-3xl px-3">
          <Link
            href="/ajouter"
            className="pointer-events-auto flex h-16 w-full items-center justify-center gap-2 rounded-2xl bg-teal text-lg font-bold text-white shadow-lg active:bg-pine"
          >
            <span className="text-2xl leading-none">+</span> Ajouter un article
          </Link>
        </div>
      </div>
    </>
  );
}
