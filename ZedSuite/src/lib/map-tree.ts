// Map-tree rendering helpers (performance, 2026-12-24).
//
// A WinOLS/DAMOS project can carry 6,842 defined maps. The sidebar must
// never draw all of them: collapsed roots/folders render nothing, and an
// expanded folder renders one page of rows at a time ("Show more").
// The centre window already draws only the clicked/open maps.

export const MAP_TREE_PAGE_SIZE = 80;

export interface MapTreeEntry {
  name?: string;
  address: number;
  size?: number;
  codeblock_id?: number | null;
  dimensions?: unknown;
  external_source?: string | null;
}

/** Rows actually drawn for one expanded folder. */
export function visibleMapSlice<T>(maps: T[], visibleCount?: number): T[] {
  const count = Math.max(MAP_TREE_PAGE_SIZE, visibleCount ?? MAP_TREE_PAGE_SIZE);
  return maps.length <= count ? maps : maps.slice(0, count);
}

/** First detector (non-external) map per address, built once per project. */
export function buildDetectorTwinIndex<T extends MapTreeEntry>(
  maps: T[] | undefined | null,
): Map<number, T> {
  const index = new Map<number, T>();
  for (const map of maps ?? []) {
    if (!map.external_source && !index.has(map.address)) index.set(map.address, map);
  }
  return index;
}

/** O(1) twin lookup — replaces a linear scan per rendered row. */
export function detectorTwinFromIndex<T extends MapTreeEntry>(
  map: T,
  index: Map<number, T>,
): T | null {
  if (!map.external_source) return null;
  return index.get(map.address) ?? null;
}

/** Stable region list for hexdump / 2D / compare (memoize the call). */
export function buildMapRegions<T extends MapTreeEntry>(
  maps: T[] | undefined | null,
): Array<Pick<T, "name" | "address" | "size" | "codeblock_id" | "dimensions">> {
  return (maps ?? []).map((m) => ({
    name: m.name,
    address: m.address,
    size: m.size,
    codeblock_id: m.codeblock_id,
    dimensions: m.dimensions,
  }));
}
