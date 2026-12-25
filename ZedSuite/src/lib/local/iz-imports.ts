// IZSuite step 2 — browser-side definition import (no Tauri/Rust needed).
//
// Parsers for the definition formats the desktop build does not read in
// the browser: ASAP2 A2L / DAMOS text (CHARACTERISTIC), ETAS DCM
// (values-only overlay, matched by name in api.ts), WinOLS KP/KB text
// packs, and JSON (WinOLS flat-key mappack, MapForge definitions, or an
// already-DetectedMap list such as tools/iz_convert.py output).
//
// Every parser emits the editor's DetectedMap shape (see
// src-tauri/src/models.rs) and only maps the editor can actually edit:
// 8/16-bit cells, inside the ROM. Skipped definitions are counted by
// reason in `skipped` — never silently dropped, never invented.
// A binary .ols/.kp container cannot be read here (that is what
// tools/iz_convert.py is for); it fails with a message saying so.
//
// Dependency-free on purpose: tests/iz-imports.test.mjs transpiles and
// runs this file directly under node.

export interface IzOverlayEntry {
  name: string;
  rows: number;
  cols: number;
  values: number[];
}

export interface IzImportedDefinitions {
  success: boolean;
  format: string;
  total_maps: number;
  maps: any[];
  byte_order?: string | null;
  processing_time_ms: number;
  skipped: Record<string, number>;
  /** DCM only: values to attach to same-named maps already in the project. */
  overlay?: IzOverlayEntry[];
}

type DType = "u8" | "i8" | "u16" | "i16" | "u32" | "i32" | "f32";
const DTYPE_NAME: Record<DType, string> = {
  u8: "UInt8", i8: "Int8", u16: "UInt16", i16: "Int16",
  u32: "UInt32", i32: "Int32", f32: "Float32",
};
const DTYPE_SIZE: Record<DType, number> = {
  u8: 1, i8: 1, u16: 2, i16: 2, u32: 4, i32: 4, f32: 4,
};
const MAX_DIM = 512;

interface Axis {
  name?: string; unit?: string; address?: number;
  factor?: number; offset?: number; values?: number[];
}
interface Intermediate {
  name: string; address: number; rows: number; cols: number;
  dtype: DType; endian: "little" | "big"; factor: number; offset: number;
  unit?: string; description?: string; category?: string;
  external_source: string; x?: Axis; y?: Axis;
  iz_transposed?: boolean; rows_reversed?: boolean; dcm_values?: number[];
}

function axisLabel(ax?: Axis): string | null {
  const name = (ax?.name || "").trim();
  const unit = (ax?.unit || "").trim();
  if (name && unit && !name.includes(unit)) return `${name} (${unit})`;
  return name || unit || null;
}

function toDetected(m: Intermediate): any {
  const cell = DTYPE_SIZE[m.dtype];
  const d: any = {
    id: `iz-${m.external_source.toLowerCase()}-${m.address.toString(16)}-${m.name}`,
    name: m.name,
    address: m.address,
    size: m.rows * m.cols * cell,
    dimensions:
      m.rows === 1 && m.cols > 1
        ? { OneDimensional: { length: m.cols } }
        : { TwoDimensional: { rows: m.rows, cols: m.cols } },
    data_type: DTYPE_NAME[m.dtype],
    unit: m.unit || null,
    description: m.description || `Imported definition ${m.name}`,
    confidence: 1.0,
    x_axis_address: m.x?.address || null,
    y_axis_address: m.y?.address || null,
    correction_factor: m.factor || 1.0,
    offset: m.offset || 0.0,
    x_axis_correction: m.x?.factor || 1.0,
    y_axis_correction: m.y?.factor || 1.0,
    x_axis_offset: m.x?.offset || null,
    y_axis_offset: m.y?.offset || null,
    x_label: axisLabel(m.x),
    y_label: axisLabel(m.y),
    y_axis_inverted: null,
    codeblock_id: null,
    codeblock_start_address: null,
    codeblock_end_address: null,
    category: m.category || "Other",
    subcategory: m.category || "Other",
    external_source: m.external_source,
  };
  // Fixed axis points from the definition itself: exact labels, and the
  // viewer only uses them when there is no axis address.
  const xv = m.x?.values || [];
  if (xv.length === m.cols && m.cols > 0) {
    d.x_axis_values = xv;
    d.x_axis_address = null;
  }
  const yv = m.y?.values || [];
  if (yv.length === m.rows && m.rows > 0) {
    d.y_axis_values = yv;
    d.y_axis_address = null;
  }
  if (m.endian === "little" && cell > 1) d.is_little_endian = true;
  if (m.iz_transposed) d.iz_transposed = true;
  if (m.rows_reversed) d.rows_reversed = true;
  if (m.dcm_values) d.dcm_values = m.dcm_values;
  return d;
}

