#!/usr/bin/env python3
"""IZSuite step-2 converter: OLS / A2L / DAMOS / DCM / KP / KB / JSON -> ZedSuite definitions.

Reads a definition file (WinOLS .ols project, ASAP2 .a2l / DAMOS text,
ETAS .dcm calibration, WinOLS .kp/.kb map pack, or a JSON mappack /
definitions file), optionally with the matching binary, and writes a
definitions JSON in the exact shape the ZedSuite/IZSuite editor already
imports in the browser (``DetectedMap``: see
``ZedSuite/src-tauri/src/models.rs`` and the browser JSON import in
``ZedSuite/src/lib/local/detector.ts``)::

    {"success": true, "format": "OLS", "byte_order": "lohi",
     "total_maps": N, "maps": [ {name, address, size, dimensions,
     data_type, correction_factor, offset, x_axis_address, ...,
     external_source}, ... ],
     "iz_report": {...counts, skipped reasons, checksum warning...}}

For an .ols with an embedded binary the ROM is also extracted
(``--binary-out``, default ``<input-stem>.bin`` next to the JSON), so the
browser workflow is: create a project from the extracted .bin, then
"Import definitions" with the JSON. The same JSON import accepts the
A2L/DCM/KP/KB files directly in the browser (iz-imports.ts); this tool is
the path for .ols containers and for offline/batch conversion.

Only maps the editor can actually edit are emitted by default: 8/16-bit
cells (the viewer's cell size is 1 or 2 bytes), MAP/CURVE (plus VALUE
scalars with --include-values). Everything skipped is counted by reason
in iz_report -- nothing is silently dropped or invented.

CHECKSUM WARNING: IZSuite does not correct ECU checksums, CVN or RSA
signatures for these ECUs. After any edit, correct the checksum with a
verified tool for the exact ECU/software, keep a stock backup, and verify
in tuning software before flashing. Never let editor and flasher both
correct checksums.

Parsers are the vendored GPL-3.0 MapForge parsers in mapforge_parsers/
(see its NOTICE.md / LICENSE.GPL-3.0.txt).
"""
from __future__ import annotations

import argparse
import json
import re
import struct
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from mapforge_parsers import formats as F          # noqa: E402
from mapforge_parsers.core import CHECKSUM_WARNING, MapDef  # noqa: E402
from mapforge_parsers.ols_reader import OLSReader  # noqa: E402

DTYPE_NAME = {"u8": "UInt8", "i8": "Int8", "u16": "UInt16", "i16": "Int16",
              "u32": "UInt32", "i32": "Int32", "f32": "Float32"}
DTYPE_SIZE = {"u8": 1, "i8": 1, "u16": 2, "i16": 2, "u32": 4, "i32": 4, "f32": 4}
EDITABLE_DTYPES = {"u8", "i8", "u16", "i16"}  # viewer cellBytes is 1 or 2
OLS_DT = {"UBYTE": "u8", "SBYTE": "i8", "UWORD": "u16", "SWORD": "i16",
          "ULONG": "u32", "SLONG": "i32", "FLOAT32": "f32", "FLOAT32_IEEE": "f32"}
MAX_DIM = 512


# --------------------------------------------------------------------------
# Intermediate map -> DetectedMap
# --------------------------------------------------------------------------
def _axis_label(name: str, unit: str):
    name, unit = (name or "").strip(), (unit or "").strip()
    if name and unit and unit not in name:
        return f"{name} ({unit})"
    return name or unit or None


