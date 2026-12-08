import Link from "next/link";
import { LogoutButton } from "./LogoutButton";

type Tab = "inventaire" | "objets" | "bons";

const TABS: { id: Tab; href: string; icon: string; label: string; locked?: boolean }[] = [
  { id: "objets", href: "/objets-trouves", icon: "🧳", label: "Objets trouvés" },
  { id: "inventaire", href: "/", icon: "📦", label: "Inventaire" },
  { id: "bons", href: "/bons-cadeaux", icon: "🎁", label: "Bons Cadeaux", locked: true },
];

export function Header({
  title = "App interne - Magic Parc",
  backHref,
  tab,
}: {
  title?: string;
  backHref?: string;
  /** Affiche la barre d'onglets avec l'onglet actif */
  tab?: Tab;
}) {
  return (
    <header className="sticky top-0 z-30 bg-forest text-white pt-safe shadow-md">
      <div className="mx-auto flex h-16 max-w-3xl items-center gap-1.5 px-2.5 min-[400px]:gap-2 min-[400px]:px-3">
        {backHref ? (
          <Link
            href={backHref}
            aria-label="Retour"
            className="grid size-12 shrink-0 place-items-center rounded-xl text-2xl active:bg-white/15"
          >
            ←
          </Link>
        ) : (
          <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-xl bg-teal text-base font-black min-[400px]:size-10 min-[400px]:text-lg">
            MP
          </span>
        )}
        <h1 className="line-clamp-2 min-w-0 break-words text-[15px] font-bold leading-tight tracking-tight sm:text-lg">{title}</h1>
        <LogoutButton />
      </div>
      {tab && (
        <nav className="mx-auto grid max-w-3xl grid-cols-3 gap-2 px-3 pb-3" aria-label="Onglets">
          {TABS.map((t) => {
            const active = t.id === tab;
            return (
              <Link
                key={t.id}
                href={t.href}
                aria-current={active ? "page" : undefined}
                className={`flex h-14 flex-col items-center justify-center rounded-xl text-[13px] font-bold leading-tight ${
                  active ? "bg-paper text-forest" : "bg-white/10 text-mint active:bg-white/20"
                }`}
              >
                <span aria-hidden className="text-lg leading-none">
                  {t.icon}
                  {t.locked && <span className="ml-0.5 text-xs align-top">🔒</span>}
                </span>
                <span className="mt-0.5 whitespace-nowrap">
                  {t.label}
                  {t.locked && <span className="sr-only"> (protégé par mot de passe)</span>}
                </span>
              </Link>
            );
          })}
        </nav>
      )}
    </header>
  );
}