/** Keep editor-editable maps; rebase TriCore segment-bit CPU addresses. */
function filterEditable(
  maps: Intermediate[],
  romSize: number,
  skipped: Record<string, number>
): Intermediate[] {
  const kept: Intermediate[] = [];
  for (const m of maps) {
    const skip = (reason: string) => {
      skipped[reason] = (skipped[reason] || 0) + 1;
    };
    if (!m.name) { skip("no_name"); continue; }
    if (!(["u8", "i8", "u16", "i16"] as string[]).includes(m.dtype)) {
      skip(`dtype_${m.dtype}_not_editable_in_editor`); continue;
    }
    if (!(m.rows >= 1 && m.rows <= MAX_DIM && m.cols >= 1 && m.cols <= MAX_DIM)) {
      skip("bad_dimensions"); continue;
    }
    let addr = m.address;
    if (romSize > 0 && addr >= romSize) {
      for (const seg of [0x80000000, 0xa0000000]) {
        if (addr >= seg && addr - seg < romSize) {
          addr -= seg;
          skipped["addresses_rebased_segment_bits"] =
            (skipped["addresses_rebased_segment_bits"] || 0) + 1;
          break;
        }
      }
    }
    const size = m.rows * m.cols * DTYPE_SIZE[m.dtype];
    if (addr < 0 || (romSize > 0 && addr + size > romSize)) {
      skip("outside_rom"); continue;
    }
    const out: Intermediate = { ...m, address: addr };
    for (const key of ["x", "y"] as const) {
      const ax = { ...(out[key] || {}) };
      let a = ax.address || 0;
      if (a && romSize > 0 && a >= romSize) {
        for (const seg of [0x80000000, 0xa0000000]) {
          if (a >= seg && a - seg < romSize) { a -= seg; break; }
        }
      }
      if (a && romSize > 0 && a >= romSize) a = 0;
      ax.address = a;
      out[key] = ax;
    }
    kept.push(out);
  }
  return kept;
}

function dominantByteOrder(maps: Intermediate[]): string | null {
  let lo = 0, hi = 0;
  for (const m of maps) {
    if (DTYPE_SIZE[m.dtype] <= 1) continue;
    if (m.endian === "little") lo++; else hi++;
  }
  if (lo === 0 && hi === 0) return null;
  return lo >= hi ? "lohi" : "hilo";
}

function finish(
  format: string,
  maps: Intermediate[],
  romSize: number,
  skipped: Record<string, number>,
  overlay?: IzOverlayEntry[]
): IzImportedDefinitions {
  const kept = filterEditable(maps, romSize, skipped);
  return {
    success: true,
    format,
    total_maps: kept.length,
    maps: kept.map(toDetected),
    byte_order: dominantByteOrder(kept),
    processing_time_ms: 0,
    skipped,
    ...(overlay ? { overlay } : {}),
  };
}

// ---------------------------------------------------------------- A2L/DAMOS
const A2L_DT: Record<string, DType> = {
  UBYTE: "u8", SBYTE: "i8", UWORD: "u16", SWORD: "i16",
  ULONG: "u32", SLONG: "i32", FLOAT32_IEEE: "f32", FLOAT64_IEEE: "f32",
};

