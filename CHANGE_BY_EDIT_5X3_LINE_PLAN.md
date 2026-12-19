# Change by edit — 5×3 (3D map) + 1-line curve test plan

Amer 2026-12-19: test Change by edit on a 3D map selecting a square of
5 and 3 cells; and on a one-line map/curve (like LDRXN) adjusting the
TOP fields must adjust the line. Plan here, then start.

## Cases
1. **3D map 5×3**: Vento OLS, KFZW (16×20 as displayed). Drag-select exactly
   5 columns × 3 rows. Dialog Percentage, TL 0 / TR 10 / All 0 /
   BL 0 / BR 10 → preview must ramp left→right 0,2.5,5,7.5,10% on
   every selected row, cells outside the square untouched. OK commits
   exactly the preview; SAVE + EXPORT, diff only inside the square.
2. **1-line curve, top adjusts**: LDRXN (one row). Drag-select 5 cells.
   Set ONLY Top left 0 / Top right 10 (bottom 0, All 0) → line must ramp
   the FULL 0,2.5,5,7.5,10%, not half. Bottom fields disabled in the
   dialog for a 1-row selection (right fields for 1-column), so nothing
   silently dilutes or is ignored. OK, SAVE + EXPORT.
3. Unit vectors: 5×3 bilinear grid, 1-row top-only ramp, 1-col
   left-only ramp, 1×1 = All + Top left. Baseline change-edit /
   iz-imports / ols-browser suites + tsc + build.
4. GUI-only recorded proof (mouse/cursor, captions), replay frames,
   errors fixed before reporting. Checksum/CVN/RSA not corrected —
   candidate only, do not flash.
