// WinOLS hexdump levels (bar display) tests.
// Run from ZedSuite/:  node tests/hexdump-levels.test.mjs
// Transpiles src/lib/hexdump-levels.ts with the project's typescript
// package (the module is dependency-free) and exercises the pure helpers.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(here, "../src/lib/hexdump-levels.ts"), "utf8");
const js = ts.transpileModule(src, {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
}).outputText;
const tmp = join(mkdtempSync(join(tmpdir(), "hexdump-levels-")), "hexdump-levels.mjs");
writeFileSync(tmp, js);
const { fullLevelRange, levelFraction, optimizeLevelRange, isUniformFill } =
  await import(pathToFileURL(tmp).href);

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log(`ok - ${name}`); };
const close = (actual, expected, msg) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${msg ?? ""} expected ${expected}, got ${actual}`);

check("fullLevelRange: 8b and 16b unsigned full ranges", () => {
  assert.deepEqual(fullLevelRange("8b"), { min: 0, max: 255 });
  assert.deepEqual(fullLevelRange("16b"), { min: 0, max: 65535 });
});

check("levelFraction 8b: 0 -> 0, 128 -> 128/255, 255 -> 1", () => {
  const r = fullLevelRange("8b");
  close(levelFraction(0, r), 0);
  close(levelFraction(128, r), 128 / 255);
  close(levelFraction(255, r), 1);
});

check("levelFraction 16b: 0 -> 0, 32768 -> 32768/65535, 65535 -> 1", () => {
  const r = fullLevelRange("16b");
  close(levelFraction(0, r), 0);
  close(levelFraction(32768, r), 32768 / 65535);
  close(levelFraction(65535, r), 1);
});

check("levelFraction clamps below min and above max", () => {
  const r = { min: 100, max: 200 };
  close(levelFraction(50, r), 0);
  close(levelFraction(100, r), 0);
  close(levelFraction(150, r), 0.5);
  close(levelFraction(200, r), 1);
  close(levelFraction(9999, r), 1);
});

check("levelFraction degenerate range (min == max) never divides by zero", () => {
  const r = { min: 0xc3c3, max: 0xc3c3 };
  close(levelFraction(0xc3c3, r), 1);
  close(levelFraction(0xc3c4, r), 1);
  close(levelFraction(0, r), 0);
});

check("optimizeLevelRange: tight min/max of the values", () => {
  assert.deepEqual(optimizeLevelRange([500, 120, 900, 120, 640]), { min: 120, max: 900 });
  assert.deepEqual(optimizeLevelRange([42]), { min: 42, max: 42 });
});

check("optimizeLevelRange: no values -> null (keep current range)", () => {
  assert.equal(optimizeLevelRange([]), null);
});

check("optimize then fraction: extremes use full height (WinOLS Ctrl+B)", () => {
  const r = optimizeLevelRange([1000, 2000, 3000]);
  close(levelFraction(1000, r), 0);
  close(levelFraction(2000, r), 0.5);
  close(levelFraction(3000, r), 1);
});

check("isUniformFill: 00/FF words pale, real data not", () => {
  assert.equal(isUniformFill(0x00, "8b"), true);
  assert.equal(isUniformFill(0xff, "8b"), true);
  assert.equal(isUniformFill(0x7f, "8b"), false);
  assert.equal(isUniformFill(0x0000, "16b"), true);
  assert.equal(isUniformFill(0xffff, "16b"), true);
  assert.equal(isUniformFill(0xc3c3, "16b"), false);
  assert.equal(isUniformFill(0x00ff, "16b"), false);
});

console.log(`\nhexdump-levels: ${passed}/${passed} passed`);
