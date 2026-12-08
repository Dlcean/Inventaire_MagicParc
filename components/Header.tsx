import Link from "next/link";

type Tab = "inventaire" | "bons";

export function Header({
  title = "Inventaire Magic Parc",
  backHref,
  tab,
}: {
  title?: string;
  backHref?: string;
  /** Affiche la barre d'onglets Inventaire / Bon Cadeau avec l'onglet actif */
  tab?: Tab;
}) {
  return (
    <header className="sticky top-0 z-30 bg-forest text-white pt-safe shadow-md">
      <div className="mx-auto flex h-16 max-w-3xl items-center gap-2 px-3">
        {backHref ? (
          <Link
            href={backHref}
            aria-label="Retour"
            className="grid size-12 shrink-0 place-items-center rounded-xl text-2xl active:bg-white/15"
          >
            ←
          </Link>
        ) : (
          <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-xl bg-teal text-lg font-black">
            MP
          </span>
        )}
        <h1 className="truncate text-lg font-bold tracking-tight">{title}</h1>
      </div>
      {tab && (
        <nav className="mx-auto grid max-w-3xl grid-cols-2 gap-2 px-3 pb-3" aria-label="Onglets">
          <TabLink href="/" active={tab === "inventaire"}>
            📦 Inventaire
          </TabLink>
          <TabLink href="/bons-cadeaux" active={tab === "bons"}>
            🎁 Bon Cadeau <span aria-label="protégé">🔒</span>
          </TabLink>
        </nav>
      )}
    </header>
  );
}

function TabLink({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`flex h-11 items-center justify-center gap-1 rounded-xl text-sm font-bold ${
        active ? "bg-paper text-forest" : "bg-white/10 text-mint active:bg-white/20"
      }`}
    >
      {children}
    </Link>
  );
}