def to_detected(m: dict) -> dict:
    """m: intermediate dict (see producers below). Returns DetectedMap shape.

    Transposed storage (DAMOS MAP in an .ols, MapForge transpose=True):
    file cell index = col*rows + row for display[row][col]. The editor
    reads external maps row-major only, so we emit the grid transposed
    with its axes swapped (rows<->cols, X<->Y): every cell stays at its
    correct file offset and correctly labelled, the grid is just shown
    rotated vs WinOLS (use the editor's invert-display to flip it back).
    Flagged with iz_transposed=true.
    """
    rows, cols = m["rows"], m["cols"]
    x, y = m.get("x") or {}, m.get("y") or {}
    transposed = bool(m.get("transpose")) and rows > 1 and cols > 1
    if transposed:
        rows, cols = cols, rows
        x, y = y, x
    cell = DTYPE_SIZE[m["dtype"]]
    d = {
        "id": f"iz-{m['external_source'].lower()}-{m['address']:x}-{m['name']}",
        "name": m["name"],
        "address": m["address"],
        "size": rows * cols * cell,
        "dimensions": ({"OneDimensional": {"length": cols}}
                       if rows == 1 and cols > 1
                       else {"TwoDimensional": {"rows": rows, "cols": cols}}),
        "data_type": DTYPE_NAME[m["dtype"]],
        "unit": m.get("unit") or None,
        "description": m.get("description") or f"Imported definition {m['name']}",
        "confidence": 1.0,
        "x_axis_address": x.get("address") or None,
        "y_axis_address": y.get("address") or None,
        "correction_factor": m["factor"] if m.get("factor") else 1.0,
        "offset": m.get("offset") or 0.0,
        "x_axis_correction": x.get("factor") or 1.0,
        "y_axis_correction": y.get("factor") or 1.0,
        "x_axis_offset": x.get("offset") or None,
        "y_axis_offset": y.get("offset") or None,
        "x_label": _axis_label(x.get("name", ""), x.get("unit", "")),
        "y_label": _axis_label(y.get("name", ""), y.get("unit", "")),
        "y_axis_inverted": None,
        "codeblock_id": None,
        "codeblock_start_address": None,
        "codeblock_end_address": None,
        "category": m.get("category") or "Other",
        "subcategory": m.get("category") or "Other",
        "external_source": m["external_source"],
    }
    # Axis points written in the definition itself (exact labels; the
    # viewer only uses them when there is no axis address, so drop the
    # address when we have trustworthy values -- the viewer's axis reader
    # assumes signed 16-bit cells in project byte order, which is wrong
    # for e.g. UBYTE axes).
    for prefix, ax, count in (("x", x, cols), ("y", y, rows)):
        vals = ax.get("values") or []
        if len(vals) == count and count > 0:
            d[f"{prefix}_axis_values"] = [float(v) for v in vals]
            d[f"{prefix}_axis_address"] = None
    if m["endian"] == "little" and cell > 1:
        d["is_little_endian"] = True
    if transposed:
        d["iz_transposed"] = True
    if m.get("dcm_values") is not None:
        d["dcm_values"] = m["dcm_values"]
    return d


def _axis_values(data: bytes, address: int, count: int, dtype: str,
                 endian: str, factor: float, offset: float):
    if not data or not address or count <= 0 or dtype not in DTYPE_SIZE:
        return []
    fmt = {"u8": "B", "i8": "b", "u16": "H", "i16": "h",
           "u32": "I", "i32": "i", "f32": "f"}[dtype]
    size = DTYPE_SIZE[dtype]
    pre = ">" if endian == "big" else "<"
    out = []
    for i in range(count):
        off = address + i * size
        if off < 0 or off + size > len(data):
            return []
        out.append(struct.unpack_from(pre + fmt, data, off)[0] * factor + offset)
    return out


