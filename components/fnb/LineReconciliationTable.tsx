"use client";

import { useState } from "react";
import { AlertTriangle, Link2, PackagePlus, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/fnb/ui/badge";
import { Button } from "@/components/fnb/ui/button";
import { Input } from "@/components/fnb/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/fnb/ui/table";
import type { Line, MatchMethod, NewProductSpec, ProductCandidate } from "@/lib/fnb/types";
import { uomWarning } from "@/lib/fnb/uom";
import { hasProduct } from "@/lib/fnb/lines";
import { cn } from "@/lib/fnb/utils";
import { ProductSelector } from "./ProductSelector";
import { ConfidenceIndicator, confidenceLevel } from "./StatusBadges";

const METHOD_LABEL: Record<MatchMethod, string> = {
  barcode: "Code-barres",
  sku: "Référence",
  memory: "Mémorisé",
  fuzzy: "IA",
  catalog: "IA catalogue",
  manual: "Manuel",
  created: "À créer",
};

/**
 * Table de réconciliation : une ligne du bon ↔ un produit Odoo.
 * Toutes les modifications remontent via onChange ; l'enregistrement (nouvelle version)
 * est déclenché par la page parente.
 */
export function LineReconciliationTable({
  lines,
  onChange,
  readOnly = false,
  supplier,
}: {
  lines: Line[];
  onChange: (lines: Line[]) => void;
  readOnly?: boolean;
  supplier?: { name?: string; found: boolean };
}) {
  const [selecting, setSelecting] = useState<Line | null>(null);
  const [selectTab, setSelectTab] = useState<"search" | "create" | undefined>();
  const openSelector = (line: Line, tab?: "search" | "create") => {
    setSelectTab(tab);
    setSelecting(line);
  };

  const update = (id: string, patch: Partial<Line>) => onChange(lines.map((l) => (l.id === id ? { ...l, ...patch } : l)));

  const selectProduct = (line: Line, p: ProductCandidate) => {
    // Un choix humain vaut confiance 1 : la ligne passe au vert et ne sera plus re-rapprochée.
    update(line.id, {
      matchedProductId: p.id,
      matchedProductName: p.name,
      matchedUomId: p.uomId,
      matchedUomName: p.uomName,
      matchedStandardPrice: p.standardPrice,
      newProduct: undefined,
      matchMethod: "manual",
      matchReason: undefined,
      confidence: 1,
      status: "manual",
    });
    setSelecting(null);
  };

  /** Produit à créer : seulement préparé ; créé dans Odoo au moment de l'import du bon. */
  const prepareNewProduct = (line: Line, spec: NewProductSpec) => {
    update(line.id, {
      newProduct: spec,
      matchedProductId: undefined,
      matchedProductName: spec.name,
      matchedUomId: spec.uomId,
      matchedUomName: spec.uomName,
      matchedStandardPrice: spec.standardPrice,
      matchMethod: "created",
      matchReason: "Nouveau produit : créé dans Odoo à l'import",
      confidence: 1,
      status: "manual",
    });
    setSelecting(null);
  };

  const addLine = () =>
    onChange([
      ...lines,
      { id: crypto.randomUUID(), rawDescription: "Nouvelle ligne", qty: 1, confidence: 1, status: "pending" },
    ]);

  const counts = {
    high: lines.filter((l) => confidenceLevel(l) === "high").length,
    medium: lines.filter((l) => confidenceLevel(l) === "medium").length,
    low: lines.filter((l) => confidenceLevel(l) === "low").length,
  };

  const uomMismatches = lines.filter((l) => hasProduct(l) && uomWarning(l.uom, l.matchedUomName)).length;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge variant="success">{counts.high} confirmée(s)</Badge>
        <Badge variant="warning">{counts.medium} à vérifier</Badge>
        <Badge variant="destructive">{counts.low} sans produit</Badge>
        {uomMismatches > 0 && (
          <Badge variant="warning">
            <AlertTriangle className="h-3 w-3" /> {uomMismatches} unité(s) différente(s) du bon : vérifier les quantités
          </Badge>
        )}
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-20">Confiance</TableHead>
            <TableHead className="min-w-56">Désignation (bon)</TableHead>
            <TableHead className="w-28 text-right">Quantité</TableHead>
            <TableHead className="w-28">Unité</TableHead>
            <TableHead className="min-w-64">Produit Odoo</TableHead>
            {!readOnly && <TableHead className="w-12" />}
          </TableRow>
        </TableHeader>
        <TableBody>
          {lines.map((line) => {
            const level = confidenceLevel(line);
            return (
              <TableRow
                key={line.id}
                className={cn(level === "low" && "bg-destructive/5", level === "medium" && "bg-warning/10")}
              >
                <TableCell>
                  <ConfidenceIndicator line={line} />
                </TableCell>
                <TableCell>
                  {readOnly ? (
                    <span className="font-medium">{line.rawDescription}</span>
                  ) : (
                    <Input value={line.rawDescription} onChange={(e) => update(line.id, { rawDescription: e.target.value, descriptionFr: undefined })} />
                  )}
                  <div className="mt-1 flex flex-wrap gap-2 text-xs text-muted-foreground">
                    {line.descriptionFr && <span title="Traduction française (bon dans une autre langue)">FR : {line.descriptionFr}</span>}
                    {line.sku && <span>Réf. {line.sku}</span>}
                    {line.barcode && <span>EAN {line.barcode}</span>}
                    {line.unitPrice !== undefined ? (
                      <span>PU {line.unitPrice.toFixed(2)} (bon)</span>
                    ) : line.newProduct?.standardPrice !== undefined ? (
                      <span>PU {line.newProduct.standardPrice.toFixed(2)} (nouveau produit)</span>
                    ) : line.matchedStandardPrice !== undefined ? (
                      <span title="Pas de prix sur le bon : Odoo garde le prix d'achat de la fiche produit">
                        PU {line.matchedStandardPrice.toFixed(2)} (fiche Odoo)
                      </span>
                    ) : null}
                  </div>
                </TableCell>
                <TableCell className="text-right">
                  {readOnly ? (
                    <span className="tabular-nums">{line.qty}</span>
                  ) : (
                    <Input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="any"
                      className={cn("text-right tabular-nums", line.qty < 0 && "border-destructive")}
                      value={Number.isFinite(line.qty) ? line.qty : ""}
                      onChange={(e) => {
                        const v = e.target.value === "" ? NaN : Number(e.target.value);
                        update(line.id, { qty: v });
                      }}
                    />
                  )}
                </TableCell>
                <TableCell className="text-sm">
                  <UomCell line={line} />
                </TableCell>
                <TableCell>
                  <button
                    type="button"
                    disabled={readOnly}
                    onClick={() => openSelector(line)}
                    className={cn(
                      "flex w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-sm",
                      !readOnly && "hover:bg-accent",
                      !hasProduct(line) && "border-dashed border-destructive/50 text-destructive",
                    )}
                  >
                    <span className="min-w-0">
                      {hasProduct(line) ? (
                        <>
                          <span className="block truncate font-medium" title="Nom officiel Odoo importé">
                            {line.matchedProductName}
                          </span>
                          {line.matchReason && (
                            <span className="block truncate text-xs text-muted-foreground" title={line.matchReason}>
                              {line.matchReason}
                            </span>
                          )}
                        </>
                      ) : line.status === "new_product" ? (
                        "Aucun produit trouvé — créer ?"
                      ) : (
                        "Choisir un produit…"
                      )}
                    </span>
                    {line.matchMethod ? (
                      <Badge variant="outline">{METHOD_LABEL[line.matchMethod]}</Badge>
                    ) : (
                      !readOnly && <Link2 className="h-4 w-4 shrink-0" />
                    )}
                  </button>
                  {!readOnly && !hasProduct(line) && (
                    <Button variant="outline" size="sm" className="mt-1.5 w-full" onClick={() => openSelector(line, "create")}>
                      <PackagePlus /> Créer le produit
                    </Button>
                  )}
                </TableCell>
                {!readOnly && (
                  <TableCell>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Supprimer la ligne"
                      onClick={() => onChange(lines.filter((l) => l.id !== line.id))}
                    >
                      <Trash2 className="text-destructive" />
                    </Button>
                  </TableCell>
                )}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      {!readOnly && (
        <Button variant="outline" onClick={addLine}>
          <Plus /> Ajouter une ligne
        </Button>
      )}

      {selecting && (
        <ProductSelector
          line={selecting}
          initialTab={selectTab}
          open={!!selecting}
          onOpenChange={(o) => !o && setSelecting(null)}
          onSelect={(p) => selectProduct(selecting, p)}
          onCreate={(spec) => prepareNewProduct(selecting, spec)}
          supplier={supplier}
        />
      )}
    </div>
  );
}

/** Unité du bon vs unité Odoo : la quantité doit être saisie dans l'unité Odoo (pas de conversion en MVP). */
function UomCell({ line }: { line: Line }) {
  const warning = hasProduct(line) ? uomWarning(line.uom, line.matchedUomName) : null;
  return (
    <div className="space-y-0.5">
      <div className="text-muted-foreground">{line.uom ?? "—"}</div>
      {line.matchedUomName && (
        <div className={cn("flex items-center gap-1 text-xs", warning ? "font-medium text-[oklch(0.5_0.13_60)]" : "text-muted-foreground")} title={warning ?? undefined}>
          {warning && <AlertTriangle className="h-3.5 w-3.5 shrink-0" />}
          Odoo : {line.matchedUomName}
        </div>
      )}
    </div>
  );
}
