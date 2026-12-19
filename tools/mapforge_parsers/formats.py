"""Generic, clean-room parsers for common ECU tuning file formats.

Every parser is best-effort and honest: definitions it cannot decode are
returned as symbols/notes, never invented. Parsed maps are CANDIDATES until
verified against the exact ECU/software and by logging.
"""
from __future__ import annotations
import json, re, zipfile, io
import xml.etree.ElementTree as ET
from .core import MapDef

SUPPORTED = {
    ".bin": "Binary flash", ".hex": "Intel HEX", ".ihx": "Intel HEX",
    ".s19": "Motorola S-record", ".srec": "Motorola S-record",
    ".ols": "WinOLS project container (generic)", ".a2l": "ASAP2 / A2L DAMOS",
    ".dam": "DAMOS (generic text)", ".damos": "DAMOS (generic text)",
    ".kp": "WinOLS map pack (KP)", ".kb": "KB map pack / definitions", ".dcm": "ETAS DCM calibration",
    ".cdfx": "ASAM CDFX calibration (XML)", ".xdf": "TunerPro XDF definition",
    ".json": "JSON project / map definitions", ".csv": "CSV map / definitions",
    ".odx": "ODX diagnostic/flash (XML)", ".pdx": "PDX package (ODX zip)",
    ".frf": "FRF flash container (generic)", ".sgo": "SGO flash container (generic)",
    ".exp": "EXP calibration export (generic)", ".dat": "DAT binary",
    ".ori": "Original binary", ".mod": "Modified binary",
}

def parse_srecord(text):
    chunks = {}; base = None
    for line in text.splitlines():
        line = line.strip()
        if len(line) < 4 or line[0] != "S" or line[1] not in "123":
            continue
        try: raw = bytes.fromhex(line[2:])
        except ValueError: continue
        naddr = int(line[1]) + 1
        addr = int.from_bytes(raw[1:1+naddr], "big")
        payload = raw[1+naddr:-1]
        chunks[addr] = payload
        base = addr if base is None else min(base, addr)
    if not chunks: raise ValueError("no data records in S-record file")
    end = max(a+len(v) for a, v in chunks.items())
    out = bytearray([0xFF]) * (end-base)
    for a, v in chunks.items(): out[a-base:a-base+len(v)] = v
    return bytes(out), base

_A2L_DT = {"UBYTE":"u8","SBYTE":"i8","UWORD":"u16","SWORD":"i16",
           "ULONG":"u32","SLONG":"i32","FLOAT32_IEEE":"f32","FLOAT64_IEEE":"f32"}

def _a2l_record_layouts(text):
    layouts = {}
    for m in re.finditer(r"/begin\s+RECORD_LAYOUT\s+(\S+)(.*?)/end\s+RECORD_LAYOUT", text, re.S|re.I):
        body = m.group(2); dt = "u16"; endian = "little"
        fm = re.search(r"FNC_VALUES\s+\d+\s+(\w+)", body)
        if fm: dt = _A2L_DT.get(fm.group(1).upper(), "u16")
        if "BYTE_ORDER_MSB_FIRST" in body.upper(): endian = "big"
        layouts[m.group(1)] = (dt, endian)
    return layouts

def _a2l_compu(text):
    compu = {}
    for m in re.finditer(r'/begin\s+COMPU_METHOD\s+(\S+)\s+"([^"]*)"\s+(\w+)\s+"([^"]*)"\s+"([^"]*)"(.*?)/end\s+COMPU_METHOD', text, re.S|re.I):
        name, _desc, kind, _fmt, unit, body = m.groups()
        factor, offset = 1.0, 0.0
        cm = re.search(r"COEFFS\s+([-\d.eE+]+)\s+([-\d.eE+]+)\s+([-\d.eE+]+)\s+([-\d.eE+]+)\s+([-\d.eE+]+)\s+([-\d.eE+]+)", body)
        if cm and kind.upper() == "RAT_FUNC":
            a,b,c,d,e,f = (float(x) for x in cm.groups())
            if a == 0 and d == 0 and e == 0 and f != 0:
                factor, offset = b/f, c/f
        compu[name] = (factor, offset, unit)
    return compu

