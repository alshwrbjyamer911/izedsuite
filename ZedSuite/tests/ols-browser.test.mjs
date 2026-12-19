// IZSuite browser OLS reader tests.
// Run from ZedSuite/:  node tests/ols-browser.test.mjs
// Real-file verification (Vento MED17.5.2 .ols -> 3,982 maps, BMW N20
// DAMOS .ols -> 2,874 maps, matching tools/iz_convert.py exactly) is in
// the UI recording report; those binaries are not committed to the repo.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(here, "../src/lib/local/ols-browser.ts"), "utf8");
const js = ts.transpileModule(src, {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
}).outputText;
const tmp = join(mkdtempSync(join(tmpdir(), "ols-browser-")), "ols-browser.mjs");
writeFileSync(tmp, js);
const { parseOlsBrowser, isOlsContainer } = await import(pathToFileURL(tmp).href);

let passed = 0;
const check = async (name, fn) => { await fn(); passed++; console.log(`ok - ${name}`); };

await check("raw dump is not an OLS container", async () => {
  const raw = new Uint8Array([0, 1, 2, 3, 255, 254, 0, 0]);
  assert.equal(isOlsContainer(raw), false);
  assert.equal(await parseOlsBrowser(raw), null);
});

await check("WinOLS signature recognised, truncated container rejected", async () => {
  const buf = new Uint8Array(64);
  const view = new DataView(buf.buffer);
  view.setUint32(0, 0x0b, true);
  buf.set(new TextEncoder().encode("WinOLS File"), 4);
  view.setUint16(16, 503, true);
  assert.equal(isOlsContainer(buf), true);
  // No saved-version directory -> null, never a guessed ROM.
  assert.equal(await parseOlsBrowser(buf), null);
});

console.log(`\n${passed} ols-browser tests passed`);
