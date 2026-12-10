"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ClipboardList, Lock, Upload } from "lucide-react";
import { cn } from "@/lib/fnb/utils";
import { lockFnbModule } from "./FnbLockGate";

/** Navigation interne du module : historique des bons, nouveau bon, verrouillage. */
export function FnbNav() {
  const pathname = usePathname();
  const links = [
    { href: "/stocks-fnb", label: "Bons de livraison", icon: ClipboardList, active: pathname === "/stocks-fnb" || /^\/stocks-fnb\/(?!nouveau)/.test(pathname) },
    { href: "/stocks-fnb/nouveau", label: "Nouveau bon", icon: Upload, active: pathname === "/stocks-fnb/nouveau" },
  ];
  return (
    <nav className="mb-5 flex flex-wrap items-center gap-2" aria-label="Gestion des Stocks F&B">
      {links.map(({ href, label, icon: Icon, active }) => (
        <Link
          key={href}
          href={href}
          aria-current={active ? "page" : undefined}
          className={cn(
            "flex h-11 items-center gap-2 rounded-xl px-4 text-sm font-bold",
            active ? "bg-teal text-white" : "border-2 border-mint bg-white text-pine active:bg-mint",
          )}
        >
          <Icon className="size-4" /> {label}
        </Link>
      ))}
      <button
        type="button"
        onClick={() => void lockFnbModule()}
        className="ml-auto flex h-11 items-center gap-2 rounded-xl border-2 border-pine bg-white px-3 text-sm font-bold text-pine active:bg-mint"
      >
        <Lock className="size-4" /> Verrouiller
      </button>
    </nav>
  );
}
