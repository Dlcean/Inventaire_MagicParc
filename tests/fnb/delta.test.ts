import { test } from "node:test";
import assert from "node:assert/strict";
import { computeDelta, deltaByProduct, isEmptyDelta } from "../../lib/fnb/delta.ts";
import type { Line } from "../../lib/fnb/types.ts";

const line = (id: string, desc: string, qty: number, productId?: number): Line => ({
  id,
  rawDescription: desc,
  qty,
  confidence: 1,
  status: productId ? "matched" : "pending",
  matchedProductId: productId,
  matchedProductName: productId ? desc.toUpperCase() : undefined,
});

test("aucun changement → delta vide", () => {
  const a = [line("1", "Coca 33cl", 24, 10)];
  assert.ok(isEmptyDelta(computeDelta(a, structuredClone(a))));
});

test("ajout, suppression et changement de quantité", () => {
  const before = [line("1", "Coca 33cl", 24, 10), line("2", "Fanta 33cl", 12, 11)];
  const after = [line("1", "Coca 33cl", 20, 10), line("3", "Sprite 33cl", 6, 12)];
  const d = computeDelta(before, after);
  assert.equal(d.added.length, 1);
  assert.equal(d.removed.length, 1);
  assert.equal(d.changed.length, 1);
  assert.equal(d.changed[0].diff, -4);
  assert.equal(d.netImpact, -4 - 12 + 6);
});

test("deux lignes du même produit sont additionnées", () => {
  const before = [line("1", "Coca 33cl", 24, 10)];
  const after = [line("1", "Coca 33cl", 12, 10), line("2", "Coca 33cl (2e palette)", 12, 10)];
  assert.ok(isEmptyDelta(computeDelta(before, after)));
});

test("rapprocher une ligne sans changer la quantité ne crée pas de delta", () => {
  const before = [line("1", "Coca 33cl", 24)];
  const after = [line("1", "Coca 33cl", 24, 10)];
  assert.ok(isEmptyDelta(computeDelta(before, after)));
});

test("deltaByProduct ne retient que les écarts non nuls", () => {
  const before = [line("1", "Coca", 24, 10), line("2", "Fanta", 12, 11)];
  const after = [line("1", "Coca", 30, 10), line("2", "Fanta", 12, 11)];
  const m = deltaByProduct(before, after);
  assert.deepEqual([...m.keys()], [10]);
  assert.equal(m.get(10)!.diff, 6);
});

import { uomWarning } from "../../lib/fnb/uom.ts";

test("unités : synonymes acceptés, conditionnements signalés", () => {
  assert.equal(uomWarning("pce", "Units"), null);
  assert.equal(uomWarning("Kilo", "kg"), null);
  assert.equal(uomWarning(undefined, "Units"), null);
  assert.match(uomWarning("carton", "Units")!, /pas de conversion/);
  assert.match(uomWarning("kg", "Units")!, /Units/);
});
