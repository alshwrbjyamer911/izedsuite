"use client";

/**
 * WinOLS-style "Change by edit" dialog (manual §5.15) — NOT a toolbar tab.
 * Data source (Current / Original Eprom), Operation (Addition /
 * Percentage), five matrix fields in spatial position (TL TR / All values /
 * BL BR) each with its own slider, Scale slider for slider sensitivity,
 * Changes-in-realtime checkbox, Preview / Reset / OK / Cancel.
 * Preview is non-destructive: the parent renders preview values over the
 * map; Cancel discards them, OK commits exactly the previewed result.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import {
  parseByEditField,
  type WinolsByEditParams,
} from "@/lib/change-edit";
import { getModalGlassStyle } from "@/lib/modal-glass";

export interface ChangeByEditLabels {
  title: string;
  dataSource: string;
  currentData: string;
  originalEprom: string;
  operation: string;
  addition: string;
  percentage: string;
  topLeft: string;
  topRight: string;
  allValues: string;
  bottomLeft: string;
  bottomRight: string;
  scale: string;
  fine: string;
  rough: string;
  realtime: string;
  preview: string;
  reset: string;
  ok: string;
  cancel: string;
  selectionInfo: string; // "{count} cell(s) selected"
}

type FieldKey = "tl" | "tr" | "all" | "bl" | "br";
const FIELDS: FieldKey[] = ["tl", "tr", "all", "bl", "br"];

interface Props {
  theme: "default" | "light" | "oled";
  labels: ChangeByEditLabels;
  initial: WinolsByEditParams;
  selectedCount: number;
  /** Selection shape in display orientation (cols x rows). A 1-row
   *  selection is a one-line curve: TOP fields adjust it fully and the
   *  bottom fields are disabled. 1-column: left fields, right disabled. */
  selectionRows?: number;
  selectionCols?: number;
  /** Live preview (null = clear preview). Called on realtime edits + Preview. */
  onPreview: (params: WinolsByEditParams | null) => void;
  onCommit: (params: WinolsByEditParams) => void;
  onClose: () => void;
}

