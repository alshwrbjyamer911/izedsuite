# IZSuite — Test Cases

Baseline = current (ZedSuite 1.2.6-derived) behaviour, from
`~/workspace/IZSuite-research/functionality_inventory.md` §7 (51 cases, summarised
below). Run environments: **[R]** Rust: `cd ZedSuite/src-tauri && cargo test` ·
**[B]** browser: `npm run build`, serve `ZedSuite/out/`, open in browser ·
**[D]** desktop: `npm run app:dev` (Rust + Tauri prerequisites) ·
**[E]** example tool: `cd ZedSuite/src-tauri && cargo run --release --example <name> -- <args>`.
◆ = needs a real EDC15/16 dump (none in repo; use Amer's own files).
Status column: fill PASS/FAIL + date when run. **Not yet run** except where noted.

## A. Baseline — build / startup / shell (§7.1, cases 1–6)
| # | Case | Run | Expected | Status |
|---|---|---|---|---|
| A1 | Frontend builds | `npm run build` | Static export in `out/` succeeds; also record `npx tsc --noEmit` separately (build config ignores type/lint errors) | |
| A2 | Rust tests pass | [R] | 54 tests pass | |
| A3 | First run | [B]/[D] fresh profile | Welcome dialog (tuner name, 7 languages, 3 themes); Start → dashboard, no error boundary | |
| A4 | Returning run | [B]/[D] reload | Straight to dashboard; language/theme/zoom/settings persisted | |
| A5 | Routes | [B] `/`, `/upload`, bad path | `/` and `/upload` → `/dashboard`; unknown path → not-found | |
| A6 | Window controls | [D] vs [B] | Frameless controls work in Tauri; absent, no crash, in browser | |

## B. Baseline — project creation & identification (§7.2, cases 7–14)
| # | Case | Run | Expected | Status |
|---|---|---|---|---|
| B1 | Create from mock bin | [B] upload mock bin → Create | Project created (Unknown ECU path), editor opens, 0 detected maps | |
| B2 ◆ | EDC15P/VM dump | [D] stock 512 KB | Correct family + HW/SW + brand auto-fill; maps + codeblocks; completeness n/a | |
| B3 ◆ | EDC16U1/U31/U34 dump | [D] stock | Correct family; maps + completeness badge; missing families listed on click | |
| B4 ◆ | Foreign same-size dump | [D]/[E] `identify_dir` | Unknown, not misread as EDC16; project still creatable via definitions | |
| B5 ◆ | Tuned file detection | [D] stage 1/2 file | Maps still detected; heavily modified → stock-project + import-as-version recovers list | |
| B6 | Empty/corrupt/tiny file | [B]/[D] 0-byte & random | Graceful error/Unknown, no crash, no half-written project | |
| B7 | Dashboard ops | [B]/[D] search/paginate/edit/delete/zoom | Filters/pages correct; metadata + zoom persist; delete removes project | |
| B8 | Persistence | [B] reload / [D] restart | Projects/versions/edits survive; original.bin byte-identical | |

## C. Baseline — definition import, beta (§7.3, cases 15–21)
| # | Case | Run | Expected | Status |
|---|---|---|---|---|
| C1 | JSON definitions (browser shape) | [B] import definitions.json | Mock map appears under own root with scaled values | |
| C2 ◆ | WinOLS JSON mappack | [D] / [E] `definitions_check` | Factors/axes/DataOrg parsed; out-of-ROM/nameless maps skipped | |
| C3 ◆ | XDF import | [D] / [E] | Tables + constants + fixed axes; categories → folders; non-linear equations skipped | |
| C4 ◆ | OLS project as new project | [D] / [E] `ols_import_check`, `ols_project_dump` | Version picker; ROM byte-exact; author maps own root; byte order respected | |
| C5 ◆ | OLS multi-version / old format | [D] | Multi-version needs new-project flow; pre-WinOLS-5: ROM only, no garbage maps | |
| C6 | Wrong definition file | [D] random/binary | "Unsupported definition file" error, project unchanged | |
| C7 | Detector + imported roots coexist | [D] recognised ECU + XDF/JSON | Both roots shown; detector tools work; exports separable | |

## D. Baseline — map editing (§7.4, cases 22–32)
| # | Case | Run | Expected | Status |
|---|---|---|---|---|
| D1 | Open map, table view | [B]/[D] ◆ | Coloured table, scaled values, axis labels+units, changed cells highlighted | |
| D2 | Single-cell edit | [B] edit → Apply → SAVE | New value shows, survives reload; Ori unchanged | |
| D3 | Selection + modify ops | drag-select, +10 / +5% / fill | All selected change, clamped to type range; axes editable likewise | |
| D4 | Keyboard | arrows, Ctrl+arrows/A/C/V, `+`/`-` | Cursor/selection/copy-paste/increment work; ignored while typing in inputs | |
| D5 | Copy/paste across maps/apps | copy selection → other map / spreadsheet text | Correct grid shape; system clipboard preferred | |
| D6 | 2D view | [D] ◆ curve/1D map | Curve + axis units; matrix guidance to 3D/table | |
| D7 | 3D view + easy view | [D] ◆ orbit/zoom, toggle | Surface renders; camera remembered per map; table+3D split; preview follows | |
| D8 | Map properties | [D] ◆ invert/mirror/factor, reopen | Display changes persist; export mirrors respected | |
| D9 | Similar-map propagation | [D] ◆ edit repeated map | Offer to apply same edit to similar maps works | |
| D10 | Restore original | edit → restore | Original values back; changed markers cleared | |
| D11 | Sort modes | address/name/name-desc | List reorders; choice persists per project | |

## E. Baseline — hexdump, versions, compare (§7.5, cases 33–38)
| # | Case | Run | Expected | Status |
|---|---|---|---|---|
| E1 | Hexdump display/search | 8/16-bit, HiLo/LoHi, hex/dec, search | Rows/minimap render; hits highlighted/navigable; map regions marked | |
| E2 ◆ | Hex edit → map reflects | [D] edit byte inside map | Map value + highlighting update; export contains the byte | |
| E3 | Version lifecycle | create/rename/set current/delete | Ori/last undeletable; deleting current promotes newest; edits isolated | |
| E4 ◆ | Import file as version | [D] tuned bin into stock project | Opens on imported bytes, shares map list; extra codeblocks merged | |
| E5 | Compare versions | Ori vs edited | Side-by-side diff, direction colours, diff navigation/minimap | |
| E6 | Auto-save | [D] enable, edit, wait | Saved without manual SAVE; intervals 2/5/15/30 min | |

## F. Baseline — ECU tools & export (§7.6, cases 39–46)
| # | Case | Run | Expected | Status |
|---|---|---|---|---|
| F1 ◆ | DTC off/on | [D] EDC15 & EDC16 | Fault table localised; disable→re-enable round-trips; unavailable explained on imported project | |
| F2 ◆ | Launch control solution | [D] supported ECU | Patch/map applies, detectable active; other solutions absent | |
| F3 ◆ | Virtual dyno + PDF | [D] estimate, presets, PDF | Curves from limiters; PDF with tuner/company name + logo | |
| F4 ◆ | EOI calculator | [D] SOI+duration project | Matrix graded early/ok/late/very-late per codeblock | |
| F5 ◆ | Checksum verify/fix | [D] edit → export | Status detected; fix re-verifies OK; already-OK / export-without paths work | |
| F6 | Export modified bin | [B]/[D] ◆ byte-diff | Same size as original; differs only at edited cells (+checksum if fixed) | |
| F7 ◆ | Export WinOLS mappack | [D] export JSON → re-import / WinOLS 5 | Round-trip maps/addresses/factors/axes; CRLF latin-1, `$HEX` addresses | |
| F8 | Detector re-scan on upgrade | [D] older detector_version project | Auto re-detection on open; imported/OLS projects never re-detected | |

## G. Baseline — settings, i18n, update, regression (§7.7, cases 47–51)
| # | Case | Run | Expected | Status |
|---|---|---|---|---|
| G1 | Themes/wallpapers | dark/light/OLED × dashboard/editor, custom image | Applies per scope, persists; custom wallpaper/logo stored | |
| G2 | Language switch | EN/FR/ES/IT/DE/PT/RO | UI + DTC text localised; map names stay English | |
| G3 | Update check — **CHANGED in IZSuite step 1** | [D] Settings → check; wait a day | **IZSuite: no upstream check.** Manual check reports up-to-date, no network call to LeZed97/ZedSuite; no background dialog. (Upstream expected: daily GitHub check, skip/pending.) | |
| G4 ◆ | Detector bench regression | [E] `dump_maps` corpus before/after; `identify_dir` mixed | Byte-identical map lists for existing families; foreign = Unknown | |
| G5 | Browser-fallback limits | [B] real EDC16 dump; XDF/OLS import | Regex-only ID, empty detection, OLS/XDF unavailable, no crash; JSON import works | |

## H. IZSuite step-1 rebrand cases (new)
| # | Case | Run | Expected | Status |
|---|---|---|---|---|
| H1 | App title | [B] open app / [D] window | Browser/window title "IZSuite"; dashboard + roadmap headings "IZSuite" | |
| H2 | Package identity | inspect `ZedSuite/package.json` | name `izsuite`; internal imports unchanged (no import breakage) | |
| H3 | Attribution kept | dashboard About | Upstream source/releases links still point to github.com/LeZed97/ZedSuite; GPL-3.0 notice intact | |
| H4 | Original untouched | compare `~/workspace/MyZSuite` | No file in MyZSuite modified by IZSuite work | |

## I. IZSuite step 2 — OLS/A2L/DAMOS/DCM/KB/KP + binary import (2026-12-18)
Additive only: new `tools/iz_convert.py` + vendored GPL-3.0 MapForge parsers
(`tools/mapforge_parsers/`), new `ZedSuite/src/lib/local/iz-imports.ts`;
minimal base edits in `detector.ts` (browser import fallback), `api.ts`
(DCM overlay merge + skip counts), EN import hint strings. MyZSuite untouched.
Automated: `python3 -m unittest discover -s tools/tests -v` ·
`cd ZedSuite && node tests/iz-imports.test.mjs` · `npm run build` ·
`npx tsc --noEmit`. Manual browser rows still to run by hand.

| # | Modification | Steps | Expected | Regression | Status |
|---|---|---|---|---|---|
| I1 | Converter, real OLS | `iz_convert.py BMW_N20_-_2.0T-184HP-BOSCH_MEV1746.ols` | 2,874 editable MAP/CURVE maps (8/16-bit), byte_order lohi; skipped counted (19,742 VALUE, 3,664 duplicate names, 6 f32); extracted binary 4,194,300 bytes | C4, G5 | PASS 2026-12-18 (unittest) |
| I2 | KF_PEDAL_2 in converter output | inspect definitions JSON + binary | Present @1717306 (0x1A343A), 12×12, size 288, UInt16 LE, factor 0.00390625; transposed for editor (pedal X 0–58%, rpm Y 500–6500), cell (500 rpm, 58%) = 100% | D1 | PASS 2026-12-18 (unittest) |
| I3 | Converter synthetic A2L/DCM/KP/JSON | unittest fixtures | A2L MAP rebased 0x80002000→0x2000, factor 1/256, f32+VALUE skipped; DCM alone = 0 maps (no address-0), overlay matches by name; KP text candidates deduped/flagged; flat-key JSON eHiLo + outside-ROM skipped | C1, C2, C6 | PASS 2026-12-18 (unittest, 9 tests) |
| I4 | Browser parsers (iz-imports.ts) | `node tests/iz-imports.test.mjs` | Same synthetic A2L/DCM/KP/JSON expectations in browser code; DetectedMap JSON (converter output) passes through; binary .ols → clear error pointing at converter | C1, G5 | PASS 2026-12-18 (6 tests) |
| I5 | Converter JSON → browser parser (real N20) | feed I1 JSON to parseIzDefinitions, romSize 4194300 | format OLS, lohi, 2,874 maps, 0 skipped; KF_PEDAL_2 address/size/labels intact | C1, D1 | PASS 2026-12-18 (node check) |
| I6 | Browser build + types | `npm run build`; `npx tsc --noEmit` | Static export succeeds; tsc clean | A1 | PASS 2026-12-18 |
| I7 | Browser end-to-end edit | [B] project from extracted N20 .bin → import definitions JSON → open KF_PEDAL_2 → edit cell → SAVE → export bin, byte-diff | Map list under OLS root, pedal/rpm labels correct, edit lands at the right file offset, export same size | B1, D2, F6 | PASS 2026-12-18 (step-3 E2E, headless Chrome/CDP: full 2,874-map JSON import ~2.6 s, KF_PEDAL_2 34.375% pedal 6500/5500/4500 rpm 37.199/40.801/46.000 → 55/58/62, SAVE new version, EXPORT same size 4,194,300, byte-diff 5 bytes all inside KF_PEDAL_2; video+screenshots in `demo/`, see `demo/README.md`) |
| I8 | Browser A2L/DCM/KP import | [B] import .a2l, then .dcm overlay, then .kp text into a project | A2L root appears; DCM attaches dcm_values by name without wiping roots; KP candidates flagged | C6, C7 | PASS 2026-12-18 (step-3 browser check, synthetic fixtures: A2L root KF_TEST 4x3, DCM overlay left roots intact, KP root 2 candidates 1x1; `demo/i8-*.png`) |
| I9 | Checksum honesty | converter stdout/report + tools/README | Checksum/CVN/RSA not corrected warning shown; no claim of flashable output | F5 | PASS 2026-12-18 (by inspection) |

## J. Real-file tests + WinOLS change ways (2026-12-18)
| # | Case | Expected | Status |
|---|---|---|---|
| J1 | Real A2L 92I2EV4B.a2l (MEVD17.2.9) converter | 37,087 definitions in, 7,412 editable maps, skipped counted | PASS 2026-12-18 |
| J2 | Real DAMOS OLS Tiguan MG1CS001 converter | 106,788 definitions in, 9,561 editable maps, binary 8,273,916 B extracted | PASS 2026-12-18 |
| J3 | Real DCM MG1 V6TFSI 1.87 MB | FESTWERTEBLOCK entries parsed (was 0, fixed) = 4,482 overlay entries, no address-0 maps | PASS 2026-12-18 |
| J4 | Change absolute (= fill) / relative addition / relative % | Existing add/fill/percent ops on selection, clamped | PASS (existing, D3) |
| J5 | Change by edit (/) 5-point matrix %/absolute | Bilinear TL/TR/centre/BL/BR across selection bounding box | see change-edit tests |
| J6 | Interpolate (I) | Interior filled linear from selection edges | see change-edit tests |
| J7 | Value +1/-1, Original F11, Repeat | Existing +/- keys, restore, repeat last op | existing D4/D10 |
| J8 | Change by edit DIALOG (WinOLS §5.15) | Toolbar button / right-click / `/`: Data source Current+Original Eprom, Addition+Percentage, 5 fields+sliders, Scale, realtime Preview, Reset, OK=preview, Cancel=zero change, no-selection refusal, invalid field disables OK | GUI record 21/21 (izsuite-byedit-dialog), unit 20/20 |
| J9 | Change by edit 5×3 + 1-line TOP | KFZW drag 5×3 Addition TL0 TR10 BL0 BR10 ramps +0..+10 all rows, outside untouched; LDRXN 1-line top-only TL0% TR10% full ramp (not half), bottom fields disabled (1-col: right disabled, left edge) | GUI record 17/17 (izsuite-byedit-5x3-line), unit 22/22 |
| J10 | Hexdump WinOLS levels (bar display) | Levels default (no ASCII dots), 8 bars/row from displayed values; Optimize button + Ctrl+B rescales to visible rows, range label resets full; ASCII toggle round-trip; 8b range 0–255, LoHi/HiLo flip changes bars with numbers; edited cell red above / blue below with original marker; View in Hexdump uncollapses hexdump | GUI record 18/18 (izsuite-hexdump-levels), unit 9/9 |

## K. Session quota + year range (2026-12-24)
| # | Case | Expected | Status |
|---|---|---|---|
| K1 | Create/reopen large OLS project (Golf 7 R DAMOS, 6,842 maps) | No sessionStorage QuotaExceededError; session copy slim (no binary/map list), editor reloads detection_data by fileId | PASS unit 2026-12-24 (`tests/session-project.test.mjs` 5/5, 5 MB quota simulated); GUI test stopped by Amer before completion |
| K2 | Create-project year dropdown | Current year down to 1990 (was hardcoded 1999–2009) | PASS unit 2026-12-24 |

## L. Muse Power KP mappack (2026-12-24)
| # | Case | Expected | Status |
|---|---|---|---|
| L1 | Power reply selection block | Only exact defined name+address maps kept; invented/mismatched dropped | PASS unit 2026-12-24 (`tests/muse-power.test.mjs`) |
| L2 | Generated Power .kp round-trip import | `Power KP` root, numbered groups, dims/dtype/endian/factor/offset/unit/axes preserved | PASS unit 2026-12-24 (`tests/iz-imports.test.mjs`) |
| L4 | KP main name = street-tuner name | OEM vendor name small in description only; missing street name falls back to group street label; duplicates disambiguated by address | PASS unit 2026-12-24 (`tests/muse-power.test.mjs`) |
| L3 | Press Power on PC project | Reply panel shows import status; left bar auto-opens Mappack Power KP groups; maps navigable/editable as definitions; checksum not corrected | Deploy + Amer press Power to verify live |

## M. Map-tree rendering performance (2026-12-24)
| # | Case | Expected | Status |
|---|---|---|---|
| M1 | 6,842-map project sidebar | Collapsed root/folder renders 0 map rows; expanded folder draws 80 rows + Show more; centre draws only clicked/open map | PASS unit 2026-12-24 (`tests/map-tree.test.mjs` 4/4); all 11 Node suites + Python 9 + tsc + build pass |
| M2 | Twin lookup / grouping / regions | Address-index O(1) twin, memoized grouping/sorting and mapRegions (no per-click 47M comparisons / fresh 6,842 arrays) | PASS unit 2026-12-24 |

## N. Desktop packaging .deb + AppImage (2026-12-24)
| # | Case | Expected | Status |
|---|---|---|---|
| N1 | `packaging/build-deb.sh` | `dist/izsuite_<version>_all.deb`, launcher serves 127.0.0.1:8099 + Power bridge 8765 | PASS 2026-12-24 (1.2.6, 2.1 MB, contents verified, copied to PC Desktop) |
| N2 | `packaging/build-appimage.sh` | `dist/IZSuite-<version>-x86_64.AppImage` executable, extract contains app + bridge + launcher | PASS 2026-12-24 (1.2.6, 3.4 MB, extracted AppRun served editor HTTP 200 + bridge health ok, copied to PC Desktop, hash verified) |

## O. WinOLS map window (2026-12-25)
| # | Case | Expected | Status |
|---|---|---|---|
| O1 | Title-bar controls | Gear (Properties, Alt+Enter), Minimize, Maximize/Restore (Ctrl+1), Close on every map window, text/2D and 3D headers | PASS GUI 2026-12-25 (izsuite-map-window, 30/30) |
| O2 | Minimize + restore | Window hides, minimized bar at workspace bottom, click bar (or sidebar map) restores same rect/mode, cell edits survive | PASS GUI 2026-12-25 (KFZW edit 21.8→22.8 survived) |
| O3 | Maximize / restore | Button, double-click title, Ctrl+1 fill workspace and return exact previous rect; drag/resize disabled while maximized | PASS GUI 2026-12-25 (Ctrl+1 via CDP key, Chromium reserves Ctrl+digit) |
| O4 | Arrange windows | Ctrl+3 cascade 28px offsets, Ctrl+4 tile vertical, Ctrl+5 tile horizontal exact fill no overlap, Ctrl+9 fit/optimize to content, Ctrl+0 window list (name/address/mode, click focuses), Ctrl+Shift+F4 close all (edits kept, Properties dialog closed) | PASS GUI 2026-12-25 (Ctrl keys via CDP, see O3) |
| O5 | Properties + view cycle | Gear and Alt+Enter open Properties (Map/X axis/Y axis), Cancel closes; T / Shift+T cycle Text→2D→3D respecting availability | PASS GUI 2026-12-25 |
| O6 | Layout math unit | Maximize/minimize/restore modes, cascade clamp, tile exact fill (incl. odd sizes), fit clamp, view cycle, close-state clearing | PASS unit 2026-12-25 (`tests/map-window.test.mjs` 10/10); all Node suites + Python 9 + tsc + build pass |
| O7 | Not in this pass | Slices/Layers views, twin windows, f(x) factor wizard, Number-to-Text, full Properties field set; exact WinOLS minimize shortcut / axis-sheet order / map-window roll-up NOT FOUND in manual | Phase 2, only on Amer's go |
