// WinOLS text-mode mini bar graph tests.
// Run from ZedSuite/:  node tests/mini-bars.test.mjs
// Transpiles src/lib/mini-bars.ts with the project's typescript
// package (the module is dependency-free) and exercises the pure helpers.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(here, "../src/lib/mini-bars.ts"), "utf8");
const js = ts.transpileModule(src, {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
}).outputText;
const tmp = join(mkdtempSync(join(tmpdir(), "mini-bars-")), "mini-bars.mjs");
writeFileSync(tmp, js);
const { miniBarRange, miniBarFraction, miniBarFractions } =
  await import(pathToFileURL(tmp).href);

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log(`ok - ${name}`); };
const close = (actual, expected, msg) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${msg ?? ""} expected ${expected}, got ${actual}`);

check("miniBarRange: tight min/max over all rows", () => {
  assert.deepEqual(miniBarRange([[100, 200], [50, 6500]]), { min: 50, max: 6500 });
  assert.deepEqual(miniBarRange([[42]]), { min: 42, max: 42 });
  assert.deepEqual(miniBarRange([[-10, 5], [-30, 0]]), { min: -30, max: 5 });
});

check("miniBarRange: empty / non-finite values -> {0,0}, ignored otherwise", () => {
  assert.deepEqual(miniBarRange([]), { min: 0, max: 0 });
  assert.deepEqual(miniBarRange([[]]), { min: 0, max: 0 });
  assert.deepEqual(miniBarRange([[NaN, Infinity], [-Infinity]]), { min: 0, max: 0 });
  assert.deepEqual(miniBarRange([[NaN, 10, 20]]), { min: 10, max: 20 });
});

check("fraction = value / map max (WinOLS rule): 0, half, max", () => {
  const r = miniBarRange([[0, 3250, 6500]]);
  close(miniBarFraction(0, r), 0);
  close(miniBarFraction(3250, r), 0.5);
  close(miniBarFraction(6500, r), 1);
  // min > 0 does NOT renormalize: 4000 of max 6500 stays 4000/6500
  const pedal = miniBarRange([[4000, 6500]]);
  close(miniBarFraction(4000, pedal), 4000 / 6500);
});

check("fraction clamps above max (live edit past old max)", () => {
  const r = { min: 0, max: 100 };
  close(miniBarFraction(150, r), 1);
  close(miniBarFraction(100, r), 1);
});

check("zero map: all bars empty, never NaN", () => {
  const r = miniBarRange([[0, 0], [0, 0]]);
  close(miniBarFraction(0, r), 0);
  assert.deepEqual(miniBarFractions([0, 0, 0], r), [0, 0, 0]);
});

check("mixed negatives: negative cells empty, positives value/max", () => {
  const r = miniBarRange([[-20, 0, 10, 40]]);
  close(miniBarFraction(-20, r), 0);
  close(miniBarFraction(0, r), 0);
  close(miniBarFraction(10, r), 0.25);
  close(miniBarFraction(40, r), 1);
});

check("all-negative map: magnitude shape, most negative is full", () => {
  const r = miniBarRange([[-40, -20, -10, 0]]);
  close(miniBarFraction(-40, r), 1);
  close(miniBarFraction(-20, r), 0.5);
  close(miniBarFraction(-10, r), 0.25);
  close(miniBarFraction(0, r), 0);
});

check("non-finite value/range -> empty bar", () => {
  close(miniBarFraction(NaN, { min: 0, max: 100 }), 0);
  close(miniBarFraction(Infinity, { min: 0, max: 100 }), 0);
  close(miniBarFraction(50, { min: NaN, max: NaN }), 0);
});

check("miniBarFractions: one fraction per cell, in row order", () => {
  const rows = [[100, 200, 400], [400, 200, 100]];
  const r = miniBarRange(rows);
  assert.deepEqual(miniBarFractions(rows[0], r), [0.25, 0.5, 1]);
  assert.deepEqual(miniBarFractions(rows[1], r), [1, 0.5, 0.25]);
  assert.deepEqual(miniBarFractions([], r), []);
});

console.log(`\nmini-bars: ${passed}/${passed} passed`);
