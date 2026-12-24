// Session handoff between dashboard / project creator and the editor.
//
// sessionStorage is capped at roughly 5-10 MB. A large WinOLS/DAMOS project
// (e.g. Golf 7 R, 6,842 maps) serialises its detectionResults far beyond
// that, so storing the full project threw QuotaExceededError on create and
// on dashboard reopen (Amer, 2026-12-24). The binary and the full
// detection_data already live in the local store and the editor reloads
// both by fileId, so the session copy only carries small metadata plus the
// map count. Never put file_data or detectionResults.maps back in here.

export interface SessionStorageLike {
  setItem(key: string, value: string): void;
}

/** Strip the heavy fields (binary, map list) from a project payload. */
export function slimProjectForSession<T extends Record<string, any>>(data: T): Record<string, any> {
  const { file_data: _fileData, detectionResults, ...rest } = data as Record<string, any>;
  const slim: Record<string, any> = { ...rest };
  if (detectionResults && typeof detectionResults === "object") {
    const { maps, ...detectionMeta } = detectionResults;
    slim.detectionResults = {
      ...detectionMeta,
      maps: [],
      total_maps:
        typeof detectionResults.total_maps === "number"
          ? detectionResults.total_maps
          : Array.isArray(maps)
            ? maps.length
            : 0,
    };
  }
  return slim;
}

/**
 * Save the slim project to sessionStorage. Never throws: if even the slim
 * payload exceeds the quota (e.g. thousands of per-map display settings),
 * drop the optional bulky fields, then fall back to the minimal identity
 * the editor needs to reload everything from the local store by fileId.
 * Returns true when a copy was stored.
 */
export function saveProjectToSessionStorage(
  storage: SessionStorageLike,
  data: Record<string, any>,
): boolean {
  const slim = slimProjectForSession(data);
  const attempts: Record<string, any>[] = [slim];
  if (slim.mapDisplaySettings) {
    const { mapDisplaySettings: _dropped, ...withoutSettings } = slim;
    attempts.push(withoutSettings);
  }
  attempts.push({
    project_name: slim.project_name,
    file_name: slim.file_name,
    original_name: slim.original_name,
    file_size: slim.file_size,
    ecu_type: slim.ecu_type,
    maps_source: slim.maps_source,
    byte_order: slim.byte_order,
    detectionResults: slim.detectionResults ?? { maps: [], total_maps: 0, processing_time_ms: 0 },
    fileId: slim.fileId,
    currentVersionId: slim.currentVersionId ?? null,
    versions: slim.versions ?? [],
  });
  for (const attempt of attempts) {
    try {
      storage.setItem("currentProject", JSON.stringify(attempt));
      return true;
    } catch {
      // Quota or unavailable storage: try the next, smaller payload.
    }
  }
  return false;
}

/** Vehicle years for the create-project form: current year down to 1990. */
export function vehicleYearOptions(now: Date = new Date()): { value: string; label: string }[] {
  const current = now.getFullYear();
  return Array.from({ length: current - 1990 + 1 }, (_, i) => {
    const y = current - i;
    return { value: String(y), label: String(y) };
  });
}
