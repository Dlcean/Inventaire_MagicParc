"use client";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AuthShell, PasswordField, SubmitButton, FormError } from "@/components/AuthUI";
import { access } from "@/lib/client";
import { SESSION_FLAG } from "@/lib/auth";
import { Mascot } from "@/components/Mascot";
import { Fireworks } from "@/components/Fireworks";

function safeNext(v: string | null) {
  // Page d'accueil après le code : Objets trouvés
  return v && v.startsWith("/") && !v.startsWith("//") && v !== "/" ? v : "/objets-trouves";
}

function CodeForm({ onFlyAway }: { onFlyAway: () => void }) {
  const next = safeNext(useSearchParams().get("suite"));
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!code.trim()) return setError("Saisissez le code d'accès.");
    setBusy(true);
    setError(null);
    try {
      await access.enter(code);
      try {
        sessionStorage.setItem(SESSION_FLAG, "1");
      } catch {}
      // Le héros s'envole, puis l'inventaire s'affiche
      setSuccess(true);
      onFlyAway();
      const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      setTimeout(() => window.location.replace(next), reduce ? 0 : 1900);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <PasswordField id="code" label="Code d'accès" value={code} onChange={setCode} autoComplete="current-password" />
      <FormError message={error} />
      <SubmitButton busy={busy}>{success ? "Mission lancée ! 🚀" : busy ? "Vérification…" : "Entrer"}</SubmitButton>
      <p className="text-center text-sm text-sage">Le code est communiqué par la direction de Magic Parc.</p>
    </form>
  );
}

export default function AccessPage() {
  const [flying, setFlying] = useState(false);
  return (
    <AuthShell
      title="Accès équipe"
      subtitle="Saisissez le code d'accès pour ouvrir l'application."
      hero={<Mascot flying={flying} />}
    >
      <Fireworks active={flying} />
      <Suspense>
        <CodeForm onFlyAway={() => setFlying(true)} />
      </Suspense>
    </AuthShell>
  );
}
