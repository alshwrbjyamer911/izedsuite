// IZSuite — browser-side WinOLS .ols reader (no Tauri/Rust, no backend).
//
// Why this exists: in the browser build, inspectOlsContainer /
// extractOlsVersion / extractOlsMaps used to be Tauri-only stubs, so
// opening a .ols in the UI treated the 28 MB container as a raw dump
// ("ECU not detected", hexdump of the container, zero maps). Amer's
// UI-only test exposed that. This module ports the sequential record
// walk of tools/mapforge_parsers/ols_reader.py (the reader that produced
// the known-good definitions packs: Vento MED17.5.2 -> 3,982 editable
// maps, BMW N20 DAMOS -> 2,874) to TypeScript so the front-end itself
// opens .ols / DAMOS .ols projects: metadata, saved ROM versions and
// the defined map list.
//
// Scope, honestly: WinOLS project containers with an uncompressed or
// zlib-compressed sequential map list (the v288/v503 DAMOS projects
// tested here, and the same layout family the Python reader handles).
// KP zip packs are not decoded here. Maps are candidate definitions
// from the file — verify on exact SW, checksum after edit.

export interface OlsBrowserVersion {
  index: number;
  size: number;
  label?: string;
}
export interface OlsBrowserInfo {
  make: string;
  model: string;
  manufacturer: string;
  ecu_name: string;
  hw_number: string;
  sw_number: string;
  versions: OlsBrowserVersion[];
  format_version: number;
  maps_count: number;
  byte_order: string | null;
}
export interface OlsBrowserResult {
  info: OlsBrowserInfo;
  maps: any[];
  skipped: Record<string, number>;
  extractVersion: (index: number) => Uint8Array;
}

interface Axis {
  points: number;
  address: number;
  factor: number;
  offset: number;
  id: string;
  description: string;
  data_type: string;
}
interface Param {
  name: string;
  description: string;
  param_type: string;
  data_type: string;
  cols: number;
  rows: number;
  data_offset: number;
  x_axis: Axis | null;
  y_axis: Axis | null;
  unit: string;
  factor: number;
  offset: number;
  folder_id: number;
}
interface BinVersion {
  name: string;
  blob_offset: number;
  blob_size: number;
  version_index: number;
  version_count: number;
}

const MAX_DIM = 512;
const DTYPE: Record<string, { name: string; size: number }> = {
  u8: { name: "UInt8", size: 1 },
  i8: { name: "Int8", size: 1 },
  u16: { name: "UInt16", size: 2 },
  i16: { name: "Int16", size: 2 },
  u32: { name: "UInt32", size: 4 },
  i32: { name: "Int32", size: 4 },
  f32: { name: "Float32", size: 4 },
};
const OLS_DT: Record<string, string> = {
  UBYTE: "u8", SBYTE: "i8", UWORD: "u16", SWORD: "i16",
  ULONG: "u32", SLONG: "i32", FLOAT32: "f32", FLOAT32_IEEE: "f32",
};

let cp1252: TextDecoder | null = null;
function decodeCp1252(raw: Uint8Array): string {
  try {
    if (!cp1252) cp1252 = new TextDecoder("windows-1252");
    return cp1252.decode(raw);
  } catch {
    let s = "";
    for (const b of raw) s += String.fromCharCode(b);
    return s;
  }
}
const trimNul = (s: string) => s.replace(/\0+$/, "");

class Reader {
  data: Uint8Array;
  view: DataView;
  pos = 0;
  version = 0;
  constructor(data: Uint8Array) {
    this.data = data;
    this.view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  }
  u16at(o: number) { return this.view.getUint16(o, true); }
  u32at(o: number) { return this.view.getUint32(o, true); }
  has(f: number) { return f <= this.version; }

  readStringAt(offset: number): [string, number] {
    if (offset + 4 > this.data.length) return ["", 4];
    const length = this.u32at(offset);
    if (length === 0 || length > 500) return ["", 4];
    const s = trimNul(decodeCp1252(this.data.subarray(offset + 4, offset + 4 + length))).trim();
    return [s, 4 + length];
  }

