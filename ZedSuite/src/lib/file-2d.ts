// WinOLS-like 2D helpers (Amer, 2026-12-21): whole-file graph + single-map
// line-per-row traces. Pure, dependency-free, unit-tested in tests/file-2d.test.mjs.

export type File2DSize = "8b" | "16b";
export type File2DByteOrder = "hilo" | "lohi";

export const bytesPerValue = (size: File2DSize) => (size === "8b" ? 1 : 2);
export const maxRawValue = (size: File2DSize) => (size === "8b" ? 255 : 65535);

/** Decode one raw value at a byte address. Out of range -> 0. */
export function decodeValue(
  data: ArrayLike<number>,
  address: number,
  size: File2DSize,
  byteOrder: File2DByteOrder
): number {
  const a = Math.floor(address);
  if (a < 0 || a >= data.length) return 0;
  if (size === "8b") return data[a] & 0xff;
  const b0 = data[a] & 0xff;
  const b1 = a + 1 < data.length ? data[a + 1] & 0xff : 0;
  return byteOrder === "hilo" ? (b0 << 8) | b1 : (b1 << 8) | b0;
}

export interface File2DWindow {
  start: number; // first byte address shown
  span: number; // bytes shown across the graph
}

/** Clamp a window inside the file; span at least 16 bytes, at most file size. */
export function clampWindow(win: File2DWindow, fileLength: number): File2DWindow {
  const len = Math.max(0, Math.floor(fileLength));
  if (len === 0) return { start: 0, span: 0 };
  const span = Math.min(len, Math.max(16, Math.floor(win.span) || 16));
  const start = Math.min(Math.max(0, Math.floor(win.start) || 0), Math.max(0, len - span));
  return { start, span };
}

/** Zoom X around the window centre. factor < 1 zooms in, > 1 zooms out. */
export function zoomWindow(win: File2DWindow, fileLength: number, factor: number): File2DWindow {
  const centre = win.start + win.span / 2;
  const span = win.span * factor;
  return clampWindow({ start: centre - span / 2, span }, fileLength);
}

/** Scroll so `address` is centred (used when a map is selected). */
export function centreWindow(win: File2DWindow, fileLength: number, address: number): File2DWindow {
  return clampWindow({ start: address - win.span / 2, span: win.span }, fileLength);
}

/** Address at a horizontal fraction (0..1) of the graph. */
export function addressAtFraction(win: File2DWindow, fraction: number): number {
  const f = Math.min(1, Math.max(0, fraction));
  return Math.floor(win.start + f * Math.max(0, win.span - 1));
}

export interface MapBox {
  name: string;
  address: number;
  size: number;
  left: number; // fraction 0..1
  width: number; // fraction
  selected: boolean;
}

export interface DefinedMapColors {
  fill: string;
  stroke: string;
  tag: string;
}

// WinOLS (EVC manual): potential maps = border + tag only, registered /
// defined maps (from the mappack) = coloured background inside the
// rectangle. Deterministic colour per map address so adjacent defined
// maps are distinguishable; selected map is always red.
const DEFINED_MAP_HUES = [152, 199, 262, 32, 174, 222, 96, 288, 45, 187];

export function definedMapColors(
  address: number,
  selected: boolean,
  light: boolean
): DefinedMapColors {
  if (selected) {
    return {
      fill: light ? "rgba(220,38,38,0.34)" : "rgba(248,113,113,0.38)",
      stroke: "#dc2626",
      tag: "#dc2626",
    };
  }
  const hue = DEFINED_MAP_HUES[Math.abs(Math.floor(address)) % DEFINED_MAP_HUES.length];
  return {
    fill: light ? `hsla(${hue}, 72%, 45%, 0.30)` : `hsla(${hue}, 80%, 60%, 0.34)`,
    stroke: `hsl(${hue}, 72%, ${light ? 34 : 62}%)`,
    tag: `hsl(${hue}, 72%, ${light ? 28 : 72}%)`,
  };
}

/** Known maps intersecting the window, as coloured defined-map rectangles (red when selected). */
export function mapBoxesInWindow(
  regions: { name: string; address: number; size: number }[],
  win: File2DWindow,
  selectedAddress: number | null
): MapBox[] {
  if (win.span <= 0) return [];
  const end = win.start + win.span;
  const out: MapBox[] = [];
  for (const r of regions) {
    const rEnd = r.address + Math.max(1, r.size);
    if (rEnd <= win.start || r.address >= end) continue;
    const left = Math.max(0, (r.address - win.start) / win.span);
    const right = Math.min(1, (rEnd - win.start) / win.span);
    out.push({
      name: r.name,
      address: r.address,
      size: r.size,
      left,
      width: Math.max(0.002, right - left),
      selected: selectedAddress != null && r.address === selectedAddress,
    });
  }
  return out;
}

/**
 * Decimate the window to one min/max pair per pixel column so a 4 MB file
 * draws fast at any zoom (WinOLS keeps the envelope, spikes stay visible).
 */
export function decimateWindow(
  data: ArrayLike<number>,
  win: File2DWindow,
  size: File2DSize,
  byteOrder: File2DByteOrder,
  columns: number
): { min: number; max: number }[] {
  const cols = Math.max(1, Math.floor(columns));
  const bpv = bytesPerValue(size);
  const out: { min: number; max: number }[] = [];
  for (let c = 0; c < cols; c++) {
    const a0 = win.start + Math.floor((c * win.span) / cols);
    const a1 = Math.max(a0 + bpv, win.start + Math.floor(((c + 1) * win.span) / cols));
    let min = Infinity;
    let max = -Infinity;
    for (let a = a0 - (a0 % bpv); a < a1; a += bpv) { // align to value boundary so spikes are never missed
      const v = decodeValue(data, a, size, byteOrder);
      if (v < min) min = v;
      if (v > max) max = v;
    }
    out.push(min === Infinity ? { min: 0, max: 0 } : { min, max });
  }
  return out;
}

/** 2D is available for any map with >1 column (curve or full table); scalar 1x1 stays text-only. */
export function canShow2D(values: number[][]): boolean {
  return values.length >= 1 && (values[0]?.length || 0) > 1;
}

const TRACE_COLORS = [
  "#dc2626", "#2563eb", "#16a34a", "#d97706", "#9333ea", "#0891b2",
  "#db2777", "#65a30d", "#ea580c", "#4f46e5", "#0d9488", "#b45309",
  "#be185d", "#1d4ed8", "#15803d", "#a21caf",
];

export interface Map2DTrace {
  x: string[];
  y: number[];
  name: string;
  color: string;
  rowIndex: number;
}

/**
 * One line per row (WinOLS Slices shape). Row order = display order, so the
 * legend follows the text-mode top-left rule (smallest axis value first when
 * the caller passes display rows). Single-line curve keeps one red trace.
 */
export function buildMap2DTraces(
  values: number[][],
  xLabels: string[],
  yLabels: string[],
  mapName: string
): Map2DTrace[] {
  if (!canShow2D(values)) return [];
  if (values.length === 1) {
    return [{ x: xLabels, y: values[0], name: mapName, color: "#dc2626", rowIndex: 0 }];
  }
  return values.map((row, i) => ({
    x: xLabels,
    y: row,
    name: yLabels[i] ?? `Row ${i + 1}`,
    color: TRACE_COLORS[i % TRACE_COLORS.length],
    rowIndex: i,
  }));
}
