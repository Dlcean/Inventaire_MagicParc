import { ArrowRight, Minus, Plus } from "lucide-react";
import { Card, CardContent } from "@/components/fnb/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/fnb/ui/table";
import type { Delta, DeltaChange } from "@/lib/fnb/types";
import { cn, formatQty } from "@/lib/fnb/utils";

/** Vue « Avant / Après » d'un delta + résumé des impacts stock. */
export function DeltaViewer({ delta, title }: { delta: Delta; title?: string }) {
  const rows: Array<DeltaChange & { kind: "added" | "removed" | "changed" }> = [
    ...delta.added.map((c) => ({ ...c, kind: "added" as const })),
    ...delta.removed.map((c) => ({ ...c, kind: "removed" as const })),
    ...delta.changed.map((c) => ({ ...c, kind: "changed" as const })),
  ];
  const increases = rows.filter((r) => r.diff > 0).reduce((s, r) => s + r.diff, 0);
  const decreases = rows.filter((r) => r.diff < 0).reduce((s, r) => s + r.diff, 0);

  return (
    <div className="space-y-3">
      {title && <h3 className="font-semibold">{title}</h3>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Articles ajoutés" value={delta.added.length} tone="success" />
        <Stat label="Articles retirés" value={delta.removed.length} tone="destructive" />
        <Stat label="Quantités modifiées" value={delta.changed.length} tone="warning" />
        <Stat
          label="Impact stock net"
          value={`${delta.netImpact > 0 ? "+" : ""}${formatQty(delta.netImpact)}`}
          sub={`+${formatQty(increases)} / ${formatQty(decreases)}`}
          tone={delta.netImpact >= 0 ? "success" : "destructive"}
        />
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Aucune différence de quantité.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Article</TableHead>
              <TableHead className="text-right">Avant</TableHead>
              <TableHead />
              <TableHead className="text-right">Après</TableHead>
              <TableHead className="text-right">Écart</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow
                key={r.key}
                className={cn(r.kind === "added" && "bg-success/5", r.kind === "removed" && "bg-destructive/5", r.kind === "changed" && "bg-warning/10")}
              >
                <TableCell className="font-medium">
                  <span className="inline-flex items-center gap-2">
                    {r.kind === "added" ? <Plus className="h-4 w-4 text-success" /> : r.kind === "removed" ? <Minus className="h-4 w-4 text-destructive" /> : null}
                    {r.description}
                  </span>
                </TableCell>
                <TableCell className={cn("text-right tabular-nums", r.kind === "removed" && "line-through")}>{formatQty(r.before)}</TableCell>
                <TableCell className="w-6 text-muted-foreground">
                  <ArrowRight className="h-4 w-4" />
                </TableCell>
                <TableCell className="text-right font-semibold tabular-nums">{formatQty(r.after)}</TableCell>
                <TableCell className={cn("text-right font-semibold tabular-nums", r.diff > 0 ? "text-success" : "text-destructive")}>
                  {r.diff > 0 ? "+" : ""}
                  {formatQty(r.diff)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: number | string; sub?: string; tone: "success" | "warning" | "destructive" }) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className={cn("text-2xl font-semibold tabular-nums", { success: "text-success", warning: "text-[oklch(0.55_0.14_70)]", destructive: "text-destructive" }[tone])}>
          {value}
        </div>
        {sub && <div className="text-xs text-muted-foreground tabular-nums">{sub}</div>}
      </CardContent>
    </Card>
  );
}
