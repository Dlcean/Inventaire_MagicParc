"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Bell, BellOff, Loader2, PackageX, RefreshCw, Search } from "lucide-react";
import { Badge } from "@/components/fnb/ui/badge";
import { Button } from "@/components/fnb/ui/button";
import { Input } from "@/components/fnb/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/fnb/ui/table";
import { api } from "@/lib/fnb/client-api";
import { STOCK_REFRESH_MS, THRESHOLD_KEY, stockUrl, storedThreshold } from "@/lib/fnb/stock-client";
import type { StockOverview, StockRow, StockStatus } from "@/lib/fnb/types";
import { cn, formatDate, formatQty } from "@/lib/fnb/utils";

type Filter = "all" | "alert" | "untracked";
type Sort = "status" | "pos" | "categ" | "name";

/** Valeur de filtre « sans catégorie ». */
const NONE = "__none__";
const ALL = "";

const SELECT_CLASS = "h-9 rounded-md border border-input bg-background px-2 text-sm";

function categoryOptions(values: string[]): string[] {
  return [...new Set(values)].sort((a, b) => a.localeCompare(b, "fr"));
}

const STATUS: Record<StockStatus, { label: string; variant: "destructive" | "warning" | "success" | "outline" }> = {
  low: { label: "Stock bas", variant: "warning" },
  ok: { label: "OK", variant: "success" },
  zero: { label: "À 0 · sans alerte", variant: "outline" },
  untracked: { label: "Suivi non activé", variant: "outline" },
};

