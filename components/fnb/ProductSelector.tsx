"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, PackagePlus, Search, XCircle } from "lucide-react";
import { Badge } from "@/components/fnb/ui/badge";
import { Button } from "@/components/fnb/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/fnb/ui/dialog";
import { Input } from "@/components/fnb/ui/input";
import { Label } from "@/components/fnb/ui/label";
import { api } from "@/lib/fnb/client-api";
import { cleanProductName } from "@/lib/fnb/product-name";
import type { Line, NewProductSpec, ProductCandidate } from "@/lib/fnb/types";
import { cn } from "@/lib/fnb/utils";

/**
 * Sélection manuelle du produit Odoo pour une ligne :
 *  - candidats proposés par le matching (avec score),
 *  - recherche libre (nom, référence interne, code-barres),
 *  - produit à créer (nom nettoyé, prix d'achat du bon, suivi de l'inventaire, hors commande
 *    autonome) : préparé ici, créé dans Odoo SEULEMENT à l'import du bon.
 */
export function ProductSelector({
  line,
  open,
  onOpenChange,
  onSelect,
  onCreate,
  initialTab,
  supplier,
}: {
  line: Line;
  /** Fournisseur du bon : ajouté dans l'onglet Achat de la fiche à l'import. */
  supplier?: { name?: string; found: boolean };
  initialTab?: "search" | "create";
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (product: ProductCandidate) => void;
  onCreate: (spec: NewProductSpec) => void;
}) {
  const [tab, setTab] = useState<"search" | "create">("search");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ProductCandidate[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab ?? (line.status === "new_product" ? "create" : "search"));
      setQuery("");
      setResults(null);
      setError(null);
    }
  }, [open, line.status, initialTab]);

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
            {line.descriptionFr && <> (FR : {line.descriptionFr})</>}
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
                    onClick={() => onSelect(c)}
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
          <CreateProductForm line={line} onCreate={onCreate} supplier={supplier} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function CreateProductForm({
  line,
  onCreate,
  supplier,
}: {
  line: Line;
  onCreate: (spec: NewProductSpec) => void;
  supplier?: { name?: string; found: boolean };
}) {
  const spec = line.newProduct;
  const [name, setName] = useState(spec?.name ?? cleanProductName(line.descriptionFr ?? line.rawDescription));
  const [barcode, setBarcode] = useState(spec?.barcode ?? line.barcode ?? "");
  const [defaultCode, setDefaultCode] = useState(spec?.defaultCode ?? line.sku ?? "");
  const [price, setPrice] = useState(spec?.standardPrice?.toString() ?? line.unitPrice?.toString() ?? "");
  const [uomId, setUomId] = useState<number | undefined>();
  const [uoms, setUoms] = useState<Array<{ id: number; name: string }>>([]);
  const [error, setError] = useState<string | null>(null);
  const [defaults, setDefaults] = useState<{ availableInPos: false | null; selfOrder: false | null } | null>(null);

  useEffect(() => {
    api<{ availableInPos: false | null; selfOrder: false | null }>("/api/fnb/odoo/products?defaults=1").then(setDefaults).catch(() => {});
    api<Array<{ id: number; name: string }>>("/api/fnb/odoo/uoms")
      .then((u) => {
        setUoms(u);
        setUomId(spec?.uomId ?? u.find((x) => /^(units?|unités?|pce|pièces?)$/i.test(x.name))?.id ?? u[0]?.id);
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  function submit() {
    const p = price.trim() ? Number(price.replace(",", ".")) : undefined;
    if (p !== undefined && (!Number.isFinite(p) || p < 0)) {
      setError("Prix d'achat invalide.");
      return;
    }
    // Rien n'est écrit dans Odoo ici : le produit sera créé au moment de l'import du bon.
    onCreate({
      name: name.trim(),
      standardPrice: p,
      uomId,
      uomName: uoms.find((u) => u.id === uomId)?.name,
      barcode: barcode.trim() || undefined,
      defaultCode: defaultCode.trim() || undefined,
    });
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
          <Label htmlFor="np-price">Prix d&apos;achat (CHF)</Label>
          <Input id="np-price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
          <p className="text-xs text-muted-foreground">
            {line.unitPrice !== undefined ? "Prix unitaire lu sur le bon" : "Aucun prix sur le bon"}
            {line.uom ? ` · par ${line.uom}` : ""}
          </p>
        </div>
      </div>

      <div className="rounded-lg border bg-muted/40 p-3 text-sm" aria-label="Valeurs appliquées dans Odoo">
        <p className="mb-2 font-semibold">Sera créé dans Odoo au moment de l&apos;import du bon, avec :</p>
        <ul className="grid gap-1.5 sm:grid-cols-2">
          <Summary ok label="Nom" value={name.trim() || "—"} />
          <Summary ok label="Prix d'achat" value={price ? `${price} CHF` : "0 CHF (à compléter)"} />
          <Summary ok label="Achat" value="oui (case Achat cochée)" />
          <Summary ok={false} label="Vente" value="non (case Vente décochée)" />
          <Summary
            ok={!!supplier?.found}
            label="Fournisseur (onglet Achat)"
            value={supplier?.found ? supplier.name ?? "fournisseur du bon" : `${supplier?.name ?? "fournisseur"} : introuvable dans Odoo`}
          />
          <Summary ok={false} label="Prix de vente" value="non renseigné (0)" />
          <Summary ok label="Suivi de l'inventaire" value="oui" />
          <Summary ok={false} label="Point de vente" value={defaults?.availableInPos === null ? "module absent" : "non"} />
          <Summary ok={false} label="Commande autonome" value={defaults?.selfOrder === null ? "module absent" : "non"} />
        </ul>
        <p className="mt-2 text-xs text-muted-foreground">Produit d&apos;achat (consommation interne) : il n&apos;est jamais rendu vendable par l&apos;app. Catégorie et taxes se complètent ensuite dans Odoo si besoin.</p>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <DialogFooter>
        <Button onClick={submit} disabled={name.trim().length < 2}>
          <PackagePlus /> Associer (créé à l&apos;import)
        </Button>
      </DialogFooter>
    </div>
  );
}

function Summary({ ok, label, value }: { ok: boolean; label: string; value: string }) {
  const Icon = ok ? CheckCircle2 : XCircle;
  return (
    <li className="flex min-w-0 items-start gap-2">
      <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", ok ? "text-[oklch(0.5_0.13_150)]" : "text-muted-foreground")} />
      <span className="min-w-0">
        <span className="text-muted-foreground">{label} : </span>
        <span className="break-words font-medium">{value}</span>
      </span>
    </li>
  );
}