export function parseA2l(text: string, romSize: number): IzImportedDefinitions {
  const layouts = new Map<string, { dtype: DType; endian: "little" | "big" }>();
  for (const m of text.matchAll(/\/begin\s+RECORD_LAYOUT\s+(\S+)(.*?)\/end\s+RECORD_LAYOUT/gis)) {
    const fm = m[2].match(/FNC_VALUES\s+\d+\s+(\w+)/i);
    layouts.set(m[1], {
      dtype: (fm && A2L_DT[fm[1].toUpperCase()]) || "u16",
      endian: /BYTE_ORDER_MSB_FIRST/i.test(m[2]) ? "big" : "little",
    });
  }
  const compu = new Map<string, { factor: number; offset: number; unit: string }>();
  for (const m of text.matchAll(
    /\/begin\s+COMPU_METHOD\s+(\S+)\s+"([^"]*)"\s+(\w+)\s+"([^"]*)"\s+"([^"]*)"(.*?)\/end\s+COMPU_METHOD/gis
  )) {
    let factor = 1.0, offset = 0.0;
    const cm = m[6].match(
      /COEFFS\s+([-\d.eE+]+)\s+([-\d.eE+]+)\s+([-\d.eE+]+)\s+([-\d.eE+]+)\s+([-\d.eE+]+)\s+([-\d.eE+]+)/
    );
    if (cm && m[3].toUpperCase() === "RAT_FUNC") {
      const [a, b, c, d, e, f] = cm.slice(1).map(Number);
      // ASAP2 COEFFS define physical -> internal:
      //   internal = (a*phys^2 + b*phys + c) / (d*phys^2 + e*phys + f)
      // Linear case inverts to phys = (f/b)*internal - c/b.
      // (Real DAMOS check: zw_sb_q0p75 COEFFS 0 255 0 0 0 191.25
      //  -> factor 191.25/255 = 0.75, matching the q0p75 name and the
      //  SBYTE range -96..95.25. The old b/f gave 1.333.)
      if (a === 0 && d === 0 && e === 0 && b !== 0) {
        factor = f / b; offset = -c / b;
      }
    }
    compu.set(m[1], { factor, offset, unit: m[5] });
  }
  // AXIS_PTS name -> address, for AXIS_DESCR references.
  const axisPts = new Map<string, number>();
  for (const m of text.matchAll(
    /\/begin\s+AXIS_PTS\s+(\S+)\s+"[^"]*"\s+(0x[0-9A-Fa-f]+|\d+)/gi
  )) {
    axisPts.set(m[1], parseInt(m[2], m[2].toLowerCase().startsWith("0x") ? 16 : 10));
  }

  const maps: Intermediate[] = [];
  const skipped: Record<string, number> = {};
  const pat =
    /\/begin\s+CHARACTERISTIC\s+(\S+)\s+"([^"]*)"\s+(\w+)\s+(0x[0-9A-Fa-f]+|\d+)\s+(\S+)\s+[-\d.eE+]+\s+(\S+)(.*?)\/end\s+CHARACTERISTIC/gis;
  for (const m of text.matchAll(pat)) {
    const [, name, desc, typRaw, addrRaw, deposit, conv, body] = m;
    const typ = typRaw.toUpperCase();
    if (typ === "VALUE") {
      skipped["value_scalar_not_included"] =
        (skipped["value_scalar_not_included"] || 0) + 1;
      continue;
    }
    if (!["MAP", "CURVE", "VAL_BLK", "CUBOID"].includes(typ)) {
      skipped[`type_${typ.toLowerCase()}`] =
        (skipped[`type_${typ.toLowerCase()}`] || 0) + 1;
      continue;
    }
    let rows = 1, cols = 1;
    const dm = body.match(/MATRIX_DIM\s+(\d+)\s+(\d+)/i);
    // AXIS_DESCR block: attribute, input quantity, conversion, max points,
    // lower limit, upper limit, then optional AXIS_PTS_REF. Real DAMOS
    // A2L writes each field on its own line and has no MATRIX_DIM, so the
    // dimension is the max-points field (4th token) — the old regex took
    // the lower limit instead and every DAMOS map imported as 1x1.
    const axes = [...body.matchAll(/\/begin\s+AXIS_DESCR\b(.*?)\/end\s+AXIS_DESCR/gis)]
      .map((am) => {
        const toks = am[1].trim().split(/\s+/);
        const ref = am[1].match(/AXIS_PTS_REF\s+(\S+)/i);
        return {
          input: toks[1] || "",
          conv: toks[2] || "",
          points: Number(toks[3]) || 1,
          ref: ref ? ref[1] : "",
        };
      });
    if (dm) {
      cols = Number(dm[1]); rows = Number(dm[2]);
    } else if (axes.length >= 2) {
      cols = axes[0].points; rows = axes[1].points;
    } else if (axes.length === 1) {
      cols = axes[0].points;
    } else {
      const nm = body.match(/NUMBER\s+(\d+)/i);
      if (nm) cols = Number(nm[1]);
    }
    if (typ === "CURVE" || typ === "VAL_BLK") rows = 1;
    const layout = layouts.get(deposit) || { dtype: "u16" as DType, endian: "little" as const };
    const c = compu.get(conv) || { factor: 1.0, offset: 0.0, unit: "" };
    const axisOf = (i: number): Axis => {
      const ax = axes[i];
      if (!ax) return {};
      const ac = compu.get(ax.conv);
      return {
        name: ax.input,
        unit: ac?.unit || "",
        address: axisPts.get(ax.ref) || axisPts.get(ax.input) || 0,
        factor: ac?.factor ?? 1.0,
        offset: ac?.offset ?? 0.0,
      };
    };
    maps.push({
      name,
      address: parseInt(addrRaw, addrRaw.toLowerCase().startsWith("0x") ? 16 : 10),
      rows: Math.max(rows, 1), cols: Math.max(cols, 1),
      dtype: layout.dtype, endian: layout.endian,
      factor: c.factor, offset: c.offset, unit: c.unit,
      description: desc || `A2L ${typ} - candidate, verify on exact SW`,
      category: typ, external_source: "A2L",
      x: axisOf(0), y: typ === "MAP" || typ === "CUBOID" ? axisOf(1) : {},
    });
  }
  return finish("A2L", maps, romSize, skipped);
}

