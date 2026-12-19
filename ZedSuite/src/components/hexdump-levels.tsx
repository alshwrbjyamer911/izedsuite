"use client";

// WinOLS-style "levels" (bar display) for one hexdump row: one bottom-
// aligned bar per displayed value, height = value inside the current
// value range (see lib/hexdump-levels.ts). Replaces the ASCII dot column
// by default; ASCII stays behind the header toggle in hexdump-viewer.
//
// - Modified vs original: bar red above original / blue below (same
//   WinOLS colours as the numbers), with a thin marker line at the
//   ORIGINAL level so the change is readable at a glance.
// - Uniform 00/FF fill: pale bar, like WinOLS empty/code areas.
// - Map regions: same grey backing + click/hover sync as the numbers.

import { memo } from "react";
import { levelFraction, isUniformFill, type LevelRange } from "@/lib/hexdump-levels";

export interface LevelBar {
  address: number;
  value: number | null; // null = past end of file (partial last row)
  original: number | null;
  inMap: boolean;
}

interface HexdumpLevelsProps {
  bars: LevelBar[];
  size: "8b" | "16b";
  range: LevelRange;
  theme: "default" | "light" | "oled";
  onByteClick: (byteAddress: number) => void;
  onByteHover: (byteAddress: number | null) => void;
}

// Slot per value; 8 slots = 104px, the width the 16-char ASCII column
// occupied in 16b, so the window geometry does not change in 16b mode.
export const LEVEL_SLOT_WIDTH = 13;
export const LEVELS_WIDTH = LEVEL_SLOT_WIDTH * 8;

const DIFF = {
  dark: { above: "#ff5252", below: "#4da3ff" },
  light: { above: "#c62828", below: "#1565c0" },
};

export const HexdumpLevels = memo(function HexdumpLevels({
  bars,
  size,
  range,
  theme,
  onByteClick,
  onByteHover,
}: HexdumpLevelsProps) {
  const light = theme === "light";
  const neutral = light ? "rgba(30, 41, 59, 0.75)" : "rgba(226, 232, 240, 0.8)";
  const pale = light ? "rgba(30, 41, 59, 0.16)" : "rgba(226, 232, 240, 0.16)";
  const track = light ? "rgba(0, 0, 0, 0.06)" : "rgba(255, 255, 255, 0.06)";
  const marker = light ? "#111827" : "#ffffff";
  const diff = light ? DIFF.light : DIFF.dark;

  return (
    <div
      className="flex flex-shrink-0 items-stretch select-none"
      style={{ width: `${LEVELS_WIDTH}px`, height: "100%" }}
      data-testid="hex-levels-row"
    >
      {bars.map((bar, j) => {
        if (bar.value === null) {
          return (
            <div
              key={j}
              style={{ width: `${LEVEL_SLOT_WIDTH}px` }}
              data-testid="hex-level-bar"
              data-address={bar.address}
              data-value=""
            />
          );
        }
        const frac = levelFraction(bar.value, range);
        const diffSign =
          bar.original === null ? 0 : bar.value > bar.original ? 1 : bar.value < bar.original ? -1 : 0;
        const fill =
          diffSign > 0 ? diff.above
          : diffSign < 0 ? diff.below
          : isUniformFill(bar.value, size) ? pale
          : neutral;
        const origFrac = bar.original === null ? null : levelFraction(bar.original, range);
        const addrHex = bar.address.toString(16).toUpperCase().padStart(5, "0");
        return (
          <div
            key={j}
            className={`relative ${bar.inMap ? "cursor-pointer" : ""}`}
            style={{
              width: `${LEVEL_SLOT_WIDTH}px`,
              backgroundColor: bar.inMap ? "rgba(128,128,128,0.18)" : undefined,
            }}
            data-testid="hex-level-bar"
            data-address={bar.address}
            data-value={bar.value}
            data-original={bar.original ?? ""}
            data-diff={diffSign}
            title={`${addrHex} = ${bar.value}${bar.original !== null && diffSign !== 0 ? ` (original ${bar.original})` : ""}`}
            onClick={() => bar.inMap && onByteClick(bar.address)}
            onMouseEnter={() => onByteHover(bar.address)}
            onMouseLeave={() => onByteHover(null)}
          >
            {/* track */}
            <div
              className="absolute bottom-0 left-1/2 -translate-x-1/2"
              style={{ width: "9px", height: "100%", backgroundColor: track }}
            />
            {/* level bar, bottom-aligned; min 1px so a 0 value still shows */}
            <div
              className="absolute bottom-0 left-1/2 -translate-x-1/2"
              style={{
                width: "9px",
                height: `max(1px, ${Math.round(frac * 100)}%)`,
                backgroundColor: fill,
              }}
            />
            {/* original-level marker, only when modified */}
            {diffSign !== 0 && origFrac !== null && (
              <div
                className="absolute left-1/2 -translate-x-1/2"
                style={{
                  width: "13px",
                  height: "2px",
                  bottom: `calc(${Math.round(origFrac * 100)}% - 1px)`,
                  backgroundColor: marker,
                  boxShadow: light ? "0 0 0 0.5px rgba(255,255,255,0.7)" : "0 0 0 0.5px rgba(0,0,0,0.7)",
                }}
                data-testid="hex-level-original-marker"
              />
            )}
          </div>
        );
      })}
    </div>
  );
});
