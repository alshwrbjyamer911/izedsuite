# Change by edit + Percentage — ALL cases, ALL numbers
## Real step-by-step plan (PLAN ONLY — nothing started, Amer decides)

Amer 2026-12-19, clarified: add test cases to test **every
functionality of Change by edit and Percentage, all the cases, all
numbers**. Try real edits. **After every single edit, check what
happened in the file in the background** — is the edit exactly what
was asked? Show this plan first, step by step. Start only on "start".

## Rules that apply to EVERY case below
- GUI only for the edit itself: mouse/cursor, front-end UI, recorded.
  Never CLI/backend to make an edit.
- Background check is only for *verification*, never for editing:
  after each OK, EXPORT the .bin from the UI, then in the background
  diff it byte-by-byte against stock, decode the edited cells at
  their real addresses, and compare against the expected numbers
  computed BEFORE the edit. Changed bytes outside the selection = fail.
- Before each case: read the real base values off the grid, write
  base → expected table first, then edit. No invented bases; the
  example numbers below use known stock LDRXN 138/135/133/132/130
  and a 100.0 reference cell, re-read live before use.
- Preview must equal OK exactly, cell for cell. Cancel/Esc must
  change zero bytes (proven by export diff, not by looking).
- Number rules: `10` = +10% (×1.10). `0.10` = +0.10% (×1.001).
  `-10` = ×0.90. Expected = base × (1 + p/100).
  All values ADDS to corners. % of 0 stays 0. % on negative goes
  more negative (-10 at +10% = -11.0).
- Tolerances on display: LDRXN ±0.11, KFZW ±0.40 (0.75° raw step).
  Background raw-byte check has NO tolerance beyond one raw step.
- On any fail: stop that case, find root cause, fix, rerun the case
  from its first step, report error + solution. Never report unfixed.
- Checksum/CVN/RSA not corrected. Candidate only, do not flash.

## Preparation (steps 1–6)
1. Open IZSuite, English → Light → Start → dashboard (mouse only).
2. Open Vento MED17.5.2 OLS from UI (3,982 maps expected).
3. Confirm Ori/stock, discard any old edit in UI.
4. Recording on, cursor visible, caption states the case + numbers
   before each edit.
5. Keep a pristine stock .bin copy for background diffs (read-only).
6. Write the results table skeleton: case, base, fields typed,
   expected, preview, grid after OK, exported-file decode, bytes
   changed inside/outside. Fill one row per case, live.

## Group 1 — Opening the dialog, every way (steps 7–12)
7. No selection → toolbar "By edit…" → must refuse with explanation,
   no silent nothing. Background: export diff = 0 bytes.
8. Axis-only selection → dialog refuses / never edits axes.
   Background diff = 0.
9. Select cells → open by toolbar button. Dialog shows correct
   "N cells — WxH".
10. Close, reopen by right-click menu on the selection.
11. Close, reopen by `/` keyboard shortcut.
12. Esc closes with zero change; reopening remembers last typed
    values (session memory). Background diff = 0 after Esc.

## Group 2 — 3D map square, Percentage ramps (steps 13–24)
Map: KFZW. Each case: reset square from Original first.
13. Drag-select exactly 5×3. Read 15 bases, write expected table.
14. Case 2A horizontal ramp: Current + Percentage,
    TL 0 / TR 10 / All 0 / BL 0 / BR 10.
    Column % = 0 / 2.5 / 5 / 7.5 / 10, same all 3 rows.
    On a 40.0 base: 40.0 / 41.0 / 42.0 / 43.0 / 44.0.
    Preview check → OK = preview → SAVE → EXPORT → background:
    decode 15 cells = base×[1.000,1.025,1.050,1.075,1.100],
    0% column byte-identical, 0 bytes outside.
15. Case 2B vertical ramp: TL 0 / TR 0 / All 0 / BL 20 / BR 20.
    Row % = 0 / 10 / 20 top→bottom. Background decode same way.
16. Case 2C four different corners (true bilinear):
    TL 0 / TR 10 / All 0 / BL 20 / BR 30.
    Expected % grid:
    row1: 0 / 2.5 / 5 / 7.5 / 10
    row2: 10 / 12.5 / 15 / 17.5 / 20
    row3: 20 / 22.5 / 25 / 27.5 / 30
    On 100.0 bases: 100/102.5/105/107.5/110, then
    110/112.5/115/117.5/120, then 120/122.5/125/127.5/130.
    Preview → OK → export → background decode all 15.
17. Case 2D All alone: corners 0, All +5 → every cell ×1.05, no ramp.
18. Case 2E All + ramp: All +5 with TL0/TR10/BL0/BR10 →
    column % = 5 / 7.5 / 10 / 12.5 / 15 (All adds, not replaces).
19. Case 2F negative ramp: TL -10 / TR 10 / All 0 / BL -10 / BR 10 →
    column % = -10 / -5 / 0 / +5 / +10. Middle column unchanged bytes.
