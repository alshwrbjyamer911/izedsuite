---
name: izsuite-imports
description: Use when touching IZSuite definition import (OLS, A2L, DAMOS, DCM, KB, KP, JSON, XDF, hex, S19) or the Python converter.
---

# IZSuite imports

- Browser parsers: `ZedSuite/src/lib/local/iz-imports.ts`,
  `ols-browser.ts`, `detector.ts` (incl. `.hex`/`.S19` decode — record
  checksums ignored, known). Offline: `tools/iz_convert.py`.
- Read `tools/README.md` before changing import behaviour: DCM is a
  values-only overlay by name (no address-0 maps); KP/KB text is
  name+address candidates; binary OLS/KP/KB containers need converter;
  DAMOS maps in OLS are transposed and emitted rotated
  (`iz_transposed: true`); only 8/16-bit MAP/CURVE inside ROM import,
  skips counted by reason.
- Verify on real files (e.g. BMW N20 OLS = 2,874 editable maps) plus
  synthetic fixtures; run `node tests/iz-imports.test.mjs`,
  `node tests/ols-browser.test.mjs`, and
  `python3 -m unittest discover -s tools/tests -v`.
- Import proof in GUI must show the visible file chooser (see
  izsuite-gui-testing skill).
