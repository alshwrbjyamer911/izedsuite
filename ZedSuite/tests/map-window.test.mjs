// WinOLS map-window layout: maximize/restore/minimize/cascade/tile/fit.
// Run: node tests/map-window.test.mjs
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";
const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(here, "../src/lib/map-window.ts"), "utf8");
const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText;
const tmp = join(mkdtempSync(join(tmpdir(), "map-window-")), "map-window.mjs");
writeFileSync(tmp, js);
const m = await import(pathToFileURL(tmp).href);
let passed = 0; const check = (n, fn) => { fn(); passed++; console.log(`ok - ${n}`); };

const bounds = { width: 1200, height: 800 };
const rect = { x: 100, y: 80, width: 500, height: 400 };

check("maximize fills workspace and saves exact restore rect", () => {
  const max = m.maximizeWindow(rect, bounds);
  assert.equal(max.state.mode, "maximized");
  assert.deepEqual(max.rect, { x: 0, y: 0, width: 1200, height: 800 });
  assert.deepEqual(max.state.restoreRect, rect);
  const restored = m.restoreWindow(max.rect, max.state, bounds);
  assert.equal(restored.state.mode, "normal");
  assert.deepEqual(restored.rect, rect);
});

check("maximize from minimized restores to pre-minimize rect, not full screen", () => {
  const min = m.minimizeWindow(rect, { mode: "normal" });
  assert.equal(min.state.mode, "minimized");
  assert.deepEqual(min.rect, rect);
  const back = m.restoreWindow(min.rect, min.state, bounds);
  assert.equal(back.state.mode, "normal");
  assert.deepEqual(back.rect, rect);
});

check("minimize while maximized then restore returns maximized", () => {
  const max = m.maximizeWindow(rect, bounds);
  const min = m.minimizeWindow(max.rect, max.state);
  assert.equal(min.state.mode, "minimized");
  assert.equal(min.state.restoreMode, "maximized");
  const back = m.restoreWindow(min.rect, min.state, bounds);
  assert.equal(back.state.mode, "maximized");
  assert.deepEqual(back.rect, { x: 0, y: 0, width: 1200, height: 800 });
  assert.deepEqual(back.state.restoreRect, rect);
});

check("cascade offsets each window and clamps inside workspace", () => {
  const rects = [rect, rect, { x: 0, y: 0, width: 1100, height: 700 }];
  const out = m.cascadeRects(rects, bounds);
  assert.deepEqual(out[0], { x: 0, y: 0, width: 500, height: 400 });
  assert.deepEqual(out[1], { x: 28, y: 28, width: 500, height: 400 });
  assert.ok(out[2].x + out[2].width <= bounds.width);
  assert.ok(out[2].y + out[2].height <= bounds.height);
});

check("tile vertical splits side by side without overlap", () => {
  const out = m.tileRects([rect, rect, rect], bounds, "vertical");
  assert.deepEqual(out.map((r) => [r.x, r.width]), [[0, 400], [400, 400], [800, 400]]);
  assert.ok(out.every((r) => r.y === 0 && r.height === 800));
});

check("tile horizontal stacks without overlap, odd sizes fill bounds", () => {
  const out = m.tileRects([rect, rect, rect], { width: 1000, height: 701 }, "horizontal");
  assert.deepEqual(out.map((r) => [r.y, r.height]), [[0, 234], [234, 233], [467, 234]]);
  assert.ok(out.every((r) => r.x === 0 && r.width === 1000));
  assert.deepEqual(m.tileRects([], bounds, "vertical"), []);
});

check("fit clamps oversized content and keeps window inside", () => {
  const fitted = m.fitRect({ x: 900, y: 700, width: 300, height: 200 }, { width: 2000, height: 100 }, bounds);
  assert.deepEqual(fitted, { x: 0, y: 700, width: 1200, height: 100 });
  const small = m.fitRect(rect, { width: 320, height: 240 }, bounds);
  assert.deepEqual(small, { x: 100, y: 80, width: 320, height: 240 });
});

check("view cycle respects available modes both directions", () => {
  assert.equal(m.cycleViewMode("text", ["text", "2d", "3d"], 1), "2d");
  assert.equal(m.cycleViewMode("3d", ["text", "2d", "3d"], 1), "text");
  assert.equal(m.cycleViewMode("text", ["text", "3d"], -1), "3d");
  assert.equal(m.cycleViewMode("2d", ["text"], 1), "text");
  assert.equal(m.cycleViewMode("text", [], 1), "text");
});

check("close-all clears window state for closed maps only", () => {
  const states = new Map([[1, { mode: "maximized" }], [2, { mode: "minimized" }], [3, { mode: "normal" }]]);
  const out = m.clearWindowStates(states, [1, 2]);
  assert.deepEqual([...out.keys()], [3]);
  assert.equal(states.size, 3, "input not mutated");
});

check("editor + viewer wiring present", () => {
  const page = readFileSync(join(here, "../src/app/editor/page.tsx"), "utf8");
  const viewer = readFileSync(join(here, "../src/components/map-viewer.tsx"), "utf8");
  for (const needle of ["mapWindowStates", "handleToggleMaximizeMap", "handleMinimizeMap", "handleCascadeMapWindows", "handleTileMapWindows", "handleFitMapWindow", "handleCloseAllMapWindows", "showMapWindowList", "data-testid=\"map-minimized-bar\"", "data-testid=\"map-window-list\""]) {
    assert.ok(page.includes(needle), `page missing ${needle}`);
  }
  for (const needle of ["onToggleMaximize", "onMinimize", "windowMaximized", "data-testid=\"map-window-maximize\"", "data-testid=\"map-window-minimize\"", "data-testid=\"map-window-properties\"", "cycleViewMode"]) {
    assert.ok(viewer.includes(needle), `viewer missing ${needle}`);
  }
});

console.log(`map-window: ${passed}/10 passed`);
