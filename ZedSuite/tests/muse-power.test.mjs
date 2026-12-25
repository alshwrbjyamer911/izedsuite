// Muse Power Markdown request: every map listed, grouped instructions.
// Run: node tests/muse-power.test.mjs
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";
const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(here, "../src/lib/muse-power.ts"), "utf8");
const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText;
const tmp = join(mkdtempSync(join(tmpdir(), "muse-power-")), "muse-power.mjs");
writeFileSync(tmp, js);
const m = await import(pathToFileURL(tmp).href);
let passed = 0; const check = (n, fn) => { fn(); passed++; console.log(`ok - ${n}`); };

const maps = Array.from({ length: 6842 }, (_, i) => ({
  name: `Map_${i}`, address: 0x100000 + i * 16, size: 32,
  dimensions: { TwoDimensional: { rows: 12, cols: 16 } },
  unit: "%", x_label: "rpm", y_label: "load", category: "Torque",
  description: i === 0 ? "pipe | here" : "",
}));
const md = m.buildMusePowerMarkdown(
  { project_name: "Golf 7 R Damos SC800H5100000 DAMOS B C OLS new", maps_source: "ols", ecu_type: "Simos 18" },
  maps,
);

check("lists every one of 6,842 maps", () => {
  assert.equal((md.match(/^\| \d+ \| Map_/gm) || []).length, 6842);
  assert.ok(md.includes("Map_6841"));
});
check("grouped sequence + safety instructions present", () => {
  for (const g of ["Driver Wish", "Torque Limiters", "Air / Boost", "Fuel / Lambda / Rail", "Ignition / Knock", "Cam / VVT", "Rev / Vmax", "NOT FOUND", "checksum/RSA/CVN", "RON 92/95"])
    assert.ok(md.includes(g), g);
});
check("address hex, dims, pipe escaped", () => {
  assert.ok(md.includes("0x100000"));
  assert.ok(md.includes("16x12"));
  assert.ok(md.includes("pipe \\| here"));
});
console.log(`${passed} passed`);

const reply = "Steps...\n```izsuite-power-kp\n" + JSON.stringify({ maps: [
  { name: "Map_1", address: "0x100010", group: "01 Driver Wish", street_name: "Driver Wish", confidence: "defined", note: "pedal" },
  { name: "Invented", address: "0x999999", group: "02 Torque Limiters" },
  { name: "Map_2", address: "0x100020", group: "02 Torque Limiters" },
]}) + "\n```";
const rich = maps.map((x, i) => i < 3 ? { ...x, data_type: "UInt16", correction_factor: 0.5, offset: -1,
  x_axis_address: 0x9000, y_axis_address: 0x9100, x_axis_correction: 1, y_axis_correction: 0.1 } : x);
check("KP selections validated, invented map dropped", () => {
  const sel = m.parseMusePowerSelections(reply, rich);
  assert.deepEqual(sel.map((s) => s.map.name), ["Map_1", "Map_2"]);
  assert.equal(sel[0].group, "01 Driver Wish");
  const kp = m.buildMusePowerKp({ project_name: "Golf 7 R", byte_order: "hilo" }, sel);
  assert.match(kp, /IZSuite-Power-KP: 1/);
  assert.match(kp, /\[01 Driver Wish\]/);
  // Street-tuner name is the MAIN name; OEM vendor name small in description.
  assert.match(kp, /"Driver Wish" 0x100010 rows=12 cols=16 dtype=u16 endian=big factor=0.5/);
  assert.match(kp, /description="OEM: Map_1 \| Confidence: defined \| pedal"/);
  assert.doesNotMatch(kp, /^"Map_1"/m);
  // No street name -> group street label as main name, OEM in description.
  assert.match(kp, /"Torque Limiters Map" 0x100020/);
  assert.match(kp, /description="OEM: Map_2"/);
  assert.equal(m.musePowerKpFileName({ project_name: "Golf 7 R" }), "Power Golf 7 R.kp");
});
console.log(`${passed} passed (incl. KP)`);
