/**
 * Types métier partagés (client + serveur).
 * Aucun import serveur ici : ce fichier est importé par les composants React.
 */

export type SessionStatus = "draft" | "matched" | "imported" | "adjusted";
export type SourceType = "pdf" | "image" | "excel";
export type LineStatus = "pending" | "matched" | "manual" | "new_product";

/** Méthode qui a produit le rapprochement d'une ligne avec un produit Odoo. */
export type MatchMethod = "barcode" | "sku" | "memory" | "fuzzy" | "catalog" | "manual" | "created";

export type Line = {
  id: string;
  rawDescription: string;
  /** Traduction française de la désignation quand le bon est dans une autre langue (sert au rapprochement). */
  descriptionFr?: string;
  qty: number;
  uom?: string;
  unitPrice?: number;
  barcode?: string;
  sku?: string;
  matchedProductId?: number; // product.product id
  matchedProductName?: string;
  matchedUomId?: number; // uom.uom id du produit Odoo (utilisé pour le stock.move)
  matchedUomName?: string; // nom de l'unité Odoo (comparée à l'unité du bon)
  /** Prix d'achat de la fiche Odoo : utilisé par défaut quand le bon n'a pas de prix. */
  matchedStandardPrice?: number;
  matchMethod?: MatchMethod;
  /**
   * Produit à créer dans Odoo AU MOMENT DE L'IMPORT (rien n'est écrit dans Odoo avant).
   * Quand il est renseigné, matchedProductId est vide jusqu'à l'import.
   */
  newProduct?: NewProductSpec;
  /** Explication courte du rapprochement (ex. « coca 33cl = Coca-Cola Classic 33cl »). */
  matchReason?: string;
  /** Confiance 0-1 : extraction puis remplacée par la confiance du matching. */
  confidence: number;
  status: LineStatus;
  /** Candidats proposés lors du matching (affichés dans ProductSelector). */
  candidates?: ProductCandidate[];
  /** Pour les Excel multi-livraisons : référence de la livraison d'origine. */
  sourceDeliveryRef?: string;
};

export type NewProductSpec = {
  name: string;
  standardPrice?: number;
  uomId?: number;
  uomName?: string;
  barcode?: string;
  defaultCode?: string;
};

export type ProductCandidate = {
  id: number;
  name: string;
  barcode?: string;
  defaultCode?: string;
  uomId?: number;
  uomName?: string;
  /** Prix d'achat (coût) de la fiche produit Odoo. */
  standardPrice?: number;
  score: number; // 0-1
};

export type DeltaChange = {
  key: string; // clé de rapprochement (productId ou description)
  productId?: number;
  description: string;
  before: number;
  after: number;
  diff: number; // after - before
};

export type Delta = {
  added: DeltaChange[];
  removed: DeltaChange[];
  changed: DeltaChange[];
  /** Somme algébrique des écarts par produit (impact stock net). */
  netImpact: number;
};

export type Version = {
  version: number;
  createdAt: string;
  lines: Line[];
  note?: string;
  delta?: Delta; // calculé si révision
  /** Origine de la version : extraction initiale, édition manuelle, ré-upload, etc. */
  origin?: "extraction" | "manual_edit" | "reupload" | "matching" | "import" | "adjustment";
};

export type OdooAdjustment = {
  createdAt: string;
  strategy: "picking_update" | "inventory_adjustment" | "complementary_receipt";
  fromVersion: number;
  toVersion: number;
  odooIds: number[];
  dryRun: boolean;
  summary: string;
};

export type Session = {
  id: string;
  createdAt: string;
  updatedAt: string;
  status: SessionStatus;
  sourceType: SourceType;
  originalFileName: string;
  supplierName?: string;
  supplierPartnerId?: number;
  deliveryNoteNumber?: string;
  deliveryDate?: string;
  lines: Line[];
  odooPickingId?: number; // une fois importé
  odooPickingName?: string;
  odooPickingState?: string;
  /** Version des lignes au moment de l'import dans Odoo (base des deltas). */
  importedVersion?: number;
  /** Indique que l'utilisateur a signalé « ce bon a été modifié ». */
  markedModified?: boolean;
  versions: Version[]; // historique des modifications
  adjustments?: OdooAdjustment[];
};

/** Résultat brut de l'extraction Claude (schéma strict). */
export type ExtractedLine = {
  description: string;
  descriptionFr?: string;
  qty: number;
  uom?: string;
  unitPrice?: number;
  barcode?: string;
  sku?: string;
  confidence?: number;
  deliveryRef?: string;
};

export type ExtractionResult = {
  supplierName?: string;
  deliveryNoteNumber?: string;
  deliveryDate?: string;
  lines: ExtractedLine[];
};

/** Format de réponse homogène des routes API. */
export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: string; details?: unknown };

/** Rapport d'import (réel ou dry-run). */
export type ImportReport = {
  dryRun: boolean;
  pickingId?: number;
  pickingName?: string;
  pickingState?: string;
  validated: boolean;
  origin: string;
  pickingTypeId: number;
  locationId: number;
  locationDestId: number;
  partnerId?: number;
  moves: Array<{
    productId: number;
    productName?: string;
    qty: number;
    uomId: number;
    name: string;
    /** Prix d'achat de la fiche Odoo : c'est lui qu'Odoo utilise (aucun prix n'est envoyé sur la réception). */
    unitCost?: number;
    /** Prix lu sur le bon, pour comparaison (la fiche Odoo n'est pas modifiée). */
    bonPrice?: number;
  }>;
  warnings: string[];
};

// ---------------------------------------------------------------------------
// Tableau de bord du stock
// ---------------------------------------------------------------------------

/** zero : stock à 0 ou négatif — affiché sans alerte (suivi pas encore initialisé ou non utilisé). */
export type StockStatus = "low" | "ok" | "zero" | "untracked";

export type StockRow = {
  productId: number;
  name: string;
  defaultCode?: string;
  /** Catégorie de produit Odoo (categ_id). */
  category?: string;
  /** Catégories Point de vente (pos_categ_ids) — vide si le PdV n'est pas installé. */
  posCategories: string[];
  uomId?: number;
  uomName?: string;
  /** Case « Suivre l'inventaire » cochée dans Odoo. */
  tracksStock: boolean;
  /** Quantité en stock (Odoo qty_available) — uniquement si le suivi est activé. */
  qtyAvailable?: number;
  /** Quantité attendue (réceptions non encore validées). */
  incomingQty?: number;
  status: StockStatus;
  lastReceivedAt?: string;
  lastReceivedQty?: number;
  lastSupplier?: string;
  receivedViaApp: boolean;
};

export type StockOverview = {
  threshold: number;
  generatedAt: string;
  truncated: boolean;
  /** Le Point de vente est installé : la colonne « Catégorie PdV » a un sens. */
  hasPosCategories: boolean;
  counts: { tracked: number; low: number; zero: number; untracked: number };
  rows: StockRow[];
};
