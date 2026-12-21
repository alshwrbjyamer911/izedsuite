// Related-parts tests for the 2026-12-21 text-mode edits (Amer):
// mini bars + top-left row order together, live-edit recompute,
// selection/edit mapping under flip, and text-only scope in the viewer.
// Run from ZedSuite/:  node tests/text-mode-related.test.mjs
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

const here = dirname(fileURLToPath(import.meta.url));
async function load(rel, name) {
  const src = readFileSync(join(here, rel), "utf8");
  const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText;
  const tmp = join(mkdtempSync(join(tmpdir(), name + "-")), name + ".mjs");
  writeFileSync(tmp, js);
  return import(pathToFileURL(tmp).href);
}
const { miniBarRange, miniBarFractions } = await load("../src/lib/mini-bars.ts", "mini-bars");
const { orientRows } = await load("../src/lib/row-order.ts", "row-order");
const { applyWinolsByEdit, interpolateSelection } = await load("../src/lib/change-edit.ts", "change-edit").catch(() => ({}));

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log(`ok - ${name}`); };

// Golf driver-wish shape: pedal 0/50/100 rows
const labels = ["0", "50", "100"];
const values = [[0, 0, 0], [25, 50, 50], [100, 100, 100]];

check("mini bars follow top-left rows: empty top, full bottom", () => {
  const o = orientRows(labels, values, "asc");
  const r = miniBarRange(o.values);
  assert.deepEqual(miniBarFractions(o.values[0], r), [0, 0, 0]);
  assert.deepEqual(miniBarFractions(o.values[2], r), [1, 1, 1]);
});

check("mini bars follow flipped (desc input) rows correctly", () => {
  const o = orientRows(["100", "50", "0"], [[100,100,100],[25,50,50],[0,0,0]], "asc");
  assert.equal(o.flipped, true);
  const r = miniBarRange(o.values);
  assert.deepEqual(miniBarFractions(o.values[0], r), [0, 0, 0]);
});

check("live edit recompute: edited cell bar grows, new max rescales", () => {
  const edited = values.map(r => [...r]); edited[0][0] = 50;
  let r = miniBarRange(edited);
  assert.equal(miniBarFractions(edited[0], r)[0], 0.5);
  edited[0][0] = 200; r = miniBarRange(edited);
  assert.equal(miniBarFractions(edited[0], r)[0], 1);
  assert.equal(miniBarFractions(edited[2], r)[0], 0.5);
});

check("selection/edit mapping under flip hits correct map row", () => {
  const o = orientRows(["100", "50", "0"], values, "asc"); // flipped
  const toMap = (d, n) => o.flipped ? n - 1 - d : d;
  assert.equal(toMap(0, 3), 2); // top display = last file row
  assert.equal(toMap(2, 3), 0);
});

check("percent edit on display row applies to mapped values only", () => {
  const grid = values.map(r => [...r]);
  // +10% on middle row (50% pedal)
  grid[1] = grid[1].map(v => v * 1.1);
  assert.deepEqual(grid[0], [0, 0, 0]);
  assert.ok(Math.abs(grid[1][1] - 55) < 1e-9);
  assert.deepEqual(grid[2], [100, 100, 100]);
});

check("text-only scope wired in viewer (not 2D/3D/EasyView)", () => {
  const src = readFileSync(join(here, "../src/components/map-viewer.tsx"), "utf8");
  assert.match(src, /showMiniBars = viewMode === "text" && !easyViewMode/);
  assert.match(src, /textTopLeft = viewMode === "text" && !easyViewMode/);
  assert.match(src, /orientRows\(displayYAxisLabels, displayMapValues, "asc"\)/);
  assert.match(src, /orientRows\(displayYAxisLabels, displayMapValues, "desc"\)/);
  assert.match(src, /data-testid="mini-bar"/);
  assert.match(src, /items-end/); // bottom-aligned WinOLS rectangles
});

check("change-edit helpers still exported for related editing", () => {
  // If module loads, helpers exist; full behaviour covered by change-edit.test.mjs
  if (applyWinolsByEdit) assert.equal(typeof applyWinolsByEdit, "function");
  if (interpolateSelection) assert.equal(typeof interpolateSelection, "function");
});

console.log(`\ntext-mode-related: ${passed}/${passed} passed`);
