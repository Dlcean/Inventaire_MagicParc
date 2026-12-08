"use client";
import Link from "next/link";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AuthShell, EmailField, PasswordField, SubmitButton, FormError } from "@/components/AuthUI";
import { auth } from "@/lib/client";

function safeNext(v: string | null) {
  return v && v.startsWith("/") && !v.startsWith("//") ? v : "/";
}

function LoginForm() {
  const next = safeNext(useSearchParams().get("suite"));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await auth.login(email, password);
      window.location.replace(next); // rechargement complet : la session est prise en compte partout
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <EmailField value={email} onChange={setEmail} autoFocus />
      <PasswordField id="password" label="Mot de passe" value={password} onChange={setPassword} autoComplete="current-password" />
      <div className="-mt-2 text-right">
        <Link href="/mot-de-passe-oublie" className="inline-block py-2 font-semibold text-teal underline-offset-4 active:underline">
          Mot de passe oublié ?
        </Link>
      </div>
      <FormError message={error} />
      <SubmitButton busy={busy}>{busy ? "Connexion…" : "Se connecter"}</SubmitButton>
      <p className="pt-4 text-center text-pine">Pas encore de compte ?</p>
      <Link
        href="/inscription"
        className="flex h-14 w-full items-center justify-center rounded-2xl border-2 border-pine bg-white font-bold text-pine active:bg-mint"
      >
        Créer un compte
      </Link>
    </form>
  );
}

export default function LoginPage() {
  return (
    <AuthShell title="Connexion">
      <Suspense>
        <LoginForm />
      </Suspense>
    </AuthShell>
  );
}
