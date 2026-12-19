# Vendored parsers — attribution / licence

`ols_reader.py`, `formats.py`, `core.py`, `ols.py` in this directory are
copied from **MapForge ECU Studio** (`~/workspace/mapforge-ecu-studio/`,
`src/mapforge/`), which is licensed **GPL-3.0-only**. The full licence text
is in `LICENSE.GPL-3.0.txt` next to this file. IZSuite (derived from
ZedSuite) is likewise GPL-3.0-only.

`ols_reader.py` itself notes it reads the WinOLS `.ols`/`.kp` containers
generically; no proprietary WinOLS/DAMOS assets are included. Map
definitions produced with these parsers are candidates until verified
against the exact ECU/software — see `../README.md` (checksum warning).
