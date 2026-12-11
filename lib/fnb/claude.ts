import "server-only";

import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import type { ExtractionResult, SourceType } from "./types";

/**
 * Client Claude : extraction de bons de livraison (vision PDF / image, texte Excel)
 * et scoring des candidats produits pour le matching flou.
 *
 * - Sorties structurées (output_config.format) : la réponse est garantie conforme au schéma
 *   puis validée par Zod (`parsed_output`).
 * - Fallback serveur en cas de refus du modèle (`fallbacks: "default"`) : la requête est
 *   rejouée automatiquement sur un modèle de repli, sans code supplémentaire.
 */

const MODEL = process.env.CLAUDE_MODEL || "claude-sonnet-5-5";
const FALLBACK_BETA = "server-side-fallback-2026-07-01";

let client: Anthropic | null = null;
function getClient(): Anthropic {
  if (!client) client = new Anthropic(); // lit ANTHROPIC_API_KEY ; 2 retries SDK par défaut
  return client;
}

// ---------------------------------------------------------------------------
// Schéma d'extraction (STRICT, conforme au cahier des charges)
// ---------------------------------------------------------------------------

const ExtractedLineSchema = z.object({
  description: z.string().describe("Désignation de l'article telle qu'écrite sur le document, dans sa langue d'origine"),
  descriptionFr: z
    .string()
    .optional()
    .describe("Traduction française de la désignation, UNIQUEMENT si le document n'est pas en français (marques, contenances et formats inchangés)"),
  qty: z.number().describe("Quantité livrée, numérique"),
  uom: z.string().optional().describe("Unité telle qu'écrite (pce, kg, L, carton, bt...)"),
  unitPrice: z.number().optional().describe("Prix unitaire HT si visible"),
  barcode: z.string().optional().describe("Code EAN/GTIN UNIQUEMENT s'il est imprimé"),
  sku: z.string().optional().describe("Référence article fournisseur UNIQUEMENT si imprimée"),
  confidence: z.number().optional().describe("Confiance de lecture de la ligne entre 0 et 1"),
});

const DeliverySchema = z.object({
  supplierName: z.string().optional(),
  deliveryNoteNumber: z.string().optional(),
  deliveryDate: z.string().optional().describe("Date de livraison au format AAAA-MM-JJ"),
  lines: z.array(ExtractedLineSchema),
});

/** Les Excel récapitulatifs peuvent contenir plusieurs livraisons → une session par livraison. */
const MultiDeliverySchema = z.object({
  deliveries: z.array(DeliverySchema),
});

const EXTRACTION_SYSTEM_PROMPT = `Tu es un expert en extraction de bons de livraison. Extrais uniquement les données visibles. Ne invente jamais de barcode ou SKU. Si une information est absente, laisse le champ vide. Les quantités doivent être numériques.

Précisions de contexte :
- Les documents proviennent de fournisseurs F&B (boissons, alimentaire, consommables) d'un parc de loisirs en Suisse romande. Ils sont généralement en français, mais certains fournisseurs écrivent en allemand, italien, anglais ou autre.
- Document dans une autre langue que le français : garde la désignation telle qu'écrite dans « description » et donne sa traduction française dans « descriptionFr » (vocabulaire F&B usuel en Suisse romande : Apfelsaft → Jus de pomme, Mineralwasser → Eau minérale, Pommes frites → Frites ; marques, contenances et formats inchangés). Document en français : laisse « descriptionFr » vide.
- Les unités peuvent aussi être dans une autre langue (Stk, Fl., Kiste, Karton, pz, bott.) : recopie-les telles qu'écrites.
- Les nombres peuvent utiliser l'apostrophe comme séparateur de milliers (1'250.50) et la virgule comme séparateur décimal : convertis-les en nombres.
- Ignore les lignes de total, de TVA, de consigne/emballage vide et de frais de port, sauf si elles représentent un article réellement livré.
- La quantité est la quantité LIVRÉE (pas la quantité commandée si les deux colonnes existent).
- Date : convertis au format AAAA-MM-JJ.
- confidence : 1 si la ligne est parfaitement lisible, plus bas si l'écriture, le scan ou l'alignement des colonnes est douteux.`;

// ---------------------------------------------------------------------------
// Construction du contenu selon le type de source
// ---------------------------------------------------------------------------

const IMAGE_MEDIA_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
type ImageMediaType = (typeof IMAGE_MEDIA_TYPES)[number];

