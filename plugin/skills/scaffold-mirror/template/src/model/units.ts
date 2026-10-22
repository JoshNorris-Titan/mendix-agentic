/**
 * The checkout's model units, indexed — the disk side of M5 D3.
 *
 * `mprcontents/**\/*.mxunit` is one BSON document per model document (`Forms$Page`,
 * `Forms$Snippet`, `Forms$Layout`, `Microflows$Microflow`, …). The unit files carry no module
 * name: the containment tree lives in the `.mpr`, a small SQLite database whose `Unit` table is
 * `(UnitID, ContainerID, ContainmentName, …)`. So a document's qualified name is its own `Name`
 * under the `Projects$ModuleImpl` its container chain reaches.
 *
 * Two facts found by measurement (2026-09-15), both load-bearing:
 *   - `Unit.UnitID` is a .NET `Guid` blob, so its bytes are **not** the file name's byte order:
 *     the first three groups are little-endian. `unitIdFromBlob` swaps them, after which all
 *     2,118 rows match a file exactly.
 *   - indexing must not fully parse the units: 2,118 whole documents need more than 1 GB of heap.
 *     The index reads only each unit's top-level strings (`readTopLevelStrings`), and a caller
 *     parses the one document it wants.
 *
 * READ-ONLY. Nothing here writes to the checkout, and the `.mpr` is opened read-only (the file
 * also stays readable while Studio Pro has the project open — measured).
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { readDocument, readTopLevelStrings, type BsonDocument } from "./bson.ts";

export interface Unit {
  /** The unit's id, in the file-name byte order, lower-case hex without dashes. */
  id: string;
  /** Absolute path of the `.mxunit` file. */
  file: string;
  /** `$Type`, e.g. `Forms$Page`. */
  type: string;
  /** `Name`, e.g. `Customer_NewEdit` ("" for units that have none). */
  name: string;
  containerId: string;
  containmentName: string;
}

export interface UnitIndex {
  checkout: string;
  /** Absolute path of the `.mpr` that was read. */
  mprFile: string;
  /** Every unit, by id. */
  byId: ReadonlyMap<string, Unit>;
  /** The module a unit belongs to ("" when it is outside every module). */
  moduleOf(id: string): string;
  /** `<Module>.<Name>` for a unit ("" when it has no module or no name). */
  qualifiedName(id: string): string;
  /** Every unit of a `$Type`, as `[qualified name, unit]`, sorted by qualified name. */
  documentsOfType(type: string): Array<[string, Unit]>;
  /** The unit for a qualified name of that type, or undefined. */
  find(qualifiedName: string, type: string): Unit | undefined;
  /** Parses one unit's whole document. */
  read(unit: Unit): BsonDocument;
}

/** `Unit.UnitID` (a .NET Guid blob) → the file-name byte order. */
export function unitIdFromBlob(blobHex: string): string {
  const b = blobHex.toLowerCase().match(/../g);
  if (!b || b.length !== 16) throw new Error(`.mpr: UnitID is ${blobHex.length / 2} bytes, expected 16`);
  return [b[3], b[2], b[1], b[0], b[5], b[4], b[7], b[6], ...b.slice(8)].join("");
}

function* unitFiles(dir: string): Generator<string> {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* unitFiles(p);
    else if (e.name.endsWith(".mxunit")) yield p;
  }
}

function readUnitTable(mprFile: string): Array<{ id: string; containerId: string; containmentName: string }> {
  // `node:sqlite` is experimental in Node 22, so the first use prints one ExperimentalWarning on
  // stderr. That line is expected; the API used here (DatabaseSync + prepare/all, read-only) has
  // been stable since 22.5 and nothing in this file writes.
  const db = new DatabaseSync(mprFile, { readOnly: true });
  try {
    const rows = db.prepare("select lower(hex(UnitID)) u, lower(hex(ContainerID)) c, ContainmentName n from Unit").all() as Array<{ u: string; c: string | null; n: string | null }>;
    return rows.map((r) => ({
      id: unitIdFromBlob(r.u),
      containerId: r.c ? unitIdFromBlob(r.c) : "",
      containmentName: r.n ?? "",
    }));
  } finally {
    db.close();
  }
}

const cache = new Map<string, { stamp: string; index: UnitIndex }>();

/** The checkout's unit index. Cached per `.mpr` mtime+size, so a save in Studio Pro is picked up. */
export function readUnitIndex(checkout: string): UnitIndex {
  const mprName = readFileSync(join(checkout, "mprcontents", "mprname"), "utf8").trim();
  const mprFile = join(checkout, mprName);
  const st = statSync(mprFile);
  const stamp = `${st.mtimeMs}:${st.size}`;
  const hit = cache.get(mprFile);
  if (hit && hit.stamp === stamp) return hit.index;

  const files = new Map<string, string>();
  for (const f of unitFiles(join(checkout, "mprcontents"))) files.set(basename(f, ".mxunit").replace(/-/g, "").toLowerCase(), f);

  const byId = new Map<string, Unit>();
  for (const row of readUnitTable(mprFile)) {
    const file = files.get(row.id);
    if (!file) continue; // a unit row with no file on disk: not readable, so not indexed
    const head = readTopLevelStrings(readFileSync(file));
    byId.set(row.id, { id: row.id, file, type: head.$Type ?? "", name: head.Name ?? "", containerId: row.containerId, containmentName: row.containmentName });
  }

  const moduleCache = new Map<string, string>();
  const moduleOf = (id: string): string => {
    const hit2 = moduleCache.get(id);
    if (hit2 !== undefined) return hit2;
    const chain: string[] = [];
    let cur = byId.get(id);
    let found = "";
    while (cur) {
      if (cur.type === "Projects$ModuleImpl") {
        found = cur.name;
        break;
      }
      chain.push(cur.id);
      const next: Unit | undefined = cur.containerId ? byId.get(cur.containerId) : undefined;
      if (!next || next.id === cur.id) break;
      cur = next;
    }
    for (const c of chain) moduleCache.set(c, found);
    moduleCache.set(id, found);
    return found;
  };

  const qualifiedName = (id: string): string => {
    const u = byId.get(id);
    if (!u || !u.name) return "";
    const m = moduleOf(id);
    return m ? `${m}.${u.name}` : u.name;
  };

  const index: UnitIndex = {
    checkout,
    mprFile,
    byId,
    moduleOf,
    qualifiedName,
    documentsOfType(type) {
      const out: Array<[string, Unit]> = [];
      for (const u of byId.values()) if (u.type === type) out.push([qualifiedName(u.id), u]);
      return out.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    },
    find(name, type) {
      for (const u of byId.values()) if (u.type === type && qualifiedName(u.id) === name) return u;
      return undefined;
    },
    read(unit) {
      return readDocument(readFileSync(unit.file), 0, false) as BsonDocument;
    },
  };
  cache.set(mprFile, { stamp, index });
  return index;
}
