"use client";
import { useEffect, useState } from "react";
import { Header } from "@/components/Header";
import { PasswordField, SubmitButton, FormError } from "@/components/AuthUI";
import { useToast } from "@/components/Toast";
import { auth } from "@/lib/client";

export default function AccountPage() {
  const toast = useToast();
  const [email, setEmail] = useState<string | null>(null);
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    auth.me().then((u) => setEmail(u.email)).catch(() => window.location.replace("/connexion"));
  }, []);

  async function change(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 8) return setError("Le nouveau mot de passe doit contenir au moins 8 caractères.");
    if (password !== confirm) return setError("Les deux nouveaux mots de passe ne sont pas identiques.");
    setBusy(true);
    setError(null);
    try {
      await auth.changePassword(current, password);
      setCurrent("");
      setPassword("");
      setConfirm("");
      toast("Mot de passe modifié");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    setLoggingOut(true);
    try {
      await auth.logout();
    } finally {
      window.location.replace("/connexion");
    }
  }

  return (
    <>
      <Header title="Mon compte" backHref="/" />
      <main className="mx-auto max-w-xl space-y-6 px-4 pb-safe pt-4">
        <section className="rounded-2xl border-2 border-mint bg-white p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-sage">Connecté en tant que</p>
          <p className="mt-1 break-all text-lg font-bold text-forest">{email ?? "…"}</p>
          <button
            onClick={logout}
            disabled={loggingOut}
            className="mt-4 h-14 w-full rounded-2xl bg-forest font-bold text-white active:bg-pine disabled:opacity-70"
          >
            {loggingOut ? "Déconnexion…" : "Se déconnecter"}
          </button>
        </section>

        <section>
          <h2 className="mb-3 text-xl font-extrabold text-pine">Changer de mot de passe</h2>
          <form onSubmit={change} className="space-y-5">
            <PasswordField id="current" label="Mot de passe actuel" value={current} onChange={setCurrent} autoComplete="current-password" />
            <PasswordField
              id="password"
              label="Nouveau mot de passe"
              value={password}
              onChange={setPassword}
              autoComplete="new-password"
              hint="8 caractères minimum. Vos autres appareils seront déconnectés."
            />
            <PasswordField id="confirm" label="Confirmer le nouveau" value={confirm} onChange={setConfirm} autoComplete="new-password" />
            <FormError message={error} />
            <SubmitButton busy={busy}>{busy ? "Enregistrement…" : "Changer le mot de passe"}</SubmitButton>
          </form>
        </section>
      </main>
    </>
  );
}