export function detectSourceType(fileName: string, mimeType: string): SourceType | null {
  const name = fileName.toLowerCase();
  if (mimeType === "application/pdf" || name.endsWith(".pdf")) return "pdf";
  if ((IMAGE_MEDIA_TYPES as readonly string[]).includes(mimeType) || /\.(jpe?g|png|webp|gif)$/.test(name)) return "image";
  if (/\.(xlsx|xlsm)$/.test(name) || mimeType.includes("spreadsheetml")) return "excel";
  if (name.endsWith(".csv") || mimeType === "text/csv") return "excel";
  return null;
}

function imageMediaType(fileName: string, mimeType: string): ImageMediaType {
  if ((IMAGE_MEDIA_TYPES as readonly string[]).includes(mimeType)) return mimeType as ImageMediaType;
  const name = fileName.toLowerCase();
  if (name.endsWith(".png")) return "image/png";
  if (name.endsWith(".webp")) return "image/webp";
  if (name.endsWith(".gif")) return "image/gif";
  return "image/jpeg";
}

/** Convertit un classeur Excel en texte CSV (une section par feuille) pour Claude. */
async function excelToText(buffer: Buffer, fileName: string): Promise<string> {
  if (fileName.toLowerCase().endsWith(".csv")) return buffer.toString("utf8");
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  // exceljs attend un ArrayBuffer-like ; on passe une copie typée.
  await wb.xlsx.load(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer);
  const parts: string[] = [];
  wb.eachSheet((sheet) => {
    const rows: string[] = [];
    sheet.eachRow({ includeEmpty: false }, (row) => {
      const values = (row.values as unknown[]).slice(1).map((v) => cellToString(v));
      if (values.some((v) => v !== "")) rows.push(values.map(csvEscape).join(";"));
    });
    if (rows.length) parts.push(`### Feuille « ${sheet.name} »\n${rows.join("\n")}`);
  });
  return parts.join("\n\n");
}

function cellToString(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    const o = v as { result?: unknown; text?: string; richText?: Array<{ text: string }> };
    if (o.result !== undefined) return cellToString(o.result);
    if (o.richText) return o.richText.map((r) => r.text).join("");
    if (o.text) return o.text;
    return JSON.stringify(v);
  }
  return String(v);
}

function csvEscape(s: string): string {
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// ---------------------------------------------------------------------------
// Extraction
// ---------------------------------------------------------------------------

export class ClaudeExtractionError extends Error {}

/**
 * Extrait une ou plusieurs livraisons d'un document.
 * PDF / image → toujours une seule livraison ; Excel → potentiellement plusieurs.
 */
export async function extractDeliveryNote(input: {
  buffer: Buffer;
  fileName: string;
  mimeType: string;
  sourceType: SourceType;
}): Promise<ExtractionResult[]> {
  const { buffer, fileName, mimeType, sourceType } = input;
  const content: Anthropic.Beta.BetaContentBlockParam[] = [];

  if (sourceType === "pdf") {
    content.push({
      type: "document",
      source: { type: "base64", media_type: "application/pdf", data: buffer.toString("base64") },
    });
    content.push({ type: "text", text: `Extrais le bon de livraison contenu dans ce PDF (fichier : ${fileName}).` });
  } else if (sourceType === "image") {
    content.push({
      type: "image",
      source: { type: "base64", media_type: imageMediaType(fileName, mimeType), data: buffer.toString("base64") },
    });
    content.push({
      type: "text",
      text: `Extrais le bon de livraison photographié (fichier : ${fileName}). La photo peut être de travers ou partiellement floue : n'extrais que ce qui est lisible.`,
    });
  } else {
    const text = await excelToText(buffer, fileName);
    if (!text.trim()) throw new ClaudeExtractionError("Le fichier Excel est vide.");
    content.push({
      type: "text",
      text: `Voici le contenu d'un fichier Excel récapitulatif de livraisons fournisseur (fichier : ${fileName}), converti en CSV (séparateur « ; »).
Il peut contenir UNE ou PLUSIEURS livraisons (distinguées par numéro de bon, date ou fournisseur). Regroupe les lignes par livraison : un élément de "deliveries" par bon de livraison distinct.

<excel>
${text}
</excel>`,
    });
  }

  const schema = sourceType === "excel" ? MultiDeliverySchema : DeliverySchema;

  const response = await getClient().beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    betas: [FALLBACK_BETA],
    fallbacks: "default",
    system: EXTRACTION_SYSTEM_PROMPT,
    messages: [{ role: "user", content }],
    output_config: { format: betaZodOutputFormat(schema) },
  });

  if (response.stop_reason === "refusal") {
    throw new ClaudeExtractionError("Claude a refusé de traiter ce document.");
  }
  if (response.stop_reason === "max_tokens") {
    throw new ClaudeExtractionError("Document trop long : la réponse a été tronquée. Découper le fichier.");
  }
  const parsed = response.parsed_output;
  if (!parsed) throw new ClaudeExtractionError("Réponse de Claude illisible (schéma non respecté).");

  const deliveries: z.infer<typeof DeliverySchema>[] =
    "deliveries" in parsed ? (parsed as z.infer<typeof MultiDeliverySchema>).deliveries : [parsed as z.infer<typeof DeliverySchema>];

  return deliveries.map(normalizeDelivery);
}

