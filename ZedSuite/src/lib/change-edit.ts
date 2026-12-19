// WinOLS-style "Change by edit" + "Interpolate" for a rectangular cell
// selection. Pure functions, no imports (unit-tested by
// tests/change-edit.test.mjs, which transpiles this file directly).
//
// Change by edit: the user gives five deltas — top-left, top-right, centre,
// bottom-left, bottom-right of the selection — and every selected cell is
// shifted by a delta interpolated over the selection, so one corner can be
// raised more than another and the change fades smoothly across the map
// instead of stepping at the selection border.

/** The five control-point deltas, in selection (display) orientation. */
export interface ByEditPoints {
  /** Top-left corner. */
  tl: number;
  /** Top-right corner. */
  tr: number;
  /** Centre of the selection. */
  centre: number;
  /** Bottom-left corner. */
  bl: number;
  /** Bottom-right corner. */
  br: number;
}

/** Percent: delta is a percentage of the cell value. Absolute: raw units. */
export type ByEditMode = "percent" | "absolute";

export interface ParsedByEditInput {
  points: ByEditPoints;
  mode: ByEditMode;
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/**
 * Interpolated delta for the cell at (`row`, `col`) inside a selection of
 * `rows` × `cols` cells (0-based, display orientation: row 0 is the top).
 *
 * The four corners define a bilinear surface; the centre point then pulls
 * that surface toward `centre` with a parabolic weight
 * (1-(2u-1)²)·(1-(2v-1)²) that is 1 at the centre and 0 on every edge.
 * So corners and edges are pure corner-to-corner interpolation, the middle
 * cell of an odd-sized selection gets exactly `centre`, and a centre equal
 * to the mean of the corners reproduces plain bilinear interpolation.
 *
 * Degenerate selections: a single row/column is treated as passing through
 * the centre (v resp. u = 0.5), so a 1×1 selection gets exactly `centre`
 * and a 1×N curve fades from the left corners' mean to the right corners'
 * mean with the centre pulling its middle. With 2 rows or 2 columns there
 * is no interior, so only the corners act. Out-of-range row/col are clamped.
 * Point values are assumed finite (parseByEditInput guarantees it).
 */
export function byEditDelta(
  row: number,
  col: number,
  rows: number,
  cols: number,
  points: ByEditPoints
): number {
  const r = Math.max(1, Math.floor(rows));
  const c = Math.max(1, Math.floor(cols));
  const u = c === 1 ? 0.5 : clamp01(col / (c - 1));
  const v = r === 1 ? 0.5 : clamp01(row / (r - 1));

  const { tl, tr, centre, bl, br } = points;
  const bilinear =
    tl * (1 - u) * (1 - v) +
    tr * u * (1 - v) +
    bl * (1 - u) * v +
    br * u * v;

  // Centre pull: deviation of `centre` from the bilinear value at the
  // centre (the corners' mean), faded to zero at the edges.
  const centreDeviation = centre - (tl + tr + bl + br) / 4;
  const weight = (1 - (2 * u - 1) ** 2) * (1 - (2 * v - 1) ** 2);
  return bilinear + centreDeviation * weight;
}

/** Apply one interpolated delta to a cell value. */
export function applyByEdit(value: number, delta: number, mode: ByEditMode): number {
  return mode === "percent" ? value * (1 + delta / 100) : value + delta;
}

/**
 * Interpolate a selection grid from its border values (WinOLS
 * "Interpolate"): returns a NEW grid of the same shape; the input is not
 * mutated.
 *
 * - 3+ rows and 3+ cols: border cells are anchors and stay unchanged; each
 *   interior cell becomes the average of the linear interpolation between
 *   the left/right border of its row and between the top/bottom border of
 *   its column. A planar (or bilinear) border is reproduced exactly.
 * - 1 row (or 2 rows): each row is filled linearly between its two end
 *   cells. 1 column (or 2 columns): each column likewise, top to bottom.
 *   This is the curve-smoothing case; only the end cells stay fixed.
 * - 2×2 or smaller: nothing to interpolate, returned unchanged (copied).
 *
 * The grid is assumed rectangular with finite values.
 */
export function interpolateSelection(values: number[][]): number[][] {
  const rows = values.length;
  const cols = rows > 0 ? values[0].length : 0;
  const out = values.map((row) => [...row]);
  if (rows === 0 || cols === 0) return out;

  if (rows <= 2 && cols > 2) {
    // One/two rows: linear along each row between its end cells.
    for (let r = 0; r < rows; r++) {
      const left = values[r][0];
      const right = values[r][cols - 1];
      for (let c = 1; c < cols - 1; c++) {
        out[r][c] = left + ((right - left) * c) / (cols - 1);
      }
    }
    return out;
  }
  if (cols <= 2 && rows > 2) {
    // One/two columns: linear down each column between its end cells.
    for (let c = 0; c < cols; c++) {
      const top = values[0][c];
      const bottom = values[rows - 1][c];
      for (let r = 1; r < rows - 1; r++) {
        out[r][c] = top + ((bottom - top) * r) / (rows - 1);
      }
    }
    return out;
  }
  if (rows <= 2 || cols <= 2) return out; // 2×2 and smaller: no interior

  for (let r = 1; r < rows - 1; r++) {
    const v = r / (rows - 1);
    for (let c = 1; c < cols - 1; c++) {
      const u = c / (cols - 1);
      const horizontal = values[r][0] * (1 - u) + values[r][cols - 1] * u;
      const vertical = values[0][c] * (1 - v) + values[rows - 1][c] * v;
      out[r][c] = (horizontal + vertical) / 2;
    }
  }
  return out;
}

/**
 * Parse the toolbar's by-edit input: five numbers in the order
 * top-left, top-right, centre, bottom-left, bottom-right, separated by
 * commas (semicolons/whitespace also accepted), e.g. "30,40,22,0,5".
 *
 * Mode: percent by default; a "%" suffix (on the whole input or on any
 * value, e.g. "30,40,22,0,5%" or "30%,40%,22%,0%,5%") also means percent,
 * while a trailing "a"/"A" (e.g. "30,40,22,0,5a") means absolute units.
 * Decimals use a dot ("2.5") since the comma is the separator.
 * Returns null for anything else (wrong count, non-numeric, "%" and "a"
 * combined, empty).
 */
export function parseByEditInput(input: string): ParsedByEditInput | null {
  let text = input.trim();
  if (!text) return null;

  let mode: ByEditMode | null = null;
  if (/[%aA]$/.test(text)) {
    mode = text.endsWith("%") ? "percent" : "absolute";
    text = text.slice(0, -1).trim();
  }

  const tokens = text.split(/[,;\s]+/).filter((t) => t.length > 0);
  if (tokens.length !== 5) return null;

  const numbers: number[] = [];
  for (const rawToken of tokens) {
    let token = rawToken;
    if (token.endsWith("%")) {
      if (mode === "absolute") return null; // "%" and "a" combined
      mode = "percent";
      token = token.slice(0, -1);
    }
    if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(token)) return null;
    const value = Number(token);
    if (!Number.isFinite(value)) return null;
    numbers.push(value);
  }