// ---------------------------------------------------------------------- DCM
export function parseDcm(text: string): IzImportedDefinitions {
  const overlay: IzOverlayEntry[] = [];
  const pat =
    /(KENNFELD|KENNLINIE|FESTWERTEBLOCK|FESTWERT|STUETZSTELLENVERTEILUNG)\s+(\S+)(.*?)(?=\n(?:KENNFELD|KENNLINIE|FESTWERTEBLOCK|FESTWERT|STUETZSTELLENVERTEILUNG|FUNKTIONEN|END)\b|$)/gs;
  for (const m of text.matchAll(pat)) {
    const [, kind, name, body] = m;
    let rows = 1, cols = 1;
    const sm = body.match(/(\d+)\s*x\s*(\d+)/);
    if (sm) { rows = Number(sm[1]); cols = Number(sm[2]); }
    const values: number[] = [];
    for (const chunk of body.matchAll(/WERT\s+([-\d.eE+ ]+)/g)) {
      for (const tok of chunk[1].trim().split(/\s+/)) {
        const v = Number(tok);
        if (Number.isFinite(v)) values.push(v);
      }
    }
    if (kind === "KENNLINIE" && values.length) cols = values.length;
    overlay.push({ name, rows, cols, values });
  }
  // A DCM has values but no addresses: emitting address-0 maps would let
  // the editor write at offset 0. api.ts attaches these by name instead.
  return {
    success: true, format: "DCM", total_maps: 0, maps: [],
    byte_order: null, processing_time_ms: 0, skipped: {}, overlay,
  };
}

// ------------------------------------------------------------------ KP/KB text
/** key=value attributes on a structured KP line (IZSuite Power .kp):
 *  values are bare, "JSON-quoted", or [JSON arrays]. */
