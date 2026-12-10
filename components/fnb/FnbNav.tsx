"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ClipboardList, Lock, Package, Upload } from "lucide-react";
import { api } from "@/lib/fnb/client-api";
import { STOCK_REFRESH_MS, stockUrl, storedThreshold } from "@/lib/fnb/stock-client";
import type { StockOverview } from "@/lib/fnb/types";
import { cn } from "@/lib/fnb/utils";
import { lockFnbModule } from "./FnbLockGate";

/** Nombre de produits sous le seuil d'alerte (rafraîchi en arrière-plan, affiché sur l'onglet Stock). */
function useStockAlerts(): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    const load = () =>
      document.visibilityState === "visible" &&
      api<StockOverview>(stockUrl(storedThreshold()))
        .then((d) => setN(d.counts.low + d.counts.out))
        .catch(() => {});
    load();
    const id = window.setInterval(load, STOCK_REFRESH_MS * 2);
    return () => window.clearInterval(id);
  }, []);
  return n;
}

/** Navigation interne du module : stock, historique des bons, nouveau bon, verrouillage. */
export function FnbNav() {
  const pathname = usePathname();
  const alerts = useStockAlerts();
  const links = [
    { href: "/stocks-fnb/stock", label: "Stock", icon: Package, active: pathname === "/stocks-fnb/stock", badge: alerts },
    { href: "/stocks-fnb", label: "Bons de livraison", icon: ClipboardList, active: pathname === "/stocks-fnb" || /^\/stocks-fnb\/(?!nouveau|stock$)/.test(pathname) },
    { href: "/stocks-fnb/nouveau", label: "Nouveau bon", icon: Upload, active: pathname === "/stocks-fnb/nouveau" },
  ];
  return (
    <nav className="mb-5 flex flex-wrap items-center gap-2" aria-label="Gestion des Stocks F&B">
      {links.map(({ href, label, icon: Icon, active, badge }) => (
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
          {!!badge && (
            <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs text-white" aria-label={`${badge} produit(s) sous le seuil`}>
              {badge}
            </span>
          )}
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