  parseHeader(meta: Record<string, string>): boolean {
    if (this.data.length < 24 || this.u32at(0) !== 0x0b) return false;
    const sig = decodeCp1252(this.data.subarray(4, 16)).replace(/\0+$/, "");
    if (!sig.startsWith("WinOLS File")) return false;
    this.version = this.u16at(16);
    let pos = 0x18;
    for (const field of ["make", "model", "engine", "year"]) {
      const [v, used] = this.readStringAt(pos);
      meta[field] = v; pos += used;
    }
    for (const field of ["fuel_type", "displacement", "power", "gearbox",
      "memory_type", "ecu_manufacturer", "ecu_type", "sw_number",
      "hw_number", "hw_code", "user"]) {
      if (pos + 4 >= this.data.length) break;
      if (this.u32at(pos) > 200) break;
      const [v, used] = this.readStringAt(pos);
      if (used <= 0) break;
      meta[field] = v; pos += used;
    }
    return true;
  }

  findBytes(needle: number[], start: number, end: number): number {
    const d = this.data;
    outer: for (let i = start; i + needle.length <= end && i + needle.length <= d.length; i++) {
      for (let j = 0; j < needle.length; j++) if (d[i + j] !== needle[j]) continue outer;
      return i;
    }
    return -1;
  }

  extractBinaryVersions(): BinVersion[] {
    const versions: BinVersion[] = [];
    const marker = [0x99, 0x78, 0x00, 0x42]; // 0x42007899 LE
    const scanEnd = Math.min(0x2000, this.data.length - 28);
    let markerPos = this.findBytes(marker, 0x100, scanEnd);
    let baseFound = false;
    while (markerPos >= 0 && !baseFound) {
      const rec = markerPos - 12;
      if (rec >= 0) {
        const versionIndex = this.u32at(rec);
        const blobOffset = this.u32at(rec + 4);
        const blobSize = this.u32at(rec + 8);
        const versionCount = this.u32at(rec + 16);
        const nameLen = this.u32at(rec + 20);
        if (versionIndex < 20 && versionCount > 0 && versionCount <= 20 &&
            versionIndex < versionCount &&
            blobSize >= 0x10000 && blobSize <= 0x10000000 &&
            blobOffset + versionCount * blobSize <= this.data.length + 4 &&
            nameLen > 0 && nameLen < 50 &&
            rec + 24 + nameLen <= this.data.length) {
          const name = decodeCp1252(this.data.subarray(rec + 24, rec + 24 + nameLen)).trim();
          if (name && /^[\x20-\x7eÀ-ÿ]+$/.test(name)) {
            versions.push({
              name,
              blob_offset: blobOffset + versionIndex * blobSize,
              blob_size: blobSize,
              version_index: versionIndex,
              version_count: versionCount,
            });
            baseFound = true;
            // derived records: [0xFFFFFFFF][name_len][name][desc_len][desc]
            let derivedIndex = 0;
            let dPos = markerPos + 4;
            const dEnd = Math.min(dPos + 0x500, this.data.length - 8);
            while (dPos < dEnd) {
              if (this.u32at(dPos) === 0xffffffff) {
                const dNameLen = this.u32at(dPos + 4);
                if (dNameLen > 0 && dNameLen < 50 && dPos + 8 + dNameLen <= this.data.length) {
                  const dName = decodeCp1252(
                    this.data.subarray(dPos + 8, dPos + 8 + dNameLen)).trim();
                  if (dName && /^[\x20-\x7eÀ-ÿ]+$/.test(dName)) {
                    while (derivedIndex === versionIndex) derivedIndex++;
                    if (derivedIndex >= versionCount) break;
                    let descLen = 0;
                    const descPos = dPos + 8 + dNameLen;
                    if (descPos + 4 <= this.data.length) {
                      const dl = this.u32at(descPos);
                      if (dl > 0 && dl < 500 && descPos + 4 + dl <= this.data.length) descLen = dl;
                    }
                    versions.push({
                      name: dName,
                      blob_offset: blobOffset + derivedIndex * blobSize,
                      blob_size: blobSize,
                      version_index: derivedIndex,
                      version_count: versionCount,
                    });
                    derivedIndex++;
                    dPos = descPos + (descLen ? 4 + descLen : 4);
                    continue;
                  }
                }
              }
              dPos++;
            }
          }
        }
      }
      if (!baseFound) markerPos = this.findBytes(marker, markerPos + 4, scanEnd);
    }
    return versions.sort((a, b) => a.version_index - b.version_index);
  }