# --------------------------------------------------------------------------
# Producers: each returns (intermediate maps, binary bytes, meta, skipped)
# --------------------------------------------------------------------------
def from_ols(path: Path, include_values: bool):
    """WinOLS .ols project or binary .kp/.kb pack, via MapForge ols_reader.

    Adapted from MapForge ols.py load_ols (same MAP transpose rule), but
    keeps axis addresses/factors and prefers MAP/CURVE over a same-named
    VALUE when de-duplicating.
    """
    reader = OLSReader(path)
    ols = reader.parse()
    data, version_name = b"", ""
    if ols.binary_versions:
        vers = sorted(ols.binary_versions,
                      key=lambda v: (v.name.lower() != "original", -v.blob_size))
        for v in vers:
            try:
                data = reader.extract_binary(v)
            except Exception:
                continue
            if data:
                version_name = v.name
                break
    endian = "big" if getattr(ols, "big_endian_data", False) else "little"
    folder_names = {f.idx: (f.description or f.name)
                    for f in getattr(ols, "folders", [])}
    source = path.suffix.upper().lstrip(".") or "OLS"
    rank = {"MAP": 0, "CURVE": 1, "VALUE": 2}
    params = sorted(ols.parameters, key=lambda p: rank.get(p.param_type, 3))
    maps, skipped, seen = [], Counter(), set()
    for par in params:
        if par.name in seen:
            skipped["duplicate_name"] += 1
            continue
        seen.add(par.name)
        typ = (par.param_type or "VALUE").upper()
        if typ == "VALUE" and not include_values:
            skipped["value_scalar_not_included"] += 1
            continue
        if typ not in ("MAP", "CURVE", "VALUE"):
            skipped[f"type_{typ.lower()}"] += 1
            continue
        dt = OLS_DT.get((par.data_type or "UWORD").upper(), "u16")
        if typ == "MAP":   # WinOLS/DAMOS MAP storage is transposed (ols.py)
            rows, cols, transpose = max(par.cols, 1), max(par.rows, 1), True
        elif typ == "CURVE":
            rows, cols, transpose = 1, max(par.cols, 1), False
        else:
            rows, cols, transpose = 1, 1, False

        def axis(ax, count):
            if ax is None:
                return {}
            adt = OLS_DT.get((ax.data_type or "UWORD").upper(), "u16")
            return {"name": ax.description or "", "unit": ax.id or "",
                    "address": ax.address or 0, "factor": ax.factor,
                    "offset": ax.offset,
                    "values": _axis_values(data, ax.address, count, adt,
                                           endian, ax.factor, ax.offset)}
        maps.append({
            "name": par.name, "address": par.data_offset, "rows": rows,
            "cols": cols, "dtype": dt, "endian": endian,
            "factor": par.factor, "offset": par.offset, "unit": par.unit or "",
            "description": par.description or "",
            "category": folder_names.get(par.folder_id) or typ,
            "transpose": transpose, "external_source": source,
            "x": axis(par.x_axis, cols),
            "y": axis(par.y_axis, rows) if typ == "MAP" else {},
        })
    meta = {"ols_version": ols.version, "make": ols.make, "model": ols.model,
            "engine": ols.engine, "ecu_type": ols.ecu_type,
            "sw_number": ols.sw_number, "hw_number": ols.hw_number,
            "binary_version": version_name, "parameters": len(ols.parameters),
            "is_kp_file": bool(getattr(ols, "is_kp_file", False))}
    return maps, data, meta, skipped


def _mapdef_to_intermediate(m: MapDef, source: str, data: bytes = b"") -> dict:
    return {
        "name": m.name, "address": m.address, "rows": m.rows, "cols": m.cols,
        "dtype": m.dtype, "endian": m.endian, "factor": m.factor,
        "offset": m.offset, "unit": m.unit, "description": m.description,
        "category": m.folder or source, "transpose": m.transpose,
        "external_source": source,
        "x": {"name": m.x_name, "unit": m.x_unit, "values": list(m.x_axis)},
        "y": {"name": m.y_name, "unit": m.y_unit, "values": list(m.y_axis)},
    }


def from_a2l(text: str, source: str, include_values: bool = False):
    maps, _symbols, meta = F.parse_a2l(text)
    skipped = Counter()
    out = []
    for m in maps:
        if "VALUE" in m.source and not include_values:
            skipped["value_scalar_not_included"] += 1
            continue
        out.append(_mapdef_to_intermediate(m, source))
    return out, b"", meta, skipped


