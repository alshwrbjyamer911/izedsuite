# AGENTS.md — IZSuite (read this first, every session)

IZSuite is Amer Farag's derivative of ZedSuite (LeZed97, GPL-3.0): a local
ECU map editor. Next.js frontend in `ZedSuite/`, Tauri/Rust shell +
detector in `ZedSuite/src-tauri/`, Python definition converter in `tools/`.
Full handoff: `docs/AGENT_HANDOFF.md`. On-demand procedures:
`.agents/skills/*/SKILL.md` — load the matching skill before that kind of work.

## Commands (exact)

```sh
cd ZedSuite && npm run build            # static web export -> ZedSuite/out/
cd ZedSuite && npx tsc --noEmit         # types (build config ignores errors)
cd ZedSuite && for t in tests/*.test.mjs; do node "$t"; done
python3 -m unittest discover -s tools/tests -v
cd ZedSuite && npm run app:dev          # Tauri desktop (Rust + OS prerequisites)
./installer.sh                          # Ubuntu 22.04 setup (clean path untested)
```

## Hard rules (Amer's standing orders)

- **Add/integrate only.** Never rewrite or delete upstream/base code paths;
  new features are new files + minimal wiring. Keep GPL-3.0 attribution.
- **Checksum/RSA/CVN are NOT corrected** for imported-definition ECUs.
  Never claim an edited binary is flashable. Editor OR flasher corrects
  checksum, never both. Stock backup first.
- **Never invent data**: no guessed map addresses, factors, names, units,
  power/torque figures. Defined maps only — no map finder in this app.
  Candidates stay labelled candidate/unverified.
- **GUI testing is GUI-only**: real interface, mouse/cursor visible,
  files imported through the visible native file chooser. Never feed
  hidden file inputs or edit from the background and call it GUI proof.
  Always test in Linux. Skill: `.agents/skills/izsuite-gui-testing/`.
- **Reference UI = real picture.** When matching WinOLS, use a real
  screenshot/photo, never a drawn reconstruction presented as reference.
- **No caption/title bar** burned over screen recordings. Captions go in
  SRT only.
- **Commit = whole project.** When Amer says commit, commit everything,
  then push to GitHub `alshwrbjyamer911/izedsuite` (private). Only Amer
  flips visibility. Full rename ZedSuite→IZSuite awaits his go.
- **Plan first** on multi-part jobs: numbered steps in chat, wait for go.
  Scope = exactly the named file/feature; "stop" stops immediately.
- Fix root cause before reporting an error; report error + solution.

## Map display rules

- Text mode: mini bar graph per row (right column, bottom-aligned,
  height = value/map max), first row top-left, Y increases downwards.
  Text mode only — 2D/3D keep their orientation.
- Whole-file 2D: WinOLS-like scroller, coloured defined-map rectangles
  with name tags, click opens map, X/Y zoom, scrollbar underneath.
- Single-map 2D: one coloured line per table row; 1×1 scalar is text-only.
- Street-tuner name first, Bosch name small. Scaled physical axis values
  with units, never raw-only when a factor is known.

## Known limits (do not rediscover)

- GitHub snapshot push is text-only: 35 binary assets (icons, fonts,
  demo binaries/images) live only locally, so the GitHub copy does not
  build as-is without them. See `docs/AGENT_HANDOFF.md` §GitHub.
- Real Windows/Tauri installer not verified (no licence); web build was
  tested in Windows-like Chrome only. Never claim real-Windows proof.
- Detector auto-detection is upstream EDC15/EDC16 only; other ECUs open
  via imported definitions (OLS/A2L/DAMOS/DCM/KB/KP/JSON/XDF).

## Where things are

- `ZedSuite/src/app/editor/page.tsx` — editor shell (huge; search, don't read whole)
- `ZedSuite/src/components/map-viewer.tsx` — text/2D/3D map views, mini bars
- `ZedSuite/src/components/file-2d-viewer.tsx` + `src/lib/file-2d.ts` — whole-file 2D
- `ZedSuite/src/lib/local/` — api/store/detector/iz-imports/ols-browser
- `ZedSuite/src/lib/change-edit.ts` — Change-by-edit (`/`) + interpolate
- `tools/iz_convert.py` — offline OLS/A2L/DCM/KP converter
- Muse bridge: `tools/muse_power_bridge.py` (localhost 127.0.0.1:8765)
  + `ZedSuite/src/lib/muse-power.ts` +
  `ZedSuite/src/components/muse-power-modal.tsx` — Power button sends a
  Markdown request listing every defined map through the bridge helper
  into the Muse bridge outbox (`~/.config/muse-desktop/bridge/`);
  Muse replies with grouped power steps + a validated Power KP selection
  block that IZSuite auto-imports. Start helper once:
  `python3 tools/muse_power_bridge.py`. The .deb/AppImage launchers
  start it automatically. No edits are made by the bridge.
- `TEST_CASES.md` — baseline + feature test matrix; update it per change