/** Nettoyage défensif : quantités numériques, champs vides retirés, confiance bornée. */
function normalizeDelivery(d: z.infer<typeof DeliverySchema>): ExtractionResult {
  const clean = (s?: string) => (s && s.trim() ? s.trim() : undefined);
  return {
    supplierName: clean(d.supplierName),
    deliveryNoteNumber: clean(d.deliveryNoteNumber),
    deliveryDate: /^\d{4}-\d{2}-\d{2}$/.test(d.deliveryDate ?? "") ? d.deliveryDate : undefined,
    lines: d.lines
      .filter((l) => clean(l.description) && Number.isFinite(l.qty))
      .map((l) => ({
        description: l.description.trim(),
        descriptionFr: clean(l.descriptionFr) && clean(l.descriptionFr)!.toLowerCase() !== l.description.trim().toLowerCase() ? clean(l.descriptionFr) : undefined,
        qty: l.qty,
        uom: clean(l.uom),
        unitPrice: Number.isFinite(l.unitPrice) ? l.unitPrice : undefined,
        // Les codes-barres ne contiennent que des chiffres : on retire espaces/tirets de lecture.
        barcode: clean(l.barcode)?.replace(/[\s-]/g, ""),
        sku: clean(l.sku),
        confidence: Math.min(1, Math.max(0, l.confidence ?? 0.8)),
      })),
  };
}

// ---------------------------------------------------------------------------
// Scoring flou des candidats (étape 3 du matching)
// ---------------------------------------------------------------------------

const ScoringSchema = z.object({
  results: z.array(
    z.object({
      lineId: z.string(),
      ranking: z.array(
        z.object({
          productId: z.number(),
          score: z.number().describe("Probabilité 0-1 que ce produit Odoo soit l'article livré"),
        }),
      ),
    }),
  ),
});

export type ScoringRequest = {
  lineId: string;
  description: string;
  /** Traduction française quand le bon est dans une autre langue. */
  descriptionFr?: string;
  uom?: string;
  candidates: Array<{ id: number; name: string; defaultCode?: string; uomName?: string }>;
};

/**
 * Demande à Claude de scorer les 5 meilleurs candidats Odoo pour chaque ligne.
 * Un seul appel pour toutes les lignes (coût et latence maîtrisés).
 */
export async function scoreCandidates(requests: ScoringRequest[]): Promise<Map<string, Array<{ productId: number; score: number }>>> {
  const out = new Map<string, Array<{ productId: number; score: number }>>();
  const withCandidates = requests.filter((r) => r.candidates.length > 0);
  if (!withCandidates.length) return out;

  const response = await getClient().beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    betas: [FALLBACK_BETA],
    fallbacks: "default",
    system: `Tu rapproches des lignes de bons de livraison fournisseur avec le catalogue produits Odoo d'un service F&B.
Pour chaque ligne, attribue à chaque candidat un score entre 0 et 1 : probabilité que ce soit exactement le même article (même produit, même contenance/format).
Un format différent (33cl vs 50cl, 6x vs 24x) doit faire chuter fortement le score. Ne réponds qu'avec les productId fournis.
Le bon peut être dans une autre langue que le français (allemand, italien, anglais…) alors que le catalogue Odoo est en français : compare le sens, pas les mots (« Apfelsaft 2dl » = « Jus de pomme 20cl »). « descriptionFr », quand il est fourni, est une traduction française de la désignation.`,
    messages: [
      {
        role: "user",
        content: `Lignes à rapprocher (JSON) :\n${JSON.stringify(withCandidates, null, 1)}`,
      },
    ],
    output_config: { format: betaZodOutputFormat(ScoringSchema) },
  });

  if (response.stop_reason === "refusal" || !response.parsed_output) return out;
  for (const r of response.parsed_output.results) {
    const allowed = new Set(withCandidates.find((w) => w.lineId === r.lineId)?.candidates.map((c) => c.id) ?? []);
    out.set(
      r.lineId,
      r.ranking
        .filter((x) => allowed.has(x.productId))
        .map((x) => ({ productId: x.productId, score: Math.min(1, Math.max(0, x.score)) }))
        .sort((a, b) => b.score - a.score),
    );
  }
  return out;
}

