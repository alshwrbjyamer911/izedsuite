---
name: izsuite-ecu-safety
description: Use for any IZSuite ECU map, binary, checksum, or tuning-related change, so no invented data or unsafe flash claim reaches Amer.
---

# IZSuite ECU safety

- Defined maps only — no map finder in this app. Never invent addresses,
  factors, axis values, map names, units, or power/torque figures.
  Unknown stays Unknown/candidate/unverified.
- Checksum/RSA/CVN are NOT corrected for imported-definition ECUs.
  Never call an edited binary flashable. Editor OR flasher corrects
  checksum, never both. Stock backup before any edit.
- Originals read-only; edits in new versions/files; byte-diff exports
  (same size, changes only where intended).
- Street-tuner name first, Bosch name small; scaled physical axes with
  units; raw beside scaled when the set is meant to be used.
- Text mode: mini bars + top-left row start (text only). Whole-file 2D:
  coloured defined-map rectangles. Do not "fix" these orientations.
- Petrol VAG/BMW focus. Upstream EDC15/16 diesel detector stays as-is.
