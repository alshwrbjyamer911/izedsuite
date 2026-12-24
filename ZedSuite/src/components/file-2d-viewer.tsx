"use client";

// WinOLS-like whole-file 2D viewer (Amer, 2026-12-21): one long line graph
// of the binary, coloured rectangles over defined (mappack) maps, scrollbar underneath to move
// right/left through the file, X/Y zoom, address axis, value scale,
// cursor address+value readout. Click a map box to open that map.
import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import type { MapRegion } from "@/components/hexdump-viewer";
import {
  addressAtFraction,
  centreWindow,
  clampWindow,
  decodeValue,
  decimateWindow,
  definedMapColors,
  mapBoxesInWindow,
  maxRawValue,
  zoomWindow,
  type File2DByteOrder,
  type File2DSize,
  type File2DWindow,
} from "@/lib/file-2d";

interface File2DViewerProps {
  fileData: number[];
  mapRegions?: MapRegion[];
  selectedMapAddress?: number | null;
  onMapClick?: (mapRegion: MapRegion) => void;
  size?: File2DSize;
  byteOrder?: File2DByteOrder;
  theme?: "default" | "light" | "oled";
}

const hex = (n: number) => "0x" + n.toString(16).toUpperCase();

export function File2DViewer({
  fileData,
  mapRegions = [],
  selectedMapAddress = null,
  onMapClick,
  size = "16b",
  byteOrder = "lohi",
  theme = "default",
}: File2DViewerProps) {
  const light = theme === "light";
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [win, setWin] = useState<File2DWindow>({ start: 0, span: Number.MAX_SAFE_INTEGER }); // whole file first, like WinOLS
  const [yZoom, setYZoom] = useState(1); // 1 = full 0..65535 scale
  const [cursor, setCursor] = useState<number | null>(null);
  const dragRef = useRef<{ x: number; start: number } | null>(null);

  const clamped = useMemo(() => clampWindow(win, fileData.length), [win, fileData.length]);
  const boxes = useMemo(
    () => mapBoxesInWindow(mapRegions, clamped, selectedMapAddress),
    [mapRegions, clamped, selectedMapAddress]
  );

  // Centre on the selected map when it changes (like hexdump scroll-to).
  const lastSelectedRef = useRef<number | null>(null);
  useEffect(() => {
    if (selectedMapAddress != null && selectedMapAddress !== lastSelectedRef.current) {
      lastSelectedRef.current = selectedMapAddress;
      setWin((w) => centreWindow(clampWindow(w, fileData.length), fileData.length, selectedMapAddress));
    }
  }, [selectedMapAddress, fileData.length]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const w = wrap.clientWidth;
    const h = wrap.clientHeight;
    if (w < 10 || h < 10) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    const axisH = 18;
    const scaleW = 44;
    const plotW = w - scaleW;
    const plotH = h - axisH;
    const maxV = maxRawValue(size) / yZoom;

    ctx.fillStyle = light ? "#ffffff" : "#111827";
    ctx.fillRect(0, 0, w, h);

    // Defined (mappack) maps: coloured background inside the rectangle,
    // like WinOLS registered maps (potential maps there are border+tag
    // only). Red = selected. Tag on top when wide enough.
    for (const b of boxes) {
      const x = b.left * plotW;
      const bw = Math.max(2, b.width * plotW);
      const colors = definedMapColors(b.address, b.selected, light);
      ctx.fillStyle = colors.fill;
      ctx.fillRect(x, 14, bw, plotH - 14);
      ctx.strokeStyle = colors.stroke;
      ctx.lineWidth = b.selected ? 2 : 1.25;
      ctx.strokeRect(x + 0.5, 14.5, bw - 1, plotH - 15);
      ctx.lineWidth = 1;
      if (bw > 46) {
        ctx.fillStyle = colors.tag;
        ctx.font = "bold 10px sans-serif";
        ctx.fillText(b.name.slice(0, Math.floor(bw / 6)), x + 3, 11);
      }
    }

    // Value envelope line (min/max per pixel column).
    const cols = decimateWindow(fileData, clamped, size, byteOrder, Math.max(1, Math.floor(plotW)));
    // Faint envelope + WinOLS-style sequential line on top.
    ctx.strokeStyle = light ? "rgba(29,78,216,0.25)" : "rgba(56,189,248,0.25)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    cols.forEach((c, i) => {
      const x = i + 0.5;
      const yMax = plotH - Math.min(1, c.max / maxV) * (plotH - 16);
      const yMin = plotH - Math.min(1, c.min / maxV) * (plotH - 16);
      ctx.moveTo(x, yMax);
      ctx.lineTo(x, Math.max(yMax + 1, yMin));
    });
    ctx.stroke();
    ctx.strokeStyle = light ? "#1d4ed8" : "#38bdf8";
    ctx.beginPath();
    cols.forEach((c, i) => {
      const addr = clamped.start + Math.floor((i * clamped.span) / Math.max(1, cols.length));
      const v = decodeValue(fileData, addr, size, byteOrder);
      const x = i + 0.5;
      const y = plotH - Math.min(1, v / maxV) * (plotH - 16);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Cursor line.
    if (cursor != null && cursor >= clamped.start && cursor < clamped.start + clamped.span) {
      const x = ((cursor - clamped.start) / clamped.span) * plotW;
      ctx.strokeStyle = "#f59e0b";
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, plotH);
      ctx.stroke();
    }

    // Address axis (bottom) + value scale (right), WinOLS positions.
    ctx.fillStyle = light ? "#374151" : "#9ca3af";
    ctx.font = "10px monospace";
    for (let i = 0; i <= 4; i++) {
      const addr = clamped.start + Math.floor((i * clamped.span) / 4);
      ctx.fillText(hex(addr), Math.min(plotW - 52, (i * plotW) / 4 + 2), h - 5);
      const v = Math.round((maxV * i) / 4);
      ctx.fillText(String(v), plotW + 4, plotH - (i * (plotH - 16)) / 4);
    }
  }, [boxes, clamped, cursor, fileData, size, byteOrder, yZoom, light]);

  useEffect(() => {
    draw();
    const ro = new ResizeObserver(draw);
    if (wrapRef.current) ro.observe(wrapRef.current);
    return () => ro.disconnect();
  }, [draw]);

  const fractionFromEvent = (e: React.MouseEvent) => {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return (e.clientX - rect.left) / Math.max(1, rect.width - 44);
  };

  const cursorValue = cursor != null ? decodeValue(fileData, cursor, size, byteOrder) : null;
  const btn =
    "px-2 py-0.5 text-[11px] rounded border " +
    (light ? "border-gray-300 bg-gray-100 text-gray-800" : "border-gray-600 bg-gray-800 text-gray-200");

  return (
    <div className="flex flex-col h-full" data-testid="file-2d-viewer">
      <div className="flex items-center gap-1 px-2 py-1">
        <span className="text-[11px] mr-1" style={{ color: light ? "#374151" : "#9ca3af" }}>X zoom</span>
        <button className={btn} onClick={() => setWin((w) => zoomWindow(clamped, fileData.length, 2))}>−</button>
        <button className={btn} onClick={() => setWin((w) => zoomWindow(clamped, fileData.length, 0.5))}>+</button>
        <span className="text-[11px] mx-1" style={{ color: light ? "#374151" : "#9ca3af" }}>Y zoom</span>
        <button className={btn} onClick={() => setYZoom((z) => Math.max(1, z / 2))}>−</button>
        <button className={btn} onClick={() => setYZoom((z) => Math.min(64, z * 2))}>+</button>
        <span className="text-[11px] ml-2 font-mono" style={{ color: light ? "#111827" : "#e5e7eb" }}>
          {cursor != null
            ? `Cursor: ${hex(cursor)} => ${cursorValue} (${size === "16b" ? "16 Bit" : "8 Bit"} ${byteOrder === "hilo" ? "HiLo" : "LoHi"})`
            : `${hex(clamped.start)} – ${hex(clamped.start + clamped.span)} / ${hex(fileData.length)}`}
        </span>
      </div>
      <div ref={wrapRef} className="flex-1 min-h-[200px] relative">
        <canvas
          ref={canvasRef}
          className="absolute inset-0 cursor-crosshair"
          onMouseMove={(e) => {
            if (dragRef.current) {
              const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
              const dx = ((e.clientX - dragRef.current.x) / Math.max(1, rect.width - 44)) * clamped.span;
              setWin(clampWindow({ start: dragRef.current.start - dx, span: clamped.span }, fileData.length));
            }
            setCursor(addressAtFraction(clamped, fractionFromEvent(e)));
          }}
          onMouseDown={(e) => {
            dragRef.current = { x: e.clientX, start: clamped.start };
          }}
          onMouseUp={(e) => {
            const wasDrag = dragRef.current && Math.abs(e.clientX - dragRef.current.x) > 4;
            dragRef.current = null;
            if (wasDrag) return;
            const addr = addressAtFraction(clamped, fractionFromEvent(e));
            const hit = mapRegions.find((r) => addr >= r.address && addr < r.address + Math.max(1, r.size));
            if (hit && onMapClick) onMapClick(hit);
          }}
          onMouseLeave={() => {
            dragRef.current = null;
            setCursor(null);
          }}
          onWheel={(e) => {
            setWin((w) => zoomWindow(clamped, fileData.length, e.deltaY > 0 ? 1.25 : 0.8));
          }}
        />
      </div>
      {/* Scrollbar under the graph: move right/left through the whole file. */}
      <input
        type="range"
        aria-label="2D file scroll"
        className="w-full"
        min={0}
        max={Math.max(0, fileData.length - clamped.span)}
        step={Math.max(1, Math.floor(clamped.span / 100))}
        value={clamped.start}
        onChange={(e) => setWin({ start: Number(e.target.value), span: clamped.span })}
      />
      <div className="flex gap-1 px-2 pb-1">
        <span className="px-2 py-0.5 text-[11px] rounded bg-red-600 text-white">2d</span>
        <span className="px-2 py-0.5 text-[11px]" style={{ color: light ? "#6b7280" : "#9ca3af" }}>
          whole file — scroll, zoom, click a coloured defined-map rectangle to open it
        </span>
      </div>
    </div>
  );
}
