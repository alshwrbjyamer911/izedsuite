// Muse Power: pressing Power in the editor builds a Markdown instruction
// file listing EVERY defined map in the open project and sends it to Muse
// through the local bridge helper (tools/muse_power_bridge.py), which queues
// it in the Muse Desktop Tailscale bridge outbox. Muse inspects all maps
// and replies with the power-increase steps grouped by function. No map is
// edited by this flow; the reply is advice with graded confidence only.

export const MUSE_POWER_BRIDGE = "http://127.0.0.1:8765";

export interface MusePowerMap {
  name: string;
  address: number;
  size?: number;
  description?: string;
  map_type?: string;
  category?: string;
  subcategory?: string;
  unit?: string;
  x_label?: string;
  y_label?: string;
  data_type?: string;
  correction_factor?: number | null;
  offset?: number | null;
  x_axis_address?: number | null;
  y_axis_address?: number | null;
  x_axis_correction?: number | null;
  y_axis_correction?: number | null;
  x_axis_offset?: number | null;
  y_axis_offset?: number | null;
  x_axis_values?: number[] | null;
  y_axis_values?: number[] | null;
  is_little_endian?: boolean;
  rows_reversed?: boolean | null;
  iz_transposed?: boolean;
  dimensions?: {
    TwoDimensional?: { rows: number; cols: number };
    OneDimensional?: { length: number };
  };
}

export interface MusePowerProject {
  project_name?: string;
  original_name?: string;
  file_name?: string;
  vehicle_brand?: string;
  vehicle_model?: string;
  engine_type?: string;
  ecu_type?: string;
  hardware_version?: string;
  software_version?: string;
  year?: string;
  power?: string;
  transmission_type?: string;
  maps_source?: string;
  byte_order?: string;
}

const cell = (v: unknown): string =>
  String(v ?? "").replace(/\s+/g, " ").replace(/\|/g, "\\|").trim();

export function mapDims(m: MusePowerMap): string {
  const d = m.dimensions;
  if (d?.TwoDimensional) return `${d.TwoDimensional.cols}x${d.TwoDimensional.rows}`;
  if (d?.OneDimensional) return `1x${d.OneDimensional.length}`;
  return "";
}

