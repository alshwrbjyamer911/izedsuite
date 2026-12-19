"""Clean-room ECU binary core. No proprietary assets, formats are read generically."""
from __future__ import annotations
import csv, hashlib, io, json, re, struct, zlib
from dataclasses import dataclass, field, asdict
from pathlib import Path

CHECKSUM_WARNING = ("CHECKSUM WARNING: MapForge does not correct ECU checksums, CVN or RSA signatures. "
 "After any edit, correct the checksum with a verified tool for the exact ECU/software, keep a stock backup, "
 "and verify in tuning software before flashing. Never let editor and flasher both correct checksums.")

DTYPES = {"u8":("B",1),"i8":("b",1),"u16":("H",2),"i16":("h",2),"u32":("I",4),"i32":("i",4),"f32":("f",4)}

@dataclass
class MapDef:
    name: str = "Candidate map"
    address: int = 0
    rows: int = 16
    cols: int = 16
    dtype: str = "u16"
    endian: str = "little"
    factor: float = 1.0
    offset: float = 0.0
    x_axis: list = field(default_factory=list)
    y_axis: list = field(default_factory=list)
    x_name: str = "X"
    y_name: str = "Y"
    unit: str = ""
    note: str = "CANDIDATE - verify before editing"
    description: str = ""
    source: str = ""
    folder: str = ""
    transpose: bool = False
    x_unit: str = ""
    y_unit: str = ""
    def validate(self):
        if self.rows < 1 or self.cols < 1 or self.rows > 256 or self.cols > 256: raise ValueError("rows/cols must be 1..256")
        if self.dtype not in DTYPES: raise ValueError(f"unknown dtype {self.dtype}")
        if self.endian not in ("little","big"): raise ValueError("endian must be little/big")
        if self.address < 0: raise ValueError("address must be >= 0")
        return self
    @property
    def byte_size(self): return self.rows*self.cols*DTYPES[self.dtype][1]

@dataclass
class EcuFile:
    path: str
    data: bytearray
    kind: str
    symbols: list = field(default_factory=list)
    base_address: int = 0
    maps: list = field(default_factory=list)
    meta: dict = field(default_factory=dict)
    @property
    def size(self): return len(self.data)
    @property
    def sha256(self): return hashlib.sha256(bytes(self.data)).hexdigest()
    @property
    def crc32(self): return zlib.crc32(bytes(self.data)) & 0xffffffff
    def info(self):
        return {"path":self.path,"kind":self.kind,"size":self.size,"sha256":self.sha256,
                "crc32":f"{self.crc32:08X}","symbols":len(self.symbols),"maps":len(self.maps),"base_address":hex(self.base_address)}

def parse_intel_hex(text: str):
    """Return (bytes, base). Sparse gaps filled with 0xFF."""
    chunks={}; upper=0; base=None
    for line in text.splitlines():
        line=line.strip()
        if not line.startswith(":"): continue
        raw=bytes.fromhex(line[1:])
        if len(raw)<5: continue
        count,addr,typ=raw[0],(raw[1]<<8)|raw[2],raw[3]
        payload=raw[4:4+count]
        if typ==0:
            a=upper+addr; chunks[a]=payload
            base=a if base is None else min(base,a)
        elif typ==4 and len(payload)>=2: upper=((payload[0]<<8)|payload[1])<<16
        elif typ==2 and len(payload)>=2: upper=((payload[0]<<8)|payload[1])<<4
        elif typ==1: break
    if not chunks: raise ValueError("no data records in Intel HEX")
    end=max(a+len(v) for a,v in chunks.items())
    out=bytearray([0xFF])*(end-base)
    for a,v in chunks.items(): out[a-base:a-base+len(v)]=v
    return bytes(out), base

def extract_symbols(data: bytes, limit=20000):
    """Printable symbol-like strings (OLS/A2L containers keep names as text)."""
    out=[]; seen=set()
    for m in re.finditer(rb"[A-Za-z_][A-Za-z0-9_.\-]{3,80}", data):
        s=m.group().decode("ascii","ignore")
        if ("_" in s or s.isupper()) and s not in seen:
            seen.add(s); out.append({"name":s,"offset":m.start()})
            if len(out)>=limit: break
    return out

