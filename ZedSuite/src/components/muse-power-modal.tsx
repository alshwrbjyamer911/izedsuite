"use client";

// Muse Power panel: on open it sends the Markdown instruction file (all
// defined maps) to the local bridge helper, then polls for Muse's reply
// and shows the grouped power steps. Read-only: nothing is edited.

import { useCallback, useEffect, useRef, useState } from "react";
import { X, Gauge, FileDown, RefreshCw, Loader2, FolderTree } from "lucide-react";
import {
  MUSE_POWER_BRIDGE,
  buildMusePowerMarkdown,
  buildMusePowerKp,
  musePowerKpFileName,
  parseMusePowerSelections,
  type MusePowerMap,
  type MusePowerProject,
} from "@/lib/muse-power";

interface Props {
  project: MusePowerProject;
  maps: MusePowerMap[];
  onClose: () => void;
  /** Virtual-dyno estimate, only when the detector supports this ECU. */
  onVirtualDyno?: () => void;
  /** Import the generated .kp into this project (sidebar Power KP root). */
  onImportKp?: (file: File) => Promise<void> | void;
}

type Phase = "sending" | "waiting" | "done" | "error";

export function MusePowerModal({ project, maps, onClose, onVirtualDyno, onImportKp }: Props) {
  const [phase, setPhase] = useState<Phase>("sending");
  const [reply, setReply] = useState("");
  const [error, setError] = useState("");
  const [requestId, setRequestId] = useState("");
  const [kpStatus, setKpStatus] = useState("");
  const [kpCount, setKpCount] = useState(0);
  const kpRef = useRef("");
  const kpImportedRef = useRef(false);
  const markdownRef = useRef("");
  const sentRef = useRef(false);

  const send = useCallback(async () => {
    setPhase("sending");
    setError("");
    const markdown = buildMusePowerMarkdown(project, maps);
    markdownRef.current = markdown;
    try {
      const res = await fetch(`${MUSE_POWER_BRIDGE}/power`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          markdown,
          project_name: project.project_name || project.original_name || "",
          total_maps: maps.length,
        }),
      });
      if (!res.ok) throw new Error(`bridge helper answered ${res.status}`);
      const data = await res.json();
      setRequestId(String(data.id || ""));
      setPhase("waiting");
    } catch (e) {
      setPhase("error");
      setError(
        "Muse bridge helper is not running on this PC. Start it once with: " +
          "python3 tools/muse_power_bridge.py  (in the IZSuite folder), then press Retry. " +
          "You can also download the Markdown request below.",
      );
    }
  }, [project, maps]);

  useEffect(() => {
    if (sentRef.current) return;
    sentRef.current = true;
    void send();
  }, [send]);

  useEffect(() => {
    if (phase !== "waiting" || !requestId) return;
    let stop = false;
    const tick = async () => {
      try {
        const res = await fetch(`${MUSE_POWER_BRIDGE}/reply?id=${encodeURIComponent(requestId)}`);
        if (res.ok) {
          const data = await res.json();
          if (!stop && data.reply) {
            setReply(String(data.reply));
            setPhase("done");
            return;
          }
        }
      } catch {
        /* helper hiccup: keep polling */
      }
      if (!stop) timer = setTimeout(tick, 3000);
    };
    let timer = setTimeout(tick, 1500);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [phase, requestId]);

  // Reply arrived: build the .kp Power mappack from Muse's selected maps
  // (validated against defined maps) and import it into the project so it
  // appears in the sidebar as "Mappack Power KP", grouped for navigation.
  useEffect(() => {
    if (phase !== "done" || !reply || kpImportedRef.current) return;
    kpImportedRef.current = true;
    const selections = parseMusePowerSelections(reply, maps);
    if (!selections.length) {
      setKpStatus("Muse reply had no validated selected maps, so no .kp mappack was imported.");
      return;
    }
    const kp = buildMusePowerKp(project, selections);
    kpRef.current = kp;
    setKpCount(selections.length);
    if (!onImportKp) {
      setKpStatus(`Power .kp ready (${selections.length} maps) - download it below.`);
      return;
    }
    setKpStatus(`Importing Power .kp (${selections.length} maps) into the project...`);
    void Promise.resolve(
      onImportKp(new File([kp], musePowerKpFileName(project), { type: "text/plain" })),
    ).then(
      () => setKpStatus(`Power .kp imported (${selections.length} maps) - open "Mappack Power KP" in the left bar to navigate the grouped maps.`),
      () => setKpStatus("Power .kp was created but import failed - download it below and import it manually."),
    );
  }, [phase, reply, maps, project, onImportKp]);

  const downloadKp = () => {
    if (!kpRef.current) return;
    const url = URL.createObjectURL(new Blob([kpRef.current], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = musePowerKpFileName(project);
    a.click();
    URL.revokeObjectURL(url);
  };

  const download = () => {
    const md = markdownRef.current || buildMusePowerMarkdown(project, maps);
    const url = URL.createObjectURL(new Blob([md], { type: "text/markdown" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "IZSuite_Muse_Power_Request.md";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 p-4">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl dark:bg-slate-900">
        <div className="flex items-center gap-3 border-b px-5 py-3 dark:border-slate-700">
          <Gauge className="h-5 w-5 text-blue-600" />
          <div className="min-w-0 flex-1">
            <div className="font-semibold">Power — ask Muse</div>
            <div className="truncate text-xs opacity-70">
              {project.project_name || project.original_name} · {maps.length} defined maps
            </div>
          </div>
          {onVirtualDyno && (
            <button onClick={onVirtualDyno} className="rounded-lg border px-3 py-1.5 text-sm hover:bg-slate-100 dark:hover:bg-slate-800">
              Virtual dyno
            </button>
          )}
          {kpCount > 0 && (
            <button onClick={downloadKp} title="Download Power .kp mappack" className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm hover:bg-slate-100 dark:hover:bg-slate-800">
              <FolderTree className="h-4 w-4" /> .kp ({kpCount})
            </button>
          )}
          <button onClick={download} title="Download Markdown request" className="rounded-lg border p-2 hover:bg-slate-100 dark:hover:bg-slate-800">
            <FileDown className="h-4 w-4" />
          </button>
          <button onClick={onClose} title="Close" className="rounded-lg border p-2 hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-4 text-sm leading-relaxed">
          {phase === "sending" && (
            <p className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Sending all {maps.length} maps to Muse…</p>
          )}
          {phase === "waiting" && (
            <p className="flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              Muse is inspecting every map and grouping the power steps. This can take a few minutes — keep this panel open, the reply appears here.
            </p>
          )}
          {phase === "error" && (
            <div>
              <p className="text-red-600">{error}</p>
              <button onClick={() => void send()} className="mt-3 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-white">
                <RefreshCw className="h-4 w-4" /> Retry
              </button>
            </div>
          )}
          {phase === "done" && (
            <>
              {kpStatus && (
                <p className="mb-3 rounded-lg bg-emerald-50 px-3 py-2 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-200">{kpStatus}</p>
              )}
              <pre className="whitespace-pre-wrap font-sans">{reply.replace(/```izsuite-power-kp[\s\S]*?```/gi, "").trim()}</pre>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