export function buildMusePowerMarkdown(
  project: MusePowerProject,
  maps: MusePowerMap[],
): string {
  const title =
    project.project_name || project.original_name || project.file_name || "IZSuite project";
  const info: Array<[string, unknown]> = [
    ["Project", title],
    ["File", project.original_name || project.file_name],
    ["Vehicle", [project.year, project.vehicle_brand, project.vehicle_model].filter(Boolean).join(" ")],
    ["Engine", project.engine_type],
    ["ECU type (as noted in project)", project.ecu_type],
    ["Hardware", project.hardware_version],
    ["Software", project.software_version],
    ["Stock power (as noted)", project.power],
    ["Transmission", project.transmission_type],
    ["Maps source", project.maps_source],
    ["Byte order", project.byte_order],
    ["Defined maps in this file", maps.length],
  ];
  const lines: string[] = [
    `# Muse Power request — ${cell(title)}`,
    "",
    "Amer pressed the **Power** button in IZSuite on this open project.",
    "Inspect **ALL** defined maps listed below (every row, not a sample)",
    "and reply with the power-increase plan for this exact project.",
    "",
    "## Project",
    "",
    ...info.filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => `- ${k}: ${cell(v)}`),
    "",
    "## Instructions for Muse",
    "",
    "1. Identify the ECU family/strategy from the project info + map naming",
    "   (Egyptian-market petrol: all Siemens/Continental + all Bosch;",
    "   diesel is out of scope). If the family is not certain, say so and",
    "   grade confidence — never invent a family, map, factor or figure.",
    "2. Go through every map below and pick the ones that increase power.",
    "   Group them by function, in tuning sequence order:",
    "   Driver Wish / torque request → Torque Limiters (incl. gearbox and",
    "   monitoring) → Air / Boost (target, wastegate, air-mass caps) →",
    "   Fuel / Lambda / Rail Pressure → Ignition / Knock → Cam / VVT /",
    "   VANOS / Valvetronic → Thermal & component protection → Rev / Vmax.",
    "3. For each selected map give: street-tuner name first, OEM",
    "   (Bosch/Siemens) name small beside it, exact map name as listed,",
    "   address, dimensions, unit/axes if listed, what it does, why it is",
    "   in the sequence at that step, what too high / too low does, and a",
    "   confidence grade (defined / candidate / unverified).",
    "4. Number the steps in the order Amer should work them. Start with",
    "   logging stock (knock, lambda, IAT, boost target/actual, rail,",
    "   throttle closure, torque-limit flags) before any edit.",
    "5. Petrol, RON 92/95, hot climate: ignition last, by knock logs.",
    "6. Do NOT edit anything and do not give edit percentages as orders;",
    "   this reply is the map list + sequence only. Warn: checksum/RSA/CVN",
    "   are not corrected by IZSuite; editor OR flasher, never both;",
    "   stock backup first; verify by logging before flashing.",
    "7. If a needed function has no matching map in the list, write",
    "   NOT FOUND for it instead of guessing a substitute.",
    "8. End the reply with exactly one fenced block tagged",
    "   izsuite-power-kp containing JSON only, so IZSuite can create and",
    "   import a .kp Power mappack automatically. Include ONLY maps you",
    "   selected above, copied exactly from the table (never invented):",
    "   {\"maps\":[{\"name\":\"exact map name\",\"address\":\"0x1234\",",
    "   \"group\":\"01 Driver Wish\",\"street_name\":\"Driver Wish\",",
    "   \"confidence\":\"defined\",\"note\":\"why this map\"}]}",
    "   street_name is REQUIRED for every map and must be distinct",
    "   (add the variant, e.g. \"Driver Wish (DCT)\"): it becomes the",
    "   MAIN map name in the imported .kp mappack. The OEM vendor name",
    "   (Bosch/Siemens/Continental) goes small in the description only,",
    "   never as the main name.",
    "   Use numbered groups in sequence order: 01 Driver Wish,",
    "   02 Torque Limiters, 03 Air / Boost, 04 Fuel / Lambda / Rail,",
    "   05 Ignition / Knock, 06 Cam / VVT, 07 Protection, 08 Rev / Vmax.",
    "",
    `## All defined maps (${maps.length})`,
    "",
    "| # | Map name | Address | Dims | Size | Unit | X axis | Y axis | Category | Description |",
    "|---|---|---|---|---|---|---|---|---|---|",
  ];
  maps.forEach((m, i) => {
    const addr = typeof m.address === "number" ? `0x${m.address.toString(16).toUpperCase()}` : cell(m.address);
    lines.push(
      `| ${i + 1} | ${cell(m.name)} | ${addr} | ${mapDims(m)} | ${cell(m.size)} | ${cell(m.unit)} | ${cell(m.x_label)} | ${cell(m.y_label)} | ${cell([m.category, m.subcategory].filter(Boolean).join(" / "))} | ${cell(m.description)} |`,
    );
  });
  lines.push("");
  return lines.join("\n");
}


export interface MusePowerSelection {
  map: MusePowerMap;
  group: string;
  streetName?: string;
  confidence?: string;
  note?: string;
}

const addrNum = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return Math.trunc(v);
  if (typeof v === "string") {
    const t = v.trim();
    const n = /^0x/i.test(t) ? parseInt(t, 16) : Number(t);
    return Number.isFinite(n) ? Math.trunc(n) : null;
  }
  return null;
};

/** Selected maps from Muse's machine-readable block, validated against the
 *  project's defined maps. Fallback for older replies: exact defined-map
 *  names mentioned in the text (still validated, never invented). */