def load_file(path):
    """Open any tuning file. Unknown types fall back to hex + strings, never refuse."""
    from . import formats as F
    p=Path(path); raw=p.read_bytes(); suf=p.suffix.lower()
    kind=F.SUPPORTED.get(suf, f"generic {suf or 'file'}")
    if suf in (".hex",".ihx"):
        data,base=parse_intel_hex(raw.decode("ascii","ignore"))
        return EcuFile(str(p),bytearray(data),kind,extract_symbols(data),base)
    if suf in (".s19",".srec"):
        data,base=F.parse_srecord(raw.decode("ascii","ignore"))
        return EcuFile(str(p),bytearray(data),kind,extract_symbols(data),base)
    if suf==".a2l":
        text=F.decode_text(raw); maps,syms,meta=F.parse_a2l(text)
        return EcuFile(str(p),bytearray(),kind,syms,0,maps,{**meta,"definition_only":True})
    if suf==".dcm":
        text=F.decode_text(raw); maps=F.parse_dcm(text)
        return EcuFile(str(p),bytearray(raw),kind,extract_symbols(raw),0,maps,{})
    if suf==".cdfx":
        maps=F.parse_cdfx(F.decode_text(raw))
        return EcuFile(str(p),bytearray(raw),kind,extract_symbols(raw),0,maps,{})
    if suf==".xdf":
        maps=F.parse_xdf(F.decode_text(raw))
        return EcuFile(str(p),bytearray(raw),kind,extract_symbols(raw),0,maps,{})
    if suf in (".kp",".dam",".damos"):
        maps=F.parse_kp(F.decode_text(raw))
        return EcuFile(str(p),bytearray(raw),kind,extract_symbols(raw),0,maps,{})
    if suf==".json":
        try: maps=F.parse_json_defs(F.decode_text(raw))
        except Exception: maps=[]
        return EcuFile(str(p),bytearray(),kind,extract_symbols(raw),0,maps,{"definition_only":True})
    if suf==".odx":
        return EcuFile(str(p),bytearray(raw),kind,F.parse_odx(F.decode_text(raw)))
    if suf==".pdx":
        try: syms=F.parse_pdx(raw)
        except Exception: syms=extract_symbols(raw)
        return EcuFile(str(p),bytearray(raw),kind,syms)
    if suf in (".ols",".kp",".kb"):
        try:
            from .ols import load_ols
            return load_ols(p)
        except Exception as e:
            if suf==".kb":
                try:
                    maps=F.parse_json_defs(F.decode_text(raw))
                    if maps: return EcuFile(str(p),bytearray(),kind,[],0,maps,{"definition_only":True})
                except Exception: pass
            return EcuFile(str(p),bytearray(raw),kind,extract_symbols(raw),0,[],{"ols_error":str(e)})
    syms=extract_symbols(raw) if suf in (".frf",".sgo",".exp",".csv") else []
    return EcuFile(str(p),bytearray(raw),kind,syms)

def read_map(ecu: EcuFile, m: MapDef):
    m.validate(); fmt,size=DTYPES[m.dtype]
    end=m.address+m.byte_size
    if end>ecu.size: raise ValueError(f"map ends 0x{end:X} beyond file size 0x{ecu.size:X}")
    pre="<" if m.endian=="little" else ">"
    vals=struct.unpack(pre+fmt*(m.rows*m.cols), bytes(ecu.data[m.address:end]))
    idx=lambda r,c: vals[c*m.rows+r] if m.transpose else vals[r*m.cols+c]
    scaled=[[idx(r,c)*m.factor+m.offset for c in range(m.cols)] for r in range(m.rows)]
    raw=[[idx(r,c) for c in range(m.cols)] for r in range(m.rows)]
    return raw,scaled

