# Architecture — module « Gestion des Stocks F&B »

## Vue d'ensemble

```
┌──────────────── Navigateur (tablette) ──────────────────────┐
│ /stocks-fnb               Historique des bons               │
│ /stocks-fnb/nouveau       UploadZone (compression photo)    │
│ /stocks-fnb/:id           Réconciliation · Import · Delta   │
│ app/stocks-fnb/layout.tsx → FnbLockGate (mot de passe admin)│
└───────────────┬─────────────────────────────────────────────┘
                │ fetch JSON / multipart (cookies signés)
┌───────────────▼──────────── Next.js (Vercel) ────────────────┐
│ middleware.ts  → code d'équipe (imp_acces) PUIS, pour         │
│                  /api/fnb/*, cookie admin F&B (imp_admin_fnb) │
│ lib/fnb/guard.ts → 2e contrôle dans chaque route (403)        │
│ /api/fnb/admin     → déverrouillage / verrouillage            │
│ /api/fnb/extract   → lib/fnb/claude.ts ─────────► Claude API  │
│ /api/fnb/match     → lib/fnb/matching.ts ─┐                   │
│ /api/fnb/import    → lib/fnb/receipt.ts  ─┼─► lib/fnb/odoo.ts ─► Odoo
│ /api/fnb/odoo/*    → produits, unités     ┘                   │
│ /api/fnb/sessions  → lib/fnb/session.ts ──► Neon (fnb_sessions)│
└───────────────────────────────────────────────────────────────┘
```

Règle absolue : **Odoo et Claude ne sont appelés que côté serveur**. `lib/fnb/odoo.ts`,
`lib/fnb/claude.ts`, `lib/fnb/session.ts`, `lib/fnb/matching.ts` et `lib/fnb/receipt.ts` importent `server-only` :
un import accidentel depuis un composant client casse le build.

## Flux principal

```
 Upload ──► Extraction ──► Réconciliation ──► Validation ──► Import
   │            │                │                 │            │
   │   Claude vision /     barcode exact       dry-run      stock.picking
   │   Excel → CSV         SKU / réf. fourn.   (aucune      créé + confirmé
   │   sortie structurée   nom ilike + Claude  écriture)    (+ validé si
   │   (schéma Zod)        création produit                 double confirmation)
   ▼            ▼                ▼                              ▼
 Session v1 ─► v2 (matching) ─► v3 (édition) … ─────► importedVersion = vN
```

1. **Upload** (`/api/fnb/extract`) : PDF / image / Excel ≤ 4,4 Mo (limite Vercel). Les photos sont
   redimensionnées dans le navigateur (2000 px, JPEG 85 %).
2. **Extraction** (`lib/fnb/claude.ts`) : PDF → bloc `document`, image → bloc `image`, Excel → CSV texte.
   Sortie structurée (`output_config.format`) validée par Zod. Un Excel multi-livraisons crée
   **une session par livraison**. Fallback serveur en cas de refus du modèle.
3. **Réconciliation** (`lib/fnb/matching.ts`) — par lots, quelques requêtes Odoo seulement :
   1. `product.product.barcode` exact → confiance 1
   2. `default_code` exact → 0,97 ; sinon `product.supplierinfo.product_code` (référence fournisseur) → 0,95
   3. `name ilike` sur les mots significatifs → 5 meilleurs candidats → **un seul** appel Claude score toutes les lignes
   4. rien ≥ 0,6 → `new_product` (formulaire de création dans `ProductSelector`)
   Couleurs : vert ≥ 0,85, jaune ≥ 0,6, rouge sinon. Un choix manuel = confiance 1, jamais écrasé.
4. **Validation** : contrôle bloquant (toutes les lignes associées, quantités ≥ 0), dry-run.
   Unités : aucune conversion (décision MVP). `lib/fnb/uom.ts` compare l'unité du bon et l'unité Odoo
   du produit (synonymes pce/unité/bouteille, kg/kilo, L/litre…) et signale chaque écart.
5. **Import** (`lib/fnb/receipt.ts`) : type d'opération `incoming`, emplacements fournisseur → stock,
   `origin = AI-BL-<n°>`, anti-doublon par origine, réception libre (sans bon de commande),
   prix du bon non reporté (pas d'impact sur la valorisation), `action_confirm`, puis `button_validate`
   **uniquement** si `validate && confirmValidate`.

## Versions et deltas

- Chaque changement des lignes (extraction, matching, édition, ré-upload) = nouvelle `Version`
  avec `delta` calculé par rapport à la précédente (`lib/fnb/delta.ts`).
- Le delta compare des **quantités par article** (id produit Odoo si tout est rapproché, sinon
  description normalisée) : deux lignes du même produit s'additionnent, et rapprocher une ligne
  ne produit pas de faux ajout/suppression.
- `importedVersion` mémorise la version envoyée à Odoo. L'écran affiche en continu le delta
  « version importée → état courant » (vue Avant / Après + impact stock net).

### Application d'une modification (`/api/fnb/import` `mode: "adjust"`)

| État de la session / du picking | Action |
|---|---|
| `draft` / `matched` (pas importé) | simple mise à jour du brouillon (nouvelle version) |
| importé, picking **non validé** | `picking_update` : `write` des `stock.move` (+ ajout de mouvements, mise à 0 des retraits) |
| importé, picking **validé** (`done`) | `inventory_adjustment` : `stock.quant` (`inventory_mode`) à quantité actuelle + delta, puis `action_apply_inventory` |
| picking validé et **uniquement des hausses** | option `complementary_receipt` : nouvelle réception `AI-BL-<n°>-COMPL<k>` |
| baisses sur picking validé | avertissement : faire un « Retour » dans Odoo si c'est un vrai retour fournisseur |

Toujours précédé d'une simulation (dry-run) qui affiche le plan et la stratégie retenue.

## Robustesse

- `lib/fnb/odoo.ts` : 3 tentatives (backoff 400/800 ms) sur erreurs réseau, HTTP 5xx et 429 ;
  les erreurs métier Odoo (droits, validation) ne sont **pas** rejouées. Timeout 30 s.
- Adaptation à la version d'Odoo via `fields_get` (mis en cache) : `quantity`+`picked` (17+) ou
  `quantity_done` (≤ 16), `is_storable` (18+) ou `type = 'product'`, `move_ids` / `move_lines`.
- Les entrées API sont validées par Zod (`lib/fnb/validation.ts`) ; quantités négatives refusées.
- Erreurs renvoyées en français, au format `{ ok: false, error, details? }`.

## Modèle de données

Voir `lib/fnb/types.ts`. Ajouts par rapport au cahier des charges :
`supplierPartnerId`, `odooPickingName/State`, `importedVersion`, `markedModified`, `adjustments[]`,
et sur `Line` : `matchedUomId`, `matchMethod`, `candidates`.

Stockage : table Postgres `fnb_sessions` (même base Neon que le reste de l'app) — `id` UUID, `data` JSONB
(la session complète), `status`, `created_at`, `updated_at`. Créée automatiquement par `ensureSchema()`
(`lib/db.ts`) ou par `npm run db:migrate`. En local sans `DATABASE_URL` : fichier `.data/fnb-sessions.json`.
