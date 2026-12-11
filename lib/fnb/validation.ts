import { z } from "zod";

/** Schémas de validation des entrées API (le client n'est jamais cru sur parole). */

export const LineSchema = z.object({
  id: z.string().min(1),
  rawDescription: z.string().trim().min(1, "Description obligatoire"),
  descriptionFr: z.string().trim().max(300).optional(),
  // Règle métier : pas de quantité négative sur un bon de livraison.
  qty: z.number().finite().min(0, "Quantité négative interdite"),
  uom: z.string().optional(),
  unitPrice: z.number().finite().optional(),
  barcode: z.string().optional(),
  sku: z.string().optional(),
  matchedProductId: z.number().int().positive().optional(),
  matchedProductName: z.string().optional(),
  matchedUomId: z.number().int().positive().optional(),
  matchedUomName: z.string().optional(),
  matchedStandardPrice: z.number().optional(),
  matchMethod: z.enum(["barcode", "sku", "memory", "fuzzy", "catalog", "manual", "created"]).optional(),
  matchReason: z.string().max(300).optional(),
  newProduct: z
    .object({
      name: z.string().trim().min(2).max(200),
      standardPrice: z.number().finite().min(0).optional(),
      uomId: z.number().int().positive().optional(),
      uomName: z.string().optional(),
      barcode: z.string().trim().optional(),
      defaultCode: z.string().trim().optional(),
    })
    .optional(),
  confidence: z.number().min(0).max(1),
  status: z.enum(["pending", "matched", "manual", "new_product"]),
  candidates: z
    .array(
      z.object({
        id: z.number(),
        name: z.string(),
        barcode: z.string().optional(),
        defaultCode: z.string().optional(),
        uomId: z.number().optional(),
        uomName: z.string().optional(),
        standardPrice: z.number().optional(),
        score: z.number(),
      }),
    )
    .optional(),
  sourceDeliveryRef: z.string().optional(),
});

export const PatchSessionSchema = z.object({
  lines: z.array(LineSchema).optional(),
  supplierName: z.string().optional(),
  deliveryNoteNumber: z.string().optional(),
  deliveryDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Date au format AAAA-MM-JJ")
    .optional()
    .or(z.literal("")),
  note: z.string().max(500).optional(),
  markModified: z.boolean().optional(),
});

export const MatchRequestSchema = z.object({
  sessionId: z.string().min(1),
  useClaude: z.boolean().optional(),
});

export const ImportRequestSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("create"),
    sessionId: z.string().min(1),
    dryRun: z.boolean().default(true),
    /** Validation du picking (mouvement de stock réel) : exige confirmValidate = true. */
    validate: z.boolean().default(false),
    confirmValidate: z.boolean().optional(),
  }),
  z.object({
    mode: z.literal("adjust"),
    sessionId: z.string().min(1),
    dryRun: z.boolean().default(true),
    strategy: z.enum(["picking_update", "inventory_adjustment", "complementary_receipt"]).optional(),
  }),
]);

export const CreateProductSchema = z.object({
  name: z.string().trim().min(2),
  barcode: z.string().trim().optional(),
  defaultCode: z.string().trim().optional(),
  uomId: z.number().int().positive().optional(),
  standardPrice: z.number().finite().min(0).optional(),
});
