// IZSuite step 2 — browser definition import tests.
// Run from ZedSuite/:  node tests/iz-imports.test.mjs
// Transpiles src/lib/local/iz-imports.ts with the project's typescript
// package (the module is dependency-free) and exercises the parsers.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(here, "../src/lib/local/iz-imports.ts"), "utf8");
const js = ts.transpileModule(src, {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
}).outputText;
const tmp = join(mkdtempSync(join(tmpdir(), "iz-imports-")), "iz-imports.mjs");
writeFileSync(tmp, js);
const { parseIzDefinitions } = await import(pathToFileURL(tmp).href);

const enc = (s) => new TextEncoder().encode(s);
let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log(`ok - ${name}`); };

const A2L = `
/begin RECORD_LAYOUT RL_UWORD
  FNC_VALUES 1 UWORD COLUMN_DIR DIRECT
/end RECORD_LAYOUT
/begin RECORD_LAYOUT RL_FLOAT
  FNC_VALUES 1 FLOAT32_IEEE COLUMN_DIR DIRECT
/end RECORD_LAYOUT
/begin COMPU_METHOD CM_PCT "pct" RAT_FUNC "%6.2" "%"
  COEFFS 0 256 0 0 0 1
/end COMPU_METHOD
/begin AXIS_PTS AX_RPM "rpm" 0x80001000 NO_INPUT_QUANTITY RL_UWORD 0 CM_PCT 4 0 8000
/end AXIS_PTS
/begin CHARACTERISTIC KF_TEST "pedal test" MAP 0x80002000 RL_UWORD 0 CM_PCT
  /begin AXIS_DESCR STD_AXIS AX_RPM CM_PCT 4 0 8000
  /end AXIS_DESCR
  /begin AXIS_DESCR STD_AXIS NO_INPUT_QUANTITY CM_PCT 3 0 100
  /end AXIS_DESCR
  MATRIX_DIM 4 3
/end CHARACTERISTIC
/begin CHARACTERISTIC KL_FLOAT "float" CURVE 0x80003000 RL_FLOAT 0 CM_PCT
  MATRIX_DIM 4 1
/end CHARACTERISTIC
/begin CHARACTERISTIC C_SCALAR "scalar" VALUE 0x80004000 RL_UWORD 0 CM_PCT
/end CHARACTERISTIC
`;

check("A2L: MAP rebased/scaled, float+VALUE skipped with counts", () => {
  const out = parseIzDefinitions(enc(A2L), "test.a2l", 0x10000);
  assert.equal(out.format, "A2L");
  assert.equal(out.total_maps, 1);
  const m = out.maps[0];
  assert.equal(m.name, "KF_TEST");
  assert.equal(m.address, 0x2000);
  assert.deepEqual(m.dimensions, { TwoDimensional: { rows: 3, cols: 4 } });
  assert.equal(m.size, 24);
  assert.equal(m.data_type, "UInt16");
  assert.equal(m.correction_factor, 1 / 256);
  assert.equal(m.x_axis_address, 0x1000);
  assert.equal(m.external_source, "A2L");
  assert.equal(out.skipped.dtype_f32_not_editable_in_editor, 1);
  assert.equal(out.skipped.value_scalar_not_included, 1);
  assert.equal(out.byte_order, "lohi");
});

check("DCM: overlay entries only, no address-0 maps", () => {
  const dcm = "KENNFELD KF_TEST 3 x 4\n  WERT 0 10 20 30\n  WERT 40 50 60 70\nEND\n" +
    "KENNLINIE KL_ONLY 2\n  WERT 1.5 2.5\nEND\n";
  const out = parseIzDefinitions(enc(dcm), "test.dcm", 0x10000);
  assert.equal(out.format, "DCM");
  assert.equal(out.maps.length, 0);
  assert.equal(out.overlay.length, 2);
  assert.deepEqual(out.overlay[0].values, [0, 10, 20, 30, 40, 50, 60, 70]);
  assert.equal(out.overlay[0].rows, 3);
  assert.equal(out.overlay[0].cols, 4);
});

check("KP text: candidates deduped, flagged size unknown", () => {
  const kp = "; comment\nKF_TEST 0x00002000\nKL_CURVE 0x00002100 note\nKF_TEST 0x00002000\n";
  const out = parseIzDefinitions(enc(kp), "pack.kp", 0x10000);
  assert.equal(out.format, "KP");
  assert.deepEqual(out.maps.map((m) => m.name), ["KF_TEST", "KL_CURVE"]);
  assert.match(out.maps[0].description, /size\/scaling not decoded/);
});

check("Power KP: grouped exact definitions under Power KP root", () => {
  const kp = "; IZSuite-Power-KP: 1\n[01 Driver Wish]\n" +
    '"KF_PEDAL" 0x2000 rows=12 cols=16 dtype=u16 endian=big factor=0.5 offset=-1 unit="%" ' +
    'xaddr=0x1000 xfactor=1 xoffset=0 xlabel="rpm" yaddr=0x1100 yfactor=0.1 yoffset=0 ylabel="pedal" ' +
    'description="Street: Driver Wish | Confidence: defined"\n' +
    "[02 Torque Limiters]\n" +
    '"KL_TQ" 0x3000 rows=1 cols=8 dtype=i16 endian=little factor=1 offset=0 unit="Nm" description="limiter"\n';
  const out = parseIzDefinitions(enc(kp), "Power Golf.kp", 0x10000);
  assert.equal(out.format, "Power KP");
  assert.equal(out.total_maps, 2);
  assert.equal(out.maps[0].external_source, "Power KP");
  assert.equal(out.maps[0].category, "01 Driver Wish");
  assert.deepEqual(out.maps[0].dimensions, { TwoDimensional: { rows: 12, cols: 16 } });
  assert.equal(out.maps[0].correction_factor, 0.5);
  assert.equal(out.maps[0].x_axis_address, 0x1000);
  assert.equal(out.maps[0].x_label, "rpm");
  assert.equal(out.maps[1].category, "02 Torque Limiters");
  assert.equal(out.maps[1].data_type, "Int16");
  assert.equal(out.maps[1].is_little_endian, true);
});

