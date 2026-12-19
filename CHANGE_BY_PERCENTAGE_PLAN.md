# Change by percentage — test plan (PLAN ONLY, not started)

Amer 2026-12-19: "Try change by percentage", then: plan only, with
numbers and test cases, review errors before start. Nothing below has
been run yet. Wait for Amer "start".

## Review of the previous run (error found in review)
The 5x3 plan said KFZW Percentage, but the executed 5x3 test clicked
**Addition** (TL 0 / TR 10 / All 0 / BL 0 / BR 10 raw units). Only the
1-line LDRXN test was Percentage. So Percentage on a 3D 5x3 square is
still unproven — that is case 1 below.

## Number rules checked before start
- Typing `10` means **+10%** (multiplier 1.10), not x10 and not 0.10%.
  Typing `0.10` means +0.10% (multiplier 1.001).
- Expected value = base x (1 + p/100), per cell, from its own base.
- **All values adds to the corners**: All +5 with corner ramp 0..10
  gives 5 / 7.5 / 10 / 12.5 / 15%, not 0..10%. Test All alone first.
- Percentage of **0 stays 0** (0 x 1.10 = 0). A zero map cannot be
  raised by percentage; that needs Addition. Must not look like a bug.
- Percentage on a **negative** value goes more negative:
  -10.0 at +10% = -11.0. Check sign handling on KFZW if a negative
  cell is in the square; do not "fix" it to -9.0.
- Rounding: LDRXN displays 0.1 steps, pass tolerance +/-0.11.
  KFZW raw step is 0.75 deg, pass tolerance +/-0.40 on display.
  OK must commit exactly the preview shown, cell for cell.
- Cells at 0% in a ramp must stay byte-identical; export diff must be
  only inside the selected cells (count changed bytes, do not assume
  15/15 change when a column is 0%).

## Test cases (GUI only, mouse/cursor, recorded)
1. **3D map 5x3 Percentage (the unproven one)**: Vento OLS, KFZW,
   drag-select 5 cols x 3 rows, dialog Operation = Percentage,
   TL 0 / TR 10 / All 0 / BL 0 / BR 10.
   Expected multipliers per column, all 3 rows:
   1.000 / 1.025 / 1.050 / 1.075 / 1.100.
   Example on a 40.0 base row: 40.0 / 41.0 / 42.0 / 43.0 / 44.0
   (actual bases read live from the grid before editing).
   Cell left of the square untouched. Preview, then OK = preview.
2. **All values uniform Percentage**: same square reset from Original,
   corners 0, All +5. Expected every selected cell x1.05 exactly,
   no ramp. Then All +5 WITH ramp 0..10 must read
   5 / 7.5 / 10 / 12.5 / 15% (proves All adds, no double-count bug).
3. **Toolbar Percent (Change relative)**: LDRXN 5 cells
   138 / 135 / 133 / 132 / 130, toolbar Percent +5, zap.
   Expected: 144.9 / 141.8 / 139.7 / 138.6 / 136.5
   (exact 144.90 / 141.75 / 139.65 / 138.60 / 136.50).
4. **Negative percentage**: toolbar Percent -10 on the same LDRXN
   cells from Original. Expected x0.90:
   124.2 / 121.5 / 119.7 / 118.8 / 117.0.
5. **1-line TOP Percentage regression**: LDRXN 5 cells, dialog 5x1,
   bottom fields disabled, TL 0 / TR 10 / All 0.
   Expected full ramp (not half): 138.0 / 138.4 / 139.7 / 141.9 / 143.0
   (exact 138.00 / 138.375 / 139.65 / 141.90 / 143.00).
6. **Data source numbers**: cell 100.0 -> Percentage +10 (Current)
   = 110.0. Dialog again Percentage +5 with **Original Eprom**
   = 105.0 (from original, overwrites). Dialog +5 with **Current**
   after +10 = 115.5 (100 x 1.10 x 1.05). The two must differ.
7. **Cancel = zero change**: Percentage preview +50, Cancel, grid and
   export diff must be identical to before the dialog.
8. **SAVE + EXPORT**: diff bytes only inside selected cells of the
   edited maps; 0% cells unchanged; nothing outside.
9. Baseline regression: change-edit / iz-imports / ols-browser unit
   suites, tsc, build. Errors fixed before reporting, with solution.
   Checksum/CVN/RSA not corrected — candidate only, do not flash.