  extractBinary(v: BinVersion): Uint8Array {
    if (!v.blob_offset || !v.blob_size) return new Uint8Array(0);
    const start = v.blob_offset + 4; // WinOLS checksum/marker prefix
    const end = Math.min(v.blob_offset + v.blob_size, this.data.length);
    if (start >= end) return new Uint8Array(0);
    return this.data.subarray(start, end);
  }

  // ---- sequential primitives ----
  need(n: number) {
    if (this.pos + n > this.data.length) throw new Error(`EOF at 0x${this.pos.toString(16)}`);
  }
  u8() { this.need(1); return this.data[this.pos++]; }
  bool() { return this.u8() !== 0; }
  u16() { this.need(2); const v = this.view.getUint16(this.pos, true); this.pos += 2; return v; }
  u32() { this.need(4); const v = this.view.getUint32(this.pos, true); this.pos += 4; return v; }
  i32() { this.need(4); const v = this.view.getInt32(this.pos, true); this.pos += 4; return v; }
  f64() { this.need(8); const v = this.view.getFloat64(this.pos, true); this.pos += 8; return v; }
  bytes(n: number) { this.need(n); const v = this.data.subarray(this.pos, this.pos + n); this.pos += n; return v; }
  array() {
    const count = this.u32();
    if (count === 0 || count >= 0xfffffff0) return new Uint8Array(0);
    if (count > 0x1000000) throw new Error(`array count ${count}`);
    return this.bytes(count);
  }
  u32Array() {
    const count = this.u32();
    if (count > 0x100000) throw new Error(`u32 array count ${count}`);
    const out: number[] = [];
    for (let i = 0; i < count; i++) out.push(this.u32());
    return out;
  }
  str() {
    const length = this.u32();
    if (length === 0 || length >= 0xfffffff0) return "";
    if (length > 0x100000) throw new Error(`string length ${length}`);
    this.need(length);
    const raw = this.data.subarray(this.pos, this.pos + length);
    this.pos += this.has(439) ? length : length + 1;
    return trimNul(decodeCp1252(raw));
  }
  stringArray() {
    const count = this.u32();
    const out: string[] = [];
    for (let i = 0; i < count; i++) out.push(this.str());
    return out;
  }
  langString() {
    const s = this.str();
    if (this.has(345)) this.u32();
    return s;
  }
  multiLangString() {
    if (!this.has(330)) return this.str();
    const primary = this.langString();
    if (this.has(345)) this.u32();
    const sub = this.u32();
    for (let i = 0; i < sub; i++) this.langString();
    return primary;
  }

  async findMapListStart(): Promise<[number, number] | null> {
    const needle = [0x77, 0x33, 0x88, 0x11]; // 0x11883377 LE
    const idx = this.findBytes(needle, 0x100, Math.min(0x20000, this.data.length));
    if (idx < 0) return null;
    const pos = idx + 4;
    if (pos + 5 > this.data.length) return null;
    const compressed = this.data[pos];
    const count = this.u32at(pos + 1);
    const firstMap = pos + 5;
    if (compressed) {
      try {
        const stream = new Blob([this.data.subarray(firstMap) as BlobPart])
          .stream().pipeThrough(new DecompressionStream("deflate"));
        const raw = new Uint8Array(await new Response(stream).arrayBuffer());
        const merged = new Uint8Array(firstMap + raw.length);
        merged.set(this.data.subarray(0, firstMap), 0);
        merged.set(raw, firstMap);
        this.data = merged;
        this.view = new DataView(merged.buffer, merged.byteOffset, merged.byteLength);
        return [firstMap, count];
      } catch {
        return null;
      }
    }
    if (count === 0 || count > 0x100000) return null;
    return [firstMap, count];
  }