def write_map(ecu: EcuFile, m: MapDef, scaled):
    """Write scaled values back (inverse factor/offset), clamped to dtype range for ints."""
    m.validate()
    if m.factor==0: raise ValueError("factor must not be 0")
    fmt,size=DTYPES[m.dtype]; pre="<" if m.endian=="little" else ">"
    flat=[]
    cells=[(r,c) for c in range(m.cols) for r in range(m.rows)] if m.transpose else [(r,c) for r in range(m.rows) for c in range(m.cols)]
    for r,c in cells:
        if True:
            v=(float(scaled[r][c])-m.offset)/m.factor
            if fmt!="f":
                bits=size*8; lo=-(1<<(bits-1)) if fmt.islower() else 0
                hi=(1<<(bits-1))-1 if fmt.islower() else (1<<bits)-1
                v=max(lo,min(hi,round(v)))
            flat.append(v)
    ecu.data[m.address:m.address+m.byte_size]=struct.pack(pre+fmt*len(flat),*flat)

def hexdump(data, start=0, length=4096, width=16):
    lines=[]
    for i in range(start,min(len(data),start+length),width):
        chunk=bytes(data[i:i+width])
        lines.append(f"{i:08X}  "+" ".join(f"{b:02X}" for b in chunk).ljust(width*3)+"  "+
                     "".join(chr(b) if 32<=b<127 else "." for b in chunk))
    return "\n".join(lines)

def diff_files(a: bytes, b: bytes):
    n=max(len(a),len(b)); regions=[]; i=0; changed=0
    while i<n:
        av=a[i] if i<len(a) else None; bv=b[i] if i<len(b) else None
        if av!=bv:
            s=i
            while i<n and (a[i] if i<len(a) else None)!=(b[i] if i<len(b) else None): i+=1
            regions.append((s,i-s)); changed+=i-s
        else: i+=1
    return {"changed_bytes":changed,"regions":regions,"size_a":len(a),"size_b":len(b)}


def map_to_csv(m: MapDef, scaled):
    buf=io.StringIO(); w=csv.writer(buf)
    w.writerow([f"# {m.name}",f"address=0x{m.address:X}",f"dtype={m.dtype}",f"endian={m.endian}",
                f"factor={m.factor}",f"offset={m.offset}",f"unit={m.unit}"])
    w.writerow([m.y_name+"\\"+m.x_name]+(m.x_axis or list(range(m.cols))))
    for r,row in enumerate(scaled):
        w.writerow([(m.y_axis[r] if r<len(m.y_axis) else r)]+[f"{v:.6g}" for v in row])
    return buf.getvalue()

def save_project(path, ecu_path, maps):
    Path(path).write_text(json.dumps({"app":"MapForge ECU Studio","version":1,"ecu_file":ecu_path,
        "checksum_warning":CHECKSUM_WARNING,"maps":[asdict(m) for m in maps]},indent=2),encoding="utf-8")

def load_project(path):
    d=json.loads(Path(path).read_text(encoding="utf-8"))
    return d.get("ecu_file",""),[MapDef(**m).validate() for m in d.get("maps",[])]

# ---------- WinOLS-style data organisation + selection editing (v4) ----------
def dtype_parts(dtype):
    """Return (bits, signed, is_float). Float is 32-bit."""
    if dtype=="f32": return 32, True, True
    return int(dtype[1:]), dtype[0]=="i", False

def make_dtype(bits, signed=False, is_float=False):
    if is_float: return "f32"
    if bits not in (8,16,32): raise ValueError("bits must be 8, 16 or 32")
    return ("i" if signed else "u")+str(bits)

def dtype_range(dtype):
    bits,signed,is_float=dtype_parts(dtype)
    if is_float: return (float("-inf"), float("inf"))
    return (-(1<<(bits-1)), (1<<(bits-1))-1) if signed else (0, (1<<bits)-1)

def clamp_raw(dtype, v):
    lo,hi=dtype_range(dtype)
    return v if dtype=="f32" else max(lo,min(hi,round(v)))

def endian_label(endian): return "LoHi" if endian=="little" else "HiLo"

def _sel_rect(sel, rows, cols):
    if sel is None: return 0,rows-1,0,cols-1
    r0,r1,c0,c1=sel
    r0,r1=sorted((max(0,r0),min(rows-1,r1))); c0,c1=sorted((max(0,c0),min(cols-1,c1)))
    return r0,r1,c0,c1

def _copy(vals): return [list(r) for r in vals]

def edit_absolute(vals, sel, value):
    out=_copy(vals); r0,r1,c0,c1=_sel_rect(sel,len(vals),len(vals[0]))
    for r in range(r0,r1+1):
        for c in range(c0,c1+1): out[r][c]=float(value)
    return out

