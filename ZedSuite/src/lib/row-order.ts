// Row (Y axis) display ordering for the map TEXT view.
//
// Amer (2026-12-21): in text mode only, the first row starts at the
// TOP-LEFT and the Y axis increases downwards (0% pedal at the top,
// 100% at the bottom) — not bottom-to-top. 2D/3D/EasyView keep the
// previous descending display. This is display-only: the caller
// records `flipped` in its net flip state so clicks/edits translate
// back to the correct mapValues cell (see toMapCoords in
// map-viewer.tsx). Pure and dependency-free so
// tests/row-order.test.mjs can transpile this file directly (same
// pattern as mini-bars.ts).

export type RowOrderDirection = "asc" | "desc";

export interface OrientedRows {
  labels: string[];
  values: number[][];
  /** True when rows were reversed relative to the input order. */
  flipped: boolean;
}

/**
 * Orient rows so the Y axis runs in `direction` from top to bottom:
 * - "asc": smallest label at the top, increasing downwards
 *   (text mode, Amer 2026-12-21).
 * - "desc": largest label at the top, decreasing downwards
 *   (2D/3D/EasyView, unchanged).
 *
 * Only the first/last numeric labels decide, matching the previous
 * inline ensureYAsc/ensureYDesc behaviour. Non-numeric or single-row
 * axes are left in file order (first row on top), never guessed.
 * Input arrays are not mutated.
 */
export function orientRows(
  labels: string[],
  values: number[][],
  direction: RowOrderDirection
): OrientedRows {
  if (labels.length > 1) {
    const first = parseFloat(labels[0]);
    const last = parseFloat(labels[labels.length - 1]);
    if (!Number.isNaN(first) && !Number.isNaN(last)) {
      const needsFlip = direction === "asc" ? first > last : first < last;
      if (needsFlip) {
        return {
          labels: [...labels].reverse(),
          values: [...values].reverse(),
          flipped: true,
        };
      }
    }
  }
  return { labels, values, flipped: false };
}
