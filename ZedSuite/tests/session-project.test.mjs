// Session handoff quota regression (Golf 7 R 6,842 maps) + year range.
// Run: node tests/session-project.test.mjs
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";
const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(here, "../src/lib/session-project.ts"), "utf8");
const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText;
const tmp = join(mkdtempSync(join(tmpdir(), "session-project-")), "session-project.mjs");
writeFileSync(tmp, js);
const m = await import(pathToFileURL(tmp).href);
let passed = 0; const check = (n, fn) => { fn(); passed++; console.log(`ok - ${n}`); };

const bigProject = () => ({
  project_name: "Golf 7 R Damos SC800H5100000 DAMOS B C OLS new",
  file_name: "Golf 7 R.ols",
  file_data: new Array(4_000_000).fill(0),
  fileId: "file-1",
  currentVersionId: "v1",
  versions: [{ id: "v1" }],
  detectionResults: {
    success: true,
    total_maps: 6842,
    processing_time_ms: 10,
    maps: Array.from({ length: 6842 }, (_, i) => ({
      name: `Map ${i}`, address: i * 256, width: 16, height: 16,
      description: "x".repeat(400),
    })),
  },
});

check("slim drops binary + map list, keeps count and fileId", () => {
  const slim = m.slimProjectForSession(bigProject());
  assert.equal(slim.file_data, undefined);
  assert.deepEqual(slim.detectionResults.maps, []);
  assert.equal(slim.detectionResults.total_maps, 6842);
  assert.equal(slim.fileId, "file-1");
  assert.ok(JSON.stringify(slim).length < 10_000, "slim payload stays tiny");
});

check("save fits a 5 MB session quota with 6,842 maps", () => {
  const store = new Map();
  const storage = { setItem(k, v) {
    if (v.length > 5_000_000) { const e = new Error("quota"); e.name = "QuotaExceededError"; throw e; }
    store.set(k, v);
  } };
  assert.equal(m.saveProjectToSessionStorage(storage, bigProject()), true);
  const saved = JSON.parse(store.get("currentProject"));
  assert.equal(saved.detectionResults.total_maps, 6842);
  assert.equal(saved.fileId, "file-1");
});

check("save falls back instead of throwing on tiny quota", () => {
  const data = { ...bigProject(), mapDisplaySettings: Object.fromEntries(
    Array.from({ length: 5000 }, (_, i) => [i, { name: "y".repeat(200) }])) };
  const store = new Map();
  const storage = { setItem(k, v) {
    if (v.length > 2000) { const e = new Error("quota"); e.name = "QuotaExceededError"; throw e; }
    store.set(k, v);
  } };
  assert.equal(m.saveProjectToSessionStorage(storage, data), true);
  assert.equal(JSON.parse(store.get("currentProject")).fileId, "file-1");
});

check("save returns false, never throws, when storage always fails", () => {
  const storage = { setItem() { throw new Error("denied"); } };
  assert.equal(m.saveProjectToSessionStorage(storage, bigProject()), false);
});

check("year options run current year down to 1990", () => {
  const years = m.vehicleYearOptions(new Date("2026-12-24T00:00:00"));
  assert.equal(years[0].value, "2026");
  assert.equal(years[years.length - 1].value, "1990");
  assert.ok(years.some((y) => y.value === "2016"), "Golf 7 years selectable");
});

console.log(`${passed} passed`);