20. Case 2G decimal: All +2.5 → ×1.025 every cell.
21. Case 2H tiny: All +0.10 → ×1.001 (proves 0.10 is not 10%).
22. Case 2I zero: all fields 0 → OK changes 0 bytes in background.
23. Case 2J clamp: All +500 on high cells → values clamp at cell
    type max, preview shows the clamp, background raw = max, no wrap.
24. Case 2K zero/negative bases: % on a 0 cell stays 0; % on a
    negative KFZW cell: -10.0 at +10% = -11.0 (more negative).

## Group 3 — 2D line/curve, same cases (steps 25–32)
Map: LDRXN one line, bases 138 / 135 / 133 / 132 / 130 (re-read live).
25. Drag-select 5 cells. Dialog "5×1", BL/BR disabled (line = TOP).
26. Case 3A same as 2A: TL 0 / TR 10 / All 0 →
    138.0 / 138.4 / 139.7 / 141.9 / 143.0 (full ramp, NOT half;
    last cell ~136.5 = half-dilution bug back = fail).
    Export → background decode 5 cells, first cell byte-identical.
27. Case 3B All +5 alone → 144.9 / 141.8 / 139.7 / 138.6 / 136.5.
28. Case 3C All +5 + ramp 0→10 → % 5/7.5/10/12.5/15 →
    144.9 / 145.1 / 146.3 / 148.5 / 149.5.
29. Case 3D negative: TL -10 / TR 10 / All 0 → % -10/-5/0/5/10 →
    124.2 / 128.3 / 133.0 / 138.6 / 143.0.
30. Case 3E reverse ramp: TL 10 / TR 0 → % 10/7.5/5/2.5/0.
31. Case 3F one column (vertical line on KFZW, 1×3): right fields
    disabled, TL 0 / BL 20 → row % 0 / 10 / 20.
32. Case 3G 1×1 single cell: All +10 → base×1.10 only that cell;
    background diff = only that cell's bytes.

## Group 4 — Data source, Current vs Original (steps 33–36)
33. Reference cell 100.0: Percentage All +10, Current → 110.0.
    Export, background decode = 110.
34. Same cell, All +5, **Original Eprom** → 105.0 (from original,
    overwrites the +10). Background decode = 105.
35. Reset, +10 Current (=110), then +5 **Current** → 115.5
    (100×1.10×1.05). 105 vs 115.5 must differ — proves source works.
36. Original source on a ramp square: previous edits inside the
    selection replaced, edits outside selection untouched (background).

## Group 5 — Preview, realtime, sliders, Scale, Reset (37–44)
37. Preview +50% → grid shows preview, then Cancel → grid back,
    export diff vs before = 0 bytes.
38. Changes-in-realtime ON: type All +5 → preview updates live
    without Preview button; Cancel still = 0 bytes.
39. Realtime OFF: typing changes nothing until Preview clicked.
40. Slider drag on TR field: value changes, preview follows,
    typed field and slider stay in sync.
41. Scale fine vs rough: same slider drag moves value less (fine)
    / more (rough); numbers recorded both ways.
42. Reset button: all fields back to 0, preview cleared.
43. Invalid field (letters/empty): OK disabled, explanation shown,
    no edit possible. Fix the field → OK re-enables.
44. OK commits exactly the last preview (not a recompute):
    preview numbers vs grid vs background decode all three equal.

## Group 6 — Selection shapes & orientation (45–49)
45. Non-rectangle selection (Ctrl-click scattered cells): only
    selected cells change; background diff only at those addresses.
46. Whole-map select-all + All +5: every cell ×1.05, axes unchanged.
47. Transposed/flipped display: corners follow screen position;
    TL on screen = TL in file mapping checked in background.
48. Two maps open, edit one: other map's bytes unchanged.
49. Similar-map propagation if offered: accept/decline both checked
    in background diff (decline = only this map changes).

## Group 7 — Save, versions, reload, export integrity (50–55)
50. SAVE version in UI, switch to Ori (stock numbers back),
    switch back (edited numbers back) — read grid both times.
51. EXPORT edited version; background: diff only inside all edited
    selections of the session, count bytes, list addresses.
52. Re-import exported .bin as new project in UI, open edited maps,
    numbers match the background decode.
53. Export Ori: background diff vs stock = 0 bytes.
54. Unsaved-changes prompt: edit, try leave, Discard in UI →
    reopen = stock. Edit again, Save → reopen = edited.
55. Baseline regression: change-edit / iz-imports / ols-browser
    unit suites + tsc + build, all pass, counts reported.

## Finish (steps 56–59)
56. Replay the whole recording; cursor, numbers, no flicker,
    captions match reality.
57. Final table: every case base → typed → expected → preview →
    grid → file decode → bytes in/out. Pass/fail per case.
58. Every error found listed with root cause + fix + retest result.
59. Deliver: message first, recording alone separate, table/report
    separate. Never attach file with text. Wait for Amer verdict.

## Pass definition
A case passes only when ALL FOUR agree: expected math, preview,
grid after OK, and background decode of the exported file — with
zero changed bytes outside the selection. Anything else is a fail,
fixed and rerun before reporting. Nothing starts until Amer
approves this plan and says "start".
