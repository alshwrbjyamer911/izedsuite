// WinOLS-style mini bar graph for the map TEXT view: a narrow column at
// the right edge of the text table holds, for each row, one small vertical rectangle per cell, side by side,
// horizontal bar per cell in that row. Bar length is proportional to
// value / map max, so the shape of the row is visible at a glance.
// Pure and dependency-free so tests/mini-bars.test.mjs can transpile
// this file directly (same pattern as hexdump-levels.ts).

export interface MiniBarRange {
  min: number;
  max: number;
}

/**
 * Tight min/max over all map values (rows of numbers). Non-finite
 * values are ignored; an empty / all-non-finite map yields {0, 0},
 * which miniBarFraction renders as empty bars (never NaN).
 */
export function miniBarRange(values: Iterable<Iterable<number>>): MiniBarRange {
  let min = Infinity;
  let max = -Infinity;
  for (const row of values) {
    for (const v of row) {
      if (!Number.isFinite(v)) continue;
      if (v < min) min = v;
      if (v > max) max = v;
    }
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { min: 0, max: 0 };
  return { min, max };
}

/**
 * Bar length fraction (0..1) of `value` against the whole-map range:
 * value / map max, clamped — the WinOLS rule for normal (positive)
 * maps, so a cell at half the map max gets a half-length bar and the
 * max cell is full length.
 *
 * Negative / zero safety:
 * - Zero map (max == 0, min == 0): every bar is empty.
 * - Mixed map (min < 0 < max): negative cells clamp to an empty bar;
 *   positives keep value / max.
 * - All-negative map (max <= 0 < ... e.g. retarded ignition): length
 *   follows magnitude, value / min, so the most negative cell is full
 *   length and the row shape is still readable instead of all-empty.
 * - Non-finite value or range: empty bar.
 */
export function miniBarFraction(value: number, range: MiniBarRange): number {
  if (!Number.isFinite(value) || !Number.isFinite(range.min) || !Number.isFinite(range.max)) {
    return 0;
  }
  let f: number;
  if (range.max > 0) {
    f = value / range.max;
  } else if (range.min < 0) {
    f = value / range.min; // both <= 0 here: magnitude ratio, 0..1
  } else {
    return 0; // all-zero map
  }
  if (!(f > 0)) return 0;
  if (f > 1) return 1;
  return f;
}

/** Bar length fractions for one table row, in cell order. */
export function miniBarFractions(row: Iterable<number>, range: MiniBarRange): number[] {
  return Array.from(row, (v) => miniBarFraction(v, range));
}
