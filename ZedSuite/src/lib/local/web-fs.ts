// Browser fallback for @tauri-apps/plugin-fs.
// Root cause of the Linux browser crash: plugin-fs calls Tauri IPC
// (window.__TAURI_INTERNALS__.invoke / metadata), which does not exist in a
// plain browser tab, so dashboard load died with
// "Cannot read properties of undefined (reading 'invoke'/'metadata')".
// Inside Tauri we delegate to the real plugin; outside, an IndexedDB
// virtual filesystem with the same async surface is used.
import * as tauriFs from "@tauri-apps/plugin-fs";

export const BaseDirectory = tauriFs.BaseDirectory;
export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

type Entry = { path: string; dir: boolean; data?: ArrayBuffer };
const DB = "zedsuite-web-fs";
function db(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore("files", { keyPath: "path" });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((res, rej) => {
    const req = fn(d.transaction("files", mode).objectStore("files"));
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
}
const get = (p: string) => tx<Entry | undefined>("readonly", (s) => s.get(p));
const put = (e: Entry) => tx("readwrite", (s) => s.put(e));
const del = (p: string) => tx("readwrite", (s) => s.delete(p));
const all = () => tx<Entry[]>("readonly", (s) => s.getAll());

export async function exists(path: string, opts?: any): Promise<boolean> {
  if (isTauriRuntime()) return tauriFs.exists(path, opts);
  if (await get(path)) return true;
  return (await all()).some((e) => e.path.startsWith(path + "/"));
}
export async function mkdir(path: string, opts?: any): Promise<void> {
  if (isTauriRuntime()) return tauriFs.mkdir(path, opts);
  await put({ path, dir: true });
}
export async function readDir(path: string, opts?: any): Promise<any[]> {
  if (isTauriRuntime()) return tauriFs.readDir(path, opts);
  const prefix = path ? path + "/" : "";
  const seen = new Map<string, any>();
  for (const e of await all()) {
    if (!e.path.startsWith(prefix)) continue;
    const rest = e.path.slice(prefix.length);
    if (!rest) continue;
    const name = rest.split("/")[0];
    const isDirectory = rest.includes("/") || e.dir;
    if (!seen.has(name)) seen.set(name, { name, isDirectory, isFile: !isDirectory, isSymlink: false });
  }
  return [...seen.values()];
}
export async function readFile(path: string, opts?: any): Promise<Uint8Array> {
  if (isTauriRuntime()) return tauriFs.readFile(path, opts);
  const e = await get(path);
  if (!e?.data) throw new Error("not found: " + path);
  return new Uint8Array(e.data);
}
export async function readTextFile(path: string, opts?: any): Promise<string> {
  if (isTauriRuntime()) return tauriFs.readTextFile(path, opts);
  return new TextDecoder().decode(await readFile(path));
}
export async function writeFile(path: string, data: Uint8Array, opts?: any): Promise<void> {
  if (isTauriRuntime()) return tauriFs.writeFile(path, data, opts);
  await put({ path, dir: false, data: data.slice().buffer as ArrayBuffer });
}
export async function writeTextFile(path: string, data: string, opts?: any): Promise<void> {
  if (isTauriRuntime()) return tauriFs.writeTextFile(path, data, opts);
  await writeFile(path, new TextEncoder().encode(data));
}
export async function remove(path: string, opts?: any): Promise<void> {
  if (isTauriRuntime()) return tauriFs.remove(path, opts);
  for (const e of await all()) if (e.path === path || e.path.startsWith(path + "/")) await del(e.path);
}
export async function rename(oldPath: string, newPath: string, opts?: any): Promise<void> {
  if (isTauriRuntime()) return tauriFs.rename(oldPath, newPath, opts);
  const e = await get(oldPath);
  if (!e) throw new Error("not found: " + oldPath);
  await put({ ...e, path: newPath });
  await del(oldPath);
}
