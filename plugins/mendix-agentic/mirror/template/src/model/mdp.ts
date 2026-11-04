/**
 * The build's RUNTIME MODEL — `deployment/model/model.mdp`, a plain stream of BSON documents, one
 * per model document (`Microflows$Microflow`, `Forms$Page`, `Microflows$Nanoflow`, …) with its
 * whole body. Read-only, Node only. Promoted from `test/S9/mdp.ts` by M5 P4 step 1, which needed
 * it outside the tests; `test/S9/mdp.ts` is now a re-export of this module.
 *
 * WHAT IT IS, and how it differs from `./units.ts` (the `mprcontents` reader, M5 D3):
 *   - `mprcontents/**\/*.mxunit` is the model as of the last **save**, one unit per document, with
 *     no module names (the `.mpr`'s unit tree supplies those) and Mendix's collection tags.
 *   - `model.mdp` is the model as of the last **build** (F5): every document carries its own
 *     `QualifiedName`, arrays are plain BSON arrays, and it is a single 11 MB file. That is why
 *     the flow reader (`src/flows/read.ts`) reads flows from here and not from `mprcontents`.
 *   - It is therefore BUILD-STALE, exactly like the compiled pages. A model change that has been
 *     saved but not built is not in it.
 *
 * TEXTS. `Texts$Text` documents inside `model.mdp` carry **no text at all** (measured: all 1,034 of
 * them have only `$ID` and `$Type`). The strings live in `deployment/model/i18n/*.properties`,
 * keyed by the text's `$ID` read as a .NET `Guid` — first three groups little-endian, which is what
 * `guidOf` swaps. `readTexts` returns that map; on one app (11.12.2) 49/49 of its main module's
 * ShowMessage texts resolved.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { MirrorConfig } from "../config.ts";
import { readDocument, type BsonDocument, type BsonValue } from "./bson.ts";

/** A value in a `model.mdp` document. Binaries (`$ID`, pointers) are base64, as in `./bson.ts`. */
export type Bson = BsonValue;

/** One document of `model.mdp`. Every one carries `$Type`; flows and pages also carry `QualifiedName`. */
export type MdpDoc = BsonDocument & { $Type: string; QualifiedName?: string };

export interface Mdp {
  /** Absolute path of the `model.mdp` that was read. */
  file: string;
  documents: MdpDoc[];
  /** A document by qualified name (and optionally `$Type`). Throws when there is none. */
  get(qualifiedName: string, type?: string): MdpDoc;
  /** A document by qualified name, or undefined. */
  find(qualifiedName: string, type?: string): MdpDoc | undefined;
  /** Every document of a `$Type`, in file order. */
  ofType(type: string): MdpDoc[];
}

const cache = new Map<string, Mdp>();

/** Reads a `model.mdp` file (cached per path). */
export function readMdpFile(file: string): Mdp {
  const hit = cache.get(file);
  if (hit) return hit;
  const buf = readFileSync(file);
  const documents: MdpDoc[] = [];
  for (let p = 0; p < buf.length; p += buf.readInt32LE(p)) documents.push(readDocument(buf, p) as MdpDoc);
  const find = (qualifiedName: string, type?: string) => documents.find((x) => x.QualifiedName === qualifiedName && (type === undefined || x.$Type === type));
  const mdp: Mdp = {
    file,
    documents,
    find,
    get(qualifiedName, type) {
      const d = find(qualifiedName, type);
      if (!d) throw new Error(`model.mdp has no ${type ?? "document"} ${qualifiedName}`);
      return d;
    },
    ofType: (type) => documents.filter((d) => d.$Type === type),
  };
  cache.set(file, mdp);
  return mdp;
}

/** The checkout's `deployment/model/model.mdp` (cached). */
export function readMdp(cfg: MirrorConfig): Mdp {
  return readMdpFile(resolve(cfg.checkout, "deployment", "model", "model.mdp"));
}

/** Every object inside a value (depth-first, the value itself included), for finding nested elements. */
export function objectsIn(v: Bson): Array<Record<string, Bson>> {
  const out: Array<Record<string, Bson>> = [];
  const walk = (x: Bson): void => {
    if (Array.isArray(x)) x.forEach(walk);
    else if (x && typeof x === "object" && !("$binary" in x)) {
      out.push(x as Record<string, Bson>);
      Object.values(x).forEach(walk);
    }
  };
  walk(v);
  return out;
}

/** The actions of a flow (every `Action` of its activities, loops included), by `$Type`. */
export function microflowActions(mf: MdpDoc): Array<Record<string, Bson>> {
  return objectsIn(mf)
    .map((o) => o.Action)
    .filter((a): a is Record<string, Bson> => !!a && typeof a === "object" && !Array.isArray(a) && typeof (a as Record<string, Bson>).$Type === "string");
}

/** The `$binary` of a `$ID` or pointer, or undefined for anything else. */
export function idOf(v: Bson | undefined): string | undefined {
  return v && typeof v === "object" && !Array.isArray(v) && typeof (v as { $binary?: unknown }).$binary === "string" ? (v as { $binary: string }).$binary : undefined;
}

/** A base64 `$ID` as the GUID the translations file is keyed by (first three groups little-endian). */
export function guidOf(base64Id: string): string {
  const b = Buffer.from(base64Id, "base64");
  if (b.length !== 16) return "";
  const hex = (from: number, to: number, swap: boolean) => {
    const part = b.subarray(from, to);
    return (swap ? Buffer.from(part).reverse() : part).toString("hex");
  };
  return `${hex(0, 4, true)}-${hex(4, 6, true)}-${hex(6, 8, true)}-${hex(8, 10, false)}-${hex(10, 16, false)}`;
}

/** Unescapes a Java .properties value (`\n`, `\!`, `\:`, `\\`, `\uXXXX`). */
function unescapeProperties(s: string): string {
  return s.replace(/\\(u[0-9a-fA-F]{4}|.)/g, (_m, esc: string) => {
    if (esc[0] === "u") return String.fromCharCode(parseInt(esc.slice(1), 16));
    return esc === "n" ? "\n" : esc === "t" ? "\t" : esc === "r" ? "\r" : esc;
  });
}

const textCache = new Map<string, ReadonlyMap<string, string>>();

/**
 * The build's texts, keyed by the GUID of a `Texts$Text` (`guidOf` of its `$ID`).
 * `deployment/model/i18n/translations.properties` is the default language; `_en_US` overrides it.
 */
export function readTexts(cfg: MirrorConfig): ReadonlyMap<string, string> {
  const dir = resolve(cfg.checkout, "deployment", "model", "i18n");
  const hit = textCache.get(dir);
  if (hit) return hit;
  const out = new Map<string, string>();
  for (const name of ["translations.properties", "translations_en_US.properties"]) {
    let body: string;
    try {
      body = readFileSync(resolve(dir, name), "utf8");
    } catch {
      continue; // a language file the build did not write is not an error
    }
    for (const line of body.split(/\r?\n/)) {
      if (line === "" || line.startsWith("#") || line.startsWith("!")) continue;
      const eq = line.indexOf("=");
      if (eq <= 0) continue;
      out.set(line.slice(0, eq), unescapeProperties(line.slice(eq + 1)));
    }
  }
  textCache.set(dir, out);
  return out;
}
