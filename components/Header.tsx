import Link from "next/link";
import { LogoutButton } from "./LogoutButton";
import { MODULES, type ModuleId } from "@/lib/modules";

export function Header({
  title = "App interne - Magic Parc",
  backHref,
  tab,
  home = false,
}: {
  title?: string;
  /** Flèche de retour (fiches, formulaires) à la place du bouton Accueil */
  backHref?: string;
  /** Affiche la barre d'onglets des modules avec l'onglet actif */
  tab?: ModuleId;
  /** Page du menu d'accueil : logo sans lien */
  home?: boolean;
}) {
  return (
    <header className="sticky top-0 z-30 bg-forest text-white pt-safe shadow-md">
      <div className="mx-auto flex h-16 max-w-3xl items-center gap-1.5 px-2.5 min-[400px]:gap-2 min-[400px]:px-3">
        {backHref ? (
          <Link
            href={backHref}
            aria-label="Retour"
            className="grid size-11 shrink-0 place-items-center rounded-xl text-2xl active:bg-white/15"
          >
            ←
          </Link>
        ) : home ? (
          <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-xl bg-teal text-base font-black min-[400px]:size-10 min-[400px]:text-lg">
            MP
          </span>
        ) : (
          <Link
            href="/"
            aria-label="Accueil — menu des applications"
            className="flex h-11 shrink-0 items-center gap-1 rounded-xl bg-teal px-2 text-[13px] font-bold text-white active:bg-pine"
          >
            <svg viewBox="0 0 24 24" className="size-5" fill="currentColor" aria-hidden>
              <rect x="3" y="3" width="7.5" height="7.5" rx="2" />
              <rect x="13.5" y="3" width="7.5" height="7.5" rx="2" />
              <rect x="3" y="13.5" width="7.5" height="7.5" rx="2" />
              <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2" />
            </svg>
            <span className="hidden min-[400px]:inline">Accueil</span>
          </Link>
        )}
        <h1 className="line-clamp-2 min-w-0 break-words text-[15px] font-bold leading-tight tracking-tight sm:text-lg">{title}</h1>
        <LogoutButton />
      </div>
      {tab && (
        <nav
          className="mx-auto grid max-w-3xl gap-1.5 px-2.5 pb-3 min-[400px]:gap-2 min-[400px]:px-3"
          style={{ gridTemplateColumns: `repeat(${MODULES.length}, minmax(0, 1fr))` }}
          aria-label="Modules"
        >
          {MODULES.map((t) => {
            const active = t.id === tab;
            return (
              <Link
                key={t.id}
                href={t.href}
                aria-current={active ? "page" : undefined}
                className={`flex h-14 flex-col items-center justify-center rounded-xl px-0.5 text-center text-[11px] font-bold leading-tight min-[400px]:text-[12px] sm:text-[13px] ${
                  active ? "bg-paper text-forest" : "bg-white/10 text-mint active:bg-white/20"
                }`}
              >
                <span aria-hidden className="text-lg leading-none">
                  {t.icon}
                  {t.locked && <span className="ml-0.5 align-top text-xs">🔒</span>}
                </span>
                <span className="mt-0.5 line-clamp-2">
                  {t.shortLabel ?? t.label}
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