def from_dcm(text: str):
    """DCM carries values but no addresses: overlay entries only."""
    entries = []
    for m in F.parse_dcm(text):
        entries.append({"name": m.name, "rows": m.rows, "cols": m.cols,
                        "description": m.description})
    # parse_dcm does not retain the values; re-read them for the overlay.
    values = {}
    for mm in re.finditer(
            r"(KENNFELD|KENNLINIE|FESTWERTEBLOCK|FESTWERT|STUETZSTELLENVERTEILUNG)\s+(\S+)(.*?)(?=\n(?:KENNFELD|KENNLINIE|FESTWERTEBLOCK|FESTWERT|STUETZSTELLENVERTEILUNG|FUNKTIONEN|END)\b|\Z)",
            text, re.S):
        _kind, name, body = mm.groups()
        vals = []
        for chunk in re.findall(r"WERT\s+([-\d.eE+ ]+)", body):
            vals += [float(x) for x in chunk.split()]
        # ETAS writes axis breakpoints as ST/X then values as WERT; keep
        # only WERT (the calibration values) for the overlay.
        values[name] = vals
    for e in entries:
        e["values"] = values.get(e["name"], [])
    return entries


def from_kp_text(text: str, source: str):
    maps = F.parse_kp(text)
    out = []
    for m in maps:
        d = _mapdef_to_intermediate(m, source)
        d["rows"], d["cols"] = 1, 1
        d["description"] = (m.note or "Candidate from KP/KB text - "
                            "size/scaling not decoded, verify")
        out.append(d)
    return out, b"", {}, Counter()


def from_json(text: str):
    """JSON mappack (flat WinOLS keys), DetectedMap list, or MapForge defs."""
    root = json.loads(text)
    items = root if isinstance(root, list) else (
        root.get("maps") or root.get("Maps") or [])
    maps, skipped = [], Counter()
    for it in items:
        if not isinstance(it, dict):
            skipped["not_an_object"] += 1
            continue
        if "Fieldvalues.StartAddr.Cpu" in it or "Name" in it:
            m = _flat_key_map(it)
        elif "dimensions" in it and "address" in it:
            m = _detected_map(it)      # already editor shape (our output)
        elif "name" in it and "address" in it:
            m = _mapforge_map(it)
        else:
            m = None
        if m is None:
            skipped["unrecognised_or_incomplete"] += 1
        else:
            maps.append(m)
    meta = {"byte_order_hint": root.get("byte_order") if isinstance(root, dict) else None}
    return maps, b"", meta, skipped


def _addr(v):
    if isinstance(v, (int, float)):
        return int(v)
    if isinstance(v, str):
        s = v.strip()
        if s.startswith("$"):
            return int(s[1:], 16)
        return int(s, 0)
    raise ValueError("bad address")


def _flat_key_map(it: dict):
    try:
        name = str(it.get("Name") or it.get("name") or "").strip()
        address = _addr(it.get("Fieldvalues.StartAddr.Cpu",
                               it.get("Fieldvalues.StartAddr", it.get("address"))))
        cols = int(float(it.get("Columns", it.get("cols", 1))))
        rows = int(float(it.get("Rows", it.get("rows", 1))))
    except Exception:
        return None
    if not name:
        return None
    org = str(it.get("DataOrg", "eLoHi")).lower().lstrip("e")
    org_map = {"byte": ("u8", "little"), "lohi": ("u16", "little"),
               "hilo": ("u16", "big"), "lohilohi": ("u32", "little"),
               "hilohilo": ("u32", "big"), "float": ("f32", "little"),
               "floathilo": ("f32", "big")}
    dtype, endian = org_map.get(org, ("u16", "little"))
    if str(it.get("bSigned", "0")) in ("1", "true", "True") and dtype.startswith("u"):
        dtype = "i" + dtype[1:]

    def axis(prefix):
        try:
            addr = _addr(it[f"{prefix}.DataAddr.Cpu"])
        except Exception:
            addr = 0
        return {"name": str(it.get(f"{prefix}.Name", "") or ""),
                "unit": str(it.get(f"{prefix}.Unit", "") or ""),
                "address": addr,
                "factor": float(it.get(f"{prefix}.Factor", 1) or 1),
                "offset": float(it.get(f"{prefix}.Offset", 0) or 0)}
    return {"name": name, "address": address, "rows": rows, "cols": cols,
            "dtype": dtype, "endian": endian,
            "factor": float(it.get("Fieldvalues.Factor", it.get("factor", 1)) or 1),
            "offset": float(it.get("Fieldvalues.Offset", it.get("offset", 0)) or 0),
            "unit": str(it.get("Fieldvalues.Unit", "") or ""),
            "description": str(it.get("Comment", "") or ""),
            "category": str(it.get("FolderName", "Other") or "Other").removeprefix("Z-"),
            "transpose": False, "external_source": "JSON",
            "x": axis("AxisX"), "y": axis("AxisY")}


