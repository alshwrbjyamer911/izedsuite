// Detection engine access — Tauri IPC wrappers.
// The Rust detection code lives in src-tauri/src/detector/ and is exposed
// through the commands in src-tauri/src/commands.rs. Response shapes are
// identical to the old map-detector HTTP microservice.

import { invoke } from "@tauri-apps/api/core";
import { parseIzDefinitions, type IzOverlayEntry } from "./iz-imports";
import { isOlsContainer, parseOlsBrowser } from "./ols-browser";
const inTauri = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
function b64bytes(b64: string): Uint8Array { const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i=0;i<bin.length;i++) u[i]=bin.charCodeAt(i); return u; }

export interface EcuIdentification {
  manufacturer: string;
  ecu_type: string;
  variant?: string;
  software_version?: string;
  hardware_version?: string;
  part_number?: string;
  confidence: number;
}

export interface DetectionResults {
  success: boolean;
  maps: any[];
  total_maps: number;
  processing_time_ms: number;
  file_size: number;
  /** Version du moteur ayant produit ce résultat (voir detectorVersion). */
  detector_version?: number;
  /** Rapport de complétude EDC16 : familles attendues vs trouvées. */
  expected_maps?: { label: string; expected: number; found: number }[];
}

/** ECU families the local app supports (must match src-tauri/ecus.json). */
export const SUPPORTED_ECUS = new Set([
  "EDC15P",
  "EDC15V",
  "EDC15VM",
  "EDC16U1",
  "EDC16U31",
  "EDC16U34",
]);

export async function identifyEcu(
  fileDataBase64: string,
  fileName: string
): Promise<EcuIdentification> {
  if (!inTauri()) {
    const txt = new TextDecoder("latin1").decode(b64bytes(fileDataBase64).subarray(0, 1048576));
    const m = txt.match(/EDC1[56][A-Z0-9]*/);
    return { manufacturer: m ? "Bosch" : "Unknown", ecu_type: m ? m[0] : "Unknown", confidence: m ? 0.5 : 0 };
  }
  return invoke<EcuIdentification>("identify_ecu", { fileDataBase64, fileName });
}

export async function detectMaps(args: {
  fileDataBase64: string;
  fileName: string;
  ecuType?: string;
  tunedMode?: boolean;
}): Promise<DetectionResults> {
  if (!inTauri()) return { success: false, maps: [], total_maps: 0, processing_time_ms: 0, file_size: Math.floor(args.fileDataBase64.length * 3 / 4) };
  return invoke<DetectionResults>("detect_maps", {
    request: {
      file_data_base64: args.fileDataBase64,
      file_name: args.fileName,
      ecu_type: args.ecuType,
      tuned_mode: args.tunedMode ?? false,
    },
  });
}

export async function listEcus(): Promise<{ ecus: any[]; total: number; version: string }> {
  return invoke("list_ecus");
}

export interface OlsVersionInfo {
  index: number;
  size: number;
  /** Human-readable label ("Original", "Stage 2 (DPFoff EGRoff)", ...) when the file's own
   *  RevisionTag could be confidently split per version; absent otherwise. */
  label?: string;
}

export interface OlsInspection {
  make: string;
  model: string;
  manufacturer: string;
  ecu_name: string;
  hw_number: string;
  sw_number: string;
  versions: OlsVersionInfo[];
  /** Version du format du conteneur (804 = WinOLS 5.84). */
  format_version: number;
  /** Maps définies dans le projet (0 : aucune, ou disposition WinOLS 4.x non lue). */
  maps_count: number;
  /** "hilo" / "lohi" : ordre des octets de la majorité de ces maps. */
  byte_order?: string | null;
}

/**
 * Recognises a `.ols` WinOLS project container (as opposed to a raw ECU dump) and lists its
 * saved versions. Returns `null` when the file isn't one -- callers should fall back to treating
 * it as a raw dump exactly as before this existed.
 */
export async function inspectOlsContainer(fileDataBase64: string): Promise<OlsInspection | null> {
  if (!inTauri()) {
    // IZSuite: browser OLS reader — without this the UI treated a .ols
    // container as a raw dump (Unknown ECU, zero maps).
    const parsed = await parseOlsBrowser(b64bytes(fileDataBase64));
    return parsed ? parsed.info : null;
  }
  return invoke<OlsInspection | null>("inspect_ols_container", { fileDataBase64 });
}

/**
 * Extracts one saved version's raw ROM bytes out of a `.ols` container (`versionIndex` from
 * `inspectOlsContainer`'s returned list). The result is base64-encoded raw dump bytes: feed it to
 * `identifyEcu`/`detectMaps` exactly as if it had been the original file.
 */
