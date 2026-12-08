"use client";
import { useState } from "react";
import { SESSION_FLAG } from "@/lib/auth";

/** Déconnexion : retire l'accès (code d'équipe + éventuel accès admin) sur cet appareil. */
export function LogoutButton() {
  const [busy, setBusy] = useState(false);

  async function logout() {
    setBusy(true);
    try {
      await fetch("/api/acces", { method: "DELETE" });
    } catch {}
    try {
      sessionStorage.removeItem(SESSION_FLAG);
    } catch {}
    window.location.replace("/connexion");
  }

  return (
    <button
      type="button"
      onClick={logout}
      disabled={busy}
      aria-label="Se déconnecter"
      className="ml-auto flex h-11 shrink-0 items-center gap-1 rounded-xl bg-white/10 px-2 text-[13px] font-bold text-mint active:bg-white/25 disabled:opacity-60"
    >
      <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4" />
        <path d="M9 8l-4 4 4 4" />
        <path d="M5 12h11" />
      </svg>
      <span className="min-[370px]:inline hidden">{busy ? "…" : "Déconnexion"}</span>
    </button>
  );
}
