"use client";

import { useEffect, useState } from "react";
import { Loader2, PackagePlus, Search } from "lucide-react";
import { Badge } from "@/components/fnb/ui/badge";
import { Button } from "@/components/fnb/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/fnb/ui/dialog";
import { Input } from "@/components/fnb/ui/input";
import { Label } from "@/components/fnb/ui/label";
import { api } from "@/lib/fnb/client-api";
import type { Line, ProductCandidate } from "@/lib/fnb/types";
import { cn } from "@/lib/fnb/utils";

/**
 * Sélection manuelle du produit Odoo pour une ligne :
 *  - candidats proposés par le matching (avec score),
 *  - recherche libre (nom, référence interne, code-barres),
 *  - création d'un produit à la volée (formulaire minimal).
 */
export function ProductSelector({
  line,
  open,
  onOpenChange,
  onSelect,
}: {
  line: Line;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (product: ProductCandidate, created: boolean) => void;
}) {
  const [tab, setTab] = useState<"search" | "create">("search");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ProductCandidate[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTab(line.status === "new_product" ? "create" : "search");
      setQuery("");
      setResults(null);
      setError(null);
    }
  }, [open, line.status]);

  // Recherche avec anti-rebond (300 ms).
  useEffect(() => {
    if (query.trim().length < 2) {
      setResults(null);
      return;
    }
    const t = setTimeout(async () => {
      setSearching(true);
      setError(null);
      try {
        setResults(await api<ProductCandidate[]>(`/api/fnb/odoo/products?q=${encodeURIComponent(query)}`));
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setSearching(false);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [query]);

  const list = results ?? line.candidates ?? [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Produit Odoo</DialogTitle>
          <DialogDescription>
            Ligne du bon : <strong>{line.rawDescription}</strong>
            {line.sku && <> · réf. {line.sku}</>}
            {line.barcode && <> · EAN {line.barcode}</>}
          </DialogDescription>
        </DialogHeader>

        <div className="flex gap-2">
          <Button variant={tab === "search" ? "default" : "outline"} size="sm" onClick={() => setTab("search")}>
            <Search /> Rechercher
          </Button>
          <Button variant={tab === "create" ? "default" : "outline"} size="sm" onClick={() => setTab("create")}>
            <PackagePlus /> Créer un produit
          </Button>
        </div>

        {tab === "search" ? (
          <div className="space-y-3">
            <Input autoFocus placeholder="Nom, référence interne ou code-barres…" value={query} onChange={(e) => setQuery(e.target.value)} />
            {error && <p className="text-sm text-destructive">{error}</p>}
            <p className="text-xs text-muted-foreground">
              {searching ? "Recherche…" : results ? `${results.length} résultat(s)` : "Suggestions du rapprochement automatique"}
            </p>
            <ul className="max-h-80 space-y-2 overflow-y-auto">
              {list.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(c, false)}
                    className={cn(
                      "flex w-full items-center justify-between gap-3 rounded-lg border p-3 text-left hover:bg-accent",
                      c.id === line.matchedProductId && "border-primary bg-accent",
                    )}
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium">{c.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {[c.defaultCode && `Réf. ${c.defaultCode}`, c.barcode && `EAN ${c.barcode}`, c.uomName && `Unité : ${c.uomName}`]
                          .filter(Boolean)
                          .join(" · ") || `ID ${c.id}`}
                      </div>
                    </div>
                    {!results && <Badge variant={c.score >= 0.85 ? "success" : c.score >= 0.6 ? "warning" : "destructive"}>{Math.round(c.score * 100)}%</Badge>}
                  </button>
                </li>
              ))}
              {!list.length && !searching && <li className="text-sm text-muted-foreground">Aucun produit. Essayer une autre recherche ou créer le produit.</li>}
            </ul>
          </div>
        ) : (
          <CreateProductForm line={line} onCreated={(p) => onSelect(p, true)} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function CreateProductForm({ line, onCreated }: { line: Line; onCreated: (p: ProductCandidate) => void }) {
  const [name, setName] = useState(line.rawDescription);
  const [barcode, setBarcode] = useState(line.barcode ?? "");
  const [defaultCode, setDefaultCode] = useState(line.sku ?? "");
  const [price, setPrice] = useState(line.unitPrice?.toString() ?? "");
  const [uomId, setUomId] = useState<number | undefined>();
  const [uoms, setUoms] = useState<Array<{ id: number; name: string }>>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Array<{ id: number; name: string }>>("/api/fnb/odoo/uoms")
      .then((u) => {
        setUoms(u);
        setUomId(u.find((x) => /^(units?|unités?|pce|pièces?)$/i.test(x.name))?.id ?? u[0]?.id);
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const p = await api<ProductCandidate>("/api/fnb/odoo/products", {
        method: "POST",
        json: {
          name,
          barcode: barcode || undefined,
          defaultCode: defaultCode || undefined,
          uomId,
          standardPrice: price ? Number(price.replace(",", ".")) : undefined,
        },
      });
      onCreated(p);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="np-name">Nom du produit *</Label>
        <Input id="np-name" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="np-code">Référence interne</Label>
          <Input id="np-code" value={defaultCode} onChange={(e) => setDefaultCode(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="np-barcode">Code-barres (EAN)</Label>
          <Input id="np-barcode" inputMode="numeric" value={barcode} onChange={(e) => setBarcode(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="np-uom">Unité de mesure</Label>
          <select
            id="np-uom"
            className="flex h-10 w-full rounded-md border border-input bg-card px-3 text-sm"
            value={uomId ?? ""}
            onChange={(e) => setUomId(Number(e.target.value))}
          >
            {uoms.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="np-price">Coût (CHF)</Label>
          <Input id="np-price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">Le produit est créé comme article stockable. Catégorie, taxes et fournisseurs se complètent ensuite dans Odoo.</p>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <DialogFooter>
        <Button onClick={submit} disabled={busy || name.trim().length < 2}>
          {busy && <Loader2 className="animate-spin" />} Créer dans Odoo et associer
        </Button>
      </DialogFooter>
    </div>
  );
}
