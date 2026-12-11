"use client";

import { hasProduct } from "@/lib/fnb/lines";
import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  FlaskConical,
  History,
  Loader2,
  RefreshCw,
  Save,
  Send,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { DeltaViewer } from "@/components/fnb/DeltaViewer";
import { LineReconciliationTable } from "@/components/fnb/LineReconciliationTable";
import { PICKING_STATES, SessionStatusBadge, Stepper } from "@/components/fnb/StatusBadges";
import { UploadZone } from "@/components/fnb/UploadZone";
import { Badge } from "@/components/fnb/ui/badge";
import { Button } from "@/components/fnb/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/fnb/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/fnb/ui/dialog";
import { Input } from "@/components/fnb/ui/input";
import { Label } from "@/components/fnb/ui/label";
import { Textarea } from "@/components/fnb/ui/textarea";
import { api } from "@/lib/fnb/client-api";
import { computeDelta, isEmptyDelta } from "@/lib/fnb/delta";
import { pickingOrigin } from "@/lib/fnb/origin";
import type { ImportReport, Line, OdooAdjustment, Session } from "@/lib/fnb/types";
import { formatDate, formatQty } from "@/lib/fnb/utils";

type AdjustmentPlan = {
  pickingState: string;
  strategy: OdooAdjustment["strategy"];
  allowedStrategies: OdooAdjustment["strategy"][];
  changes: Array<{ productId: number; description: string; diff: number }>;
  warnings: string[];
};

const STRATEGY_LABEL: Record<OdooAdjustment["strategy"], string> = {
  picking_update: "Mise à jour de la réception (non validée)",
  inventory_adjustment: "Ajustement d'inventaire du delta",
  complementary_receipt: "Réception complémentaire",
};

const ORIGIN_LABEL: Record<string, string> = {
  extraction: "Extraction IA",
  manual_edit: "Édition manuelle",
  reupload: "Nouveau document",
  matching: "Rapprochement",
  import: "Import",
  adjustment: "Ajustement",
};

