"""OLS/KP/KB -> MapForge maps. Uses vendored GPL-3.0 ols_reader (see LICENSE)."""
from __future__ import annotations
import struct
from pathlib import Path
from .core import EcuFile, MapDef
from .ols_reader import OLSReader

_DT = {"UBYTE":"u8","SBYTE":"i8","UWORD":"u16","SWORD":"i16","ULONG":"u32","SLONG":"i32","FLOAT32":"f32","FLOAT32_IEEE":"f32"}
_FMT = {"u8":("B",1),"i8":("b",1),"u16":("H",2),"i16":("h",2),"u32":("I",4),"i32":("i",4),"f32":("f",4)}

def _axis_values(data, ax, n, endian):
    if ax is None or not data or n <= 0:
        return []
    dt = _DT.get((ax.data_type or "UWORD").upper(), "u16")
    fmt, size = _FMT[dt]
    pre = ">" if endian == "big" else "<"
    out = []
    for i in range(n):
        off = ax.address + i * size
        if off < 0 or off + size > len(data):
            break
        out.append(struct.unpack_from(pre + fmt, data, off)[0] * ax.factor + ax.offset)
    return out

def load_ols(path):
    p = Path(path)
    reader = OLSReader(p)
    ols = reader.parse()
    data = b""
    version_name = ""
    if ols.binary_versions:
        # Prefer the version literally named Original, else first/largest.
        vers = sorted(ols.binary_versions,
                      key=lambda v: (v.name.lower() != "original", -v.blob_size))
        for v in vers:
            try:
                data = reader.extract_binary(v)
                if data:
                    version_name = v.name
                    break
            except Exception:
                continue
    endian = "big" if getattr(ols, "big_endian_data", False) else "little"
    folder_names = {f.idx: (f.description or f.name) for f in getattr(ols, "folders", [])}
    maps, symbols, seen = [], [], set()
    for par in ols.parameters:
        symbols.append({"name": par.name, "offset": par.data_offset})
        if par.name in seen:  # DAMOS duplicates: keep first definition
            continue
        seen.add(par.name)
        dt = _DT.get((par.data_type or "UWORD").upper(), "u16")
        typ = (par.param_type or "VALUE").upper()
        if typ == "MAP":
            # WinOLS MAP (type 5) storage is transposed vs display:
            # display rows = par.cols (Y), cols = par.rows (X).
            rows, cols, transpose = max(par.cols,1), max(par.rows,1), True
        elif typ == "CURVE":
            rows, cols, transpose = 1, max(par.cols,1), False
        else:
            rows, cols, transpose = 1, 1, False
        x_ax, y_ax = par.x_axis, par.y_axis
        maps.append(MapDef(
            name=par.name, address=par.data_offset, rows=rows, cols=cols,
            dtype=dt, endian=endian, factor=par.factor, offset=par.offset,
            x_axis=_axis_values(data, x_ax, cols, endian),
            y_axis=_axis_values(data, y_ax, rows, endian) if typ == "MAP" else [],
            x_name=(x_ax.description if x_ax else "X") or "X",
            y_name=(y_ax.description if y_ax else "Y") or "Y",
            x_unit=(x_ax.id if x_ax else "") or "",
            y_unit=(y_ax.id if y_ax else "") or "",
            unit=par.unit or "", description=par.description or "",
            source=f"{p.suffix.upper().lstrip('.')} DAMOS {typ}",
            folder=folder_names.get(par.folder_id, f"Folder {par.folder_id}") if par.folder_id else typ,
            transpose=transpose,
            note="Defined map from file - verify on exact SW, checksum after edit"))
    meta = {"definition_only": not bool(data), "ols_version": ols.version,
            "make": ols.make, "model": ols.model, "engine": ols.engine,
            "ecu_type": ols.ecu_type, "sw_number": ols.sw_number,
            "hw_number": ols.hw_number, "binary_version": version_name,
            "parameters": len(ols.parameters)}
    kind = {".ols":"WinOLS project (OLS DAMOS + binary)",
            ".kp":"WinOLS map pack (KP)", ".kb":"KB map pack"}.get(p.suffix.lower(), "OLS/KP")
    return EcuFile(str(p), bytearray(data), kind, symbols, 0, maps, meta)
