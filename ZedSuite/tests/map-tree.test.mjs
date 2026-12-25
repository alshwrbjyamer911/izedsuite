// Map-tree virtualization: 6,842-map project draws one page, not all rows.
// Run: node tests/map-tree.test.mjs
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";
const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(here, "../src/lib/map-tree.ts"), "utf8");
const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText;
const tmp = join(mkdtempSync(join(tmpdir(), "map-tree-")), "map-tree.mjs");
writeFileSync(tmp, js);
const m = await import(pathToFileURL(tmp).href);
let passed = 0; const check = (n, fn) => { fn(); passed++; console.log(`ok - ${n}`); };

const maps = Array.from({ length: 6842 }, (_, i) => ({
  name: `Map_${i}`, address: 0x100000 + i * 16, size: 32,
  external_source: i % 2 ? "OLS" : null,
}));

check("expanded folder draws one page (80), not 6,842", () => {
  assert.equal(m.visibleMapSlice(maps).length, 80);
  assert.equal(m.visibleMapSlice(maps, 160).length, 160);
  assert.equal(m.visibleMapSlice(maps.slice(0, 5)).length, 5);
});
check("twin index: O(1), first detector map wins", () => {
  const idx = m.buildDetectorTwinIndex(maps);
  assert.equal(idx.size, 3421);
  const ext = { name: "ext", address: maps[0].address, external_source: "OLS" };
  assert.equal(m.detectorTwinFromIndex(ext, idx)?.name, "Map_0");
  assert.equal(m.detectorTwinFromIndex(maps[0], idx), null);
  assert.equal(m.detectorTwinFromIndex({ address: 1, external_source: "OLS" }, idx), null);
});
check("regions keep name/address/size/codeblock/dimensions", () => {
  const r = m.buildMapRegions([{ name: "A", address: 16, size: 4, codeblock_id: 2, dimensions: { OneDimensional: { length: 4 } } }]);
  assert.deepEqual(r, [{ name: "A", address: 16, size: 4, codeblock_id: 2, dimensions: { OneDimensional: { length: 4 } } }]);
  assert.deepEqual(m.buildMapRegions(undefined), []);
});
check("editor page: collapsed tree renders nothing, rows are sliced", () => {
  const page = readFileSync(join(here, "../src/app/editor/page.tsx"), "utf8");
  assert.ok(page.includes("visibleMapSlice(maps"), "folder rows sliced");
  assert.ok(!page.includes('max-h-[20000px]'), "no hidden-but-rendered tree");
  assert.ok(page.includes("buildDetectorTwinIndex"), "twin index used");
  assert.ok(page.includes("mapRegions={mappackUnlocked ? mapRegions : []}"), "memoized regions");
});
console.log(`map-tree: ${passed}/4 passed`);
