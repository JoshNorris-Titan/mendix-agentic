/**
 * Finding a page's `.mxunit` on disk — the EXACT revert path (P2 step 5, plan §5 P2).
 *
 * When a port cannot be reverted over MCP (W6: Studio Pro keeps a parameter mapping it added, so a
 * root replace of the before-value is not byte-exact), the only exact revert is git: close Studio
 * Pro, `git checkout` the page's `.mxunit`, reopen. This module FINDS the file and the port PRINTS
 * the commands. **Nothing here runs git, and nothing here writes** — the gated session runs them.
 *
 * Layout: `<checkout>/mprcontents/<id[0:2]>/<id[2:4]>/<id>.mxunit`, one BSON document per file
 * (plan §3f: 2,118 files in the first app measured, 194 of them `Forms$Page`). Measured 2026-09-15, and
 * this is the part the plan states loosely ("find it by the page's document ID"):
 *   - the document's id is the FILE NAME. `$ID` inside is a 16-byte binary, not the canonical GUID;
 *   - **there is no module/folder containment in `mprcontents`.** `Projects$ModuleImpl` carries only
 *     a name and App Store fields, and `Projects$Folder` carries no document list: the tree lives in
 *     the `.mpr` SQLite index, which Studio Pro holds open. So a page cannot be resolved by module
 *     from the `.mxunit` files alone.
 * What is resolvable: 191 of the 194 page names are unique in the whole checkout (the three that are
 * not — `Account_New`, `Account_Edit`, `Account_Overview` — are Administration's and
 * MxModelReflection's, and none of them is the app's own page). So `findPageUnit` matches by page
 * NAME; when more than one document carries it, it asks the `.mpr`'s unit index
 * (../../src/model/units.ts, which does know the module) first, and only when that cannot answer
 * (no readable `.mpr`) narrows by the page's own content (widget names taken from the
 * `pg_read_page` read, which are unique per page). The index step was measured on 11.12.0. It throws rather than guess: an
 * ambiguous answer must never be handed to `git checkout`.
 *
 * The BSON decode is a small local copy (top-level fields only) rather than a dependency on
 * `test/S9/mdp.ts` (a test helper) or on P3's disk reader, which does not exist yet. Node only.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { isPlainObject, type JsonValue } from "../ir.ts";
import { readUnitIndex } from "../../src/model/units.ts";

export interface MxunitHeader {
  $Type?: string;
  Name?: string;
}

/** A document id, as Studio Pro names the file. */
export const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

interface Cursor {
  p: number;
}

function skipValue(buf: Buffer, type: number, c: Cursor, key: string): void {
  switch (type) {
    case 0x01: // double
    case 0x09: // datetime
    case 0x11: // timestamp
    case 0x12: // int64
      c.p += 8;
      break;
    case 0x02: // string
    case 0x0d: // javascript
    case 0x0e: // symbol
      c.p += 4 + buf.readInt32LE(c.p);
      break;
    case 0x03: // document
    case 0x04: // array
      c.p += buf.readInt32LE(c.p);
      break;
    case 0x05: // binary
      c.p += 5 + buf.readInt32LE(c.p);
      break;
    case 0x07: // objectId
      c.p += 12;
      break;
    case 0x08: // boolean
      c.p += 1;
      break;
    case 0x06: // undefined
    case 0x0a: // null
    case 0x7f: // maxKey
    case 0xff: // minKey
      break;
    case 0x10: // int32
      c.p += 4;
      break;
    default:
      throw new Error(`mxunit: unsupported BSON type 0x${type.toString(16)} at "${key}"`);
  }
}

function readCString(buf: Buffer, c: Cursor): string {
  let q = c.p;
  while (buf[q] !== 0) q++;
  const s = buf.toString("utf8", c.p, q);
  c.p = q + 1;
  return s;
}

/** The top-level `$Type` and `Name` of one `.mxunit` BSON document (nothing deeper is decoded). */
export function readMxunitHeader(buf: Buffer): MxunitHeader {
  const end = buf.readInt32LE(0) - 1;
  const c: Cursor = { p: 4 };
  const out: MxunitHeader = {};
  while (c.p < end) {
    const type = buf[c.p++]!;
    const key = readCString(buf, c);
    if (type === 0x02 && (key === "$Type" || key === "Name")) {
      const l = buf.readInt32LE(c.p);
      out[key] = buf.toString("utf8", c.p + 4, c.p + 4 + l - 1);
      c.p += 4 + l;
      continue;
    }
    skipValue(buf, type, c, key);
  }
  return out;
}

/** Every `.mxunit` under `<checkout>/mprcontents`, as absolute paths, sorted. */
export function mxunitFiles(checkout: string): string[] {
  const root = join(checkout, "mprcontents");
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const e of readdirSync(dir)) {
      const p = join(dir, e);
      if (statSync(p).isDirectory()) walk(p);
      else if (e.endsWith(".mxunit")) out.push(p);
    }
  };
  walk(root);
  return out.sort();
}

/** The path a document id lives at, by Studio Pro's two-level fan-out. */
export function mxunitPath(checkout: string, id: string): string {
  if (!GUID.test(id)) throw new Error(`not a document id: ${JSON.stringify(id)}`);
  return join(checkout, "mprcontents", id.slice(0, 2), id.slice(2, 4), `${id}.mxunit`);
}