def _detected_map(it: dict):
    dims = it.get("dimensions") or {}
    two = dims.get("TwoDimensional") or {}
    one = dims.get("OneDimensional") or {}
    rows = int(two.get("rows", 1)); cols = int(two.get("cols", one.get("length", 1)))
    dt = {v: k for k, v in DTYPE_NAME.items()}.get(it.get("data_type"), "u16")
    return {"name": it.get("name") or "", "address": int(it["address"]),
            "rows": rows, "cols": cols, "dtype": dt,
            "endian": "little" if it.get("is_little_endian") else "big",
            "factor": it.get("correction_factor") or 1.0,
            "offset": it.get("offset") or 0.0, "unit": it.get("unit") or "",
            "description": it.get("description") or "",
            "category": it.get("category") or "Other", "transpose": False,
            "external_source": it.get("external_source") or "JSON",
            "x": {"name": it.get("x_label") or "", "address": it.get("x_axis_address") or 0,
                  "factor": it.get("x_axis_correction") or 1.0,
                  "offset": it.get("x_axis_offset") or 0.0,
                  "values": it.get("x_axis_values") or []},
            "y": {"name": it.get("y_label") or "", "address": it.get("y_axis_address") or 0,
                  "factor": it.get("y_axis_correction") or 1.0,
                  "offset": it.get("y_axis_offset") or 0.0,
                  "values": it.get("y_axis_values") or []}}


def _mapforge_map(it: dict):
    try:
        m = MapDef(**{k: it[k] for k in
                      ("name", "address", "rows", "cols", "dtype", "endian",
                       "factor", "offset", "x_axis", "y_axis", "x_name",
                       "y_name", "unit", "description", "folder", "transpose",
                       "x_unit", "y_unit") if k in it})
        if isinstance(m.address, str):
            m.address = int(m.address, 0)
        m.validate()
    except Exception:
        return None
    return _mapdef_to_intermediate(m, "JSON")


# --------------------------------------------------------------------------
# Filtering / address rebasing
# --------------------------------------------------------------------------
def filter_editable(maps, rom_size: int, base_address: int, skipped: Counter):
    """Keep editor-editable maps; count every skip. Rebases CPU addresses.

    A2L/DAMOS addresses are often CPU addresses (e.g. TriCore cached
    0x800xxxxx / uncached 0xA00xxxxx). With --base-address they are
    rebased explicitly; without it, only the well-known 0x80000000 /
    0xA0000000 segment bits are stripped when the result fits the ROM --
    and that is reported, never silent.
    """
    kept, rebased = [], 0
    for m in maps:
        if not m.get("name"):
            skipped["no_name"] += 1
            continue
        if m["dtype"] not in EDITABLE_DTYPES:
            skipped[f"dtype_{m['dtype']}_not_editable_in_editor"] += 1
            continue
        if not (1 <= m["rows"] <= MAX_DIM and 1 <= m["cols"] <= MAX_DIM):
            skipped["bad_dimensions"] += 1
            continue
        addr = m["address"]
        if base_address:
            addr -= base_address
        elif rom_size and addr >= rom_size:
            for seg in (0x80000000, 0xA0000000):
                if addr >= seg and addr - seg < rom_size:
                    addr -= seg
                    rebased += 1
                    break
        size = m["rows"] * m["cols"] * DTYPE_SIZE[m["dtype"]]
        if addr < 0 or (rom_size and addr + size > rom_size):
            skipped["outside_rom"] += 1
            continue
        m = dict(m, address=addr)
        # Axis addresses get the same rebasing treatment.
        for key in ("x", "y"):
            ax = dict(m.get(key) or {})
            a = ax.get("address") or 0
            if a and base_address:
                a -= base_address
            elif a and rom_size and a >= rom_size:
                for seg in (0x80000000, 0xA0000000):
                    if a >= seg and a - seg < rom_size:
                        a -= seg
                        break
            if a and rom_size and a >= rom_size:
                a = 0  # unusable axis address: drop it, keep the map
            ax["address"] = a
            m[key] = ax
        kept.append(m)
    return kept, rebased