export async function extractOlsVersion(fileDataBase64: string, versionIndex: number): Promise<string> {
  if (!inTauri()) {
    const parsed = await parseOlsBrowser(b64bytes(fileDataBase64));
    if (!parsed) throw new Error("not a .ols file (bad header/signature)");
    return bytesToBase64(parsed.extractVersion(versionIndex));
  }
  return invoke<string>("extract_ols_version", { fileDataBase64, versionIndex });
}

/**
 * Les maps définies dans un projet WinOLS (.ols), dans la forme d'un résultat
 * de détection : c'est ce qu'un projet d'un calculateur sans détecteur
 * ZedSuite affiche dans l'éditeur.
 */
export async function extractOlsMaps(fileDataBase64: string): Promise<DetectionResults> {
  if (!inTauri()) {
    const bytes = b64bytes(fileDataBase64);
    const parsed = await parseOlsBrowser(bytes);
    if (!parsed) {
      return { success: false, maps: [], total_maps: 0, processing_time_ms: 0, file_size: bytes.length };
    }
    return {
      success: true,
      maps: parsed.maps,
      total_maps: parsed.maps.length,
      processing_time_ms: 0,
      file_size: parsed.info.versions[0]?.size || 0,
    };
  }
  return invoke<DetectionResults>("extract_ols_maps", { fileDataBase64 });
}

export interface ImportedDefinitions {
  success: boolean;
  /** « XDF » (TunerPro) ou « JSON » (mappack), tel que reconnu dans le fichier.
   *  IZSuite step 2 (browser): also « A2L », « DCM », « KP », « KB ». */
  format: string;
  total_maps: number;
  maps: any[];
  /** « hilo » / « lohi » : ordre des octets décrit par ces définitions. */
  byte_order?: string | null;
  processing_time_ms: number;
  /** IZSuite: definitions skipped, counted by reason (browser import). */
  skipped?: Record<string, number>;
  /** IZSuite: DCM values to attach to same-named maps (browser import). */
  overlay?: IzOverlayEntry[];
}

/**
 * Lit un fichier de définitions de maps apporté par l'utilisateur — un .xdf
 * TunerPro ou un mappack JSON — pour un binaire que le détecteur ZedSuite ne
 * reconnaît pas. Le format est reconnu au contenu, pas à l'extension.
 * `romSize` est la taille du binaire du projet : une définition qui pointe
 * en dehors est écartée.
 */
export async function importMapDefinitions(args: {
  fileDataBase64: string;
  fileName: string;
  romSize: number;
}): Promise<ImportedDefinitions> {
  if (!inTauri()) {
    const bytes = b64bytes(args.fileDataBase64);
    // IZSuite: a binary WinOLS .ols / DAMOS .ols definitions file is read
    // by the browser OLS reader, in the UI — no backend converter.
    if (isOlsContainer(bytes)) {
      const parsed = await parseOlsBrowser(bytes);
      if (parsed && parsed.maps.length) {
        const maps = args.romSize > 0
          ? parsed.maps.filter((m: any) => m.address + m.size <= args.romSize)
          : parsed.maps;
        return {
          success: true,
          format: "OLS",
          total_maps: maps.length,
          maps,
          byte_order: parsed.info.byte_order,
          processing_time_ms: 0,
          skipped: parsed.skipped,
        };
      }
      throw new Error("OLS container read, but no editable map definitions inside it");
    }
    // Browser parsers for A2L/DAMOS text, DCM overlay, KP/KB text and JSON.
    return parseIzDefinitions(bytes, args.fileName, args.romSize);
  }
  return invoke<ImportedDefinitions>("import_map_definitions", {
    fileDataBase64: args.fileDataBase64,
    fileName: args.fileName,
    romSize: args.romSize,
  });
}

/**
 * Version courante du moteur de détection. Un projet dont les résultats
 * portent une version antérieure est re-scanné à l'ouverture : sans ça il
 * resterait indéfiniment sur des adresses, facteurs ou libellés périmés.
 */
export async function detectorVersion(): Promise<number> {
  try {
    return await invoke<number>("detector_version");
  } catch {
    // Version antérieure à l'ajout de la commande : on ne force rien.
    return 0;
  }
}

/** Encode a byte array to base64 (chunked — fast for 2MB dumps). */
export function bytesToBase64(bytes: Uint8Array): string {
  const chunks: string[] = [];
  const chunkSize = 8192;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
  }
  return btoa(chunks.join(""));
}