def parse_a2l(text):
    """Return (maps, symbols, meta). CHARACTERISTIC + AXIS_PTS + MEASUREMENT."""
    layouts = _a2l_record_layouts(text); compu = _a2l_compu(text)
    maps, symbols = [], []
    meta = {}
    pm = re.search(r'/begin\s+PROJECT\s+(\S+)\s+"([^"]*)"', text, re.I)
    if pm: meta["project"] = f"{pm.group(1)} {pm.group(2)}".strip()
    mm = re.search(r'/begin\s+MODULE\s+(\S+)\s+"([^"]*)"', text, re.I)
    if mm: meta["module"] = f"{mm.group(1)} {mm.group(2)}".strip()
    pat = re.compile(r'/begin\s+CHARACTERISTIC\s+(\S+)\s+"([^"]*)"\s+(\w+)\s+(0x[0-9A-Fa-f]+|\d+)\s+(\S+)\s+[-\d.eE+]+\s+(\S+)(.*?)/end\s+CHARACTERISTIC', re.S|re.I)
    for m in pat.finditer(text):
        name, desc, typ, addr, deposit, conv, body = m.groups()
        rows = cols = 1
        dm = re.search(r"MATRIX_DIM\s+(\d+)\s+(\d+)", body, re.I)
        if dm: cols, rows = int(dm.group(1)), int(dm.group(2))
        else:
            nm = re.search(r"NUMBER\s+(\d+)", body, re.I)
            if nm: cols = int(nm.group(1))
            axes = re.findall(r"AXIS_DESCR\s+\w+\s+\S+\s+\S+\s+\d+\s+(\d+)", body, re.I)
            if len(axes) >= 2: cols, rows = int(axes[0]), int(axes[1])
            elif len(axes) == 1 and typ.upper() == "CURVE": cols = int(axes[0])
        dt, endian = layouts.get(deposit, ("u16", "little"))
        factor, offset, unit = compu.get(conv, (1.0, 0.0, ""))
        maps.append(MapDef(name=name, address=int(addr, 0), rows=max(rows,1), cols=max(cols,1),
                           dtype=dt, endian=endian, factor=factor, offset=offset, unit=unit,
                           description=desc, source=f"A2L {typ.upper()}",
                           note="CANDIDATE from A2L - verify address/scaling on exact SW"))
        symbols.append({"name": name, "offset": int(addr, 0)})
    for kind in ("AXIS_PTS", "MEASUREMENT"):
        for m in re.finditer(rf'/begin\s+{kind}\s+(\S+)\s+"([^"]*)"\s+(0x[0-9A-Fa-f]+|\d+)?', text, re.I):
            symbols.append({"name": m.group(1), "offset": int(m.group(3), 0) if m.group(3) else 0})
    return maps, symbols, meta

def parse_dcm(text):
    maps = []
    for m in re.finditer(r"(KENNFELD|KENNLINIE|FESTWERTEBLOCK|FESTWERT|STUETZSTELLENVERTEILUNG)\s+(\S+)(.*?)(?=\n(?:KENNFELD|KENNLINIE|FESTWERTEBLOCK|FESTWERT|STUETZSTELLENVERTEILUNG|FUNKTIONEN|END)\b|\Z)", text, re.S):
        kind, name, body = m.groups()
        rows = cols = 1
        sm = re.search(r"(\d+)\s*x\s*(\d+)", body)
        if sm: rows, cols = int(sm.group(1)), int(sm.group(2))
        vals = [float(x) for x in re.findall(r"WERT\s+([-\d.eE+ ]+)", body)[0].split()] if "WERT" in body else []
        if kind == "KENNLINIE" and vals: cols = len(vals)
        maps.append(MapDef(name=name, rows=rows, cols=cols, source=f"DCM {kind}",
                           description=f"DCM {kind}, {len(vals)} values in file",
                           note="CANDIDATE from DCM - values in file, address unknown"))
    return maps

