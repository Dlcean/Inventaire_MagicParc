"use client";
import Link from "next/link";
import { useState } from "react";
import { AuthShell, EmailField, PasswordField, SubmitButton, FormError } from "@/components/AuthUI";
import { auth } from "@/lib/client";

export default function RegisterPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 8) return setError("Le mot de passe doit contenir au moins 8 caractères.");
    if (password !== confirm) return setError("Les deux mots de passe ne sont pas identiques.");
    setBusy(true);
    setError(null);
    try {
      await auth.register(email, password);
      window.location.replace("/");
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <AuthShell title="Créer un compte" subtitle="Avec votre email et un mot de passe de votre choix.">
      <form onSubmit={submit} className="space-y-5">
        <EmailField value={email} onChange={setEmail} autoFocus />
        <PasswordField
          id="password"
          label="Mot de passe"
          value={password}
          onChange={setPassword}
          autoComplete="new-password"
          hint="8 caractères minimum."
        />
        <PasswordField id="confirm" label="Confirmer le mot de passe" value={confirm} onChange={setConfirm} autoComplete="new-password" />
        <FormError message={error} />
        <SubmitButton busy={busy}>{busy ? "Création…" : "Créer mon compte"}</SubmitButton>
        <p className="pt-2 text-center text-pine">
          Déjà un compte ?{" "}
          <Link href="/connexion" className="font-bold text-teal underline underline-offset-4">
            Se connecter
          </Link>
        </p>
      </form>
    </AuthShell>
  );
}