  const [tl, tr, centre, bl, br] = numbers;
  return { points: { tl, tr, centre, bl, br }, mode: mode ?? "percent" };
}

/* ── WinOLS dialog "Change by edit" (manual §5.15) ─────────────────────
 * Five parameters: the centre "All values" influences EVERY selected cell
 * the same way (uniform base), the four corners influence cells by their
 * position in the selection (bilinear). This differs from the older
 * toolbar centre-pull above, which stays for compatibility.
 * Operation: Addition (raw units) or Percentage (of the base value).
 * Data source: Current data, or Original Eprom (overwriting previous
 * changes in the selection). Shortcut in WinOLS: "/" (shortcut table;
 * §5.15's "%" belongs to Change relative). */
export interface WinolsByEditParams {
  tl: number;
  tr: number;
  /** "All values" — uniform influence on every selected cell. */
  all: number;
  bl: number;
  br: number;
  operation: "addition" | "percentage";
  source: "current" | "original";
}

export const DEFAULT_WINOLS_BY_EDIT: WinolsByEditParams = {
  tl: 0, tr: 0, all: 0, bl: 0, br: 0,
  operation: "percentage",
  source: "current",
};

/**
 * Delta for one cell: All values + bilinear corner interpolation.
 * Degenerate selections (Amer 2026-12-19): a ONE-LINE curve is the TOP
 * edge — adjusting Top left / Top right adjusts the line by the FULL
 * amount (bottom fields do not dilute it by half). A one-column
 * selection is the LEFT edge (Top left / Bottom left, full amount).
 * 1x1 = All values + Top left. The dialog disables the unused fields.
 */
export function winolsByEditDelta(
  row: number, col: number, rows: number, cols: number,
  p: Pick<WinolsByEditParams, "tl" | "tr" | "all" | "bl" | "br">
): number {
  const r = Math.max(1, Math.floor(rows));
  const c = Math.max(1, Math.floor(cols));
  const u = c === 1 ? 0 : clamp01(col / (c - 1));
  const v = r === 1 ? 0 : clamp01(row / (r - 1));
  const corners =
    p.tl * (1 - u) * (1 - v) + p.tr * u * (1 - v) +
    p.bl * (1 - u) * v + p.br * u * v;
  return p.all + corners;
}

/** Apply one WinOLS by-edit delta to a base value. */
export function applyWinolsByEdit(
  base: number, delta: number, operation: WinolsByEditParams["operation"]
): number {
  return operation === "percentage" ? base * (1 + delta / 100) : base + delta;
}

/** Parse one dialog field: dot or comma decimal, sign allowed. */
export function parseByEditField(input: string): number | null {
  const text = input.trim().replace(",", ".");
  if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(text)) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}
