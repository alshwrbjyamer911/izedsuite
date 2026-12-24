---
name: izsuite-gui-testing
description: Use whenever building, modifying, or testing IZSuite UI, matching WinOLS views, or recording a walkthrough, so proof comes through the real interface on real files in Linux.
---

# IZSuite GUI testing

- Inventory the whole app first (menus, routes, importers, editor modes);
  split baseline vs new-feature cases; run both after a change.
- Test through the visible interface with mouse/cursor. Import every
  file through the visible native file chooser — never hidden inputs,
  programmatic file setting, or background edits presented as GUI proof.
- Always test in Linux. Real user files; mock only if none, and say so.
- Matching WinOLS: real screenshot/photo as reference, element checklist
  (position, shape, direction, stacking), compare built view against it
  element by element. Never present a drawn reconstruction as reference.
- Fix root cause before reporting; retest the exact failed path; report
  each error with its solution.
- Recordings: cursor visible during actions, no caption/title bar over
  the recording (SRT only), replay in full before delivery, check the
  chooser frames. State plainly what was not verified (e.g. real
  Windows/Tauri installer vs web build in Chrome).
- Add automated tests (`ZedSuite/tests/*.test.mjs`) for paths GUI proved;
  update `TEST_CASES.md`.