  axisUnitDesc(): [string, number, number, number, number] {
    const unit = this.str();
    this.str(); // alt unit
    const factor = this.f64();
    const offset = this.f64();
    const dataOffset = this.u32();
    const endOffset = this.u32();
    this.u32();
    if (this.has(264)) this.f64();
    if (this.has(61)) this.u32();
    if (this.has(105)) { this.u32(); this.u32(); this.u32(); this.i32(); }
    return [unit, factor, offset, dataOffset, endOffset];
  }

  axisData(): Axis {
    const description = this.multiLangString();
    const axisId = this.str();
    const factor = this.f64();
    const offset = this.f64();
    this.u32(); // type code
    const address = this.u32();
    const typeKind = this.u32();
    this.u32(); this.u32();
    const dataType = ({ 1: "UBYTE", 3: "UWORD", 5: "ULONG", 7: "FLOAT32" } as any)[typeKind] || "UWORD";
    this.bool(); this.bool();
    if (this.has(264)) this.f64();
    if (this.has(241)) this.u32();
    if (this.has(8)) this.u32();
    if (this.has(805)) this.u32();
    if (this.has(12)) this.bool();
    if (this.has(73)) this.array();
    if (this.has(77)) this.u32();
    if (this.has(91)) this.i32();
    if (this.has(354)) this.str();
    if (this.has(372)) {
      const n = this.u32();
      for (let i = 0; i < n; i++) this.multiLangString();
    }
    if (this.has(440)) this.i32();
    if (this.has(805)) { this.u32(); this.u32(); this.u32(); this.u32(); }
    return { points: 0, address, factor, offset, id: axisId, description, data_type: dataType };
  }

