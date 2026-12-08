"use client";
import Link from "next/link";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AuthShell, PasswordField, SubmitButton, FormError } from "@/components/AuthUI";
import { auth } from "@/lib/client";

function ResetForm() {
  const token = useSearchParams().get("jeton") || "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!token) {
    return (
      <div className="space-y-5">
        <FormError message="Lien incomplet. Ouvrez le lien reçu par email, ou refaites une demande." />
        <Link href="/mot-de-passe-oublie" className="flex h-14 items-center justify-center rounded-2xl bg-teal font-bold text-white">
          Refaire une demande
        </Link>
      </div>
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 8) return setError("Le mot de passe doit contenir au moins 8 caractères.");
    if (password !== confirm) return setError("Les deux mots de passe ne sont pas identiques.");
    setBusy(true);
    setError(null);
    try {
      await auth.reset(token, password);
      window.location.replace("/");
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <PasswordField
        id="password"
        label="Nouveau mot de passe"
        value={password}
        onChange={setPassword}
        autoComplete="new-password"
        hint="8 caractères minimum."
      />
      <PasswordField id="confirm" label="Confirmer" value={confirm} onChange={setConfirm} autoComplete="new-password" />
      <FormError message={error} />
      <SubmitButton busy={busy}>{busy ? "Enregistrement…" : "Enregistrer et me connecter"}</SubmitButton>
      {error && (
        <Link href="/mot-de-passe-oublie" className="block py-2 text-center font-semibold text-teal underline underline-offset-4">
          Refaire une demande de lien
        </Link>
      )}
    </form>
  );
}

export default function ResetPage() {
  return (
    <AuthShell title="Nouveau mot de passe">
      <Suspense>
        <ResetForm />
      </Suspense>
    </AuthShell>
  );
}
