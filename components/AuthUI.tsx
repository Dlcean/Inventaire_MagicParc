"use client";
import { useState } from "react";

export const fieldLabel = "mb-1.5 block text-sm font-bold uppercase tracking-wide text-pine";
export const fieldInput =
  "h-14 w-full rounded-2xl border-2 border-mint bg-white px-4 text-forest outline-none placeholder:text-sage focus:border-teal";

/** Écran centré avec logo, pour les pages de connexion. */
export function AuthShell({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col px-5 pb-safe pt-safe">
      <div className="mt-10 mb-8 flex flex-col items-center text-center">
        <span aria-hidden className="grid size-16 place-items-center rounded-2xl bg-forest text-2xl font-black text-mint shadow-md">
          MP
        </span>
        <p className="mt-3 text-sm font-bold uppercase tracking-widest text-teal">Inventaire Magic Parc</p>
        <h1 className="mt-1 text-2xl font-extrabold text-forest">{title}</h1>
        {subtitle && <p className="mt-2 text-pine">{subtitle}</p>}
      </div>
      {children}
    </main>
  );
}

export function EmailField({ value, onChange, autoFocus }: { value: string; onChange: (v: string) => void; autoFocus?: boolean }) {
  return (
    <div>
      <label htmlFor="email" className={fieldLabel}>
        Email
      </label>
      <input
        id="email"
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        autoFocus={autoFocus}
        required
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="prenom.nom@exemple.ch"
        className={fieldInput}
      />
    </div>
  );
}

export function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  hint,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete: "current-password" | "new-password";
  hint?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div>
      <label htmlFor={id} className={fieldLabel}>
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          autoCapitalize="none"
          spellCheck={false}
          required
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`${fieldInput} pr-24`}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          className="absolute right-2 top-1/2 h-10 -translate-y-1/2 rounded-xl px-3 text-sm font-semibold text-teal active:bg-mint"
        >
          {visible ? "Masquer" : "Afficher"}
        </button>
      </div>
      {hint && <p className="mt-1 text-sm text-sage">{hint}</p>}
    </div>
  );
}

export function SubmitButton({ busy, children }: { busy: boolean; children: React.ReactNode }) {
  return (
    <button
      type="submit"
      disabled={busy}
      className="flex h-16 w-full items-center justify-center gap-2 rounded-2xl bg-teal text-lg font-bold text-white shadow-md active:bg-pine disabled:opacity-70"
    >
      {busy && <span className="size-5 animate-spin rounded-full border-[3px] border-white/40 border-t-white" />}
      {children}
    </button>
  );
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-2xl border-2 border-pine bg-white px-4 py-3 font-semibold text-pine">
      ⚠ {message}
    </p>
  );
}
