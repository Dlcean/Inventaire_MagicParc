import Link from "next/link";

export function Header({
  title = "Inventaire Magic Parc",
  backHref,
  showAccount = false,
}: {
  title?: string;
  backHref?: string;
  showAccount?: boolean;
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
        <h1 className="min-w-0 flex-1 truncate text-lg font-bold tracking-tight">{title}</h1>
        {showAccount && (
          <Link
            href="/compte"
            aria-label="Mon compte"
            className="grid size-12 shrink-0 place-items-center rounded-xl active:bg-white/15"
          >
            <svg viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="8" r="4" />
              <path d="M4 21c0-4 3.6-7 8-7s8 3 8 7" strokeLinecap="round" />
            </svg>
          </Link>
        )}
      </div>
    </header>
  );
}
