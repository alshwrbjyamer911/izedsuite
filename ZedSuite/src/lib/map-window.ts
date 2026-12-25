// WinOLS-style map-window layout (2026-12-25).
//
// Pure geometry/state only — no UI, no map data. The editor owns the
// rectangles (mapLayouts) and one MapWindowState per open map; this module
// decides where a window goes for maximize / restore / minimize /
// cascade / tile / fit (Ctrl+9 "optimize window size").
//
// Research: docs/WINOLS_MAP_WINDOW_RESEARCH.md (EVC WinOLS 5.74 manual:
// Ctrl+1 maximize, Ctrl+3 cascade, Ctrl+4/Ctrl+5 tile, Ctrl+9 optimize,
// Ctrl+0 window list, Ctrl+Shift+F4 close all, T / Shift+T view cycle,
// Alt+Enter Properties). The exact WinOLS minimize shortcut is NOT FOUND
// in the manual, so none is invented here.

export interface WindowRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface WorkspaceBounds {
  width: number;
  height: number;
}

export type MapWindowMode = "normal" | "maximized" | "minimized";

export interface MapWindowState {
  mode: MapWindowMode;
  /** Rectangle to return to when leaving maximized/minimized. */
  restoreRect?: WindowRect;
  /** Mode to return to when restoring from minimized. */
  restoreMode?: "normal" | "maximized";
}

export type MapViewMode = "text" | "2d" | "3d";

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(min, value), Math.max(min, max));

/** Keep a rectangle fully inside the workspace (size clamped first). */
export function clampRectToBounds(rect: WindowRect, bounds: WorkspaceBounds): WindowRect {
  const width = clamp(Math.round(rect.width), 1, Math.max(1, bounds.width));
  const height = clamp(Math.round(rect.height), 1, Math.max(1, bounds.height));
  return {
    x: clamp(Math.round(rect.x), 0, Math.max(0, bounds.width - width)),
    y: clamp(Math.round(rect.y), 0, Math.max(0, bounds.height - height)),
    width,
    height,
  };
}

export function maximizedRect(bounds: WorkspaceBounds): WindowRect {
  return { x: 0, y: 0, width: Math.max(1, bounds.width), height: Math.max(1, bounds.height) };
}

/** Maximize: fill the workspace, remember the exact previous rectangle. */
export function maximizeWindow(
  rect: WindowRect,
  bounds: WorkspaceBounds,
  state: MapWindowState = { mode: "normal" },
): { rect: WindowRect; state: MapWindowState } {
  return {
    rect: maximizedRect(bounds),
    state: {
      mode: "maximized",
      // Maximizing an already-maximized (or minimized-from-maximized)
      // window keeps the original restore rectangle.
      restoreRect: state.restoreRect ?? { ...rect },
      restoreMode: "normal",
    },
  };
}

/** Minimize: rectangle is kept untouched; only the mode changes. */
export function minimizeWindow(
  rect: WindowRect,
  state: MapWindowState = { mode: "normal" },
): { rect: WindowRect; state: MapWindowState } {
  if (state.mode === "minimized") return { rect: { ...rect }, state };
  return {
    rect: { ...rect },
    state: {
      mode: "minimized",
      restoreRect: state.mode === "maximized" ? state.restoreRect : { ...rect },
      restoreMode: state.mode === "maximized" ? "maximized" : "normal",
    },
  };
}

/**
 * Restore from maximized -> saved rectangle; from minimized -> the mode
 * (and rectangle) the window had before minimizing.
 */
export function restoreWindow(
  rect: WindowRect,
  state: MapWindowState,
  bounds: WorkspaceBounds,
): { rect: WindowRect; state: MapWindowState } {
  if (state.mode === "maximized") {
    return {
      rect: clampRectToBounds(state.restoreRect ?? rect, bounds),
      state: { mode: "normal" },
    };
  }
  if (state.mode === "minimized") {
    if (state.restoreMode === "maximized") {
      return {
        rect: maximizedRect(bounds),
        state: { mode: "maximized", restoreRect: state.restoreRect, restoreMode: "normal" },
      };
    }
    return {
      rect: clampRectToBounds(state.restoreRect ?? rect, bounds),
      state: { mode: "normal" },
    };
  }
  return { rect: { ...rect }, state };
}

/** Cascade: same sizes, each window offset down-right, clamped inside. */
export function cascadeRects(
  rects: WindowRect[],
  bounds: WorkspaceBounds,
  step = 28,
): WindowRect[] {
  return rects.map((rect, i) =>
    clampRectToBounds({ ...rect, x: i * step, y: i * step }, bounds),
  );
}

/**
 * Tile: "vertical" = side-by-side columns (WinOLS Ctrl+4),
 * "horizontal" = stacked rows (Ctrl+5). Splits fill the bounds exactly,
 * including odd sizes (last cell takes the remainder).
 */
export function tileRects(
  rects: WindowRect[],
  bounds: WorkspaceBounds,
  orientation: "vertical" | "horizontal",
): WindowRect[] {
  const n = rects.length;
  if (n === 0) return [];
  return rects.map((_, i) => {
    if (orientation === "vertical") {
      const x = Math.round((bounds.width * i) / n);
      const nextX = Math.round((bounds.width * (i + 1)) / n);
      return { x, y: 0, width: nextX - x, height: bounds.height };
    }
    const y = Math.round((bounds.height * i) / n);
    const nextY = Math.round((bounds.height * (i + 1)) / n);
    return { x: 0, y, width: bounds.width, height: nextY - y };
  });
}

/** Fit/optimize (Ctrl+9): size to content, clamped inside the workspace. */
export function fitRect(
  rect: WindowRect,
  content: { width: number; height: number },
  bounds: WorkspaceBounds,
): WindowRect {
  return clampRectToBounds(
    { x: rect.x, y: rect.y, width: content.width, height: content.height },
    bounds,
  );
}

/** T / Shift+T view cycle over the modes this map can actually show. */
export function cycleViewMode(
  current: MapViewMode,
  available: MapViewMode[],
  direction: 1 | -1,
): MapViewMode {
  if (available.length === 0) return current;
  const idx = available.indexOf(current);
  if (idx === -1) return available[0];
  return available[(idx + direction + available.length) % available.length];
}

/** Drop window state for closed maps (close one / close all). Pure. */
export function clearWindowStates(
  states: Map<number, MapWindowState>,
  closedAddresses: number[],
): Map<number, MapWindowState> {
  const next = new Map(states);
  for (const address of closedAddresses) next.delete(address);
  return next;
}
