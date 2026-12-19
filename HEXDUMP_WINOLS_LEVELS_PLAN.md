# Hexdump WinOLS levels (bar display) — PLAN ONLY, nothing started

> I understand you want **the circled ASCII column in the IZSuite hexdump
> (dots / undefined characters) replaced by WinOLS-style levels — a bar for
> each value whose height shows its level** — using **the existing hexdump
> viewer + the Vento MED17.5.2 OLS as test file**, and the result should be
> **a hexdump that reads like WinOLS: numbers on the left, levels on the
> right, row for row**.

## 1. Goal and constraints
- Goal: right side of hexdump = WinOLS bar/level display instead of ASCII dots.
- GUI-only testing, recorded, cursor visible; errors fixed before reporting.
- Add/integrate only; base code untouched as far as possible (new small
  component + minimal wiring in `hexdump-viewer.tsx`).
- Candidate display only — no data edited by this feature, checksum untouched.
- Baseline commit exists: `4d181fc chang by edit done`.

## 2. Findings (evidence)
- Current ASCII column: `ZedSuite/src/components/hexdump-viewer.tsx`
  lines 158–177 build chars (printable 32–126, else `.`), rendered lines
  331–334. In the screenshot (16b, Vento OLS) it is almost all dots — the
  "undefined characters" Amer circled.
- Row geometry: `ROW_HEIGHT = 18`, 8 values/row; 8b = 8 bytes/row,
  16b = 16 bytes/row (lines 384–390). Rows are memoized + virtualized
  (overscan 30), so per-row bars only render for visible rows.
- Already WinOLS-like: modified values red above original / blue below
  (lines 59–63, 213–222), minimap canvas with WinOLS texture + diff marks
  (lines 533–622, 24 px). The minimap is NOT the circled problem; the ASCII
  column is.
- How WinOLS does it (EVC manual 5.74, main screen + map search):
  hexdump and **bar display** sit side by side; each value is a bar whose
  **height = value inside the current value range**; if the window is too
  small you switch preference hexdump/bar; **View > Optimize value range
  (Ctrl+B)** rescales so the selected data optimally uses the available bar
  heights. Empty/code areas are shown pale.
  Sources: https://github.com/dctunings/DCTUNING_APP/raw/2623c7194e6811e6cd710cda065d1e9ff9bed543/docs/winols/WinOLS_HelpEn_5.74.pdf
  and https://ecufilemarket.com/winols-find-maps-automatic-manual-map-search/
- IZSuite hexdump is unsigned only (8b 0–255, 16b 0–65535, LoHi/HiLo via
  `read16`); no signed toggle, no value-range setting exists yet.
- Window width is computed for 8b/16b incl. ASCII width
  (`src/app/editor/page.tsx` ~line 2356) — must be rechecked for bar width.

## 3. Assumptions (correct me)
- A1: one bar per **displayed value** — per byte in 8b, per 16-bit word in
  16b (WinOLS way), not 16 byte-bars in 16b mode.
- A2: Levels is the **default** right column; ASCII stays available behind a
  small header toggle (Levels/ASCII) so text areas remain readable.
- A3: "from the original level" = show the **original value as a thin marker
  line** on each bar; current bar red if above original, blue if below
  (same colours as the numbers today).
- A4: default range = full (0–255 / 0–65535); an **Optimize** button +
  Ctrl+B rescales to min/max of the visible rows (WinOLS uses the selection;
  IZSuite hexdump has no cell selection yet), double-click/reset = full range.

## 4. Steps (Input → Action → Expected output)
1. Input: this plan approved. Action: baseline GUI screenshot of current
   hexdump (Vento OLS, 16b) for before/after. Expected: before image saved.
2. Input: `hexdump-viewer.tsx` row data. Action: new pure helper
   `levelFraction(value, min, max)` clamped 0–1 + unit tests first.
   Expected: 0→0, 255→1, 128→0.502, out-of-range clamped.
3. Input: helper. Action: new `hexdump-levels.tsx` component: 8 bottom-
   aligned bars/row inside the 18 px row, original marker line, red/blue
   diff colour, pale bar for uniform 00/FF fill, hover tooltip
   `address = value`. Expected: component renders standalone in the row.
4. Input: component. Action: wire into HexRow replacing ASCII when mode =
   Levels (default); header toggle Levels/ASCII; keep map click/hover sync
   on bars. Expected: dots gone by default, ASCII one click away.
5. Input: wired viewer. Action: value-range state (full default), Optimize
   button + Ctrl+B (visible-rows min/max), reset; range shown in header
   (e.g. `0–65535`). Expected: low-value map area bars grow after Optimize.
6. Input: 8b/16b + LoHi/HiLo toggles. Action: bars follow displayed values
   exactly (same `read16` path as numbers). Expected: switching mode/order
   changes numbers and bars together, never apart.
7. Input: edited version (one value raised, one lowered in UI).
   Action: verify bar colour + original marker. Expected: red bar above
   marker, blue bar below marker, untouched bars neutral, no marker offset.
8. Input: finished feature. Action: GUI-only recorded proof on Vento OLS:
   open hexdump → levels visible → scroll → 8b/16b → LoHi/HiLo → Optimize →
   ASCII toggle back → screenshot vs WinOLS look. Replay in full, fix
   errors, report error + solution. Expected: video + before/after shots.
9. Input: passing proof. Action: baseline unit suites + tsc + build,
   TEST_CASES entry, refresh installer zip. Expected: counts reported,
   nothing committed/pushed without Amer's word.

## 5. Risks and unknowns
- 18 px row = short bars; if levels read poorly, fallback: taller hexdump
  rows in Levels mode (screenshot decision with Amer, not guessed).
- FF/C3 padding rows = full-height bars (true WinOLS behaviour); pale-fill
  dimming (step 3) keeps them from dominating; remove if Amer dislikes.
- Width: bar column vs ASCII width differs in 8b/16b; window-width calc in
  editor page must be adjusted or the window clips (checked in step 8).
- Performance: bars are plain divs in already-virtualized memoized rows;
  scroll test in step 8 must show no blanking/flicker.
- Signed values: not supported in hexdump today; bars assume unsigned —
  revisit only if a signed toggle is added later.

## 6. Test cases
- T1 level math: helper unit tests — 0/128/255 (8b), 0/32768/65535 (16b),
  clamp below/above range. Pass: exact fractions above.
- T2 default view: Vento OLS hexdump 16b. Pass: no dot column; 8 bars/row
  aligned with the 8 numbers; C3C3 rows full-height pale.
- T3 mode sync: switch 16b→8b, LoHi↔HiLo. Pass: bar count/heights change
  with the numbers, same addresses.
- T4 original marker: raise one value, lower one (UI edit). Pass: red bar
  + marker at original height; blue bar + marker; others unchanged.
- T5 optimize: scroll to a low-value map, Ctrl+B. Pass: header range =
  visible min–max, bars use full height; reset returns 0–65535.
- T6 ASCII toggle: switch to ASCII and back. Pass: old dot column returns,
  levels return, scroll position kept.
- T7 negative/edge: empty file / last partial row / value = range max.
  Pass: no crash, partial row bars only for real values, max = full height.
- T8 scroll/perf + themes: fast scroll, light/dark/OLED. Pass: no blank
  rows, bars readable in all themes, recording replayed clean.
- Final acceptance: side-by-side screenshot reads as WinOLS (numbers left,
  levels right, minimap far right) and Amer approves the look.

## 7. Open questions
- None blocking. Assumptions A1–A4 above are the only choices; correct any
  of them before "go" and the plan changes, not the code after.