def edit_relative(vals, sel, amount, mode="percent"):
    """mode: 'percent' (+5 = +5%) or 'addition' (+5 units)."""
    out=_copy(vals); r0,r1,c0,c1=_sel_rect(sel,len(vals),len(vals[0]))
    for r in range(r0,r1+1):
        for c in range(c0,c1+1):
            out[r][c]=vals[r][c]*(1+amount/100.0) if mode=="percent" else vals[r][c]+amount
    return out

def edit_step(vals, sel, step):
    return edit_relative(vals, sel, step, "addition")

def edit_by_edit(vals, sel, tl=0.0, tr=0.0, bl=0.0, br=0.0, center=0.0, mode="percent"):
    """Change-by-edit matrix: 4 corners + centre, bilinear + centre bump.

    Amount at a cell = bilinear(corners) blended toward centre amount at the
    middle of the selection (weight peaks 1 at centre, 0 at edges), exactly
    the staircase/ramp shaping idea: raise mid area more than edges.
    mode percent/addition as edit_relative.
    """
    out=_copy(vals); r0,r1,c0,c1=_sel_rect(sel,len(vals),len(vals[0]))
    for r in range(r0,r1+1):
        fy=0.0 if r1==r0 else (r-r0)/(r1-r0)
        for c in range(c0,c1+1):
            fx=0.0 if c1==c0 else (c-c0)/(c1-c0)
            corner=(tl*(1-fx)*(1-fy)+tr*fx*(1-fy)+bl*(1-fx)*fy+br*fx*fy)
            w=(1-abs(2*fx-1))*(1-abs(2*fy-1))  # 1 centre, 0 edges
            amt=corner*(1-w)+center*w
            out[r][c]=vals[r][c]*(1+amt/100.0) if mode=="percent" else vals[r][c]+amt
    return out

def edit_interpolate(vals, sel):
    """Bilinear interpolation across selection from its four corner values."""
    out=_copy(vals); r0,r1,c0,c1=_sel_rect(sel,len(vals),len(vals[0]))
    tl,tr,bl,br=vals[r0][c0],vals[r0][c1],vals[r1][c0],vals[r1][c1]
    for r in range(r0,r1+1):
        fy=0.0 if r1==r0 else (r-r0)/(r1-r0)
        for c in range(c0,c1+1):
            fx=0.0 if c1==c0 else (c-c0)/(c1-c0)
            out[r][c]=(tl*(1-fx)*(1-fy)+tr*fx*(1-fy)+bl*(1-fx)*fy+br*fx*fy)
    return out

def edit_high_rpm_to_row_max(vals, x_axis, threshold=4000.0):
    """High-rpm columns (>=threshold) raised to each row's highest value.

    Removes the high-rpm drop-off without touching low/mid rpm and without
    exceeding the row's existing maximum (so a 0-100% pedal map stays <=100).
    Returns (new_vals, changed_cols)."""
    out=_copy(vals)
    cols=[c for c,x in enumerate(x_axis) if x>=threshold]
    for r,row in enumerate(vals):
        hi=max(row)
        for c in cols: out[r][c]=hi
    return out, cols

def cap_values(vals, lo=None, hi=None):
    return [[(max(lo,v) if lo is not None else v) if hi is None else min(hi,(max(lo,v) if lo is not None else v))
             for v in row] for row in vals]

def hexdump_typed(data, start=0, length=1024, dtype="u16", endian="little"):
    """Hexdump grouped by 8/16/32/Float, LoHi/HiLo, signed/unsigned."""
    fmt,size=DTYPES[dtype]; pre="<" if endian=="little" else ">"
    lines=[]; per=16//size
    for i in range(start, min(len(data),start+length), 16):
        chunk=bytes(data[i:i+16]); cells=[]
        for j in range(0,len(chunk)-size+1,size):
            v=struct.unpack(pre+fmt, chunk[j:j+size])[0]
            cells.append(f"{v:.6g}" if fmt=="f" else f"{v:>{size*2+2}d}")
        lines.append(f"{i:08X}  "+" ".join(cells).ljust(per*(size*2+3))+
                     "".join(chr(b) if 32<=b<127 else "." for b in chunk))
    return "\n".join(lines)
