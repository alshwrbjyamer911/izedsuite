// WinOLS-style hexdump "levels" (bar display) helpers.
// Pure and dependency-free so tests/hexdump-levels.test.mjs can transpile
// this file directly (same pattern as change-edit.ts).

export interface LevelRange {
  min: number;
  max: number;
}

/** Full unsigned range for a hexdump value size. */
export function fullLevelRange(size: "8b" | "16b"): LevelRange {
  return size === "8b" ? { min: 0, max: 255 } : { min: 0, max: 65535 };
}

/**
 * Bar height fraction (0..1) of `value` inside `range`, clamped.
 * A degenerate range (min >= max, e.g. Optimize over uniform data)
 * renders values at/above max full-height and everything else empty,
 * so the display never divides by zero.
 */
export function levelFraction(value: number, range: LevelRange): number {
  const span = range.max - range.min;
  if (!(span > 0)) return value >= range.max ? 1 : 0;
  const f = (value - range.min) / span;
  if (f < 0) return 0;
  if (f > 1) return 1;
  return f;
}

/**
 * WinOLS "Optimize value range" (Ctrl+B): the tight min/max of the given
 * values, so the bars optimally use the available height. Returns null
 * for no values (caller keeps the current range).
 */
export function optimizeLevelRange(values: Iterable<number>): LevelRange | null {
  let min = Infinity;
  let max = -Infinity;
  for (const v of values) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
  return { min, max };
}

/**
 * Uniform flash fill (all-00 / all-FF words) is drawn pale in WinOLS so
 * empty/code areas stay quiet. `value` is the displayed 8/16-bit value.
 */
export function isUniformFill(value: number, size: "8b" | "16b"): boolean {
  return value === 0 || value === (size === "8b" ? 0xff : 0xffff);
}
