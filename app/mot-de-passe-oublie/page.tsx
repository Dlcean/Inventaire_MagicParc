"use client";
import Link from "next/link";
import { useState } from "react";
import { AuthShell, EmailField, SubmitButton, FormError } from "@/components/AuthUI";
import { auth } from "@/lib/client";

export default function ForgotPage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { message } = await auth.forgot(email);
      setSent(message);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell title="Mot de passe oublié" subtitle="Indiquez votre email : vous recevrez un lien pour choisir un nouveau mot de passe.">
      {sent ? (
        <div className="space-y-5">
          <p role="status" className="rounded-2xl bg-teal px-4 py-4 font-semibold text-white">
            ✓ {sent}
          </p>
          <Link href="/connexion" className="flex h-14 items-center justify-center rounded-2xl border-2 border-pine bg-white font-bold text-pine">
            Retour à la connexion
          </Link>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-5">
          <EmailField value={email} onChange={setEmail} autoFocus />
          <FormError message={error} />
          <SubmitButton busy={busy}>{busy ? "Envoi…" : "Recevoir le lien"}</SubmitButton>
          <p className="text-center">
            <Link href="/connexion" className="inline-block py-2 font-semibold text-teal underline underline-offset-4">
              Retour à la connexion
            </Link>
          </p>
        </form>
      )}
    </AuthShell>
  );
}