export default function StockDashboardPage() {
  const [data, setData] = useState<StockOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [threshold, setThreshold] = useState<number | undefined>(undefined);
  const [thresholdInput, setThresholdInput] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [posFilter, setPosFilter] = useState<string>(ALL);
  const [categFilter, setCategFilter] = useState<string>(ALL);
  const [sort, setSort] = useState<Sort>("status");
  const [notify, setNotify] = useState(false);
  const alerted = useRef<Set<number> | null>(null);

  const load = useCallback(
    async (t: number | undefined) => {
      setLoading(true);
      try {
        const d = await api<StockOverview>(stockUrl(t));
        setData(d);
        setError(null);
        setThresholdInput((v) => v || String(d.threshold));
        // Notification navigateur pour les produits qui viennent de passer sous le seuil.
        const now = new Set(d.rows.filter((r) => r.status === "low").map((r) => r.productId));
        if (alerted.current && notify && typeof Notification !== "undefined" && Notification.permission === "granted") {
          const fresh = d.rows.filter((r) => now.has(r.productId) && !alerted.current!.has(r.productId));
          for (const r of fresh.slice(0, 5)) {
            new Notification(`Stock bas : ${r.name}`, { body: `Il reste ${formatQty(r.qtyAvailable ?? 0)} ${r.uomName ?? ""} (seuil ${d.threshold}).`, tag: `fnb-${r.productId}` });
          }
        }
        alerted.current = now;
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setLoading(false);
      }
    },
    [notify],
  );

  // Seuil mémorisé sur l'appareil, puis chargement + actualisation automatique (en pause si l'onglet est caché).
  useEffect(() => {
    const t = storedThreshold();
    setThreshold(t);
    if (t !== undefined) setThresholdInput(String(t));
    setNotify(typeof Notification !== "undefined" && Notification.permission === "granted" && localStorage.getItem("fnb-stock-notify") === "1");
  }, []);

  useEffect(() => {
    void load(threshold);
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") void load(threshold);
    }, STOCK_REFRESH_MS);
    const onVisible = () => document.visibilityState === "visible" && void load(threshold);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load, threshold]);

  const applyThreshold = () => {
    const n = Number(thresholdInput.replace(",", "."));
    if (!Number.isFinite(n) || n < 0) return;
    localStorage.setItem(THRESHOLD_KEY, String(n));
    setThreshold(n);
  };

  const toggleNotify = async () => {
    if (notify) {
      setNotify(false);
      localStorage.removeItem("fnb-stock-notify");
      return;
    }
    if (typeof Notification === "undefined") {
      setError("Ce navigateur ne gère pas les notifications.");
      return;
    }
    const perm = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
    if (perm === "granted") {
      setNotify(true);
      localStorage.setItem("fnb-stock-notify", "1");
    }
  };

  const posOptions = useMemo(() => categoryOptions((data?.rows ?? []).flatMap((r) => r.posCategories)), [data]);
  const categOptions = useMemo(() => categoryOptions((data?.rows ?? []).map((r) => r.category).filter((c): c is string => !!c)), [data]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = (data?.rows ?? []).filter(
      (r) =>
        (filter === "all" || (filter === "alert" ? r.status === "low" : r.status === "zero" || r.status === "untracked")) &&
        (posFilter === ALL || (posFilter === NONE ? !r.posCategories.length : r.posCategories.includes(posFilter))) &&
        (categFilter === ALL || (categFilter === NONE ? !r.category : r.category === categFilter)) &&
        (!q || r.name.toLowerCase().includes(q) || r.defaultCode?.toLowerCase().includes(q)),
    );
    if (sort === "status") return rows; // ordre du serveur : alertes d'abord
    const key = (r: StockRow) => (sort === "pos" ? r.posCategories[0] ?? "\uffff" : sort === "categ" ? r.category ?? "\uffff" : "");
    return [...rows].sort((a, b) => key(a).localeCompare(key(b), "fr") || a.name.localeCompare(b.name, "fr"));
  }, [data, filter, query, posFilter, categFilter, sort]);

  const alerts = data?.rows.filter((r) => r.status === "low") ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-extrabold text-pine">Stock en direct</h2>
          <p className="text-sm text-muted-foreground">
            Quantités lues dans Odoo · actualisation automatique toutes les {STOCK_REFRESH_MS / 1000} s
            {data && <> · mis à jour à {new Date(data.generatedAt).toLocaleTimeString("fr-CH")}</>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-sm font-medium">
            Alerte sous
            <Input
              className="h-9 w-20"
              inputMode="decimal"
              aria-label="Seuil d'alerte"
              value={thresholdInput}
              onChange={(e) => setThresholdInput(e.target.value)}
              onBlur={applyThreshold}
              onKeyDown={(e) => e.key === "Enter" && applyThreshold()}
            />
            unités
          </label>
          <Button variant="outline" size="sm" onClick={() => void toggleNotify()} title="Notification sur cet appareil quand un produit passe sous le seuil (page ouverte)">
            {notify ? <Bell /> : <BellOff />} {notify ? "Notifications activées" : "Activer les notifications"}
          </Button>
          <Button variant="outline" size="sm" onClick={() => void load(threshold)} disabled={loading}>
            <RefreshCw className={cn(loading && "animate-spin")} /> Actualiser
          </Button>
        </div>
      </div>

      {error && <p className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
      {!data && !error && <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />}

      {data && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Kpi label="Produits suivis" value={data.counts.tracked} />
            <Kpi label={`Sous ${formatQty(data.threshold)} unités`} value={data.counts.low} tone={data.counts.low ? "warning" : undefined} />
            <Kpi label="À 0 (pas d'alerte)" value={data.counts.zero} />
            <Kpi label="Reçus sans suivi d'inventaire" value={data.counts.untracked} />
          </div>

          {alerts.length > 0 && (
            <div role="alert" className="rounded-xl border-2 border-destructive/40 bg-destructive/10 p-4">
              <p className="flex items-center gap-2 font-bold text-destructive">
                <AlertTriangle className="h-5 w-5" /> {alerts.length} produit{alerts.length > 1 ? "s" : ""} sous le seuil de {formatQty(data.threshold)} unités
              </p>
              <ul className="mt-2 flex flex-wrap gap-2 text-sm">
                {alerts.slice(0, 12).map((r) => (
                  <li key={r.productId} className="rounded-md bg-card px-2 py-1">
                    {r.name} : <b className="tabular-nums">{formatQty(r.qtyAvailable ?? 0)}</b> {r.uomName}
                  </li>
                ))}
                {alerts.length > 12 && <li className="px-2 py-1 text-muted-foreground">+ {alerts.length - 12} autres</li>}
              </ul>
            </div>
          )}

          {data.counts.tracked === 0 && (
            <div className="rounded-xl border border-warning/50 bg-warning/10 p-4 text-sm">
              <p className="font-bold">Aucun produit n&apos;a encore le suivi de l&apos;inventaire dans Odoo.</p>
              <p className="mt-1">
                Pour voir les quantités et recevoir les alertes, cocher <b>« Suivre l&apos;inventaire »</b> sur la fiche produit dans Odoo (Inventaire → Produits),
                <b> avant</b> d&apos;importer les prochains bons : les réceptions passées sans suivi ne sont pas comptées dans le stock. Saisir ensuite le stock de départ
                (inventaire physique) dans Odoo.
              </p>
            </div>
          )}
          {data.truncated && <p className="text-sm text-muted-foreground">Affichage limité aux 3000 premiers produits suivis.</p>}

          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ["all", "Tous", data.rows.length],
                ["alert", "En alerte", alerts.length],
                ["untracked", "À 0 ou sans suivi", data.counts.zero + data.counts.untracked],
              ] as const
            ).map(([v, label, n]) => (
              <Button key={v} size="sm" variant={filter === v ? "default" : "outline"} onClick={() => setFilter(v)}>
                {label} <span className="opacity-70">({n})</span>
              </Button>
            ))}
            {data.hasPosCategories && (
              <select aria-label="Catégorie PdV" className={SELECT_CLASS} value={posFilter} onChange={(e) => setPosFilter(e.target.value)}>
                <option value={ALL}>Catégorie PdV : toutes</option>
                {posOptions.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
                <option value={NONE}>Sans catégorie PdV</option>
              </select>
            )}
            <select aria-label="Catégorie de produit" className={SELECT_CLASS} value={categFilter} onChange={(e) => setCategFilter(e.target.value)}>
              <option value={ALL}>Catégorie de produit : toutes</option>
              {categOptions.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
              <option value={NONE}>Sans catégorie</option>
            </select>
            <select aria-label="Trier par" className={SELECT_CLASS} value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
              <option value="status">Tri : alertes d&apos;abord</option>
              {data.hasPosCategories && <option value="pos">Tri : catégorie PdV</option>}
              <option value="categ">Tri : catégorie de produit</option>
              <option value="name">Tri : nom</option>
            </select>
            <div className="relative ml-auto w-full sm:w-64">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input className="pl-8" placeholder="Rechercher un produit" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
          </div>

          <div className="rounded-xl border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Produit Odoo</TableHead>
                  {data.hasPosCategories && <TableHead className="hidden md:table-cell">Catégorie PdV</TableHead>}
                  <TableHead className="hidden md:table-cell">Catégorie de produit</TableHead>
                  <TableHead className="text-right">En stock</TableHead>
                  <TableHead className="hidden w-40 md:table-cell">Niveau</TableHead>
                  <TableHead className="hidden text-right sm:table-cell">Attendu</TableHead>
                  <TableHead className="hidden lg:table-cell">Dernière livraison (app)</TableHead>
                  <TableHead>Statut</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.map((r) => (
                  <StockLine key={r.productId} r={r} threshold={data.threshold} showPos={data.hasPosCategories} />
                ))}
                {!visible.length && (
                  <TableRow>
                    <TableCell colSpan={data.hasPosCategories ? 8 : 7} className="py-10 text-center text-muted-foreground">
                      <PackageX className="mx-auto mb-2 h-6 w-6" />
                      Aucun produit pour ce filtre.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </div>
  );
}

function Kpi({ label, value, tone }: { label: string; value: number; tone?: "warning" | "destructive" }) {
  return (
    <div className={cn("rounded-xl border bg-card p-4", tone === "warning" && "border-warning/60 bg-warning/10", tone === "destructive" && "border-destructive/50 bg-destructive/10")}>
      <div className={cn("text-3xl font-extrabold tabular-nums", tone === "destructive" && "text-destructive")}>{value}</div>
      <div className="text-sm text-muted-foreground">{label}</div>
    </div>
  );
}

function StockLine({ r, threshold, showPos }: { r: StockRow; threshold: number; showPos: boolean }) {
  const s = STATUS[r.status];
  const pct = r.qtyAvailable === undefined ? 0 : Math.max(0, Math.min(100, (r.qtyAvailable / Math.max(threshold * 2, 1)) * 100));
  return (
    <TableRow className={cn(r.status === "low" && "bg-warning/5")}>
      <TableCell>
        <div className="font-medium">{r.name}</div>
        {r.defaultCode && <div className="text-xs text-muted-foreground">{r.defaultCode}</div>}
      </TableCell>
      {showPos && (
        <TableCell className="hidden text-sm md:table-cell">
          {r.posCategories.length ? r.posCategories.join(", ") : <span className="text-muted-foreground">—</span>}
        </TableCell>
      )}
      <TableCell className="hidden text-sm md:table-cell">{r.category ?? <span className="text-muted-foreground">—</span>}</TableCell>
      <TableCell className="text-right">
        {r.qtyAvailable === undefined ? (
          <span className="text-muted-foreground">—</span>
        ) : (
          <span className={cn("text-lg font-bold tabular-nums", r.status === "zero" && "font-normal text-muted-foreground")}>
            {formatQty(r.qtyAvailable)} <span className="text-xs font-normal text-muted-foreground">{r.uomName}</span>
          </span>
        )}
      </TableCell>
      <TableCell className="hidden md:table-cell">
        {r.qtyAvailable !== undefined && (
          <div className="relative h-2 rounded-full bg-muted" title={`Seuil : ${threshold}`}>
            <div className={cn("h-2 rounded-full", r.status === "ok" ? "bg-success" : "bg-warning")} style={{ width: `${pct}%` }} />
            <div className="absolute top-[-3px] h-3.5 w-0.5 bg-foreground/50" style={{ left: "50%" }} />
          </div>
        )}
      </TableCell>
      <TableCell className="hidden text-right tabular-nums sm:table-cell">{r.incomingQty ? `+${formatQty(r.incomingQty)}` : "—"}</TableCell>
      <TableCell className="hidden text-sm lg:table-cell">
        {r.lastReceivedAt ? (
          <>
            {formatDate(r.lastReceivedAt)} · {formatQty(r.lastReceivedQty ?? 0)}
            {r.lastSupplier && <div className="text-xs text-muted-foreground">{r.lastSupplier}</div>}
          </>
        ) : (
          "—"
        )}
      </TableCell>
      <TableCell>
        <Badge variant={s.variant}>{s.label}</Badge>
      </TableCell>
    </TableRow>
  );
}