function parseKpAttrs(rest: string): Record<string, any> {
  const attrs: Record<string, any> = {};
  const re = /([A-Za-z_][\w]*)=("(?:[^"\\]|\\.)*"|\[[^\]]*\]|\S+)/g;
  for (const m of rest.matchAll(re)) {
    const raw = m[2];
    try { attrs[m[1]] = raw.startsWith('"') || raw.startsWith("[") ? JSON.parse(raw) : raw; }
    catch { attrs[m[1]] = raw; }
  }
  return attrs;
}

export function parseKpText(
  text: string,
  format: string,
  romSize: number
): IzImportedDefinitions {
  const maps: Intermediate[] = [];
  const seen = new Set<string>();
  // IZSuite Power .kp: own sidebar root ("Mappack Power KP"), grouped
  // folders, exact definitions. Plain KP/KB text keeps candidate behaviour.
  const powerKp = format === "KP" && /^;\s*IZSuite-Power-KP:/m.test(text);
  const source = powerKp ? "Power KP" : format;
  let group = source;
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith(";") || t.startsWith("#") || t.startsWith("//")) continue;
    const g = t.match(/^\[(.+)\]$/);
    if (g) { group = g[1].trim() || source; continue; }
    const quoted = t.match(/^("(?:[^"\\]|\\.)*")\s+(0x[0-9A-Fa-f]{4,8})\b(.*)$/);
    const plain = quoted ? null : t.match(/([A-Za-z_][\w.\-]{2,60})\D{0,40}?(0x[0-9A-Fa-f]{4,8})\b(.*)$/);
    const m = quoted || plain;
    if (!m) continue;
    let name = m[1];
    if (quoted) { try { name = JSON.parse(m[1]); } catch { continue; } }
    const key = `${name}@${m[2]}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const a = parseKpAttrs(m[3] || "");
    const structured = a.rows !== undefined || a.cols !== undefined || a.dtype !== undefined;
    const dtype = (["u8", "i8", "u16", "i16", "u32", "i32", "f32"].includes(a.dtype)
      ? a.dtype : "u16") as DType;
    const axis = (p: string): Axis => ({
      name: String(a[`${p}label`] || ""),
      address: parseInt(String(a[`${p}addr`] || "0"), 16) || 0,
      factor: Number(a[`${p}factor`]) || 1,
      offset: Number(a[`${p}offset`]) || 0,
      values: Array.isArray(a[`${p}values`]) ? a[`${p}values`].map(Number) : [],
    });
    maps.push({
      name, address: parseInt(m[2], 16),
      rows: Math.max(1, Math.round(Number(a.rows) || 1)),
      cols: Math.max(1, Math.round(Number(a.cols) || 1)),
      dtype, endian: a.endian === "big" ? "big" : "little",
      factor: Number(a.factor) || 1, offset: Number(a.offset) || 0,
      unit: String(a.unit || ""),
      description: String(a.description || "") ||
        `Candidate from ${format} text - size/scaling not decoded, verify`,
      category: structured ? group : format, external_source: source,
      x: axis("x"), y: axis("y"),
      rows_reversed: a.rows_reversed === "1" || a.rows_reversed === 1,
      iz_transposed: a.iz_transposed === "1" || a.iz_transposed === 1,
    });
    if (maps.length >= 5000) break;
  }
  return finish(source, maps, romSize, {});
}

// ---------------------------------------------------------------------- JSON
function addrOf(v: any): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return Math.trunc(v);
  if (typeof v === "string") {
    const s = v.trim();
    if (s.startsWith("$")) {
      const n = parseInt(s.slice(1), 16);
      return Number.isFinite(n) ? n : null;
    }
    const n = Number(s);
    if (Number.isFinite(n) && s !== "") return Math.trunc(n);
    const h = parseInt(s, 16);
    return Number.isFinite(h) ? h : null;
  }
  return null;
}

function flatKeyMap(it: any): Intermediate | null {
  const name = String(it.Name ?? it.name ?? "").trim();
  const address = addrOf(
    it["Fieldvalues.StartAddr.Cpu"] ?? it["Fieldvalues.StartAddr"] ?? it.address
  );
  if (!name || address === null) return null;
  const cols = Math.round(Number(it.Columns ?? it.cols ?? 1));
  const rows = Math.round(Number(it.Rows ?? it.rows ?? 1));
  const org = String(it.DataOrg ?? "eLoHi").toLowerCase().replace(/^e/, "");
  const orgMap: Record<string, [DType, "little" | "big"]> = {
    byte: ["u8", "little"], lohi: ["u16", "little"], hilo: ["u16", "big"],
    lohilohi: ["u32", "little"], hilohilo: ["u32", "big"],
    float: ["f32", "little"], floathilo: ["f32", "big"],
  };
  let [dtype, endian] = orgMap[org] || ["u16", "little"];
  if (["1", "true"].includes(String(it.bSigned ?? "0").toLowerCase()) && dtype[0] === "u") {
    dtype = ("i" + dtype.slice(1)) as DType;
  }
  const axis = (prefix: string): Axis => ({
    name: String(it[`${prefix}.Name`] ?? ""),
    unit: String(it[`${prefix}.Unit`] ?? ""),
    address: addrOf(it[`${prefix}.DataAddr.Cpu`] ?? it[`${prefix}.DataAddr`]) || 0,
    factor: Number(it[`${prefix}.Factor`] ?? 1) || 1,
    offset: Number(it[`${prefix}.Offset`] ?? 0) || 0,
  });
  return {
    name, address, rows, cols, dtype, endian,
    factor: Number(it["Fieldvalues.Factor"] ?? it.factor ?? 1) || 1,
    offset: Number(it["Fieldvalues.Offset"] ?? it.offset ?? 0) || 0,
    unit: String(it["Fieldvalues.Unit"] ?? ""),
    description: String(it.Comment ?? ""),
    category: String(it.FolderName ?? "Other").replace(/^Z-/, ""),
    external_source: "JSON", x: axis("AxisX"), y: axis("AxisY"),
  };
}

function detectedMap(it: any): Intermediate | null {
  const two = it.dimensions?.TwoDimensional;
  const one = it.dimensions?.OneDimensional;
  const rows = Number(two?.rows ?? 1);
  const cols = Number(two?.cols ?? one?.length ?? 1);
  const dtype = (Object.entries(DTYPE_NAME).find(
    ([, v]) => v === it.data_type
  )?.[0] || "u16") as DType;
  if (!it.name || typeof it.address !== "number") return null;
  return {
    name: String(it.name), address: it.address, rows, cols, dtype,
    endian: it.is_little_endian ? "little" : "big",
    factor: Number(it.correction_factor ?? 1) || 1,
    offset: Number(it.offset ?? 0) || 0,
    unit: it.unit || "", description: it.description || "",
    category: it.category || "Other",
    external_source: it.external_source || "JSON",
    iz_transposed: !!it.iz_transposed,
    dcm_values: Array.isArray(it.dcm_values) ? it.dcm_values : undefined,
    x: {
      name: it.x_label || "", address: it.x_axis_address || 0,
      factor: Number(it.x_axis_correction ?? 1) || 1,
      offset: Number(it.x_axis_offset ?? 0) || 0,
      values: Array.isArray(it.x_axis_values) ? it.x_axis_values : [],
    },
    y: {
      name: it.y_label || "", address: it.y_axis_address || 0,
      factor: Number(it.y_axis_correction ?? 1) || 1,
      offset: Number(it.y_axis_offset ?? 0) || 0,
      values: Array.isArray(it.y_axis_values) ? it.y_axis_values : [],
    },
  };
}

function mapforgeMap(it: any): Intermediate | null {
  const address = addrOf(it.address);
  if (!it.name || address === null) return null;
  const dtype = (["u8", "i8", "u16", "i16", "u32", "i32", "f32"].includes(it.dtype)
    ? it.dtype
    : "u16") as DType;
  return {
    name: String(it.name), address,
    rows: Number(it.rows ?? 1), cols: Number(it.cols ?? 1), dtype,
    endian: it.endian === "big" ? "big" : "little",
    factor: Number(it.factor ?? 1) || 1, offset: Number(it.offset ?? 0) || 0,
    unit: it.unit || "", description: it.description || "",
    category: it.folder || "JSON", external_source: "JSON",
    x: { name: it.x_name || "", unit: it.x_unit || "", values: it.x_axis || [] },
    y: { name: it.y_name || "", unit: it.y_unit || "", values: it.y_axis || [] },
  };
}

export function parseJsonDefinitions(
  text: string,
  romSize: number
): IzImportedDefinitions {
  const root = JSON.parse(text);
  const items = Array.isArray(root)
    ? root
    : root.maps || root.Maps || root.MAPS || root.tables || [];
  if (!Array.isArray(items)) throw new Error("no map list in this JSON file");
  const maps: Intermediate[] = [];
  const skipped: Record<string, number> = {};
  for (const it of items) {
    if (!it || typeof it !== "object") {
      skipped["not_an_object"] = (skipped["not_an_object"] || 0) + 1;
      continue;
    }
    const m =
      "Fieldvalues.StartAddr.Cpu" in it || "Name" in it
        ? flatKeyMap(it)
        : it.dimensions && typeof it.address === "number"
          ? detectedMap(it)
          : mapforgeMap(it);
    if (m) maps.push(m);
    else skipped["unrecognised_or_incomplete"] =
      (skipped["unrecognised_or_incomplete"] || 0) + 1;
  }
  const out = finish("JSON", maps, romSize, skipped);
  // Preserve a converter-declared byte order when no 16-bit map decides it.
  if (!out.byte_order && typeof root?.byte_order === "string") {
    out.byte_order = root.byte_order;
  }
  if (typeof root?.format === "string" && root.format !== "JSON") {
    // iz_convert.py output keeps its origin format as the external source
    // root (e.g. OLS), so re-import replaces the same root.
    out.format = root.format;
  }
  return out;
}

// -------------------------------------------------------------------- entry
function looksLikeText(bytes: Uint8Array): boolean {
  const head = bytes.subarray(0, 4096);
  if (!head.length) return true;
  let printable = 0;
  for (const b of head) {
    if ((b >= 9 && b <= 13) || (b >= 32 && b < 127) || b >= 160) printable++;
  }
  return printable / head.length > 0.95;
}

/**
 * Recognise a definition file by content (extension as a hint) and parse
 * it for a binary of `romSize` bytes. Throws with a readable message for
 * binary containers (.ols/.kp) and unrecognised files.
 */
export function parseIzDefinitions(
  bytes: Uint8Array,
  fileName: string,
  romSize: number
): IzImportedDefinitions {
  const ext = (fileName.split(".").pop() || "").toLowerCase();
  if (!looksLikeText(bytes)) {
    throw new Error(
      "binary definition container (.ols/.kp/.kb) cannot be read in the " +
        "browser - convert it with tools/iz_convert.py, then import the " +
        "extracted .bin as a project and the .definitions.json here"
    );
  }
  const text = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  const head = text.trimStart();
  if (head.startsWith("{") || head.startsWith("[")) {
    return parseJsonDefinitions(text, romSize);
  }
  if (/\/begin\s+CHARACTERISTIC/i.test(text)) {
    return parseA2l(text, romSize);
  }
  if (/^\s*(KENNFELD|KENNLINIE|FESTWERTEBLOCK|FESTWERT|STUETZSTELLENVERTEILUNG)\s+\S+/m.test(text) || ext === "dcm") {
    return parseDcm(text);
  }
  if (["kp", "kb", "damos", "dam", "txt"].includes(ext)) {
    return parseKpText(text, ext.toUpperCase(), romSize);
  }
  // Last resort: KP/KB-style name+address lines in an unknown text file.
  const kp = parseKpText(text, "KP", romSize);
  if (kp.total_maps > 0) return kp;
  throw new Error(
    "unsupported definition file (expected .a2l/.damos, .dcm, .kp/.kb text, or .json)"
  );
}
