// Text-mode row order tests (Amer 2026-12-21: first row top-left,
// Y increasing downwards in text mode only; 2D/3D keep descending).
// Run from ZedSuite/:  node tests/row-order.test.mjs
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(here, "../src/lib/row-order.ts"), "utf8");
const js = ts.transpileModule(src, {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
}).outputText;
const tmp = join(mkdtempSync(join(tmpdir(), "row-order-")), "row-order.mjs");
writeFileSync(tmp, js);
const { orientRows } = await import(pathToFileURL(tmp).href);

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log(`ok - ${name}`); };

// Driver-wish shape: pedal rows 0..100, values follow their label.
const pedal = ["0", "50", "100"];
const wish = [[0, 0], [40, 45], [100, 100]];

check("text asc: already ascending stays, first row (0) on top", () => {
  const r = orientRows(pedal, wish, "asc");
  assert.deepEqual(r.labels, ["0", "50", "100"]);
  assert.deepEqual(r.values, wish);
  assert.equal(r.flipped, false);
});

check("text asc: descending input flips so smallest is top-left", () => {
  const r = orientRows(["100", "50", "0"], [[100, 100], [40, 45], [0, 0]], "asc");
  assert.deepEqual(r.labels, ["0", "50", "100"]);
  assert.deepEqual(r.values, wish);
  assert.equal(r.flipped, true);
});

check("2D/3D desc: largest on top, unchanged from before", () => {
  const r = orientRows(pedal, wish, "desc");
  assert.deepEqual(r.labels, ["100", "50", "0"]);
  assert.deepEqual(r.values, [[100, 100], [40, 45], [0, 0]]);
  assert.equal(r.flipped, true);
  const already = orientRows(["100", "50", "0"], wish, "desc");
  assert.equal(already.flipped, false);
});

check("edit mapping: flipped flag sends top display row to correct map row", () => {
  // mapValues in file order pedal 0,50,100. Text asc display = same
  // order, no flip: editing display row 0 edits map row 0 (0% pedal).
  const text = orientRows(pedal, wish, "asc");
  const toMapRow = (displayRow, flipped, n) => (flipped ? n - 1 - displayRow : displayRow);
  assert.equal(toMapRow(0, text.flipped, 3), 0);
  assert.equal(toMapRow(2, text.flipped, 3), 2);
  // Desc display flips: top display row is map row 2 (100% pedal).
  const desc = orientRows(pedal, wish, "desc");
  assert.equal(toMapRow(0, desc.flipped, 3), 2);
});

check("non-numeric / single / empty axes keep file order, never guess", () => {
  assert.deepEqual(orientRows(["a", "b"], [[1], [2]], "asc"),
    { labels: ["a", "b"], values: [[1], [2]], flipped: false });
  assert.equal(orientRows(["500"], [[1]], "asc").flipped, false);
  assert.equal(orientRows([], [], "asc").flipped, false);
});

check("input arrays are not mutated", () => {
  const labels = ["100", "0"];
  const values = [[1], [2]];
  orientRows(labels, values, "asc");
  assert.deepEqual(labels, ["100", "0"]);
  assert.deepEqual(values, [[1], [2]]);
});

console.log(`\nrow-order: ${passed}/${passed} passed`);
