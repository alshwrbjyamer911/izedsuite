# IZSuite — WinOLS "Change by edit" Dialog: Implementation Plan

Status: PLAN ONLY (2026-12-19). Implement after Amer approves this plan.
Rule kept: add/integrate only, never touch base code; old MyZSuite untouched.

## 1. What exists today (verified in code)
- Toolbar dropdown operation "By edit" + one text box `30,40,22,0,5`
  (% default, suffix `a` = absolute) + Zap button
  (`src/components/editor-toolbar.tsx`).
- Math in `src/lib/change-edit.ts`: `byEditDelta` (bilinear corners +
  centre pull), `applyByEdit`, `parseByEditInput`; 15 unit tests pass.
- Apply path: toolbar -> `modifyCommand` in `src/app/editor/page.tsx` ->
  `src/components/map-viewer.tsx` (selection, display orientation,
  clamp, changed-cells tracking, `originalValuesRef` already present).
- Missing vs WinOLS: no dialog, no Data source, no Operation radio,
  no sliders/Scale, no Preview/realtime, no Reset/Cancel, no Edit-menu
  or right-click entry, no keyboard shortcut.

## 2. Reference: WinOLS manual section 5.15 (p.135, checked 2026-12-19)
- Dialog "Change by edit" (Menu Edit), only available with an area selected.
- Data source: Current data / Original Eprom (overwriting previous changes).
- Operation: Addition / Percentage.
- Matrix: five fields — Top left, Top right, All values (centre),
  Bottom left, Bottom right — each typed or moved with its own slider.
- Scale slider (fine..rough) sets slider sensitivity.
- Changes in realtime checkbox, Preview, Reset, OK, Cancel buttons.

## 3. Open checks BEFORE coding (do not guess)
1. Exact WinOLS math for "All values": uniform base added to the corner
   interpolation, or centre-point value? Current IZSuite centre is a
   centre-pull, which is NOT the same. Verify from manual text/example
   (TL 0, TR 2, All 0, BL 2, BR 3, Addition) and fix test vectors first.
2. Exact keyboard shortcut in the manual (research said `/`, the manual
   read said `%` — confirm on p.135; `%` may belong to Change relative).
3. Whether WinOLS remembers last dialog values between openings
   (plan assumes yes, per session; confirm or drop).

## 4. Design (new code only, integration hooks minimal)
1. New component `src/components/change-by-edit-dialog.tsx`:
   glass modal in app style (reuse `lib/modal-glass` tokens like
   power-estimate-modal; no new dependency — Radix Dialog already in
   package.json if needed, else plain overlay like existing modals).
2. Layout mirrors WinOLS: title "Change by edit"; Data source radios;
   Operation radios (Addition/Percentage); matrix grid with the five
   numeric fields in spatial position (TL TR / All / BL BR), one slider
   under each field; Scale slider; realtime checkbox;
   Preview / Reset / OK / Cancel row.
3. Dialog state owned by MapViewer (it owns selection, current values,
   original values, clamp, changed cells). Toolbar/context menu/shortcut
   only send an "open dialog" command (same timestamp-command pattern as
   `modifyCommand`, applied exactly once, fresh selection).
4. Entry points: (a) toolbar "Change by edit…" button replacing the
   by-edit text-box route (Add/Fill/Percent/Interpolate stay as-is);
   (b) right-click context menu on selected data cells;
   (c) keyboard shortcut from check 3.2, ignored while typing in inputs.
5. No selection / axis-only selection: dialog does not open; show the
   existing explanation ("Select data cells in the map first") — never
   silent, never edit axes.
6. Field input: dot or comma decimals, negatives allowed, invalid field
   = red ring + OK/Preview disabled; slider and typed value stay in sync;
   Scale changes slider step/range only, never the typed value.
7. Semantics: extend `change-edit.ts` with the verified WinOLS formula
   (check 3.1) as a new pure function; keep old functions/tests intact
   until dialog replaces the text route, then retire `parseByEditInput`
   only if nothing else uses it.
8. Data source: Current = apply on current cell values; Original =
   apply on `originalValuesRef` values, overwriting previous changes in
   the selection (changed-cells recomputed vs original, so a cell back
   at original clears its changed mark).
9. Preview/realtime: non-destructive preview overlay in MapViewer
   (preview values rendered, real values untouched); realtime checkbox
   re-previews on every field/slider change; Preview button previews
   once; Cancel/Esc/close discards preview with zero byte changes;
   OK commits exactly the previewed result once.
10. Orientation: TL/TR/BL/BR follow what Amer sees on screen
    (transpose/flip aware, same `toDisplayCoords` path as today);
    only selected cells change, holes in selection stay untouched;
    values clamped to cell type range, clamp shown in preview.
11. i18n: new keys for all dialog labels in all 7 languages in
    `src/i18n/translations.ts` (English first, others translated).
12. Remember last-used fields/operation/source/scale for the session
    (check 3.3); Reset returns fields to 0 and defaults.

## 5. Tests (baseline + new, GUI proof)
1. Unit: extend `tests/change-edit.test.mjs` — WinOLS example vectors,
   All-values semantics, Addition vs Percentage, Original vs Current
   base, 1xN / Nx1 / 1x1 selections, clamp, preview==commit equality.
2. Baseline regression: existing change-edit 15/15, iz-imports,
   ols-browser, TypeScript clean, `npm run build` OK.
3. GUI-only recorded test (mouse/cursor, no CLI/backend): open Vento
   MED17.5.2 OLS -> LDRXN drag-select -> dialog via toolbar, type
   fields, slider move, Preview, Cancel (values unchanged), reopen,
   OK, SAVE, EXPORT, diff bytes only inside selection; repeat entry via
   right-click and shortcut; DAMOS KF_PEDAL_2 second map; no-selection
   and axis-only refusal shown.
4. Replay recording in full, fix errors before reporting, report each
   error + solution; candidate only, checksum not corrected.

## 6. Order of work after approval
Checks 3.1-3.3 -> unit vectors -> dialog component -> MapViewer
preview/commit integration -> entry points -> i18n -> tests -> GUI
record -> build -> package/zip refresh (installer inside) -> report.
Nothing pushed to GitHub until the private IZSuite repo is selected
for the Muse app (still blocked, separate from this plan).
