# IZSuite — Full Agent Handoff Documentation

Written 2026-12-24 for the next agent working with Amer Farag on IZSuite.
Layered context (researched 2026-12-24): short always-on `AGENTS.md` at
repo root, on-demand skills in `.agents/skills/`, this file for depth.
Do not paste this whole file into every session; read the section you need.

## 1. What IZSuite is

- Amer's derivative of **ZedSuite** by LeZed97 (GPL-3.0-only). Upstream is
  a local ECU map editor: Rust detection engine for VAG Bosch
  EDC15/EDC16, Next.js editor, Tauri desktop shell (Win/macOS/Linux).
- Amer's direction: WinOLS-like editor for **petrol VAG/BMW** work
  (MG1CS011 reference ECU, MED9.1/MED17/MEVD17 in videos), defined maps
  only, beginner teaching. He said "I like iZSuite… I am proud of you."
- This repo (`~/workspace/IZSuite`, GitHub private
  `alshwrbjyamer911/izedsuite`) is the **original/main** copy. A separate
  copy `~/workspace/ECC-IZSuite/` holds beginner docs + tests only
  (21-page PDF, detector hex/S19 tests) — do not confuse the two, and do
  not edit ECC copy unless Amer names it. An older base must never be
  touched: add/integrate only.

## 2. History (local git, newest last in time)

| Commit | What |
|---|---|
| `33f4598` ols tested | Initial import of ZedSuite + tools + TEST_CASES |
| `7826d8e` | Change-by-edit + interpolate, real A2L/DAMOS/DCM tested |
| `4d181fc` chang by edit done | Change-by-edit dialog, OLS browser parser, installer.sh |
| `bf33a56` change by add | Hexdump WinOLS levels |
| `c9eed49` | Rename top wordmark to IZSuite |
| `5fa2f23` | `.hex`/`.S19` decode fix (detector.ts, project-creator.tsx) |
| `c40b225` mini bars and x y axis looks like WinOLS | Text-mode mini bars + top-left row start. **Last version on GitHub before 2026-12-24** (remote `96195b8`) |
| 2026-12-21 (committed 2026-12-24) | Whole-file 2D scroller + single-map 2D lines + coloured defined-map rectangles |

GitHub remote commits are snapshot pushes (text files only), so remote
SHAs differ from local SHAs. Local branch is `master`, GitHub `main`.

## 3. Features Amer added (in order)

1. **Rebrand (partial)**: package name `izsuite`, wordmark IZSuite.
   Internal `ZedSuite/` folder/imports unchanged. Full rename pending.
   Upstream update check disabled (no call to LeZed97/ZedSuite).
2. **Definition import**: OLS/A2L/DAMOS/DCM/KB/KP/JSON in browser
   (`src/lib/local/iz-imports.ts`, `ols-browser.ts`) + offline converter
   `tools/iz_convert.py` (vendored GPL MapForge parsers). Real test:
   BMW F30 N20 MEVD17.2.4 OLS → 2,874 editable maps. See `tools/README.md`.
3. **Change-by-edit (`/`)**: type `/` style edits, percentage/add,
   interpolate; `src/lib/change-edit.ts`, dialog component, tests.
4. **Hexdump levels**: WinOLS-like level display
   (`hexdump-levels.tsx/.ts`).
5. **Text-mode mini bars + top-left axis** (2026-12-21): vertical bars
   side-by-side, bottom-aligned, height value/map-max, text mode only,
   live on edit; first row top-left, Y down. `mini-bars.ts`, `row-order.ts`.
6. **Whole-file 2D + single-map 2D** (2026-12-21): canvas graph of whole
   binary (8/16-bit, LoHi/HiLo), scrollbar under graph, drag-pan, wheel
   + X/Y zoom, address axis, value scale, cursor readout; defined maps
   as **coloured rectangles with bold name tags** (selected = red),
   click opens map; entry = **2D button in Hexdump header** toggling
   Hexdump ⇄ 2D file. Single-map 2D: one coloured line per row, legend,
   hover, click point selects cell. `file-2d-viewer.tsx`, `file-2d.ts`.
7. **installer.sh**: Ubuntu 22.04 checks/installs prerequisites, runs app.
   Clean-machine path untested.

## 4. Architecture

- `ZedSuite/src/app/` — Next.js routes: dashboard, editor, settings, upload.
  `editor/page.tsx` is ~9k lines: search within it, never read whole.
- `ZedSuite/src/components/` — map-viewer (text/2D/3D, mini bars),
  hexdump-viewer, file-2d-viewer, editor-toolbar, change-by-edit-dialog,
  modals (checksum, DTC, compare, power, solutions, mappack export).
