# IZSuite

Amer Farag's ECU map editor, derived from ZedSuite (LeZed97, GPL-3.0).
WinOLS-like text mode (mini bars, top-left axis), whole-file 2D scroller
with coloured defined-map rectangles, single-map 2D lines, 3D, hexdump,
Change-by-edit, and OLS/A2L/DAMOS/DCM/KB/KP/JSON definition import.

- **New agent? Read [`AGENTS.md`](AGENTS.md) first**, then
  [`docs/AGENT_HANDOFF.md`](docs/AGENT_HANDOFF.md) and the matching
  skill in [`.agents/skills/`](.agents/skills/).
- App code: [`ZedSuite/`](ZedSuite/) (upstream README inside).
  Converter: [`tools/`](tools/). Tests: [`TEST_CASES.md`](TEST_CASES.md).
- ⚠️ Checksum/RSA/CVN are not corrected for imported-definition ECUs.
  Do not flash edited binaries without a verified checksum path.
- Note: this GitHub copy is a text snapshot; binary assets (icons,
  fonts, demo files) are not included, so it does not build as-is.
