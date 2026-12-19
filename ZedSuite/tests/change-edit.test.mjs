// WinOLS "Change by edit" + "Interpolate" tests.
// Run from ZedSuite/:  node tests/change-edit.test.mjs
// Transpiles src/lib/change-edit.ts with the project's typescript
// package (the module is dependency-free) and exercises the pure helpers.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(here, "../src/lib/change-edit.ts"), "utf8");
const js = ts.transpileModule(src, {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
}).outputText;
const tmp = join(mkdtempSync(join(tmpdir(), "change-edit-")), "change-edit.mjs");
writeFileSync(tmp, js);
const { byEditDelta, applyByEdit, interpolateSelection, parseByEditInput, winolsByEditDelta, applyWinolsByEdit, parseByEditField } =
  await import(pathToFileURL(tmp).href);

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log(`ok - ${name}`); };
const close = (actual, expected, msg) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${msg ?? ""} expected ${expected}, got ${actual}`);

const PTS = { tl: 30, tr: 40, centre: 22, bl: 0, br: 5 };

check("byEditDelta: corners and centre are exact (5x5)", () => {
  close(byEditDelta(0, 0, 5, 5, PTS), 30, "tl");
  close(byEditDelta(0, 4, 5, 5, PTS), 40, "tr");
  close(byEditDelta(4, 0, 5, 5, PTS), 0, "bl");
  close(byEditDelta(4, 4, 5, 5, PTS), 5, "br");
  close(byEditDelta(2, 2, 5, 5, PTS), 22, "centre");
});

check("byEditDelta: edges are pure corner interpolation (centre does not leak)", () => {
  close(byEditDelta(0, 2, 5, 5, PTS), 35, "top edge midpoint");
  close(byEditDelta(4, 2, 5, 5, PTS), 2.5, "bottom edge midpoint");
  close(byEditDelta(2, 0, 5, 5, PTS), 15, "left edge midpoint");
  close(byEditDelta(2, 4, 5, 5, PTS), 22.5, "right edge midpoint");
});

check("byEditDelta: centre pulls the interior (parabolic weight)", () => {
  const pull = { tl: 0, tr: 0, centre: 100, bl: 0, br: 0 };
  close(byEditDelta(2, 2, 5, 5, pull), 100, "centre cell");
  close(byEditDelta(1, 2, 5, 5, pull), 75, "one row above centre");
  close(byEditDelta(1, 1, 5, 5, pull), 56.25, "diagonal interior");
  close(byEditDelta(0, 2, 5, 5, pull), 0, "edge untouched");
});

check("byEditDelta: centre = corner mean reproduces plain bilinear", () => {
  const flat = { tl: 0, tr: 10, centre: 15, bl: 20, br: 30 };
  close(byEditDelta(1, 1, 5, 5, flat), 7.5);
  close(byEditDelta(3, 2, 5, 5, flat), 20);
});

check("byEditDelta: degenerate selections (1x1, 1 row, 1 col, 2 rows)", () => {
  close(byEditDelta(0, 0, 1, 1, PTS), 22, "1x1 is the centre");
  // 1 row passes through the centre: ends are the left/right corner means
  close(byEditDelta(0, 0, 1, 5, PTS), 15, "1-row left end");
  close(byEditDelta(0, 4, 1, 5, PTS), 22.5, "1-row right end");
  close(byEditDelta(0, 2, 1, 5, PTS), 22, "1-row middle is the centre");
  close(byEditDelta(0, 0, 5, 1, PTS), 35, "1-col top end");
  close(byEditDelta(4, 0, 5, 1, PTS), 2.5, "1-col bottom end");
  close(byEditDelta(2, 0, 5, 1, PTS), 22, "1-col middle is the centre");
  // 2 rows: no interior, centre has no effect
  close(byEditDelta(0, 2, 2, 5, PTS), 35, "2-row top middle");
  close(byEditDelta(1, 2, 2, 5, PTS), 2.5, "2-row bottom middle");
  // out-of-range indices clamp to the border
  close(byEditDelta(-3, 99, 5, 5, PTS), 40, "clamped to tr");
});

check("applyByEdit: percent and absolute, both signs", () => {
  close(applyByEdit(200, 30, "percent"), 260);
  close(applyByEdit(200, -25, "percent"), 150);
  close(applyByEdit(200, 30, "absolute"), 230);
  close(applyByEdit(200, -30, "absolute"), 170);
  close(applyByEdit(0, 30, "percent"), 0);
});

check("interpolateSelection: 3x3 interior from border, border unchanged, input intact", () => {
  const grid = [
    [0, 10, 20],
    [10, 999, 30],
    [20, 30, 40],
  ];
  const out = interpolateSelection(grid);
  assert.deepEqual(out, [
    [0, 10, 20],
    [10, 20, 30],
    [20, 30, 40],
  ]);
  assert.equal(grid[1][1], 999, "input not mutated");
});

check("interpolateSelection: non-planar border averages row/column interpolation", () => {
  const out = interpolateSelection([
    [0, 100, 0],
    [0, 999, 0],
    [0, 0, 0],
  ]);
  // horizontal: between left/right mids (0,0) -> 0; vertical: between
  // top/bottom mids (100,0) -> 50; average 25
  close(out[1][1], 25);
  assert.deepEqual(out[0], [0, 100, 0], "top border unchanged");
});

check("interpolateSelection: planar 5x5 field is reproduced exactly", () => {
  const planar = (r, c) => 3 + 2 * c + 5 * r;
  const grid = Array.from({ length: 5 }, (_, r) =>
    Array.from({ length: 5 }, (_, c) => (r === 0 || c === 0 || r === 4 || c === 4 ? planar(r, c) : 999)));
  const out = interpolateSelection(grid);
  for (let r = 0; r < 5; r++)
    for (let c = 0; c < 5; c++) close(out[r][c], planar(r, c), `(${r},${c})`);
});

check("interpolateSelection: 1 row / 1 col / 2 rows / 2 cols are linear between ends", () => {
  assert.deepEqual(interpolateSelection([[0, 999, 999, 30]]), [[0, 10, 20, 30]]);
  assert.deepEqual(interpolateSelection([[0], [999], [999], [30]]), [[0], [10], [20], [30]]);
  assert.deepEqual(
    interpolateSelection([[0, 999, 20], [10, 999, 30]]),
    [[0, 10, 20], [10, 20, 30]]
  );
  assert.deepEqual(
    interpolateSelection([[0, 10], [999, 999], [20, 30]]),
    [[0, 10], [10, 20], [20, 30]]
  );
});

check("interpolateSelection: 2x2 and smaller unchanged (copied)", () => {
  const grid = [[1, 2], [3, 4]];
  const out = interpolateSelection(grid);
  assert.deepEqual(out, grid);
  assert.notEqual(out, grid, "returns a copy");
  assert.deepEqual(interpolateSelection([]), []);
  assert.deepEqual(interpolateSelection([[7]]), [[7]]);
});

check("parseByEditInput: five numbers, percent by default", () => {
  assert.deepEqual(parseByEditInput("30,40,22,0,5"), { points: PTS, mode: "percent" });
  assert.deepEqual(parseByEditInput(" 30, 40, 22, 0, 5 "), { points: PTS, mode: "percent" });
  assert.deepEqual(parseByEditInput("30;40;22;0;5"), { points: PTS, mode: "percent" });
  assert.deepEqual(parseByEditInput("30 40 22 0 5"), { points: PTS, mode: "percent" });
});

check("parseByEditInput: % suffix and a suffix select the mode", () => {
  assert.deepEqual(parseByEditInput("30,40,22,0,5%"), { points: PTS, mode: "percent" });
  assert.deepEqual(parseByEditInput("30%,40%,22%,0%,5%"), { points: PTS, mode: "percent" });
  assert.deepEqual(parseByEditInput("30,40,22,0,5a"), { points: PTS, mode: "absolute" });
  assert.deepEqual(parseByEditInput("30,40,22,0,5A"), { points: PTS, mode: "absolute" });
});

check("parseByEditInput: signs and dot decimals", () => {
  assert.deepEqual(parseByEditInput("-5,2.5,0,0,+10"), {
    points: { tl: -5, tr: 2.5, centre: 0, bl: 0, br: 10 },
    mode: "percent",
  });
  assert.deepEqual(parseByEditInput(".5,0,0,0,0a"), {
    points: { tl: 0.5, tr: 0, centre: 0, bl: 0, br: 0 },
    mode: "absolute",
  });
});

check("parseByEditInput: rejects malformed input", () => {
  for (const bad of [
    "", "   ", "30,40,22,0", "30,40,22,0,5,6", "30,40,22,0,x",
    "30,40,22,0,5%a", "30%,40,22,0,5a", "0x10,0,0,0,0", "1e2,0,0,0,0",
    "30,40,22,0,5b", "%", "a", "30,,40,22,0",
  ]) {
    assert.equal(parseByEditInput(bad), null, JSON.stringify(bad));
  }
});

check("winols: manual example TL0 TR2 All0 BL2 BR3 addition", () => {
  const p={tl:0,tr:2,all:0,bl:2,br:3};
  close(winolsByEditDelta(0,0,5,5,p),0,"tl"); close(winolsByEditDelta(0,4,5,5,p),2,"tr");
  close(winolsByEditDelta(4,0,5,5,p),2,"bl"); close(winolsByEditDelta(4,4,5,5,p),3,"br");
  close(winolsByEditDelta(2,2,5,5,p),1.75,"centre = corner mean");
  close(winolsByEditDelta(0,2,5,5,p),1,"top edge midpoint");
});
check("winols: All values is uniform base on every cell", () => {
  const p={tl:0,tr:0,all:10,bl:0,br:0};
  for(const [r,c] of [[0,0],[0,4],[2,2],[4,4],[1,3]]) close(winolsByEditDelta(r,c,5,5,p),10);
  const q={tl:0,tr:2,all:10,bl:2,br:3};
  close(winolsByEditDelta(0,0,5,5,q),10); close(winolsByEditDelta(4,4,5,5,q),13);
});
check("winols: degenerate 1x1 / 1 row (TOP edge) / 1 col (LEFT edge)", () => {
  const p={tl:0,tr:10,all:5,bl:20,br:30};
  close(winolsByEditDelta(0,0,1,1,p),5,"1x1 all+tl");
  // one-line curve: top fields adjust FULLY, bottom never dilutes
  close(winolsByEditDelta(0,0,1,5,p),5,"1row left = all+tl");
  close(winolsByEditDelta(0,4,1,5,p),15,"1row right = all+tr");
  close(winolsByEditDelta(0,2,1,5,p),10,"1row middle = all+5");
  // one column: left fields adjust fully, right never dilutes
  close(winolsByEditDelta(0,0,5,1,p),5,"1col top = all+tl");
  close(winolsByEditDelta(4,0,5,1,p),25,"1col bottom = all+bl");
});
check("winols: 1-line curve top-only ramp 0..10 (Amer 2026-12-19)", () => {
  const p={tl:0,tr:10,all:0,bl:0,br:0};
  [0,2.5,5,7.5,10].forEach((want,c)=>close(winolsByEditDelta(0,c,1,5,p),want,`line col ${c}`));
});
check("winols: 5x3 square TL0 TR10 BL0 BR10 ramps 0..10 each row", () => {
  const p={tl:0,tr:10,all:0,bl:0,br:10};
  for(let r=0;r<3;r++) [0,2.5,5,7.5,10].forEach((want,c)=>
    close(winolsByEditDelta(r,c,3,5,p),want,`5x3 r${r}c${c}`));
  const q={tl:0,tr:0,all:0,bl:10,br:10}; // vertical ramp over 3 rows
  [0,5,10].forEach((want,r)=>close(winolsByEditDelta(r,2,3,5,q),want,`5x3 vert r${r}`));
});
check("winols: addition vs percentage, original base", () => {
  close(applyWinolsByEdit(200,10,"addition"),210);
  close(applyWinolsByEdit(200,10,"percentage"),220);
  close(applyWinolsByEdit(200,-10,"percentage"),180);
  // original source: base is original even if current was edited to 999
  close(applyWinolsByEdit(135,5,"percentage"),141.75);
});
check("parseByEditField: comma/dot/sign, rejects junk", () => {
  close(parseByEditField("2,5"),2.5); close(parseByEditField("-3"),-3); close(parseByEditField(" +4. "),4);
  for(const bad of ["","x","1e2","1,2,3","--1","%"]) assert.equal(parseByEditField(bad),null,bad);
});
console.log(`\n${passed} change-edit tests passed`);