export function ChangeByEditDialog({
  theme, labels, initial, selectedCount, selectionRows = 0, selectionCols = 0, onPreview, onCommit, onClose,
}: Props) {
  const light = theme === "light";
  const [texts, setTexts] = useState<Record<FieldKey, string>>({
    tl: String(initial.tl), tr: String(initial.tr), all: String(initial.all),
    bl: String(initial.bl), br: String(initial.br),
  });
  const [operation, setOperation] = useState(initial.operation);
  const [source, setSource] = useState(initial.source);
  const [scale, setScale] = useState(50); // 0 fine .. 100 rough
  const [realtime, setRealtime] = useState(true);
  const firstFieldRef = useRef<HTMLInputElement>(null);

  const values = useMemo(() => {
    const out = {} as Record<FieldKey, number | null>;
    for (const k of FIELDS) out[k] = parseByEditField(texts[k]);
    return out;
  }, [texts]);
  const disabledFields = new Set<FieldKey>([
    ...(selectionRows === 1 ? (["bl", "br"] as FieldKey[]) : []),
    ...(selectionCols === 1 ? (["tr", "br"] as FieldKey[]) : []),
  ]);
  const valid = FIELDS.every((k) => disabledFields.has(k) || values[k] !== null);

  const params = (): WinolsByEditParams | null =>
    valid
      ? {
          tl: values.tl!, tr: selectionCols === 1 ? values.tl! : values.tr!,
          all: values.all!,
          bl: selectionRows === 1 ? values.tl! : values.bl!,
          br: selectionRows === 1
            ? (selectionCols === 1 ? values.tl! : values.tr!)
            : (selectionCols === 1 ? values.bl! : values.br!),
          operation, source,
        }
      : null;

  // Slider range from Scale: percentage ±5..±200, addition ±1..±500.
  const sliderMax = operation === "percentage"
    ? Math.round(5 + (scale / 100) * 195)
    : Math.round(1 + (scale / 100) * 499);
  const sliderStep = Math.max(0.01, sliderMax / 200);

  useEffect(() => { firstFieldRef.current?.focus(); firstFieldRef.current?.select(); }, []);

  // Realtime preview: every change re-previews; invalid input clears it.
  const paramsRef = useRef(params);
  paramsRef.current = params;
  useEffect(() => {
    if (!realtime) return;
    onPreview(paramsRef.current());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [texts, operation, source, realtime]);

  const cancel = () => { onPreview(null); onClose(); };
  const commit = () => {
    const p = params();
    if (!p) return;
    onCommit(p);
  };
  const reset = () => {
    setTexts({ tl: "0", tr: "0", all: "0", bl: "0", br: "0" });
    setOperation("percentage");
    setSource("current");
    setScale(50);
  };

  const textColor = light ? "#111827" : "#f3f4f6";
  const muted = light ? "rgba(0,0,0,0.55)" : "rgba(255,255,255,0.55)";
  const fieldBg = light ? "rgba(0,0,0,0.05)" : "rgba(255,255,255,0.07)";
  const border = light ? "rgba(0,0,0,0.15)" : "rgba(255,255,255,0.14)";

  const field = (key: FieldKey, label: string) => (
    <div key={key} className="flex flex-col items-center gap-1 w-[118px]"
      style={disabledFields.has(key) ? { opacity: 0.35 } : undefined}>
      <label className="text-[11px]" style={{ color: muted }}>{label}</label>
      <input
        ref={key === "tl" ? firstFieldRef : undefined}
        data-testid={`cbe-${key}`}
        type="text"
        inputMode="decimal"
        value={texts[key]}
        disabled={disabledFields.has(key)}
        onChange={(e) => setTexts((t) => ({ ...t, [key]: e.target.value }))}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          if (e.key === "Escape") cancel();
        }}
        className="w-full px-2 py-1.5 rounded text-[13px] text-center font-mono outline-none"
        style={{
          background: fieldBg, color: textColor,
          border: `1px solid ${values[key] === null ? "rgba(220,38,38,0.9)" : border}`,
          boxShadow: values[key] === null ? "0 0 0 1px rgba(220,38,38,0.6)" : undefined,
        }}
        spellCheck={false}
      />
      <input
        data-testid={`cbe-slider-${key}`}
        type="range"
        min={-sliderMax}
        max={sliderMax}
        step={sliderStep}
        value={Math.max(-sliderMax, Math.min(sliderMax, values[key] ?? 0))}
        onChange={(e) =>
          setTexts((t) => ({ ...t, [key]: String(Math.round(Number(e.target.value) * 100) / 100) }))
        }
        className="w-full accent-red-500"
        disabled={disabledFields.has(key)}
        aria-label={label}
      />
    </div>
  );

  const radio = (
    name: string, checked: boolean, onChange: () => void, label: string, testid: string
  ) => (
    <label className="flex items-center gap-1.5 text-[12px] cursor-pointer" style={{ color: textColor }}>
      <input
        type="radio" name={name} checked={checked} onChange={onChange}
        data-testid={testid} className="accent-red-500"
      />
      {label}
    </label>
  );

  const btn = (label: string, onClick: () => void, testid: string, primary = false, disabled = false) => (
    <button
      type="button" data-testid={testid} onClick={onClick} disabled={disabled}
      className={`px-3.5 py-1.5 rounded text-[12px] font-medium transition-colors ${
        disabled ? "opacity-40 cursor-not-allowed" : ""
      } ${primary ? "text-white bg-gradient-to-r from-red-600 via-red-500 to-orange-500 hover:from-red-500 hover:to-orange-400" : ""}`}
      style={primary ? undefined : { color: textColor, background: fieldBg, border: `1px solid ${border}` }}
    >
      {label}
    </button>
  );

  return (
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center"
      style={{ background: "rgba(0,0,0,0.45)" }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) cancel(); }}
    >
      <div
        data-testid="cbe-dialog"
        role="dialog"
        aria-label={labels.title}
        className="rounded-xl shadow-2xl px-5 py-4 w-[430px] max-w-[94vw]"
        style={{ ...getModalGlassStyle(theme), border: `1px solid ${border}`, color: textColor }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-1">
          <h3 className="text-[14px] font-semibold">{labels.title}</h3>
          <button type="button" data-testid="cbe-close" onClick={cancel}
            className="p-1 rounded hover:bg-white/10" aria-label={labels.cancel}>
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="text-[11px] mb-3" style={{ color: muted }}>
          {labels.selectionInfo.replace("{count}", String(selectedCount))}
          {selectionCols > 0 && selectionRows > 0
            ? ` — ${selectionCols}×${selectionRows}` : ""}
        </p>

        <div className="flex gap-6 mb-3">
          <fieldset>
            <legend className="text-[11px] mb-1" style={{ color: muted }}>{labels.dataSource}</legend>
            <div className="flex flex-col gap-1">
              {radio("cbe-source", source === "current", () => setSource("current"), labels.currentData, "cbe-source-current")}
              {radio("cbe-source", source === "original", () => setSource("original"), labels.originalEprom, "cbe-source-original")}
            </div>
          </fieldset>
          <fieldset>
            <legend className="text-[11px] mb-1" style={{ color: muted }}>{labels.operation}</legend>
            <div className="flex flex-col gap-1">
              {radio("cbe-operation", operation === "addition", () => setOperation("addition"), labels.addition, "cbe-op-addition")}
              {radio("cbe-operation", operation === "percentage", () => setOperation("percentage"), labels.percentage, "cbe-op-percentage")}
            </div>
          </fieldset>
        </div>

        {/* Matrix in spatial position: TL TR / All values / BL BR */}
        <div className="flex flex-col items-center gap-2 rounded-lg py-3 mb-3"
          style={{ background: fieldBg, border: `1px solid ${border}` }}>
          <div className="flex justify-between w-full px-4">
            {field("tl", labels.topLeft)}
            {field("tr", labels.topRight)}
          </div>
          {field("all", labels.allValues)}
          <div className="flex justify-between w-full px-4">
            {field("bl", labels.bottomLeft)}
            {field("br", labels.bottomRight)}
          </div>
        </div>

        <div className="flex items-center gap-2 mb-3">
          <span className="text-[11px] w-10" style={{ color: muted }}>{labels.scale}</span>
          <span className="text-[10px]" style={{ color: muted }}>{labels.fine}</span>
          <input
            data-testid="cbe-scale" type="range" min={0} max={100} step={1} value={scale}
            onChange={(e) => setScale(Number(e.target.value))}
            className="flex-1 accent-red-500" aria-label={labels.scale}
          />
          <span className="text-[10px]" style={{ color: muted }}>{labels.rough}</span>
        </div>

        <label className="flex items-center gap-1.5 text-[12px] cursor-pointer mb-4" style={{ color: textColor }}>
          <input
            type="checkbox" data-testid="cbe-realtime" checked={realtime}
            onChange={(e) => setRealtime(e.target.checked)} className="accent-red-500"
          />
          {labels.realtime}
        </label>

        <div className="flex items-center gap-2">
          {btn(labels.preview, () => onPreview(params()), "cbe-preview", false, !valid)}
          {btn(labels.reset, reset, "cbe-reset")}
          <div className="flex-1" />
          {btn(labels.cancel, cancel, "cbe-cancel")}
          {btn(labels.ok, commit, "cbe-ok", true, !valid)}
        </div>
      </div>
    </div>
  );
}
