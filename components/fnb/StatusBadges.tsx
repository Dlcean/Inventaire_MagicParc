import { Badge } from "@/components/fnb/ui/badge";
import { cn } from "@/lib/fnb/utils";
import type { Line, SessionStatus } from "@/lib/fnb/types";
import { Check } from "lucide-react";

/** Seuils identiques à lib/matching.ts (CONFIDENCE). */
export function confidenceLevel(line: Pick<Line, "confidence" | "matchedProductId" | "newProduct">): "high" | "medium" | "low" {
  if (line.newProduct) return "high"; // produit à créer : choix humain explicite
  if (!line.matchedProductId) return "low";
  if (line.confidence >= 0.85) return "high";
  // Produit proposé, même à confiance faible : jaune « à vérifier » (rouge = aucun produit).
  return "medium";
}

export function ConfidenceIndicator({ line }: { line: Line }) {
  const level = confidenceLevel(line);
  const color = { high: "bg-success", medium: "bg-warning", low: "bg-destructive" }[level];
  const label = {
    high: "Confiance élevée",
    medium: line.confidence < 0.6 ? "Proposé automatiquement, confiance faible : à vérifier" : "À vérifier",
    low: "Non rapproché",
  }[level];
  return (
    <div className="flex items-center gap-2" title={`${label} (${Math.round(line.confidence * 100)} %)`}>
      <span className={cn("inline-block h-3 w-3 shrink-0 rounded-full", color)} aria-hidden />
      <span className="text-xs tabular-nums text-muted-foreground">{Math.round(line.confidence * 100)}%</span>
      <span className="sr-only">{label}</span>
    </div>
  );
}

const STATUS: Record<SessionStatus, { label: string; variant: "secondary" | "warning" | "success" | "default" }> = {
  draft: { label: "Brouillon", variant: "secondary" },
  matched: { label: "Rapproché", variant: "warning" },
  imported: { label: "Importé", variant: "success" },
  adjusted: { label: "Ajusté", variant: "default" },
};

export function SessionStatusBadge({ status }: { status: SessionStatus }) {
  const s = STATUS[status];
  return <Badge variant={s.variant}>{s.label}</Badge>;
}

export const PICKING_STATES: Record<string, string> = {
  draft: "Brouillon",
  waiting: "En attente",
  confirmed: "En attente",
  assigned: "Prêt",
  done: "Fait (validé)",
  cancel: "Annulé",
};

const STEPS = ["Upload", "Extraction", "Réconciliation", "Validation", "Import"] as const;

/** Barre d'étapes : Upload → Extraction → Réconciliation → Validation → Import. */
export function Stepper({ current }: { current: number }) {
  return (
    <ol className="flex flex-wrap items-center gap-2 text-sm">
      {STEPS.map((label, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <li key={label} className="flex items-center gap-2">
            <span
              className={cn(
                "flex h-7 w-7 items-center justify-center rounded-full border text-xs font-semibold",
                done && "border-success bg-success text-white",
                active && "border-primary bg-primary text-primary-foreground",
                !done && !active && "text-muted-foreground",
              )}
            >
              {done ? <Check className="h-4 w-4" /> : i + 1}
            </span>
            <span className={cn(active ? "font-semibold" : "text-muted-foreground")}>{label}</span>
            {i < STEPS.length - 1 && <span className="mx-1 h-px w-6 bg-border" aria-hidden />}
          </li>
        );
      })}
    </ol>
  );
}
