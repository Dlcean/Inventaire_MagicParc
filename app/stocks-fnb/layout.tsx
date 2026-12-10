import type { Metadata } from "next";
import { Header } from "@/components/Header";
import { FnbLockGate } from "@/components/fnb/FnbLockGate";
import { FnbNav } from "@/components/fnb/FnbNav";

export const metadata: Metadata = { title: "Gestion des Stocks F&B — Magic Parc" };

/**
 * Module Gestion des Stocks F&B (administrateur).
 * Le layout reste monté entre les pages du module : le verrou admin n'est pas redemandé
 * en naviguant dans le module, mais il l'est dès qu'on en sort.
 */
export default function StocksFnbLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Header title="Gestion des Stocks F&B" tab="stocksfnb" />
      <FnbLockGate>
        <div className="fnb-scope mx-auto max-w-6xl px-3 pb-safe pt-4 sm:px-4">
          <FnbNav />
          {children}
        </div>
      </FnbLockGate>
    </>
  );
}