/** The git path (checkout-relative, forward slashes) of a document id. */
export function mxunitGitPath(id: string): string {
  if (!GUID.test(id)) throw new Error(`not a document id: ${JSON.stringify(id)}`);
  return `mprcontents/${id.slice(0, 2)}/${id.slice(2, 4)}/${id}.mxunit`;
}

export interface PageUnit {
  /** The page as asked for ("Shop.Order_NewEdit"). */
  page: string;
  /** The document id — the `.mxunit` file's name. */
  id: string;
  /** Absolute path of the page's `.mxunit`. */
  file: string;
  /** Checkout-relative path with forward slashes — what `git checkout --` takes. */
  gitPath: string;
  /** How it was resolved, for the port's output. */
  how: "unique name" | "name + .mpr index" | "name + page content";
}

interface PageDoc {
  id: string;
  file: string;
  name: string;
}

const pageCache = new Map<string, PageDoc[]>();

/** Every `Forms$Page` document in a checkout, by document id (cached per checkout). */
export function readPageDocuments(checkout: string): PageDoc[] {
  const hit = pageCache.get(checkout);
  if (hit) return hit;
  const out: PageDoc[] = [];
  for (const file of mxunitFiles(checkout)) {
    const id = basename(file, ".mxunit");
    if (!GUID.test(id)) continue;
    let h: MxunitHeader;
    try {
      h = readMxunitHeader(readFileSync(file));
    } catch {
      continue; // not a document this small reader decodes — never a page
    }
    if (h.$Type === "Forms$Page" && h.Name) out.push({ id, file, name: h.Name });
  }
  pageCache.set(checkout, out);
  return out;
}

/** Drops the cache (a checkout whose files moved under us). */
export function clearPageUnitCache(): void {
  pageCache.clear();
}

/** A few widget names from a `pg_read_page` read, for narrowing same-named candidates. */
export function widgetNamesOf(page: JsonValue, limit = 8): string[] {
  const out: string[] = [];
  const visit = (v: JsonValue): void => {
    if (out.length >= limit) return;
    if (Array.isArray(v)) return v.forEach(visit);
    if (!isPlainObject(v)) return;
    const name = (v as Record<string, JsonValue>).name;
    if (typeof name === "string" && name !== "" && typeof (v as Record<string, JsonValue>).$Type === "string") out.push(name);
    for (const x of Object.values(v)) visit(x as JsonValue);
  };
  visit(page);
  return [...new Set(out)].slice(0, limit);
}

/**
 * The `.mxunit` of `<Module>.<Page>`. Matched by the page's own name; when the checkout holds more
 * than one page with that name, narrowed to the candidate whose bytes carry every widget name of
 * `content` (the page's `pg_read_page` read). Throws when the answer is not exactly one file.
 */
export function findPageUnit(checkout: string, page: string, content?: JsonValue): PageUnit {
  const [moduleName, ...rest] = page.split(".");
  const pageName = rest.join(".");
  if (!moduleName || !pageName) throw new Error(`not a qualified page name: ${JSON.stringify(page)}`);
  const all = readPageDocuments(checkout);
  const named = all.filter((p) => p.name === pageName);
  if (named.length === 0) throw new Error(`no Forms$Page named "${pageName}" under ${join(checkout, "mprcontents")} (${all.length} pages read) — is this the right checkout?`);
  if (named.length === 1) {
    const p = named[0]!;
    return { page, id: p.id, file: p.file, gitPath: mxunitGitPath(p.id), how: "unique name" };
  }
  // Same-named pages in two modules (a stock module's page copied into the app's own module, e.g.
  // Administration.Account_Overview and Shop.Account_Overview). mprcontents carries no module
  // containment, but the .mpr's unit index does: ask it first, and fall back to the widget names
  // only when it cannot answer.
  try {
    const indexed = readUnitIndex(checkout).find(page, "Forms$Page");
    const hit = indexed && named.find((p) => p.id.replace(/-/g, "").toLowerCase() === indexed.id.toLowerCase());
    if (hit) return { page, id: hit.id, file: hit.file, gitPath: mxunitGitPath(hit.id), how: "name + .mpr index" };
  } catch {
    // no readable .mpr (a test copy without one): the widget names below decide
  }
  if (content === undefined) {
    throw new Error(
      `${named.length} Forms$Page documents are named "${pageName}" (${named.map((p) => p.id).join(", ")}) and mprcontents carries no module containment (it is in the .mpr index): pass the page's pg_read_page read so the right one can be identified by its widget names`,
    );
  }
  const wanted = widgetNamesOf(content);
  if (wanted.length === 0) throw new Error(`${named.length} documents are named "${pageName}" and the read has no widget names to tell them apart`);
  const matches = named.filter((p) => {
    const bytes = readFileSync(p.file).toString("latin1");
    return wanted.every((n) => bytes.includes(n));
  });
  if (matches.length !== 1) {
    throw new Error(
      `cannot identify ${page}'s .mxunit: ${named.length} documents are named "${pageName}" and ${matches.length} match its widgets (${matches.map((p) => p.id).join(", ") || "none"}) — resolve it by hand in Studio Pro before reverting`,
    );
  }
  const p = matches[0]!;
  return { page, id: p.id, file: p.file, gitPath: mxunitGitPath(p.id), how: "name + page content" };
}