def dominant_byte_order(maps):
    lo = sum(1 for m in maps if m["endian"] == "little" and DTYPE_SIZE[m["dtype"]] > 1)
    hi = sum(1 for m in maps if m["endian"] == "big" and DTYPE_SIZE[m["dtype"]] > 1)
    if lo == hi == 0:
        return None
    return "lohi" if lo >= hi else "hilo"


def apply_dcm_overlay(detected: list, entries: list):
    """Attach DCM values to same-named definitions. Returns (matched, unmatched)."""
    by_name = {}
    for d in detected:
        by_name.setdefault(d["name"], d)
    matched, unmatched = 0, []
    for e in entries:
        d = by_name.get(e["name"])
        if d is None:
            unmatched.append(e["name"])
            continue
        d["dcm_values"] = e["values"]
        matched += 1
    return matched, unmatched


# --------------------------------------------------------------------------
def convert(input_path: Path, binary_path=None, overlay_path=None,
            definitions_path=None, include_values=False, base_address=0):
    suffix = input_path.suffix.lower()
    raw = input_path.read_bytes()
    text = F.decode_text(raw)
    binary, meta, skipped = b"", {}, Counter()
    dcm_entries = None

    if suffix == ".dcm":
        dcm_entries = from_dcm(text)
        fmt = "DCM"
        if definitions_path:
            base = convert(Path(definitions_path), binary_path=binary_path,
                           include_values=include_values,
                           base_address=base_address)
            matched, unmatched = apply_dcm_overlay(base["maps"], dcm_entries)
            base["iz_report"]["dcm_overlay"] = {
                "entries": len(dcm_entries), "matched": matched,
                "unmatched": unmatched[:50], "unmatched_count": len(unmatched)}
            return base, base.pop("_binary", b"")
        maps = []  # no addresses in a DCM: nothing editable on its own
        meta = {"dcm_entries": len(dcm_entries)}
    elif suffix in (".ols", ".kp", ".kb") and not _looks_like_text(raw):
        maps, binary, meta, skipped = from_ols(input_path, include_values)
        fmt = suffix.upper().lstrip(".")
    elif suffix in (".a2l", ".damos", ".dam") or "/begin CHARACTERISTIC" in text:
        maps, binary, meta, skipped = from_a2l(text, "A2L", include_values)
        fmt = "A2L"
    elif suffix == ".json" or text.lstrip()[:1] in "{[":
        maps, binary, meta, skipped = from_json(text)
        fmt = "JSON"
    elif suffix in (".kp", ".kb", ".damos", ".dam", ".txt"):
        maps, binary, meta, skipped = from_kp_text(text, suffix.upper().lstrip("."))
        fmt = suffix.upper().lstrip(".")
    else:
        raise ValueError(f"unsupported input type: {input_path.name} "
                         "(.ols/.a2l/.damos/.dcm/.kp/.kb/.json expected)")

    if binary_path:
        binary = Path(binary_path).read_bytes()
    rom_size = len(binary)
    total_in = len(maps)
    maps, rebased = filter_editable(maps, rom_size, base_address, skipped)
    detected = [to_detected(m) for m in maps]

    report = {
        "input": input_path.name, "format": fmt,
        # Every input definition is either emitted or counted in skipped.
        "definitions_in": len(detected) + sum(
            v for k, v in skipped.items()
            if k != "addresses_rebased_segment_bits"),
        "maps_emitted": len(detected),
        "skipped": dict(skipped), "rom_size": rom_size or None,
        "addresses_rebased_segment_bits": rebased,
        "meta": meta, "checksum_warning": CHECKSUM_WARNING,
        "note": ("Maps are candidates from the definition file - verify "
                 "address/scaling on the exact ECU/software before editing. "
                 "iz_transposed maps are shown rotated vs WinOLS so every "
                 "cell keeps its correct file offset in the editor."),
    }
    if dcm_entries is not None:
        report["dcm_overlay"] = {
            "entries": len(dcm_entries), "matched": 0,
            "note": "DCM has values but no addresses: re-run with "
                    "--definitions <defs> or --overlay on a definition "
                    "file to attach values by name. No address-0 maps "
                    "are emitted (they would edit offset 0).",
            "names": [e["name"] for e in dcm_entries[:50]]}
    if overlay_path:
        entries = from_dcm(F.decode_text(Path(overlay_path).read_bytes()))
        matched, unmatched = apply_dcm_overlay(detected, entries)
        report["dcm_overlay"] = {"entries": len(entries), "matched": matched,
                                 "unmatched": unmatched[:50],
                                 "unmatched_count": len(unmatched)}

    out = {"success": True, "format": fmt,
           "byte_order": dominant_byte_order(maps),
           "total_maps": len(detected), "maps": detected,
           "iz_report": report, "_binary": binary}
    return out, binary


