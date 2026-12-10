"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Header } from "@/components/Header";
import { api, objets } from "@/lib/client";
import { MODULES, type ModuleId } from "@/lib/modules";

/** Menu d'applications affiché après la saisie du code. */
export default function HomeMenu() {
  const [badges, setBadges] = useState<Partial<Record<ModuleId, string>>>({});

  // Petits compteurs informatifs (non bloquants)
  useEffect(() => {
    objets
      .list()
      .then((l) => {
        const lost = l.filter((o) => !o.returned_date).length;
        setBadges((b) => ({ ...b, objets: lost ? `${lost} perdu${lost > 1 ? "s" : ""}` : "Aucun perdu" }));
      })
      .catch(() => {});
    api
      .list()
      .then((l) => setBadges((b) => ({ ...b, inventaire: `${l.length} article${l.length > 1 ? "s" : ""}` })))
      .catch(() => {});
  }, []);

  return (
    <>
      <Header home />
      <main className="mx-auto max-w-3xl px-4 pb-safe pt-6">
        <h2 className="sr-only">Applications</h2>
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {MODULES.map((m, i) => (
            <li key={m.id} className="launcher-tile" style={{ animationDelay: `${i * 70}ms` }}>
              <Link
                href={m.href}
                className="group flex h-full flex-col items-center rounded-3xl border border-mint bg-white px-3 pb-5 pt-6 text-center shadow-sm transition active:scale-[0.97] active:shadow-none hover:-translate-y-1 hover:shadow-lg"
              >
                <span
                  className="relative grid size-20 place-items-center rounded-[22px] text-[42px] shadow-inner"
                  style={{ background: m.tint }}
                  aria-hidden
                >
                  {m.icon}
                  {m.locked && (
                    <span className="absolute -right-1.5 -top-1.5 grid size-7 place-items-center rounded-full border-2 border-white bg-forest text-sm">
                      🔒
                    </span>
                  )}
                </span>
                <span className="mt-3 text-base font-extrabold leading-tight text-forest">{m.label}</span>
                <span className="mt-1 text-xs font-semibold text-sage">{badges[m.id] ?? m.description}</span>
              </Link>
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}
