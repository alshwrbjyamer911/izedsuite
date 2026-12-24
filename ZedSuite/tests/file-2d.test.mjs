// WinOLS-like 2D tests. Run: node tests/file-2d.test.mjs
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";
const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(here, "../src/lib/file-2d.ts"), "utf8");
const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText;
const tmp = join(mkdtempSync(join(tmpdir(), "file2d-")), "file-2d.mjs");
writeFileSync(tmp, js);
const m = await import(pathToFileURL(tmp).href);
let passed = 0; const check = (n, fn) => { fn(); passed++; console.log(`ok - ${n}`); };

check("decode 8b/16b hilo/lohi + out of range", () => {
  const d = [0x12, 0x34, 0xff];
  assert.equal(m.decodeValue(d, 0, "8b", "lohi"), 0x12);
  assert.equal(m.decodeValue(d, 0, "16b", "hilo"), 0x1234);
  assert.equal(m.decodeValue(d, 0, "16b", "lohi"), 0x3412);
  assert.equal(m.decodeValue(d, 99, "16b", "lohi"), 0);
  assert.equal(m.decodeValue(d, 2, "16b", "hilo"), 0xff00);
});
check("clamp/zoom/centre window", () => {
  assert.deepEqual(m.clampWindow({ start: -5, span: 10 }, 1000), { start: 0, span: 16 });
  assert.deepEqual(m.clampWindow({ start: 9999, span: 100 }, 1000), { start: 900, span: 100 });
  const z = m.zoomWindow({ start: 400, span: 200 }, 10000, 0.5);
  assert.equal(z.span, 100); assert.equal(z.start, 450);
  assert.equal(m.centreWindow({ start: 0, span: 100 }, 10000, 1000).start, 950);
  assert.equal(m.addressAtFraction({ start: 100, span: 101 }, 0.5), 150);
});
check("map boxes in window + selected", () => {
  const boxes = m.mapBoxesInWindow(
    [{ name: "A", address: 100, size: 50 }, { name: "B", address: 5000, size: 10 }, { name: "C", address: 180, size: 100 }],
    { start: 100, span: 100 }, 100);
  assert.equal(boxes.length, 2);
  assert.equal(boxes[0].selected, true); assert.equal(boxes[0].left, 0);
  assert.ok(boxes[1].width > 0);
});
check("defined map colours: coloured fill, deterministic, selected red", () => {
  const a = m.definedMapColors(0x1a343a, false, true);
  const b = m.definedMapColors(0x1a343a, false, true);
  assert.deepEqual(a, b);
  assert.ok(a.fill.startsWith("hsla(") && a.fill.includes("0.30"), "coloured translucent fill inside rectangle");
  assert.ok(a.stroke.startsWith("hsl("));
  const dark = m.definedMapColors(0x1a343a, false, false);
  assert.notEqual(dark.fill, a.fill);
  const sel = m.definedMapColors(0x1a343a, true, true);
  assert.equal(sel.stroke, "#dc2626");
  assert.ok(sel.fill.includes("220,38,38"));
  // Adjacent defined maps get distinguishable colours.
  assert.notEqual(m.definedMapColors(1000, false, true).fill, m.definedMapColors(1001, false, true).fill);
});
check("decimate keeps envelope, large file fast shape", () => {
  const d = new Array(4194304).fill(0); d[2000000] = 0xff; d[2000001] = 0xff;
  const cols = m.decimateWindow(d, { start: 0, span: d.length }, "16b", "lohi", 800);
  assert.equal(cols.length, 800);
  assert.ok(Math.max(...cols.map(c => c.max)) === 65535);
});
check("canShow2D: table+curve yes, scalar/empty no", () => {
  assert.equal(m.canShow2D([[1,2],[3,4]]), true);
  assert.equal(m.canShow2D([[1,2,3]]), true);
  assert.equal(m.canShow2D([[5]]), false);
  assert.equal(m.canShow2D([]), false);
});
check("traces: 12x12 one line per row, legend order, curve single red", () => {
  const vals = Array.from({length:12},(_,r)=>Array.from({length:12},(_,c)=>r*12+c));
  const tr = m.buildMap2DTraces(vals, vals[0].map(String), vals.map((_,r)=>String(500+r*500)), "Driver wish");
  assert.equal(tr.length, 12); assert.equal(tr[0].name, "500"); assert.equal(tr[11].name, "6000");
  assert.notEqual(tr[0].color, tr[1].color);
  const curve = m.buildMap2DTraces([[0,10,20]], ["0","1","2"], ["0"], "Curve");
  assert.equal(curve.length, 1); assert.equal(curve[0].color, "#dc2626");
  const neg = m.buildMap2DTraces([[-5,0],[0,-9]], ["a","b"], ["x","y"], "N");
  assert.equal(neg[1].y[1], -9);
  assert.deepEqual(m.buildMap2DTraces([[0,0],[0,0]], ["a","b"], ["x","y"], "Z").map(t=>t.y), [[0,0],[0,0]]);
});
check("viewer + gate wired in source", () => {
  const mv = readFileSync(join(here, "../src/components/map-viewer.tsx"), "utf8");
  assert.ok(mv.includes("canShow2DValues(displayMapValues)"));
  assert.ok(!mv.includes('if (newMode === "2d" && !isSingleLineMap)'));
  assert.ok(mv.includes("data={map2DTraces}"));
  const ed = readFileSync(join(here, "../src/app/editor/page.tsx"), "utf8");
  assert.ok(ed.includes("File2DViewer") && ed.includes("hexdump-2d-toggle"));
  const fv = readFileSync(join(here, "../src/components/file-2d-viewer.tsx"), "utf8");
  assert.ok(fv.includes('type="range"') && fv.includes("Cursor:"));
  assert.ok(fv.includes("definedMapColors(b.address, b.selected, light)"), "defined maps coloured in viewer");
  assert.ok(!fv.includes("grey map box"), "no grey-box wording left");
});
console.log(`\n${passed} passed`);