def _looks_like_text(raw: bytes) -> bool:
    head = raw[:4096]
    if not head:
        return True
    printable = sum(1 for b in head if 9 <= b <= 13 or 32 <= b < 127 or b >= 160)
    return printable / len(head) > 0.95


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(
        description="Convert OLS/A2L/DAMOS/DCM/KP/KB/JSON definitions to "
                    "IZSuite/ZedSuite browser-importable definitions JSON.")
    ap.add_argument("input", help=".ols/.a2l/.damos/.dcm/.kp/.kb/.json file")
    ap.add_argument("-b", "--binary", help="matching binary (.bin) for ROM-size checks")
    ap.add_argument("-o", "--output", help="output definitions JSON (default <input>.definitions.json)")
    ap.add_argument("--binary-out", help="extracted binary path for .ols (default <input>.bin beside output; '-' = none)")
    ap.add_argument("--overlay", help=".dcm file whose values attach to same-named maps")
    ap.add_argument("--definitions", help="with a .dcm input: definitions file to overlay onto")
    ap.add_argument("--include-values", action="store_true",
                    help="also emit VALUE scalars (1x1) from OLS/A2L")
    ap.add_argument("--base-address", default="0",
                    help="CPU base address to subtract from definition addresses (e.g. 0x80000000)")
    args = ap.parse_args(argv)

    input_path = Path(args.input)
    if not input_path.is_file():
        print(f"error: no such file: {input_path}", file=sys.stderr)
        return 2
    try:
        base_address = int(args.base_address, 0)
        out, binary = convert(input_path, binary_path=args.binary,
                              overlay_path=args.overlay,
                              definitions_path=args.definitions,
                              include_values=args.include_values,
                              base_address=base_address)
    except Exception as e:  # honest failure, no partial output
        print(f"error: {e}", file=sys.stderr)
        return 1
    out.pop("_binary", None)

    output = Path(args.output) if args.output else input_path.with_suffix(".definitions.json")
    output.write_text(json.dumps(out, ensure_ascii=False), encoding="utf-8")
    rep = out["iz_report"]
    print(f"{rep['format']}: {rep['definitions_in']} definitions in, "
          f"{rep['maps_emitted']} editable maps emitted -> {output}")
    if rep["skipped"]:
        print("skipped:", json.dumps(rep["skipped"]))
    if binary and not args.binary:
        if args.binary_out != "-":
            bin_out = Path(args.binary_out) if args.binary_out else output.with_suffix(".bin")
            bin_out.write_bytes(binary)
            print(f"extracted binary: {len(binary)} bytes -> {bin_out}")
    print(CHECKSUM_WARNING)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
