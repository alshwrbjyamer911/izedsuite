# Change by edit — Percentage only: 3D map + 2D line/curve
## Real step-by-step plan (PLAN ONLY — not started, waiting for Amer "start")

Scope, exactly as Amer said 2026-12-19:
- ONLY the **Change by edit dialog**, Operation = **Percentage**.
- NOT toolbar Percent / Change relative. NOT Addition.
- The SAME test case twice: first on a **3D map (5 columns × 3 rows)**,
  then on a **2D map that is one line / curve (5 cells × 1 row)**.
- GUI only: mouse/cursor through the front-end UI. No CLI, no backend.
- Recorded, so Amer can watch every click. Errors fixed before
  reporting, each error reported with its solution.

Why this test exists (error found in review): the previous 5×3 KFZW
run was planned Percentage but executed Addition. Percentage on a 3D
square is still unproven. This plan proves it, then repeats the
identical numbers on a 1-line curve.

## Number rules (checked before start, shown on screen in the video)
1. Typing `10` in a field = **+10%** (multiplier 1.10). Not ×10.
2. Expected value per cell = its own base × (1 + p/100).
3. The ramp TL 0 → TR 10 across 5 columns gives, column by column:
   **0% / 2.5% / 5% / 7.5% / 10%** → multipliers
   **1.000 / 1.025 / 1.050 / 1.075 / 1.100**.
4. **All values = 0** in both tests, so corners alone make the ramp
   (All adds to corners; keeping it 0 isolates the corner math).
5. A cell at 0% must stay byte-identical. Percentage of 0 stays 0.
6. Tolerances: KFZW raw step 0.75° → display tolerance ±0.40.
   LDRXN displays 0.1 → tolerance ±0.11. OK must commit exactly
   the preview, cell for cell — no tolerance there.

## Preparation (steps 1–5, on camera)
1. Open IZSuite in the browser, English → Light → Start → dashboard.
2. Open the Vento MED17.5.2 OLS from the UI file input
   (3,982 maps expected in the list).
3. Confirm stock state: no unsaved changes, Ori version active.
   If a previous edit exists, discard it in the UI first.
4. Start screen recording with visible cursor before any editing.
5. State the expected multipliers (rule 3) in a caption before
   touching a map, so the check is defined before the result.

## Test A — 3D map, 5×3 square, Percentage (steps 6–14)
6. Search `KFZW` in the map list, open it (16×20 map).
7. Read the 15 base values of the chosen 5×3 square off the grid
   and write them down (caption/table) BEFORE editing — expected
   values are computed from these real bases, never invented.
8. Drag-select exactly 5 columns × 3 rows with the mouse.
   Check the dialog will report "15 cells — 5×3".
9. Open Change by edit (toolbar "By edit…" button).
10. Set Data source = **Current data**, Operation = **Percentage**.
11. Type the five fields: **TL 0 / TR 10 / All 0 / BL 0 / BR 10**.
12. Click **Preview**. Check every preview cell against
    base × [1.000, 1.025, 1.050, 1.075, 1.100] for its column,
    same multiplier on all 3 rows, within ±0.40.
    Example shape on a 40.0 base: 40.0 / 41.0 / 42.0 / 43.0 / 44.0.
13. Check the cell immediately left of the square (0% side) and one
    cell outside the square: both unchanged in preview.
14. Click **OK**. Re-read the grid: committed values must equal the
    preview exactly, cell for cell. Any mismatch = error, stop,
    fix, retest from step 6.

## Test B — 2D line/curve, same case, Percentage (steps 15–22)
15. Search `LDRXN`, open it (one line, 18×1).
16. Read the 5 base cells first. Known stock values from the last
    run: **138 / 135 / 133 / 132 / 130** — re-read live and use the
    live numbers if they differ.
17. Drag-select those 5 cells in the single row.
18. Open Change by edit. Dialog must show "5 cells — 5×1" and the
    **bottom fields (BL/BR) disabled** — a 1-line curve is the TOP
    edge only. If bottom fields are enabled, that is an error.
19. Set Data source = **Current data**, Operation = **Percentage**.
20. Type **TL 0 / TR 10 / All 0** (bottom fields untouched/disabled).
21. Click **Preview**. Expected, full ramp — NOT half:
    138×1.000=**138.0**, 135×1.025=**138.4**, 133×1.050=**139.7**,
    132×1.075=**141.9**, 130×1.100=**143.0** (tolerance ±0.11).
    If the last cell shows ~136.5 (+5%), the old half-dilution bug
    is back = error, stop, fix, retest from step 15.
22. Click **OK**. Grid must equal preview exactly; the 138 cell
    (0%) must be unchanged.

## Save, export, verify (steps 23–27)
23. SAVE as a new version in the UI.
24. EXPORT the .bin from the UI.
25. Diff exported bin vs stock: changed bytes ONLY inside the
    15 KFZW cells + 4 changed LDRXN cells (0% cells unchanged,
    so expect fewer than 20 changed bytes — count, don't assume).
    Any byte outside the two selections = error.
26. Replay the recording in full; check cursor visible, every
    number readable, no flicker, captions match what happened.
27. Report: pass/fail per test, the base → expected → actual table
    for both maps, every error found + how it was fixed.
    Checksum/CVN/RSA NOT corrected — candidate only, do not flash.

## Pass / fail criteria
- PASS A: all 15 KFZW cells = base × column multiplier (±0.40),
  OK = preview exactly, outside cells untouched.
- PASS B: LDRXN = 138.0 / 138.4 / 139.7 / 141.9 / 143.0 (±0.11),
  bottom fields disabled, OK = preview exactly.
- FAIL (either): wrong multiplier, half-ramp on the line, preview
  ≠ committed, changed byte outside selection, silent no-op.
  On any fail: fix root cause first, rerun the failed test from
  its first step, report error + solution — never report unfixed.

## Delivery
- Message first, then the recording alone as a separate message,
  then the results table/report separate. Never attach file+text.
- Nothing starts until Amer says "start".