// ---------------------------------------------------------------------------
// Reconnaissance sur tout le catalogue Odoo (lignes sans bon candidat)
// ---------------------------------------------------------------------------

const CatalogSchema = z.object({
  results: z.array(
    z.object({
      lineId: z.string(),
      productId: z.number().nullable().describe("id du produit Odoo correspondant, ou null si aucun ne correspond"),
      confidence: z.number().describe("Probabilité 0-1 que ce soit exactement le même article"),
      reason: z.string().describe("Justification courte en français (max 15 mots)"),
    }),
  ),
});

export type CatalogProduct = { id: number; name: string; defaultCode?: string; category?: string };
export type CatalogMatch = { productId: number | null; confidence: number; reason: string };

const CATALOG_SYSTEM_PROMPT = `Tu rapproches des lignes de bons de livraison fournisseur avec le catalogue produits Odoo d'un service F&B (parc de loisirs, Suisse romande).
Les fournisseurs écrivent les articles à leur façon (abréviations, marques raccourcies, fautes) et parfois dans une autre langue (allemand, italien, anglais…) alors que le catalogue est en français : « coca 33cl » = « Coca-Cola Classic 33cl », « Henniez verte 50cl » = « Henniez Légère 50cl », « Apfelsaft 2dl » = « Jus de pomme 20cl », « Succo d'arancia » = « Jus d'orange ». Compare le sens, pas les mots ; « descriptionFr », quand il est fourni, est une traduction française de la désignation.
Pour chaque ligne, choisis dans le catalogue fourni LE produit qui est exactement le même article, ou null.

Règles strictes :
- Même produit ET même contenance/format. 33cl ≠ 50cl, bouteille 70cl ou 1L ≠ dose servie au bar (4cl, 1dl, verre).
- Une matière première ou une bouteille achetée n'est PAS un plat, un cocktail ou une boisson préparée du catalogue de vente (Aperol 1L ≠ Aperol Spritz ; Lait 1L ≠ Caffè Latte ; frites surgelées 2.5kg ≠ portion de frites).
- Si la contenance n'est pas précisée d'un côté mais que le produit est sans ambiguïté le même, confiance modérée (0.6-0.75).
- En cas de doute réel, réponds null : un produit non reconnu sera créé ou choisi par une personne, une erreur fausserait le stock.
- N'utilise que des id présents dans le catalogue.`;

/**
 * Demande à Claude de reconnaître chaque ligne dans le catalogue complet (id + nom).
 * Le catalogue est placé dans le prompt système avec mise en cache (relu au tarif cache
 * d'un bon à l'autre tant qu'il ne change pas).
 */
export async function matchAgainstCatalog(
  lines: Array<{ lineId: string; description: string; descriptionFr?: string; uom?: string; qty?: number }>,
  catalog: CatalogProduct[],
): Promise<Map<string, CatalogMatch>> {
  const out = new Map<string, CatalogMatch>();
  if (!lines.length || !catalog.length) return out;
  const catalogText = catalog
    .map((p) => `${p.id}\t${p.name}${p.defaultCode ? `\t[${p.defaultCode}]` : ""}${p.category ? `\t(${p.category})` : ""}`)
    .join("\n");

  const response = await getClient().beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    betas: [FALLBACK_BETA],
    fallbacks: "default",
    system: [
      { type: "text", text: CATALOG_SYSTEM_PROMPT },
      { type: "text", text: `Catalogue produits Odoo (id<TAB>nom<TAB>[référence]<TAB>(catégorie)) :\n${catalogText}`, cache_control: { type: "ephemeral" } },
    ],
    messages: [{ role: "user", content: `Lignes du bon à reconnaître (JSON) :\n${JSON.stringify(lines, null, 1)}` }],
    output_config: { format: betaZodOutputFormat(CatalogSchema) },
  });

  if (response.stop_reason === "refusal" || !response.parsed_output) return out;
  const ids = new Set(catalog.map((p) => p.id));
  const lineIds = new Set(lines.map((l) => l.lineId));
  for (const r of response.parsed_output.results) {
    if (!lineIds.has(r.lineId)) continue;
    const productId = r.productId !== null && ids.has(r.productId) ? r.productId : null;
    out.set(r.lineId, { productId, confidence: productId ? Math.min(1, Math.max(0, r.confidence)) : 0, reason: r.reason.slice(0, 300) });
  }
  return out;
}

export const CLAUDE_MODEL = MODEL;