export function parseMusePowerSelections(
  reply: string,
  maps: MusePowerMap[],
): MusePowerSelection[] {
  const byNameAddr = new Map(maps.map((m) => [`${m.name}@${m.address}`, m]));
  const byName = new Map<string, MusePowerMap[]>();
  for (const m of maps) byName.set(m.name, [...(byName.get(m.name) || []), m]);
  const out: MusePowerSelection[] = [];
  const seen = new Set<string>();
  const add = (map: MusePowerMap | undefined, group: string, extra: Partial<MusePowerSelection> = {}) => {
    if (!map) return;
    const key = `${map.name}@${map.address}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ map, group: group || "Power maps", ...extra });
  };
  const block = reply.match(/```izsuite-power-kp\s*([\s\S]*?)```/i)?.[1];
  if (block) {
    try {
      const parsed = JSON.parse(block);
      const items = Array.isArray(parsed) ? parsed : parsed?.maps;
      if (Array.isArray(items)) {
        for (const it of items) {
          const name = String(it?.name || "");
          const address = addrNum(it?.address);
          const map = address !== null
            ? byNameAddr.get(`${name}@${address}`)
            : (byName.get(name)?.length === 1 ? byName.get(name)![0] : undefined);
          add(map, String(it?.group || "Power maps"), {
            streetName: it?.street_name ? String(it.street_name) : undefined,
            confidence: it?.confidence ? String(it.confidence) : undefined,
            note: it?.note ? String(it.note) : undefined,
          });
        }
      }
    } catch { /* malformed block: fall through to exact-name scan */ }
  }
  if (!out.length) {
    for (const m of maps) if (m.name && reply.includes(m.name)) add(m, "Power maps");
  }
  return out;
}

const q = (v: unknown) => JSON.stringify(String(v ?? ""));
const num = (v: unknown, fallback: number) =>
  typeof v === "number" && Number.isFinite(v) ? String(v) : String(fallback);
const hex = (v: unknown) => {
  const n = addrNum(v);
  return n && n > 0 ? `0x${n.toString(16).toUpperCase()}` : "0x0";
};
const DTYPE: Record<string, string> = {
  uint8: "u8", int8: "i8", uint16: "u16", int16: "i16",
  uint32: "u32", int32: "i32", float32: "f32",
  u8: "u8", i8: "i8", u16: "u16", i16: "i16", u32: "u32", i32: "i32", f32: "f32",
};

/** IZSuite Power .kp mappack (structured KP text): exact definitions copied
 *  from the open project, grouped in Muse's power sequence. Importing it
 *  creates the "Mappack Power KP" root in the sidebar. */
export function buildMusePowerKp(
  project: MusePowerProject,
  selections: MusePowerSelection[],
): string {
  const title = project.project_name || project.original_name || project.file_name || "IZSuite project";
  const lines = [
    "; IZSuite-Power-KP: 1",
    `; Power mappack for ${cell(title)} - selected by Muse from defined maps only`,
    "; Checksum/RSA/CVN are not corrected by IZSuite. Verify by logging.",
    "",
  ];
  let group = "";
  const usedNames = new Set<string>();
  for (const sel of selections) {
    if (sel.group !== group) {
      group = sel.group;
      lines.push(`[${group.replace(/[\[\]\r\n]/g, " ").trim() || "Power maps"}]`);
    }
    const m = sel.map;
    const rows = m.dimensions?.TwoDimensional?.rows || 1;
    const cols = m.dimensions?.TwoDimensional?.cols || m.dimensions?.OneDimensional?.length || 1;
    const dtype = DTYPE[String(m.data_type || "UInt16").toLowerCase()] || "u16";
    const endian = m.is_little_endian === true
      ? "little"
      : project.byte_order === "lohi" ? "little" : "big";
    // Main name = street-tuner name (Amer's rule); OEM vendor name small
    // in the description only. No street name (older reply fallback):
    // group-based street label, never the vendor name as main name.
    let mainName = (sel.streetName || "").trim()
      || `${group.replace(/^\d+\s*/, "") || "Power"} Map`;
    if (usedNames.has(mainName)) mainName = `${mainName} (${hex(m.address)})`;
    usedNames.add(mainName);
    const desc = [
      `OEM: ${m.name}`,
      sel.confidence ? `Confidence: ${sel.confidence}` : "",
      sel.note || "",
      m.description || "",
    ].filter(Boolean).join(" | ");
    const attrs = [
      `rows=${rows}`, `cols=${cols}`, `dtype=${dtype}`, `endian=${endian}`,
      `factor=${num(m.correction_factor, 1)}`, `offset=${num(m.offset, 0)}`,
      `unit=${q(m.unit)}`,
      `xaddr=${hex(m.x_axis_address)}`, `xfactor=${num(m.x_axis_correction, 1)}`,
      `xoffset=${num(m.x_axis_offset, 0)}`, `xlabel=${q(m.x_label)}`,
      `yaddr=${hex(m.y_axis_address)}`, `yfactor=${num(m.y_axis_correction, 1)}`,
      `yoffset=${num(m.y_axis_offset, 0)}`, `ylabel=${q(m.y_label)}`,
    ];
    if (m.x_axis_values?.length) attrs.push(`xvalues=${JSON.stringify(m.x_axis_values)}`);
    if (m.y_axis_values?.length) attrs.push(`yvalues=${JSON.stringify(m.y_axis_values)}`);
    if (m.rows_reversed) attrs.push("rows_reversed=1");
    if (m.iz_transposed) attrs.push("iz_transposed=1");
    attrs.push(`description=${q(desc)}`);
    lines.push(`${q(mainName)} ${hex(m.address)} ${attrs.join(" ")}`);
  }
  lines.push("");
  return lines.join("\n");
}

export function musePowerKpFileName(project: MusePowerProject): string {
  const clean = (project.project_name || project.original_name || "project")
    .replace(/[\\/:*?"<>|]/g, " ").replace(/\s+/g, " ").trim();
  return `Power ${clean}.kp`;
}
