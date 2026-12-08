"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { SESSION_FLAG } from "@/lib/auth";

/**
 * Déconnexion à la fermeture de l'app.
 * sessionStorage est vidé quand l'onglet ou l'app installée est fermé : si le marqueur posé
 * lors de la saisie du code a disparu, on supprime le cookie et on renvoie vers /connexion.
 * (Indispensable car Chrome/Safari peuvent restaurer les cookies de session au redémarrage.)
 */
export function AccessGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isLogin = pathname === "/connexion";
  const [allowed, setAllowed] = useState(isLogin);

  useEffect(() => {
    if (isLogin) return setAllowed(true);
    let open = false;
    try {
      open = sessionStorage.getItem(SESSION_FLAG) === "1";
    } catch {}
    if (open) return setAllowed(true);
    setAllowed(false);
    const here = window.location.pathname + window.location.search;
    fetch("/api/acces", { method: "DELETE" })
      .catch(() => {})
      .finally(() =>
        window.location.replace("/connexion" + (here === "/" ? "" : `?suite=${encodeURIComponent(here)}`))
      );
  }, [isLogin]);

  return allowed ? <>{children}</> : <div className="min-h-dvh bg-paper" aria-busy="true" />;
}
