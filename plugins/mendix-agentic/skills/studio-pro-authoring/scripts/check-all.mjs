#!/usr/bin/env node
// Run the Studio Pro error check on several documents, one call per document, and catch a stale
// checker. Read-only: it only calls ped_check_errors (on 11.17, check-errors and read through lisp_run_script).
//
//   node check-all.mjs --docs Core.ACT_A,Core.SUB_B,Main [--mcp-port 7790] [--type <$Type>]
//                      [--retries 1] [--wait 5] [--shape filters|documents|script]
//
// The call's shape follows `studioProVersion` (--shape overrides):
//   11.15.x          `filters.documentNamePrefix`: a module name checks the module's singletons and documents,
//                    and the name is a prefix: Core.ACT_Save also covers Core.ACT_Save_All.
//   11.12.x          `documents: [{documentType, documentName}]`: exactly that document, nothing wider. Its type is
//                    --type, else the one the hooks recorded when it was written; a bare module name is its domain
//                    model. A name with no type known is reported NO TYPE, not checked. A name can carry its
//                    own type, so a mixed list runs at once: Page:Main.Order_Edit, Microflow:Main.ACT_Save,
//                    or a full type (Pages$Page:Main.Order_Edit); it wins over --type.
//   11.17.x          the script `(check-errors :type T? :document N)` through lisp_run_script. :document is a prefix
//                    like 11.15's and case-sensitive. A name that matches nothing answers "No problems found", so a
//                    clean answer for a name whose type is known is confirmed by reading it (NOT FOUND otherwise).
//   other / not set  the connection's own tool list: script when it has lisp_run_script; else filters, switching
//                    to documents when the answer is an input error about them.
// --type     the documentType sent with every check (a filter on 11.15, the entry's type on 11.12.x).
// --retries  how many times to re-check a STALE document (default 1), --wait seconds between.
//
// Output: one line per document, then a JSON summary on the last line.
//   CLEAN      "No errors found." After Studio Pro opens it can answer that before its checker has looked at the last
//              change. So until the checker is seen to keep up, it counts only when mx check of the saved app finds
//              nothing in the document either (12 to 37 s), and it is clean when asked again (SPB-293). Note: on 11.15 a name that does not exist also answers this way; on
//              11.12.x it answers "Could not find '<name>'", reported UNKNOWN (NOT FOUND).
//   ERRORS n   n errors (the first few are printed under it). Check ID shown when there is one (11.12.6 lists
//              errors as "'Mod.Doc': - ..." with none).
//   STALE      the error listing repeated the previous Check ID although a write was made since that number was last
//              seen: Studio Pro's checker may not have re-run (seen on 11.15.0, IDs 6, 7, 23), so its errors, listed
//              under it, are possibly old. Run it again: said once for a write, as one that changed nothing leaves the
//              number as it was. The number stays the same while nothing changes, so a repeat alone isn't stale.
//   ELSEWHERE  (a line after the documents) errors mx check found in others; they don't count here.
//   UNKNOWN    an answer with neither "No errors found." nor a Check ID, or a clean one that can't be believed yet
//              (NOT CHECKED YET, with why and what to do).
// The last Check ID seen is kept in <workspace>/.claude/state/last-check.json,
// which the hooks share, with the Studio Pro it came from, so a stale answer is caught across runs and sessions too. Studio Pro starts again
// from 1 each time it opens: a number from an earlier one is never compared (lib/error-check.mjs).
// Exit codes: 0 all clean; 1 errors; 3 stale or unknown (no errors); 2 not set up / no connection.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { findWorkspace, readProject, parseArgs } from "./lib/workspace.mjs";
import { connect } from "./lib/mcp.mjs";
import { errorCheckShape, docKey } from "../../../hooks/lib.mjs";
import { studioProNow, sawNumber, cleanCounts, some, BUSY } from "../../../lib/error-check.mjs";

const { opts } = parseArgs(process.argv.slice(2));
const root = findWorkspace();
const project = readProject(root);
function stop(code, msg) { console.log(msg); process.exit(code); }

