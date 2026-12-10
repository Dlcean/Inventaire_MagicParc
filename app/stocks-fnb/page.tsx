"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, FileImage, FileSpreadsheet, FileText, Loader2 } from "lucide-react";
import { OdooStatus } from "@/components/fnb/OdooStatus";
import { SessionStatusBadge } from "@/components/fnb/StatusBadges";
import { Badge } from "@/components/fnb/ui/badge";
import { Button } from "@/components/fnb/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/fnb/ui/table";
import { api } from "@/lib/fnb/client-api";
import type { Session, SessionStatus } from "@/lib/fnb/types";
import { cn, formatDate } from "@/lib/fnb/utils";

type SessionRow = Omit<Session, "lines" | "versions"> & { lineCount: number; unmatchedCount: number; versionCount: number };

const FILTERS: Array<{ value: SessionStatus | "all"; label: string }> = [
  { value: "all", label: "Tous" },
  { value: "draft", label: "Brouillons" },
  { value: "matched", label: "Rapprochés" },
  { value: "imported", label: "Importés" },
  { value: "adjusted", label: "Ajustés" },
];

const SOURCE_ICON = { pdf: FileText, image: FileImage, excel: FileSpreadsheet };

export default function FnbDashboardPage() {
  const router = useRouter();
  const [rows, setRows] = useState<SessionRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<SessionStatus | "all">("all");

  useEffect(() => {
    api<SessionRow[]>("/api/fnb/sessions").then(setRows).catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  const visible = rows?.filter((r) => filter === "all" || r.status === filter) ?? [];

  return (
    <div className="space-y-5">
      <h2 className="text-2xl font-extrabold text-pine">Bons de livraison</h2>

      <OdooStatus />

      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Button key={f.value} variant={filter === f.value ? "default" : "outline"} size="sm" onClick={() => setFilter(f.value)}>
            {f.label}
            {rows && <span className="opacity-70">({f.value === "all" ? rows.length : rows.filter((r) => r.status === f.value).length})</span>}
          </Button>
        ))}
      </div>

      {error && <p className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
      {!rows && !error && <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />}

      {rows && (
        <div className="rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Reçu le</TableHead>
                <TableHead>Fournisseur</TableHead>
                <TableHead>N° BL</TableHead>
                <TableHead>Livraison</TableHead>
                <TableHead className="text-right">Lignes</TableHead>
                <TableHead>Statut</TableHead>
                <TableHead>Odoo</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((r) => {
                const Icon = SOURCE_ICON[r.sourceType];
                return (
                  <TableRow key={r.id} className="cursor-pointer" onClick={() => router.push(`/stocks-fnb/${r.id}`)}>
                    <TableCell className="whitespace-nowrap text-sm">{formatDate(r.createdAt)}</TableCell>
                    <TableCell>
                      <Link href={`/stocks-fnb/${r.id}`} className="flex items-center gap-2 font-medium" onClick={(e) => e.stopPropagation()}>
                        <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                        {r.supplierName ?? <span className="text-muted-foreground">Inconnu</span>}
                      </Link>
                      <div className="max-w-64 truncate text-xs text-muted-foreground">{r.originalFileName}</div>
                    </TableCell>
                    <TableCell className="text-sm">{r.deliveryNoteNumber ?? "—"}</TableCell>
                    <TableCell className="text-sm">{formatDate(r.deliveryDate)}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {r.lineCount}
                      {r.unmatchedCount > 0 && <div className={cn("text-xs text-destructive")}>{r.unmatchedCount} sans produit</div>}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-1">
                        <SessionStatusBadge status={r.status} />
                        {r.markedModified && (
                          <Badge variant="warning">
                            <AlertTriangle className="h-3 w-3" /> Modifié
                          </Badge>
                        )}
                        {r.versionCount > 1 && <Badge variant="outline">v{r.versionCount}</Badge>}
                      </div>
                    </TableCell>
                    <TableCell className="text-sm">{r.odooPickingName ?? "—"}</TableCell>
                  </TableRow>
                );
              })}
              {!visible.length && (
                <TableRow>
                  <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                    Aucun bon pour ce filtre.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
