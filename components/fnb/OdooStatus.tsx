"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, XCircle } from "lucide-react";
import { api } from "@/lib/fnb/client-api";

type Health = {
  ok: boolean;
  serverVersion?: string;
  versionSupported?: boolean;
  receiptsPickingTypes?: Array<{ id: number; name: string; warehouse: string }>;
  configuredPickingTypeId: number | null;
  warnings: string[];
  error?: string;
  hint?: string;
};

/** Bandeau d'état de la connexion Odoo (plan Custom, version 16–18, type « Réceptions », droits). */
export function OdooStatus() {
  const [h, setH] = useState<Health | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    api<Health>("/api/fnb/odoo/health").then(setH).catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  }, []);

  if (err) return <p className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">Connexion Odoo : {err}</p>;
  if (!h)
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Vérification de la connexion Odoo…
      </p>
    );

  if (!h.ok) {
    return (
      <div className="space-y-1 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
        <p className="flex items-center gap-2 font-medium text-destructive">
          <XCircle className="h-4 w-4" /> Connexion Odoo impossible{h.serverVersion ? ` (Odoo ${h.serverVersion})` : ""}
        </p>
        <p className="text-muted-foreground">{h.error}</p>
        {h.hint && <p>{h.hint}</p>}
      </div>
    );
  }

  const type = h.receiptsPickingTypes?.find((t) => t.id === h.configuredPickingTypeId) ?? h.receiptsPickingTypes?.[0];
  return (
    <div className="space-y-1 text-sm">
      <p className="flex flex-wrap items-center gap-2 text-muted-foreground">
        <CheckCircle2 className="h-4 w-4 text-success" />
        Odoo {h.serverVersion} connecté
        {type && (
          <>
            {" "}· réceptions : « {type.name} » (id {type.id}
            {h.configuredPickingTypeId ? "" : ", détecté automatiquement"})
          </>
        )}
      </p>
      {h.warnings.map((w) => (
        <p key={w} className="flex items-center gap-2 text-[oklch(0.5_0.13_60)]">
          <AlertTriangle className="h-4 w-4 shrink-0" /> {w}
        </p>
      ))}
    </div>
  );
}