export default function SessionPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = use(params);
  const router = useRouter();
  const search = useSearchParams();

  const [session, setSession] = useState<Session | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [header, setHeader] = useState({ supplierName: "", deliveryNoteNumber: "", deliveryDate: "" });
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [plan, setPlan] = useState<AdjustmentPlan | null>(null);
  const [strategy, setStrategy] = useState<OdooAdjustment["strategy"] | undefined>();
  const [validateReceipt, setValidateReceipt] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [reuploadOpen, setReuploadOpen] = useState(false);
  const [openVersion, setOpenVersion] = useState<number | null>(null);
  const autoMatched = useRef(false);

  const applySession = useCallback((s: Session) => {
    setSession(s);
    setLines(s.lines);
    setHeader({ supplierName: s.supplierName ?? "", deliveryNoteNumber: s.deliveryNoteNumber ?? "", deliveryDate: s.deliveryDate ?? "" });
  }, []);

  const run = useCallback(async <T,>(label: string, fn: () => Promise<T>): Promise<T | undefined> => {
    setBusy(label);
    setError(null);
    setInfo(null);
    try {
      return await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return undefined;
    } finally {
      setBusy(null);
    }
  }, []);

  const load = useCallback(
    () => run("Chargement…", async () => applySession(await api<Session>(`/api/fnb/sessions/${sessionId}?refresh=1`))),
    [run, applySession, sessionId],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const dirty = useMemo(() => {
    if (!session) return false;
    const strip = (ls: Line[]) => JSON.stringify(ls.map(({ candidates: _c, ...r }) => r));
    return (
      strip(lines) !== strip(session.lines) ||
      header.supplierName !== (session.supplierName ?? "") ||
      header.deliveryNoteNumber !== (session.deliveryNoteNumber ?? "") ||
      header.deliveryDate !== (session.deliveryDate ?? "")
    );
  }, [session, lines, header]);

  const invalidQty = lines.some((l) => !Number.isFinite(l.qty) || l.qty < 0);
  const allMatched = lines.length > 0 && lines.every(hasProduct);
  const isImported = !!session?.odooPickingId;

  /** Delta entre la version importée dans Odoo et l'état courant (éventuellement non enregistré). */
  const pendingDelta = useMemo(() => {
    if (!session?.importedVersion) return null;
    const base = session.versions.find((v) => v.version === session.importedVersion)?.lines;
    if (!base) return null;
    const d = computeDelta(base, lines);
    return isEmptyDelta(d) ? null : d;
  }, [session, lines]);

  async function save(extra: { note?: string; markModified?: boolean } = {}) {
    const s = await api<Session>(`/api/fnb/sessions/${sessionId}`, {
      method: "PATCH",
      json: { lines, ...header, note: extra.note ?? (note || undefined), markModified: extra.markModified },
    });
    applySession(s);
    setNote("");
    return s;
  }

  const onSave = () => run("Enregistrement…", async () => {
    await save();
    setInfo("Nouvelle version enregistrée.");
  });

  const onMatch = () =>
    run("Rapprochement avec les produits Odoo…", async () => {
      if (dirty) await save();
      const { session: s, stats } = await api<{ session: Session; stats: { matched: number; total: number; toReview: number; unmatched: number } }>(
        "/api/fnb/match",
        { method: "POST", json: { sessionId } },
      );
      applySession(s);
      setInfo(`${stats.matched}/${stats.total} ligne(s) rapprochée(s) · ${stats.toReview} à vérifier · ${stats.unmatched} sans produit.`);
    });

  // Enchaînement automatique après upload : le matching démarre seul.
  useEffect(() => {
    if (search.get("autoMatch") === "1" && session && !autoMatched.current && session.status === "draft" && !session.lines.some((l) => l.matchedProductId)) {
      autoMatched.current = true;
      router.replace(`/stocks-fnb/${sessionId}`);
      void onMatch();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  const onMarkModified = () =>
    run("Enregistrement…", async () => {
      await save({ markModified: true, note: note || "Bon marqué comme modifié" });
      setInfo("Bon marqué comme modifié : corriger les lignes ou ré-uploader le nouveau document.");
    });

  const onDryRun = () =>
    run("Simulation de l'import…", async () => {
      if (dirty) await save();
      const { report: r } = await api<{ report: ImportReport }>("/api/fnb/import", {
        method: "POST",
        json: { mode: "create", sessionId, dryRun: true, validate: false },
      });
      setReport(r);
    });

  const onImport = () =>
    run("Création de la réception dans Odoo…", async () => {
      setConfirmOpen(false);
      if (dirty) await save();
      const { report: r, session: s } = await api<{ report: ImportReport; session: Session }>("/api/fnb/import", {
        method: "POST",
        json: { mode: "create", sessionId, dryRun: false, validate: validateReceipt, confirmValidate: validateReceipt },
      });
      setReport(r);
      applySession(s);
      const tracking = r.warnings.filter((w) => w.startsWith("Suivi de l'inventaire"));
      setInfo([`Réception ${r.pickingName} créée dans Odoo${r.validated ? " et validée" : ""}.`, ...tracking].join(" "));
    });

  const onPlanAdjust = () =>
    run("Analyse de l'impact dans Odoo…", async () => {
      if (dirty) await save({ note: note || "Modification après import" });
      const { plan: p } = await api<{ plan: AdjustmentPlan }>("/api/fnb/import", {
        method: "POST",
        json: { mode: "adjust", sessionId, dryRun: true, strategy },
      });
      setPlan(p);
      setStrategy(p.strategy);
    });

  const onApplyAdjust = () =>
    run("Application des modifications dans Odoo…", async () => {
      const { adjustment, session: s } = await api<{ adjustment: OdooAdjustment; session: Session }>("/api/fnb/import", {
        method: "POST",
        json: { mode: "adjust", sessionId, dryRun: false, strategy },
      });
      applySession(s);
      setPlan(null);
      setInfo(`Modifications appliquées (${STRATEGY_LABEL[adjustment.strategy]}) : ${adjustment.summary}`);
    });

  const onDelete = () =>
    run("Suppression…", async () => {
      if (!confirm("Supprimer définitivement ce bon ?")) return;
      await api(`/api/fnb/sessions/${sessionId}`, { method: "DELETE" });
      router.push("/stocks-fnb");
    });

  if (!session) {
    return error ? <p className="rounded-md bg-destructive/10 p-3 text-destructive">{error}</p> : <Loader2 className="h-6 w-6 animate-spin" />;
  }

  const step = isImported ? 5 : allMatched ? 3 : 2;

  return (
    <div className="space-y-6 pb-24">
      {/* En-tête */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-2xl font-extrabold text-pine">{session.supplierName ?? "Fournisseur inconnu"}</h2>
            <SessionStatusBadge status={session.status} />
            {session.markedModified && (
              <Badge variant="warning">
                <AlertTriangle className="h-3 w-3" /> Bon modifié
              </Badge>
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            {session.originalFileName} · reçu le {formatDate(session.createdAt)} · version {session.versions.at(-1)?.version}
          </p>
          <Stepper current={step} />
        </div>
        <div className="flex flex-wrap gap-2">
          {/* Bouton « Marquer comme modifié » : toujours visible */}
          <Button variant="outline" onClick={onMarkModified} disabled={!!busy}>
            <AlertTriangle /> Marquer comme modifié
          </Button>
          <Button variant="outline" onClick={() => setReuploadOpen(true)} disabled={!!busy}>
            <Upload /> Ré-uploader
          </Button>
          {!isImported && (
            <Button variant="ghost" onClick={onDelete} disabled={!!busy} aria-label="Supprimer">
              <Trash2 className="text-destructive" />
            </Button>
          )}
        </div>
      </div>

      {(busy || error || info) && (
        <div
          className={
            error
              ? "whitespace-pre-line rounded-md bg-destructive/10 p-3 text-sm text-destructive"
              : busy
                ? "flex items-center gap-2 rounded-md bg-accent p-3 text-sm"
                : "rounded-md bg-success/10 p-3 text-sm"
          }
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {error ?? busy ?? info}
        </div>
      )}

      {/* Informations du bon */}
      <Card>
        <CardHeader>
          <CardTitle>Informations du bon</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="supplier">Fournisseur</Label>
            <Input id="supplier" value={header.supplierName} onChange={(e) => setHeader({ ...header, supplierName: e.target.value })} />
            <p className="text-xs text-muted-foreground">{session.supplierPartnerId ? `Partenaire Odoo #${session.supplierPartnerId}` : "Non trouvé dans Odoo"}</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="bl">N° de bon de livraison</Label>
            <Input
              id="bl"
              value={header.deliveryNoteNumber}
              disabled={isImported}
              onChange={(e) => setHeader({ ...header, deliveryNoteNumber: e.target.value })}
            />
            <p className="text-xs text-muted-foreground">Origine Odoo : {pickingOrigin(header.deliveryNoteNumber, session.id)}</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="date">Date de livraison</Label>
            <Input id="date" type="date" value={header.deliveryDate} onChange={(e) => setHeader({ ...header, deliveryDate: e.target.value })} />
          </div>
        </CardContent>
      </Card>

      {/* Réconciliation */}
      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0">
          <div>
            <CardTitle>Réconciliation des lignes</CardTitle>
            <CardDescription>Vérifier chaque ligne : vert = sûr, jaune = à vérifier, rouge = produit à choisir ou créer.</CardDescription>
          </div>
          <Button variant="secondary" onClick={onMatch} disabled={!!busy}>
            <Sparkles /> {session.lines.some((l) => l.matchedProductId) ? "Relancer le rapprochement" : "Rapprocher avec Odoo"}
          </Button>
        </CardHeader>
        <CardContent>
          <LineReconciliationTable
            lines={lines}
            onChange={setLines}
            supplier={{ name: session.supplierName, found: !!session.supplierPartnerId }}
          />
        </CardContent>
      </Card>

      {/* Modifications après import */}
      {isImported && (
        <Card className={pendingDelta ? "border-warning" : undefined}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              Réception Odoo {session.odooPickingName}
              <Badge variant={session.odooPickingState === "done" ? "success" : "secondary"}>
                {PICKING_STATES[session.odooPickingState ?? ""] ?? session.odooPickingState}
              </Badge>
              <Button variant="ghost" size="icon" onClick={() => void load()} aria-label="Rafraîchir l'état">
                <RefreshCw />
              </Button>
            </CardTitle>
            <CardDescription>
              {pendingDelta
                ? "Le bon a changé depuis l'import : voici l'impact à appliquer dans Odoo."
                : "Aucune modification en attente par rapport à la version importée."}
            </CardDescription>
          </CardHeader>
          {pendingDelta && (
            <CardContent className="space-y-4">
              <DeltaViewer delta={pendingDelta} title={`Avant (v${session.importedVersion}, importée) / Après (actuel)`} />
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={onPlanAdjust} disabled={!!busy || invalidQty || !allMatched}>
                  <FlaskConical /> Simuler l&apos;application (dry-run)
                </Button>
              </div>
              {plan && (
                <div className="space-y-3 rounded-lg border p-4">
                  <p className="text-sm">
                    État du picking : <strong>{PICKING_STATES[plan.pickingState] ?? plan.pickingState}</strong>
                  </p>
                  <div className="space-y-2">
                    {plan.allowedStrategies.map((s) => (
                      <label key={s} className="flex items-center gap-2 text-sm">
                        <input type="radio" name="strategy" checked={strategy === s} onChange={() => setStrategy(s)} className="h-4 w-4" />
                        {STRATEGY_LABEL[s]}
                      </label>
                    ))}
                  </div>
                  <ul className="list-disc pl-5 text-sm">
                    {plan.changes.map((c) => (
                      <li key={c.productId}>
                        {c.description} : {c.diff > 0 ? "+" : ""}
                        {formatQty(c.diff)}
                      </li>
                    ))}
                  </ul>
                  {plan.warnings.map((w) => (
                    <p key={w} className="text-sm text-[oklch(0.5_0.12_70)]">
                      ⚠ {w}
                    </p>
                  ))}
                  <Button onClick={onApplyAdjust} disabled={!!busy}>
                    <Send /> Appliquer dans Odoo
                  </Button>
                </div>
              )}
            </CardContent>
          )}
        </Card>
      )}

      {/* Validation + import */}
      {!isImported && (
        <Card>
          <CardHeader>
            <CardTitle>Validation et import</CardTitle>
            <CardDescription>
              Simuler d&apos;abord (aucune écriture dans Odoo), puis créer la réception. La validation de la réception (entrée en stock) est optionnelle.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {!allMatched && <p className="text-sm text-destructive">Toutes les lignes doivent être associées à un produit Odoo avant l&apos;import.</p>}
            {invalidQty && <p className="text-sm text-destructive">Certaines quantités sont vides ou négatives.</p>}
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={onDryRun} disabled={!!busy || !allMatched || invalidQty}>
                <FlaskConical /> Simuler l&apos;import (dry-run)
              </Button>
              <Button onClick={() => setConfirmOpen(true)} disabled={!!busy || !allMatched || invalidQty}>
                <Send /> Créer la réception dans Odoo
              </Button>
            </div>
            {report && <ImportReportView report={report} />}
          </CardContent>
        </Card>
      )}

      {/* Historique des versions */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <History className="h-5 w-5" /> Historique des versions
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {[...session.versions].reverse().map((v) => (
            <div key={v.version} className="rounded-lg border">
              <button
                type="button"
                className="flex w-full flex-wrap items-center gap-2 p-3 text-left text-sm"
                onClick={() => setOpenVersion(openVersion === v.version ? null : v.version)}
              >
                <Badge variant="outline">v{v.version}</Badge>
                <span>{formatDate(v.createdAt)}</span>
                <span className="text-muted-foreground">{ORIGIN_LABEL[v.origin ?? ""] ?? v.origin}</span>
                {v.note && <span className="italic">« {v.note} »</span>}
                {session.importedVersion === v.version && <Badge variant="success">Importée</Badge>}
                {v.delta && (
                  <span className="ml-auto text-xs text-muted-foreground">
                    +{v.delta.added.length} / −{v.delta.removed.length} / ~{v.delta.changed.length}
                  </span>
                )}
              </button>
              {openVersion === v.version && (
                <div className="border-t p-3">
                  {v.delta ? <DeltaViewer delta={v.delta} /> : <p className="text-sm text-muted-foreground">Pas de changement de quantité.</p>}
                </div>
              )}
            </div>
          ))}
          {session.adjustments?.length ? (
            <div className="pt-2 text-sm">
              <p className="font-medium">Ajustements Odoo</p>
              <ul className="list-disc pl-5 text-muted-foreground">
                {session.adjustments.map((a) => (
                  <li key={a.createdAt}>
                    {formatDate(a.createdAt)} — {STRATEGY_LABEL[a.strategy]} (v{a.fromVersion} → v{a.toVersion}) : {a.summary}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Barre d'enregistrement collante (tablette) */}
      {dirty && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 p-3 backdrop-blur">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3">
            <Textarea
              className="min-h-10 flex-1"
              rows={1}
              placeholder="Note de version (optionnel) : ex. « 2 cartons manquants à la livraison »"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <Button variant="ghost" onClick={() => applySession(session)} disabled={!!busy}>
              Annuler
            </Button>
            <Button onClick={onSave} disabled={!!busy || invalidQty}>
              <Save /> Enregistrer une nouvelle version
            </Button>
          </div>
        </div>
      )}

      {/* Confirmation d'import */}
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Créer la réception dans Odoo ?</DialogTitle>
            <DialogDescription>
              {lines.length} ligne(s) · origine {pickingOrigin(header.deliveryNoteNumber, session.id)}
            </DialogDescription>
          </DialogHeader>
          <label className="flex items-start gap-3 rounded-lg border p-3 text-sm">
            <input type="checkbox" className="mt-0.5 h-5 w-5" checked={validateReceipt} onChange={(e) => setValidateReceipt(e.target.checked)} />
            <span>
              <strong>Valider aussi la réception</strong> (les quantités entrent immédiatement en stock).
              <br />
              <span className="text-muted-foreground">Sinon, la réception reste « Prête » dans Odoo et peut être contrôlée physiquement avant validation.</span>
            </span>
          </label>
          <p className="rounded-lg bg-muted/50 p-3 text-sm">
            Le <strong>suivi de l&apos;inventaire</strong> sera activé dans Odoo sur les produits du bon qui ne l&apos;ont pas encore : toute marchandise reçue
            est désormais suivie en stock.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>
              Annuler
            </Button>
            <Button onClick={onImport}>
              <CheckCircle2 /> Confirmer l&apos;import
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Ré-upload */}
      <Dialog open={reuploadOpen} onOpenChange={setReuploadOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Ré-uploader le bon modifié</DialogTitle>
            <DialogDescription>
              Les lignes extraites remplacent les lignes actuelles dans une nouvelle version. Les rapprochements identiques sont conservés.
            </DialogDescription>
          </DialogHeader>
          <UploadZone
            compact
            sessionId={sessionId}
            onExtracted={() => {
              setReuploadOpen(false);
              void load().then(() => setInfo("Nouvelle version créée à partir du document. Relancer le rapprochement si besoin."));
            }}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ImportReportView({ report }: { report: ImportReport }) {
  return (
    <div className="space-y-2 rounded-lg border bg-muted/40 p-4 text-sm">
      <p className="font-semibold">
        {report.dryRun ? "Simulation (aucune écriture dans Odoo)" : `Réception ${report.pickingName} — ${PICKING_STATES[report.pickingState ?? ""] ?? report.pickingState}`}
      </p>
      <p className="text-muted-foreground">
        Origine {report.origin} · type d&apos;opération #{report.pickingTypeId} · emplacements #{report.locationId} → #{report.locationDestId}
        {report.partnerId ? ` · fournisseur #${report.partnerId}` : " · fournisseur non renseigné"}
      </p>
      <ul className="list-disc pl-5">
        {report.moves.map((m, i) => (
          <li key={i}>
            {m.productName ?? `Produit #${m.productId}`} : {formatQty(m.qty)} (unité #{m.uomId})
            {m.unitCost !== undefined && (
              <span className="text-muted-foreground">
                {" "}
                · prix d&apos;achat Odoo {m.unitCost.toFixed(2)} CHF
                {m.bonPrice === undefined
                  ? " (fiche produit, pas de prix sur le bon)"
                  : Math.abs(m.bonPrice - m.unitCost) > 0.005
                    ? ` · bon : ${m.bonPrice.toFixed(2)} CHF (fiche Odoo non modifiée)`
                    : ""}
              </span>
            )}
          </li>
        ))}
      </ul>
      {report.warnings.map((w) => (
        <p key={w} className="text-[oklch(0.5_0.12_70)]">
          ⚠ {w}
        </p>
      ))}
    </div>
  );
}