const docs = typeof opts.docs === "string" ? opts.docs.split(",").map((s) => s.trim()).filter(Boolean) : [];
if (!docs.length) stop(2, "usage: node check-all.mjs --docs Module.Doc,Module.Doc2 [--mcp-port 7790] [--type <$Type>]");
const port = Number(opts["mcp-port"] || project.mcpPort);
if (!port) stop(2, "NO PORT: pass --mcp-port or set mcpPort in .claude/mendix-project.json.");
const retries = Number(opts.retries ?? 1);
const waitMs = Number(opts.wait ?? 5) * 1000;

const stateDir = root ? join(root, ".claude", "state") : null;

// 11.17's answer to one check-errors: "No problems found" or (problems (Name Type (error "msg" (locations)) ...) ...
// :check N :page (from to total))
export function parseScriptCheck(text) {
  const t = String(text ?? "");
  if (/^\s*No problems found/.test(t)) return { status: "CLEAN", errors: 0, checkId: null };
  if (/^\s*\(?['"]?error:/i.test(t)) return { status: "UNKNOWN", errors: 0, checkId: null, first: t.split("\n")[0].slice(0, 200) };
  const id = t.match(/:check\s+(\d+)/);
  const page = t.match(/:page\s+\(\s*\d+\s+\d+\s+(\d+)\s*\)/);
  const lines = [...t.matchAll(/\((error|warning|deprecation)\s+"((?:[^"\\]|\\.)*)"/g)].map((m) => `- [${m[1]}] ${m[2].replace(/\\(.)/g, "$1")}`);
  if (!id) return { status: "UNKNOWN", errors: lines.length, checkId: null, first: t.split("\n")[0].slice(0, 200) };
  return { status: "ERRORS", errors: page ? Number(page[1]) : lines.length, checkId: Number(id[1]), lines };
}

export function parseCheck(text) {
  // 11.12.x names a document that doesn't exist; that is not a pass
  const missing = String(text).match(/Could not find '([^']*)'/);
  if (missing) return { status: "UNKNOWN", errors: 0, checkId: null, first: `NOT FOUND: Could not find '${missing[1]}'` };
  if (/No errors found\./.test(text)) return { status: "CLEAN", errors: 0, checkId: null };
  const id = text.match(/Check ID:\s*(\d+)/);
  const outOf = text.match(/out of\s+(\d+)/i);
  const lines = text.split("\n").filter((l) => /^\s*-\s*\[(error|warning|deprecation)\]/i.test(l));
  const errors = outOf ? Number(outOf[1]) : lines.length;
  // 11.12.6 lists them with no Check ID: "'Mod.Doc': - The selected microflow 'X' no longer exists. (at locations: ...)",
  // one "- " item per error, the first on the name's line (SPB-041)
  if (!id && /^'[^'\n]+':\s*-\s+\S/.test(String(text).trim())) {
    const items = String(text).trim().split("\n").map((l) => l.replace(/^'[^'\n]+':\s*/, "").trim()).filter((l) => /^-\s+\S/.test(l));
    return { status: "ERRORS", errors: items.length, checkId: null, lines: items };
  }
  if (!id) return { status: "UNKNOWN", errors, checkId: null, first: text.split("\n")[0].slice(0, 200) };
  return { status: "ERRORS", errors, checkId: Number(id[1]), lines };
}

let client;
try { client = await connect(port); } catch (e) { stop(2, `NO CONNECTION on port ${port}: ${e.message}. Is Studio Pro open with this app?`); }

// The argument shape by Studio Pro version: `filters` on 11.15.x, `documents` on 11.12.x (which
// refuses `filters` and `{}`). --shape overrides; on any other version or with none set, filters first, and documents if the answer is an
// input error about them.
let shape = ["documents", "filters", "script"].includes(opts.shape) ? opts.shape : errorCheckShape(project.studioProVersion);
const guessed = !shape;
if (!shape) shape = (await client.kind()) === "script" ? "script" : "filters";
// On 11.12.x each document needs its type: --type, else the type the hooks recorded when it was written, else a
// bare module name is its domain model. Anything else can't be checked by name alone.
// A name may carry its own type, `<Type>:<Module.Name>`, so a mixed list runs at once: a full type
// (`Pages$Page:Main.Order_Edit`) or a short one from TYPES (`Page:Main.Order_Edit`). It wins over --type.
const TYPES = {
  Page: "Pages$Page", Snippet: "Pages$Snippet", Layout: "Pages$Layout", Microflow: "Microflows$Microflow",
  Nanoflow: "Microflows$Nanoflow", Rule: "Microflows$Rule", DomainModel: "DomainModels$DomainModel", Enumeration: "Enumerations$Enumeration",
  Constant: "Constants$Constant", JavaAction: "JavaActions$JavaAction",
};
function splitEntry(entry) {
  const i = entry.indexOf(":");
  if (i < 0) return { name: entry, type: null };
  const t = entry.slice(0, i).trim();
  return { name: entry.slice(i + 1).trim(), type: t.includes("$") ? t : TYPES[t] || t };
}
function typeOf(entry) {
  const { name, type } = splitEntry(entry);
  if (type) return type;
  if (opts.type) return String(opts.type);
  try {
    const l = JSON.parse(readFileSync(join(stateDir, "ledger.json"), "utf8"));
    const p = (l.pending || {})[docKey(name)] || (l.parked || {})[docKey(name)];
    if (p && p.type) return p.type === "Projects$Module" ? "DomainModels$DomainModel" : p.type;
  } catch {}
  return name.includes(".") ? null : "DomainModels$DomainModel";
}
// 11.17: the check-errors command for one entry; a bare module name with no type checks everything under the module
function scriptFor(entry) {
  const { name, type } = splitEntry(entry);
  const t = type || (opts.type ? String(opts.type) : null);
  return `(check-errors${t ? ` :type ${t}` : ""} :document ${name})`;
}
async function scriptCheck(entry) {
  const [answer] = await client.script(scriptFor(entry));
  const r = parseScriptCheck(answer);
  if (r.status !== "CLEAN") return r;
  // a name that matches nothing is "No problems found" too: confirm the document is there when its type is known
  const { name } = splitEntry(entry);
  const t = name.includes(".") ? typeOf(entry) : null;
  if (!t) return r;
  const [read] = await client.script(`(read (${t} ${name} :depth 1))`);
  if (/^\s*\(?['"]?error:/i.test(read)) return { status: "UNKNOWN", errors: 0, checkId: null, first: `NOT FOUND: ${read.split("\n")[0].replace(/^\W*error:\s*/i, "")}` };
  return r;
}
function args(entry) {
  const { name, type } = splitEntry(entry);
  if (shape === "filters") {
    const t = type || (opts.type ? String(opts.type) : null);
    return { filters: { documentNamePrefix: name, ...(t ? { documentType: t } : {}) } };
  }
  const documentType = typeOf(entry);
  return documentType ? { documents: [{ documentType, documentName: name }] } : null;
}
const refusesFilters = (text) => /documents/.test(text) && /(required|invalid|expected|unrecognized|validation|not allowed)/i.test(text);

const studioPro = studioProNow(project, port);
const wait = (ms) => new Promise((res) => setTimeout(res, ms));
// The same number as when it was last seen, though a write was made since (it stays while nothing changes); for the rest
// of this run too, until the number moves
let staleId = null;
const stale = (r) => { if (r.status !== "ERRORS" || r.checkId == null) return false; if (sawNumber(stateDir, studioPro, r.checkId)) staleId = r.checkId; return r.checkId === staleId; };
// Studio Pro just opened can be busy with its first check: asked again for up to 2 min. A clean answer it gives then is
// compared with mx check (lib/error-check.mjs), and asked again. true: ask again.
let busyEnd = null, last = null, elsewhere = [];
async function askAgain(r, doc, turns) {
  if (r.checkId != null) last = r.checkId;
  if (BUSY.test(r.first ?? "") && Date.now() < (busyEnd ??= Date.now() + 120000)) { await wait(3000); return true; }
  if (r.status !== "CLEAN") return false;
  const c = turns.n < 4 ? await cleanCounts({ root, stateDir, project, studioPro, kind: shape, ask: (tool, a) => client.call(tool, a), docs: [{ name: splitEntry(doc).name, type: splitEntry(doc).type || (opts.type ? String(opts.type) : null) || (shape === "documents" ? typeOf(doc) : null) }], everything: shape !== "documents" }) : { why: "the app was changed each time it was checked" };
  if (c.elsewhere) elsewhere = c.elsewhere;
  if (c.again) { turns.n++; return true; }
  if (c.errors) Object.assign(r, { status: "ERRORS", errors: c.errors.length, lines: c.errors, from: "Studio Pro answered clean; these are from mx check of the saved app:" });
  if (c.why) Object.assign(r, { status: "UNKNOWN", first: `NOT CHECKED YET: Studio Pro answered clean, but it can't be believed yet: ${c.why}` });
  return false;
}
const results = [];
for (const doc of docs) {
  let r; let tries = 0; const turns = { n: 0 };
  for (;;) {
    let text;
    if (shape === "script") {
      try { r = await scriptCheck(doc); } catch (e) { r = { status: "UNKNOWN", errors: 0, checkId: null, first: `CALL FAILED ${e.message}` }; }
      if (stale(r)) r.status = "STALE";
      if (await askAgain(r, doc, turns)) continue;
      if (r.status !== "STALE" || tries >= retries) break;
      tries++;
      await wait(waitMs);
      continue;
    }
    let a = args(doc);
    if (!a) { r = { status: "UNKNOWN", errors: 0, checkId: null, first: "NO TYPE: this Studio Pro's check names every document with its type; pass --type <$Type>" }; break; }
    try { text = await client.call("ped_check_errors", a); } catch (e) { text = `CALL FAILED ${e.message}`; }
    if (guessed && shape === "filters" && refusesFilters(text)) {
      shape = "documents";
      a = args(doc);
      if (!a) { r = { status: "UNKNOWN", errors: 0, checkId: null, first: "NO TYPE: this Studio Pro's check names every document with its type; pass --type <$Type>" }; break; }
      try { text = await client.call("ped_check_errors", a); } catch (e) { text = `CALL FAILED ${e.message}`; }
    }
    r = parseCheck(text);
    if (stale(r)) r.status = "STALE";
    if (await askAgain(r, doc, turns)) continue;
    if (r.status !== "STALE" || tries >= retries) break;
    tries++;
    await wait(waitMs);
  }
  const tag = r.status === "ERRORS" ? `ERRORS ${r.errors}` : r.status;
  console.log(`${tag.padEnd(10)} ${doc}${r.checkId != null ? `  (Check ID ${r.checkId})` : ""}${r.status === "STALE" ? `  repeated after ${tries + 1} tr${tries ? "ies" : "y"}` : ""}${turns.n && r.status === "CLEAN" ? "  (asked again)" : ""}${r.first ? `  ${r.first}` : ""}`);
  if (r.from || r.status === "STALE") console.log(`           ${r.from ?? "possibly old:"}`);
  if (r.lines) for (const l of [...r.lines.slice(0, 5), ...(r.lines.length > 5 ? [`and ${r.lines.length - 5} more`] : [])]) console.log(`           ${l.trim()}`);
  results.push({ doc, status: r.status, errors: r.errors, checkId: r.checkId });
}

if (elsewhere.length) console.log(`ELSEWHERE  mx check also lists ${elsewhere.length} error(s) in other documents of the saved app: ${some(elsewhere)}`);
const count = (s) => results.filter((r) => r.status === s).length;
const summary = { checked: results.length, clean: count("CLEAN"), errors: count("ERRORS"), stale: count("STALE"), unknown: count("UNKNOWN"), lastCheckId: last, results };
console.log(JSON.stringify(summary));
process.exit(summary.errors ? 1 : summary.stale || summary.unknown ? 3 : 0);
