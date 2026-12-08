"use client";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import { useToast } from "./Toast";
import type { Item } from "@/lib/types";

type Props = {
  item: Item;
  onChange: (item: Item) => void;
  size?: "md" | "lg";
};

/** Boutons − / + et champ numérique. Chaque appui envoie un ajustement atomique (+1 / −1). */
export function QuantityStepper({ item, onChange, size = "md" }: Props) {
  const toast = useToast();
  const [draft, setDraft] = useState(String(item.quantity));
  const editing = useRef(false);
  const pending = useRef(0); // appuis en cours d'envoi : on n'applique la réponse serveur qu'après le dernier

  useEffect(() => {
    if (!editing.current) setDraft(String(item.quantity));
  }, [item.quantity]);

  async function adjust(delta: number) {
    if (delta < 0 && item.quantity <= 0) return;
    const previous = item;
    onChange({ ...item, quantity: Math.max(0, item.quantity + delta) }); // optimiste
    navigator.vibrate?.(10);
    pending.current++;
    try {
      const saved = await api.adjust(item.id, delta);
      if (--pending.current === 0) onChange(saved);
    } catch (e) {
      pending.current--;
      onChange({ ...previous, quantity: previous.quantity });
      toast((e as Error).message, "error");
    }
  }

  async function commit() {
    editing.current = false;
    const q = parseInt(draft, 10);
    if (!Number.isInteger(q) || q < 0) {
      setDraft(String(item.quantity));
      toast("Quantité invalide (nombre entier ≥ 0).", "error");
      return;
    }
    if (q === item.quantity) return;
    const previous = item;
    onChange({ ...item, quantity: q });
    try {
      onChange(await api.update(item.id, { quantity: q }));
      toast(`Quantité mise à jour : ${q}`);
    } catch (e) {
      onChange(previous);
      setDraft(String(previous.quantity));
      toast((e as Error).message, "error");
    }
  }

  const btn = size === "lg" ? "size-16 text-3xl" : "size-12 text-2xl";
  const field = size === "lg" ? "h-16 w-24 text-3xl" : "h-12 w-16 text-xl";

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        aria-label={`Retirer 1 ${item.name}`}
        onClick={() => adjust(-1)}
        disabled={item.quantity <= 0}
        className={`${btn} grid shrink-0 place-items-center rounded-2xl border-2 border-pine bg-white font-bold text-pine active:scale-95 active:bg-mint disabled:border-mint disabled:text-sage`}
      >
        −
      </button>
      <input
        type="number"
        inputMode="numeric"
        pattern="[0-9]*"
        min={0}
        aria-label="Quantité"
        value={draft}
        onFocus={(e) => {
          editing.current = true;
          e.target.select();
        }}
        onChange={(e) => setDraft(e.target.value.replace(/\D/g, ""))}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        className={`${field} rounded-2xl border-2 border-mint bg-white text-center font-bold tabular-nums text-forest outline-none focus:border-teal`}
      />
      <button
        type="button"
        aria-label={`Ajouter 1 ${item.name}`}
        onClick={() => adjust(1)}
        className={`${btn} grid shrink-0 place-items-center rounded-2xl bg-teal font-bold text-white active:scale-95 active:bg-pine`}
      >
        +
      </button>
    </div>
  );
}