check("JSON flat-key mappack: eHiLo, $ addresses, outside-ROM skipped", () => {
  const pack = JSON.stringify({ maps: [
    { Name: "Boost target", FolderName: "Turbo", DataOrg: "eHiLo", bSigned: "0",
      Columns: "16", Rows: "12", "Fieldvalues.Unit": "mbar",
      "Fieldvalues.Factor": "0.1", "Fieldvalues.Offset": "0",
      "Fieldvalues.StartAddr.Cpu": "$2000",
      "AxisX.Name": "RPM", "AxisX.Factor": "1", "AxisX.DataAddr.Cpu": "$1000",
      "AxisY.Name": "IQ", "AxisY.Factor": "0.01", "AxisY.DataAddr.Cpu": "$1100" },
    { Name: "Outside", DataOrg: "eLoHi", Columns: "16", Rows: "16",
      "Fieldvalues.StartAddr.Cpu": "$FFFF00" },
  ]});
  const out = parseIzDefinitions(enc(pack), "pack.json", 0x10000);
  assert.equal(out.total_maps, 1);
  const m = out.maps[0];
  assert.equal(m.address, 0x2000);
  assert.deepEqual(m.dimensions, { TwoDimensional: { rows: 12, cols: 16 } });
  assert.equal(m.is_little_endian, undefined);
  assert.equal(m.x_axis_address, 0x1000);
  assert.equal(out.skipped.outside_rom, 1);
  assert.equal(out.byte_order, "hilo");
});

check("JSON DetectedMap list (iz_convert.py output) passes through", () => {
  const defs = JSON.stringify({
    success: true, format: "OLS", byte_order: "lohi", total_maps: 1,
    maps: [{ name: "KF_PEDAL_2", address: 1717306, size: 288,
      dimensions: { TwoDimensional: { rows: 12, cols: 12 } },
      data_type: "UInt16", correction_factor: 0.00390625, offset: 0,
      is_little_endian: true, external_source: "OLS",
      x_axis_values: [0, 5.078125], y_axis_values: [500, 700] }],
  });
  const out = parseIzDefinitions(enc(defs), "n20.definitions.json", 4194300);
  assert.equal(out.format, "OLS");
  assert.equal(out.total_maps, 1);
  assert.equal(out.maps[0].name, "KF_PEDAL_2");
  assert.equal(out.maps[0].address, 1717306);
  assert.equal(out.byte_order, "lohi");
});

check("binary .ols container: clear error pointing at the converter", () => {
  const bin = new Uint8Array([0x00, 0x01, 0x02, 0x03, 0xff, 0xfe, 0x00, 0x10]);
  assert.throws(
    () => parseIzDefinitions(bin, "project.ols", 0x10000),
    /iz_convert\.py/
  );
});

check("A2L DAMOS multiline: AXIS_DESCR dims, AXIS_PTS_REF, COEFFS inverse", () => {
  // Shape of a real Bosch DAMOS A2L (Jetta MED17 KFZW): every field on
  // its own line, no MATRIX_DIM, dimensions = AXIS_DESCR max points.
  const dam = `
/begin RECORD_LAYOUT GkfWSb
    FNC_VALUES        1 SBYTE COLUMN_DIR DIRECT
/end RECORD_LAYOUT
/begin COMPU_METHOD
    zw_sb_q0p75
    ""
    RAT_FUNC
    "%6.3"
    "Grad KW"
    COEFFS 0 255 0 0 0 191.25
/end COMPU_METHOD
/begin COMPU_METHOD
    nmot_uw_q0p25
    ""
    RAT_FUNC
    "%6.3"
    "1/min"
    COEFFS 0 1 0 0 0 0.25
/end COMPU_METHOD
/begin AXIS_PTS
    SNM16ZWGUW
    "rpm axis"
    0x800534B6
    nmot_w
    SstAUwSstUw
    16383.75
    nmot_uw_q0p25
    16
    0.00
    16383.75
/end AXIS_PTS
/begin CHARACTERISTIC
    KFZW
    "ignition map"
    MAP
    0x800533F4
    GkfWSb
    191.3
    zw_sb_q0p75
    -96.00
    95.25
    /begin AXIS_DESCR
        COM_AXIS
        nmot_w
        nmot_uw_q0p25
        16
        0.00
        16383.75
        AXIS_PTS_REF SNM16ZWGUW
    /end AXIS_DESCR
    /begin AXIS_DESCR
        COM_AXIS
        rlzwgru_w
        rel_q0p02344
        12
        0.00
        1535.977
    /end AXIS_DESCR
/end CHARACTERISTIC
`;
  const out = parseIzDefinitions(enc(dam), "jetta.a2l", 0x200000);
  assert.equal(out.total_maps, 1);
  const m = out.maps[0];
  assert.equal(m.name, "KFZW");
  assert.deepEqual(m.dimensions, { TwoDimensional: { rows: 12, cols: 16 } });
  assert.equal(m.data_type, "Int8");
  assert.equal(m.correction_factor, 0.75);
  assert.equal(m.x_axis_address, 0x534b6);
  assert.equal(m.x_axis_correction, 0.25);
});

console.log(`\n${passed} iz-imports tests passed`);