  oneMap(): Param {
    if (this.has(268)) this.u8();
    if (this.has(282)) this.u32();
    if (this.has(287)) this.multiLangString();
    if (this.has(93)) this.u8();
    const description = this.multiLangString();
    const typeCode = this.u32();
    this.u32();
    const typeKind = this.u32();
    this.u32(); this.u32();
    const dataType = ({ 1: "UBYTE", 3: "UWORD", 5: "ULONG", 7: "FLOAT32" } as any)[typeKind] || "UWORD";
    let name = "";
    let folderId = 0;
    if (this.has(80)) {
      folderId = this.u32();
      if (folderId > 1000) folderId = 0;
      name = this.str();
    }
    if (this.has(298)) this.u32();
    if (this.has(299)) this.u32();
    if (this.has(94)) this.u32();
    if (this.has(74)) this.bool();
    if (this.has(123)) this.u32(); // file mode 1
    if (this.has(300)) for (let i = 0; i < 6; i++) this.f64();
    if (this.has(67)) for (let i = 0; i < 6; i++) this.f64();
    else if (this.has(66)) { this.f64(); this.f64(); }
    else if (!this.has(59)) { this.u32(); this.u32(); }
    for (let i = 0; i < 4; i++) this.bool();
    let dim1 = this.u32();
    const dim2 = this.u32();
    this.u32(); this.u32(); this.u32();
    const [unit, factor, convOffset, dataOffset] = this.axisUnitDesc();
    const axis1 = this.axisData();
    const axis2 = this.axisData();
    if (dim1 > 0x4000) dim1 = 0x4000;
    if (this.has(58)) this.bool();
    if (this.has(68)) this.bool();
    if (this.has(90)) this.u32();
    if (this.has(9)) { this.u32(); this.u32(); }
    if (this.has(49)) { this.u32(); this.bool(); this.bool(); this.f64(); this.f64(); }
    if (this.has(51)) this.u32();
    if (this.has(53)) { this.bool(); this.f64(); this.f64(); this.f64(); this.u32(); }
    if (this.has(54)) this.f64();
    if (this.has(55)) { this.bool(); this.bool(); this.bool(); }
    if (this.has(315)) this.u32();
    if (this.has(383)) { this.i32(); this.bytes(16); }
    if (this.has(329)) this.u32();
    if (this.has(346)) { this.u32(); this.u32(); }
    if (this.has(395)) this.u32();
    if (this.has(476)) { this.u32(); this.u32Array(); this.stringArray(); }
    if (this.has(503)) { this.u32(); this.f64(); }
    if (this.has(596)) this.u32();
    if (this.has(822)) this.u32();

    const typeMap: Record<number, string> = { 1: "VALUE", 2: "VALUE", 3: "CURVE", 4: "MAP", 5: "MAP" };
    const paramType = typeMap[typeCode] || (typeCode > 5 ? "MAP" : "VALUE");
    let cols = Math.max(1, dim1);
    let rows = typeCode <= 3 ? 1 : Math.max(1, dim2);
    if (cols > 0x4000) cols = 1;
    if (rows > 0x4000) rows = 1;
    let xAxis: Axis | null = null;
    let yAxis: Axis | null = null;
    if (paramType === "CURVE") {
      xAxis = axis1; xAxis.points = cols;
    } else if (paramType === "MAP") {
      yAxis = axis1; yAxis.points = rows;
      xAxis = axis2; xAxis.points = cols;
    }
    return {
      name, description, param_type: paramType, data_type: dataType,
      cols, rows, data_offset: dataOffset, x_axis: xAxis, y_axis: yAxis,
      unit, factor, offset: convOffset, folder_id: folderId,
    };
  }

  async extractParameters(): Promise<Param[]> {
    const found = await this.findMapListStart();
    if (!found) return [];
    const [firstMap, count] = found;
    this.pos = firstMap;
    const params: Param[] = [];
    for (let i = 0; i < count; i++) {
      try {
        const p = this.oneMap();
        if (p.description === "Hexdump" && !p.name) continue;
        params.push(p);
      } catch {
        break;
      }
    }
    return params;
  }

  extractFolders(): Map<number, string> {
    const folders = new Map<number, string>();
    const seen = new Set<string>();
    let pos = Math.floor(this.data.length / 3);
    while (pos + 20 <= this.data.length) {
      pos = this.findBytes([0xff, 0xff, 0xff, 0xff], pos, this.data.length);
      if (pos < 0 || pos + 20 > this.data.length) break;
      const pad1 = this.u32at(pos + 4);
      const idx = this.u32at(pos + 8);
      const pad2 = this.u32at(pos + 12);
      const strlen = this.u32at(pos + 16);
      if (pad1 === 0 && pad2 === 0 && strlen > 5 && strlen < 300 && idx < 2000 &&
          pos + 20 + strlen <= this.data.length) {
        const s = decodeCp1252(this.data.subarray(pos + 20, pos + 20 + strlen));
        const sep = s.indexOf(': "');
        if (sep > 0) {
          const name = s.slice(0, sep);
          const desc = s.slice(sep + 3).replace(/"$/, "");
          const clean = name.replace(/[_.]/g, "");
          if (/^[A-Za-z0-9]+$/.test(clean) && !seen.has(name)) {
            seen.add(name);
            folders.set(idx, desc || name);
            pos = pos + 20 + strlen;
            continue;
          }
        }
      }
      pos += 1;
    }
    return folders;
  }
}

function axisValues(rom: Uint8Array, ax: Axis | null, count: number): number[] {
  if (!ax || !rom.length || !ax.address || count <= 0) return [];
  const dt = OLS_DT[(ax.data_type || "UWORD").toUpperCase()] || "u16";
  const size = DTYPE[dt].size;
  const view = new DataView(rom.buffer, rom.byteOffset, rom.byteLength);
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    const off = ax.address + i * size;
    if (off < 0 || off + size > rom.length) return [];
    let raw: number;
    if (dt === "u8") raw = view.getUint8(off);
    else if (dt === "i8") raw = view.getInt8(off);
    else if (dt === "u16") raw = view.getUint16(off, true);
    else if (dt === "i16") raw = view.getInt16(off, true);
    else if (dt === "u32") raw = view.getUint32(off, true);
    else if (dt === "i32") raw = view.getInt32(off, true);
    else raw = view.getFloat32(off, true);
    out.push(raw * ax.factor + ax.offset);
  }
  return out;
}