def _xml_root(text):
    return ET.fromstring(text.encode("utf-8", "ignore") if isinstance(text, str) else text)

def _local(tag): return tag.rsplit("}", 1)[-1]

def parse_cdfx(text):
    maps = []
    root = _xml_root(text)
    for inst in root.iter():
        if _local(inst.tag) != "SW-INSTANCE": continue
        name = ""; vals = []
        for ch in inst:
            if _local(ch.tag) == "SHORT-NAME": name = ch.text or ""
            if _local(ch.tag) == "SW-VALUE-CONT":
                for v in ch.iter():
                    if _local(v.tag) in ("V", "VT") and v.text:
                        try: vals.append(float(v.text))
                        except ValueError: pass
        if name:
            maps.append(MapDef(name=name, rows=1, cols=max(len(vals),1), source="CDFX",
                               description=f"CDFX instance, {len(vals)} values",
                               note="CANDIDATE from CDFX - address unknown"))
    return maps

def parse_xdf(text):
    maps = []
    root = _xml_root(text)
    for tbl in root.iter():
        if _local(tbl.tag) != "TABLE": continue
        name = ""; addr = 0; rows = cols = 1; factor = 1.0
        for ch in tbl.iter():
            t = _local(ch.tag)
            if t == "title" and ch.text and not name: name = ch.text
            if t == "EMBEDDEDDATA":
                addr = int(ch.get("mmedaddress", "0"), 0)
                cols = int(ch.get("mmedcolcount", "1")); rows = int(ch.get("mmedrowcount", "1"))
            if t == "MATH" and ch.get("equation"):
                fm = re.search(r"X\s*\*\s*([-\d.eE+]+)", ch.get("equation"))
                if fm: factor = float(fm.group(1))
        if name:
            maps.append(MapDef(name=name, address=addr, rows=rows, cols=cols, factor=factor,
                               source="XDF", note="CANDIDATE from XDF - verify on exact SW"))
    return maps

def parse_kp(text):
    """WinOLS KP map packs are text; formats vary, so parse name+address lines honestly."""
    maps = []
    for line in text.splitlines():
        m = re.search(r"([A-Za-z_][\w.\-]{2,60})\D{0,40}?(0x[0-9A-Fa-f]{4,8})\b", line)
        if m and not line.strip().startswith((";", "#", "//")):
            maps.append(MapDef(name=m.group(1), address=int(m.group(2), 16), source="KP",
                               note="CANDIDATE from KP text - size/scaling not decoded, verify"))
    # de-duplicate by name+address
    seen = set(); out = []
    for m in maps:
        k = (m.name, m.address)
        if k not in seen: seen.add(k); out.append(m)
    return out[:5000]

def parse_json_defs(text):
    d = json.loads(text); maps = []
    items = d.get("maps", []) if isinstance(d, dict) else d
    for it in items if isinstance(items, list) else []:
        if not isinstance(it, dict): continue
        kw = {k: it[k] for k in ("name","address","rows","cols","dtype","endian","factor",
              "offset","x_axis","y_axis","x_name","y_name","unit","note","description","folder","transpose","x_unit","y_unit","source")
              if k in it}
        if isinstance(kw.get("address"), str): kw["address"] = int(kw["address"], 0)
        kw.setdefault("source", "JSON")
        try: maps.append(MapDef(**kw).validate())
        except Exception: continue
    return maps

def parse_odx(text):
    symbols = []
    try: root = _xml_root(text)
    except Exception: return symbols
    for el in root.iter():
        if _local(el.tag) == "SHORT-NAME" and el.text:
            symbols.append({"name": el.text.strip(), "offset": 0})
    return symbols[:20000]

def parse_pdx(raw):
    symbols = []
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        for info in z.infolist():
            symbols.append({"name": info.filename, "offset": 0})
    return symbols

def decode_text(raw):
    for enc in ("utf-8", "latin-1"):
        try: return raw.decode(enc)
        except UnicodeDecodeError: continue
    return raw.decode("utf-8", "ignore")