- `ZedSuite/src/lib/local/` — local-first backend reimplementation:
  `api.ts` (the `/api/*` surface), `store.ts`, `detector.ts` (browser
  fallback incl. hex/S19 decode), `iz-imports.ts`, `ols-browser.ts`.
- `ZedSuite/src-tauri/` — Rust: detector (EDC15P/VM, EDC16U1/U31/U34),
  OLS/XDF/mappack import, commands, update. `cargo test` for Rust tests.
- `tools/` — Python converter + tests. `demo/` — screenshots, N20 demo
  binary/definitions, e2e video (binary assets, local only on GitHub).
- i18n: 7 languages in `src/i18n/translations.ts` (huge; edit surgically).

## 5. Build / test / verify

```sh
cd ZedSuite && npm run build && npx tsc --noEmit
cd ZedSuite && for t in tests/*.test.mjs; do node "$t"; done   # 8 suites
python3 -m unittest discover -s tools/tests -v
cd ZedSuite/src-tauri && cargo test   # needs Rust toolchain
```

Node test suites: change-edit, file-2d, hexdump-levels, iz-imports,
mini-bars, ols-browser, row-order, text-mode-related. Add a suite per
feature, update `TEST_CASES.md`, run baseline + new cases after changes.
GUI proof rules: `.agents/skills/izsuite-gui-testing/SKILL.md`
(visible chooser, cursor, Linux, real files, replay recording).

## 6. ECU safety rules (non-negotiable)

- Checksum/RSA/CVN **not corrected** for imported-definition ECUs
  (MED/MG1/MEVD etc.). Upstream EDC15/16 checksum exists; do not
  generalise it. Never say "flashable". Editor OR flasher, never both.
- Defined maps only. No finder, no invented addresses/factors/names.
  Street-tuner name first, Bosch name small; scaled axes with units.
- Originals read-only; edits go to new versions/files. Petrol focus;
  diesel detector code is upstream — leave it, don't expand it.
- Test binaries are **do not flash** unless Amer says otherwise with a
  verified checksum path for the exact ECU/software.

## 7. GitHub push procedure (snapshot, text-only)

Connector: `/opt/hatch/bin/github` (see its CONNECTOR.md +
references/snapshot-push.md). Repo `alshwrbjyamer911/izedsuite`, branch
`main`, **private — only Amer flips visibility**.

- Snapshot push = UTF-8 text files only, ≤2,000 files / 16 MiB, no
  deletions, no binary. 35 binary assets stay local; GitHub copy will
  not build as-is. Say this plainly every time it matters.
- Manifest: `git ls-files --cached --others --exclude-standard -z`
  excluding `*.muse-github-snapshot-sync.json*`, written outside repo.
  Binary/non-UTF-8 paths must be excluded or the whole push rejects —
  that exclusion needs Amer's standing agreement (he approved the
  text-only push on 2026-12-21 knowing binaries stay local).
- Sync record: `~/workspace/IZSuite.muse-github-snapshot-sync.json`
  (adjacent to repo, never inside). Append confirmed SHA + paths after
  each successful push; never advance on failure/uncertainty.
- Before pushing: check remote head (`list_commits`), reconcile if it
  moved. After pushing: read back head + a changed file.

## 8. Working with Amer

- Short, direct, often voice notes (dictation garbles: plan/blend,
  WinOLS/Windows, IZSuite/AizaSuite). Finished artifact first, brief
  explanation after. Beginner analogy first for new concepts.
- Multi-part job: numbered plan in chat (~20 lines), wait for "go".
  Exactly the named scope; stop means stop; silence is not approval.
- Delivery: message first, file alone in a separate message, never
  attach a file with text. Every PDF also to WhatsApp (hook queue).
- Errors: find root cause, fix, retest, then report error + solution.
- Commit means whole project + GitHub upload (his 2026-12-21 rule).

## 9. Open items / next steps (as of 2026-12-24)

- Full rename ZedSuite→IZSuite: awaiting Amer's go.
- Binary assets on GitHub / buildable clone: needs a real git push
  route (snapshot can't); Amer decision.
- Real Windows test: needs licence/VM/installer route he approves.
- installer.sh clean Ubuntu 22.04 test: untested path.
- ECC-IZSuite docs copy: nothing committed/pushed from it.

## 10. Skills for the next agent

In-repo (`.agents/skills/`): `izsuite-gui-testing`,
`izsuite-ecu-safety`, `izsuite-imports`, `izsuite-commit-push`.
Amer's wider skill library lives outside this repo
(`~/workspace/custom-skills/` on his Muse VM): gui_proof_app_testing,
ecu-map-hunter, ecu-tuning-sequence, video_generation,
verified_file_delivery, plan_steps_in_chat, bbtx-presentation, etc.
If you are a new agent without that library, the in-repo skills carry
the IZSuite-critical rules; ask Amer before inventing the rest.
