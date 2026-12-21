# IZSuite step 3 — E2E proof (2026-12-18)

Headless Chromium (CDP, `drive.mjs final`) serving `ZedSuite/out/` on
127.0.0.1:8765. No app crash; no rebuild needed; MyZSuite untouched.

## Flow (video `izsuite-n20-kf-pedal2-e2e.mp4`, 91 s, 2,136,911 bytes,
1280×800 H.264 + AAC silent track, faststart, captioned, red cursor)

1. First run: English + Light → Start.
2. Upload → project "BMW N20 MEVD17 KF_PEDAL_2 demo" from extracted
   binary `n20_stock.bin` (4,194,300 bytes, via
   `tools/iz_convert.py ~/workspace/user/files/BMW_N20_-_2.0T-184HP-BOSCH_MEV1746.ols`).
   ECU "Unknown / not detected" as expected.
3. Import definitions `n20.definitions.json` — **full 2,874 maps, no trim**
   (import detected in ~2.6 s; "Mappack OLS", hexdump header "• 2874 maps").
4. Search/open `1A343A-KF_PEDAL_2` 12×12: pedal % across (0–58, shown
   rounded), rpm down the side (6500 top … 500 bottom).
5. Aggressive high-rpm / mid-pedal edits (double-click cell → value → Apply),
   pedal column 34.375 % (shown "34.00"):
   - 6500 rpm: 37.199 → **55**
   - 5500 rpm: 40.801 → **58**
   - 4500 rpm: 46.000 → **62**
6. SAVE → new version "KF_PEDAL_2 aggressive" → Apply.
7. EXPORT → `downloads/BMW N20 MEVD17 KF_PEDAL_2 demo_KF_PEDAL_2 aggressive.bin`
   (4,194,300 bytes). Checksum not supported/not corrected.

## Byte-diff vs stock extracted bin

Same size. **5 bytes differ, all inside KF_PEDAL_2**
(0x1A343A–0x1A3559); 3 UInt16-LE cells, factor 1/256:

| Offset | rpm / pedal | Raw stock → edited | Scaled stock → edited |
|---|---|---|---|
| 0x1A351E | 4500 / 34.375 % | 11776 → 15872 | 46.000 → 62.000 |
| 0x1A3536 | 5500 / 34.375 % | 10445 → 14848 | 40.801 → 58.000 |
| 0x1A354E | 6500 / 34.375 % | 9523 → 14080 | 37.199 → 55.000 |

Changed bytes: `0x1A351F 2E→3E`, `0x1A3536 CD→00`, `0x1A3537 28→3A`,
`0x1A354E 33→00`, `0x1A354F 25→37` (4500-rpm low byte 0x00 unchanged).
SHA-256 stock `7b8a827ec00076ac929d2888cc22f164cc8e438c9e384147d215972d2f2e4ba8`,
export `7491035b980fd929f5aba9278f79828ad62c124149bdd85705cb2d746acdefc6`.

> Checksum/CVN/RSA NOT corrected — verify in tuning software, correct
> checksum with a verified tool before any flashing. Candidate edit only.

## I8 browser check (`drive.mjs i8`, screenshots `i8-*.png`)

Synthetic fixtures (`test.a2l`, `test.dcm`, `pack.kp`): A2L import →
"Mappack A2L", `2000-KF_TEST 4x3`; DCM overlay import → roots/map intact
(1 map, no wipe; `dcm_values` attach not visually inspected); KP text →
"Mappack KP", `2000-KF_TEST 1x1` + `2100-KL_CURVE 1x1` (3 maps total).

Screenshots `01-*.png` … `11-*.png`; logs `final.log`, `i8.log`.
