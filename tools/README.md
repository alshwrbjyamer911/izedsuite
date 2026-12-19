# IZSuite tools — definition import (step 2)

Goal: open OLS / A2L / DAMOS / DCM / KB / KP definitions + binary in the
**browser** build of IZSuite and edit the maps there.

> **CHECKSUM WARNING:** IZSuite does not correct ECU checksums, CVN or RSA
> signatures for these ECUs. After any edit, correct the checksum with a
> verified tool for the exact ECU/software, keep a stock backup, and verify
> in tuning software before flashing. Never let editor and flasher both
> correct checksums. Imported maps are candidates from the definition file
> — verify address/scaling on the exact ECU/software before editing.

## Two routes

### 1. Directly in the browser (no converter)

Create/open a project from the raw binary, then **Import map definitions**
in the editor sidebar. Recognised by content
(`ZedSuite/src/lib/local/iz-imports.ts`):

| File | What happens |
|---|---|
| `.a2l` / `.damos` text | `CHARACTERISTIC` MAP/CURVE/VAL_BLK parsed with RECORD_LAYOUT (dtype/endian) + COMPU_METHOD RAT_FUNC factor/offset/unit; AXIS_PTS addresses attached. TriCore segment-bit CPU addresses (`0x800xxxxx`/`0xA00xxxxx`) rebased to file offsets when they then fit the ROM. |
| `.dcm` | Values-only **overlay**: a DCM has no addresses, so entries attach by name to maps already in the project (`dcm_values`). No address-0 maps are created. Import the definitions first, then the DCM. |
| `.kp` / `.kb` **text** | Name+address candidate lines (1×1, size/scaling not decoded — flagged in the description). |
| `.json` | WinOLS flat-key mappack, MapForge definitions, or DetectedMap JSON (converter output below). |

Only editor-editable maps are imported: **8/16-bit cells** (the viewer's
cell size is 1 or 2 bytes), inside the ROM, MAP/CURVE (VALUE scalars are
skipped). Everything skipped is counted by reason (`skipped` in the import
response / converter report).

A **binary** `.ols`/`.kp`/`.kb` container cannot be parsed in the browser;
the import fails with a message pointing here.

### 2. Converter (OLS containers, batch, offline)

```sh
python3 tools/iz_convert.py project.ols
# -> project.definitions.json  +  project.definitions.bin (extracted ROM)

python3 tools/iz_convert.py definitions.a2l -b rom.bin -o definitions.json
python3 tools/iz_convert.py definitions.a2l -b rom.bin --overlay calib.dcm
python3 tools/iz_convert.py calib.dcm --definitions definitions.a2l -b rom.bin
python3 tools/iz_convert.py pack.kp -b rom.bin
python3 tools/iz_convert.py project.ols --include-values   # also VALUE scalars
python3 tools/iz_convert.py defs.a2l -b rom.bin --base-address 0x80000000
```

Browser workflow for an `.ols`: create a project from the extracted
`.bin`, then import the `.definitions.json`. The JSON is the editor's
`DetectedMap` shape (`{success, format, byte_order, total_maps, maps,
iz_report}`); `iz_report` carries counts, skip reasons and the checksum
warning.

Notes / limits:

- DAMOS MAPs in an `.ols` are stored transposed; they are emitted rotated
  (axes swapped, `iz_transposed: true`) so every cell keeps its correct
  file offset and label in the editor's row-major grid. Use the editor's
  invert-display to flip a map back to the WinOLS orientation.
- Axis points are emitted as fixed `x_axis_values`/`y_axis_values` when
  read from the binary (exact labels; axis cells themselves are then not
  editable through the axis address).
- Mixed-endian definition sets: the project byte order is the majority;
  little-endian maps carry `is_little_endian`. A big-endian map inside a
  little-endian project cannot be forced big-endian by the current viewer.
- KP/KB binary packs go through the same OLS reader as `.ols`; KP/KB text
  is name+address candidates only.
- DCM overlay attaches values for reference; it does not write them into
  the binary.

## Tests

```sh
python3 -m unittest discover -s tools/tests -v   # converter, incl. real N20 OLS
cd ZedSuite && node tests/iz-imports.test.mjs    # browser parsers
cd ZedSuite && npm run build                     # browser build
```

## Licence

`mapforge_parsers/` is vendored from MapForge ECU Studio, GPL-3.0-only —
see `mapforge_parsers/NOTICE.md` and `mapforge_parsers/LICENSE.GPL-3.0.txt`.
IZSuite/ZedSuite is also GPL-3.0-only.