function axisLabel(name: string, unit: string): string | null {
  name = (name || "").trim(); unit = (unit || "").trim();
  if (name && unit && !name.includes(unit)) return `${name} (${unit})`;
  return name || unit || null;
}

const cache = new Map<string, Promise<OlsBrowserResult | null>>();
function cacheKey(bytes: Uint8Array): string {
  let h = bytes.length;
  for (let i = 0; i < bytes.length; i += Math.max(1, Math.floor(bytes.length / 64))) {
    h = (h * 31 + bytes[i]) >>> 0;
  }
  return `${bytes.length}:${h}`;
}

export function isOlsContainer(bytes: Uint8Array): boolean {
  return bytes.length >= 24 &&
    bytes[0] === 0x0b && bytes[1] === 0 && bytes[2] === 0 && bytes[3] === 0 &&
    decodeCp1252(bytes.subarray(4, 15)) === "WinOLS File";
}

export function parseOlsBrowser(bytes: Uint8Array): Promise<OlsBrowserResult | null> {
  const key = cacheKey(bytes);
  const hit = cache.get(key);
  if (hit) return hit;
  const job = (async (): Promise<OlsBrowserResult | null> => {
    if (!isOlsContainer(bytes)) return null;
    const reader = new Reader(bytes);
    const meta: Record<string, string> = {};
    if (!reader.parseHeader(meta)) return null;
    const versions = reader.extractBinaryVersions();
    if (!versions.length) return null;
    const params = await reader.extractParameters();
    const folders = reader.extractFolders();
    // ROM used for axis values: "Original" version, else the largest.
    const preferred = [...versions].sort((a, b) =>
      (a.name.toLowerCase() !== "original" ? 1 : 0) -
      (b.name.toLowerCase() !== "original" ? 1 : 0) ||
      b.blob_size - a.blob_size)[0];
    const rom = reader.extractBinary(preferred);
    const romSize = rom.length;

    const rank: Record<string, number> = { MAP: 0, CURVE: 1, VALUE: 2 };
    const sorted = [...params].sort((a, b) =>
      (rank[a.param_type] ?? 3) - (rank[b.param_type] ?? 3));
    const skipped: Record<string, number> = {};
    const skip = (r: string) => { skipped[r] = (skipped[r] || 0) + 1; };
    const seen = new Set<string>();
    const maps: any[] = [];
    for (const par of sorted) {
      if (!par.name) { skip("no_name"); continue; }
      if (seen.has(par.name)) { skip("duplicate_name"); continue; }
      seen.add(par.name);
      const typ = (par.param_type || "VALUE").toUpperCase();
      if (typ === "VALUE") { skip("value_scalar_not_included"); continue; }
      if (typ !== "MAP" && typ !== "CURVE") { skip(`type_${typ.toLowerCase()}`); continue; }
      const dt = OLS_DT[(par.data_type || "UWORD").toUpperCase()] || "u16";
      if (!["u8", "i8", "u16", "i16"].includes(dt)) {
        skip(`dtype_${dt}_not_editable_in_editor`); continue;
      }
      // WinOLS MAP storage is transposed vs display (same rule as
      // tools/iz_convert.py): display rows = par.cols, cols = par.rows,
      // then the editor grid is emitted transposed with axes swapped so
      // every cell keeps its correct file offset.
      let rows: number, cols: number, transpose: boolean;
      if (typ === "MAP") { rows = Math.max(par.cols, 1); cols = Math.max(par.rows, 1); transpose = true; }
      else { rows = 1; cols = Math.max(par.cols, 1); transpose = false; }
      if (rows < 1 || rows > MAX_DIM || cols < 1 || cols > MAX_DIM) {
        skip("bad_dimensions"); continue;
      }
      const cell = DTYPE[dt].size;
      const addr = par.data_offset;
      if (addr < 0 || (romSize > 0 && addr + rows * cols * cell > romSize)) {
        skip("outside_rom"); continue;
      }
      let x: any = par.x_axis ? {
        name: par.x_axis.description || "", unit: par.x_axis.id || "",
        address: par.x_axis.address || 0, factor: par.x_axis.factor,
        offset: par.x_axis.offset,
        values: axisValues(rom, par.x_axis, cols),
      } : {};
      let y: any = typ === "MAP" && par.y_axis ? {
        name: par.y_axis.description || "", unit: par.y_axis.id || "",
        address: par.y_axis.address || 0, factor: par.y_axis.factor,
        offset: par.y_axis.offset,
        values: axisValues(rom, par.y_axis, rows),
      } : {};
      const transposed = transpose && rows > 1 && cols > 1;
      if (transposed) { [rows, cols] = [cols, rows]; [x, y] = [y, x]; }
      const category = (par.folder_id && folders.get(par.folder_id)) || typ;
      const d: any = {
        id: `iz-ols-${addr.toString(16)}-${par.name}`,
        name: par.name,
        address: addr,
        size: rows * cols * cell,
        dimensions: rows === 1 && cols > 1
          ? { OneDimensional: { length: cols } }
          : { TwoDimensional: { rows, cols } },
        data_type: DTYPE[dt].name,
        unit: par.unit || null,
        description: par.description || `Imported definition ${par.name}`,
        confidence: 1.0,
        x_axis_address: x.address || null,
        y_axis_address: y.address || null,
        correction_factor: par.factor || 1.0,
        offset: par.offset || 0.0,
        x_axis_correction: x.factor || 1.0,
        y_axis_correction: y.factor || 1.0,
        x_axis_offset: x.offset || null,
        y_axis_offset: y.offset || null,
        x_label: axisLabel(x.name || "", x.unit || ""),
        y_label: axisLabel(y.name || "", y.unit || ""),
        y_axis_inverted: null,
        codeblock_id: null,
        codeblock_start_address: null,
        codeblock_end_address: null,
        category,
        subcategory: category,
        external_source: "OLS",
        is_little_endian: cell > 1 ? true : undefined,
      };
      if (Array.isArray(x.values) && x.values.length === cols && cols > 0) {
        d.x_axis_values = x.values; d.x_axis_address = null;
      }
      if (Array.isArray(y.values) && y.values.length === rows && rows > 0) {
        d.y_axis_values = y.values; d.y_axis_address = null;
      }
      if (transposed) d.iz_transposed = true;
      maps.push(d);
    }

    const info: OlsBrowserInfo = {
      make: meta.make || "",
      model: meta.model || "",
      manufacturer: meta.ecu_manufacturer || "",
      ecu_name: meta.ecu_type || "",
      hw_number: meta.hw_number || "",
      sw_number: meta.sw_number || "",
      versions: versions.map(v => ({
        index: v.version_index,
        size: Math.max(0, v.blob_size - 4),
        label: v.name,
      })),
      format_version: reader.version,
      maps_count: maps.length,
      byte_order: "lohi",
    };
    return {
      info,
      maps,
      skipped,
      extractVersion: (index: number) => {
        const v = versions.find(vv => vv.version_index === index) || versions[0];
        return reader.extractBinary(v);
      },
    };
  })();
  cache.set(key, job);
  return job;
}
