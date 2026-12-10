"use client";

import { useEffect, useState } from "react";
import { FormError, PasswordField, SubmitButton } from "@/components/AuthUI";
import { FNB_LOCKED_EVENT, fnbAdmin } from "@/lib/fnb/client-api";

type State = "loading" | "locked" | "unlocked";

// Reverrouillage en quittant le module, différé pour ignorer le double montage de React (dev)
// et les navigations internes au module (le layout reste monté entre ses pages).
let pendingLock: ReturnType<typeof setTimeout> | null = null;

/**
 * Protège tout le module Gestion des Stocks F&B par le mot de passe administrateur.
 * Les pages du module ne sont rendues qu'une fois déverrouillé ; le serveur vérifie de toute façon
 * le mot de passe à chaque appel API (middleware + chaque route).
 */
export function FnbLockGate({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<State>("loading");

  useEffect(() => {
    if (pendingLock) clearTimeout(pendingLock);
    pendingLock = null;
    fnbAdmin
      .status()
      .then((s) => setState(s.unlocked ? "unlocked" : "locked"))
      .catch(() => setState("locked"));

    const onLocked = () => setState("locked");
    window.addEventListener(FNB_LOCKED_EVENT, onLocked);
    return () => {
      window.removeEventListener(FNB_LOCKED_EVENT, onLocked);
      pendingLock = setTimeout(() => {
        fetch("/api/fnb/admin", { method: "DELETE", keepalive: true }).catch(() => {});
      }, 300);
    };
  }, []);

  if (state === "loading") return <div className="mx-auto mt-6 h-64 max-w-3xl animate-pulse rounded-2xl bg-mint/60" />;
  if (state === "locked") return <LockScreen onUnlocked={() => setState("unlocked")} />;
  return <>{children}</>;
}

export async function lockFnbModule() {
  await fnbAdmin.lock().catch(() => {});
  window.dispatchEvent(new Event(FNB_LOCKED_EVENT));
}

function LockScreen({ onUnlocked }: { onUnlocked: () => void }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!password) return setError("Saisissez le mot de passe administrateur.");
    setBusy(true);
    setError(null);
    try {
      await fnbAdmin.unlock(password);
      setPassword("");
      onUnlocked();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-[60vh] items-center justify-center px-3">
      <form onSubmit={submit} className="w-full max-w-md space-y-5 rounded-3xl border-2 border-mint bg-white p-6 text-center shadow-md">
        <div>
          <span aria-hidden className="mx-auto grid size-16 place-items-center rounded-2xl bg-forest text-3xl">🔒</span>
          <h2 className="mt-3 text-2xl font-extrabold text-forest">Accès administrateur</h2>
          <p className="mt-1 text-pine">
            Le module Gestion des Stocks F&amp;B est réservé aux administrateurs. Le code de l&apos;équipe ne suffit pas.
          </p>
        </div>
        <div className="text-left">
          <PasswordField id="fnb-admin-password" label="Mot de passe administrateur" value={password} onChange={setPassword} autoComplete="current-password" />
        </div>
        <FormError message={error} />
        <SubmitButton busy={busy}>{busy ? "Vérification…" : "Déverrouiller"}</SubmitButton>
      </form>
    </div>
  );
}
