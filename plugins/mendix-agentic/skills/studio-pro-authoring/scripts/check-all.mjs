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
//   CLEAN      "No errors found." The first clean answer since Studio Pro opened counts only once its checker is seen
//              to have run (waits for it up to 3 min) and the same check is clean again 5 s later (SPB-293). Note: on 11.15 a name that does not exist also answers this way; on
//              11.12.x it answers "Could not find '<name>'", reported UNKNOWN (NOT FOUND).
//   ERRORS n   n errors (the first few are printed under it). Check ID shown when there is one (11.12.6 lists
//              errors as "'Mod.Doc': - ..." with none).
//   STALE      the error listing repeated the previous Check ID: Studio Pro's checker had not
//              re-run (seen on 11.15.0, IDs 6, 7, 23), so neither the errors nor a clean answer
//              can be trusted. Re-check later or park the document (park.mjs).
//   UNKNOWN    an answer with neither "No errors found." nor a Check ID, or a clean one from a Studio Pro whose checker
//              isn't seen to have run yet since it opened.
// The last Check ID seen is kept in <workspace>/.claude/state/last-check.json (falls back to the hooks' ledger.json),
// with the Studio Pro it came from, so a stale answer is caught across runs and sessions too. Studio Pro starts again
// from 1 each time it opens: a number from an earlier one is never compared (lib/error-check.mjs).
// Exit codes: 0 all clean; 1 errors; 3 stale or unknown (no errors); 2 not set up / no connection.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { findWorkspace, readProject, parseArgs } from "./lib/workspace.mjs";
import { connect } from "./lib/mcp.mjs";
import { errorCheckShape, docKey } from "../../../hooks/lib.mjs";
import { studioProNow, sameStudioPro, firstClean, settleLeft, readLastCheck, saveLastCheck, checkerReady, BUSY } from "../../../lib/error-check.mjs";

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
function readLedger() { try { return JSON.parse(readFileSync(join(stateDir, "ledger.json"), "utf8")); } catch { return {}; } }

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
  Nanoflow: "Microflows$Nanoflow", DomainModel: "DomainModels$DomainModel", Enumeration: "Enumerations$Enumeration",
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

// What this Studio Pro's checks said before: { id, at } the last check number and when it was first seen (11.17's stale
// test), firstCleanAt its first clean answer.
const studioPro = studioProNow(project, port);
const last = readLastCheck(stateDir, studioPro) ?? {};
if (last.id == null) { const l = readLedger(); if (sameStudioPro(l, studioPro) && l.lastCheckId != null) Object.assign(last, { id: l.lastCheckId, at: l.lastCheckAt }); }
const seen = (what) => { Object.assign(last, what); saveLastCheck(stateDir, studioPro, what); };
const sawId = (id) => { if (id != null && id !== last.id) seen({ id, at: Date.now() }); };
const wroteSince = (at) => (readLedger().writes || []).some((w) => w.at > at);
const wait = (ms) => new Promise((res) => setTimeout(res, ms));
// The first clean answer since Studio Pro opened: waits until the checker has run and it can be asked again, and says so
// (true). Once per Studio Pro, for whichever document comes first. A checker that hasn't run by RUN_MS: UNKNOWN.
const RUN_MS = 180000;
let runEnd = null;
const inTime = () => Date.now() < (runEnd ??= Date.now() + RUN_MS);
async function askAgain(r) {
  if (BUSY.test(r.first ?? "") && inTime()) { await wait(3000); return true; }
  if (r.status !== "CLEAN") return false;
  let first = firstClean(stateDir, studioPro) ?? last.firstCleanAt;
  if (!first) {
    for (let ran; (ran = await checkerReady(stateDir, studioPro, shape, (tool, a) => client.call(tool, a))) === "no"; await wait(3000)) if (!inTime()) {
      Object.assign(r, { status: "UNKNOWN", first: "NOT CHECKED YET: Studio Pro's checker isn't seen to have run on this app since it was opened, so its clean answer means nothing; run this again later" });
      return false;
    }
    seen({ firstCleanAt: (first = Date.now()) });
  }
  const left = settleLeft(first);
  if (left) await wait(left + 50); // a timer may fire a little early
  return left > 0;
}
const results = [];
for (const doc of docs) {
  let r; let tries = 0; let again = false;
  for (;;) {
    let text;
    if (shape === "script") {
      try { r = await scriptCheck(doc); } catch (e) { r = { status: "UNKNOWN", errors: 0, checkId: null, first: `CALL FAILED ${e.message}` }; }
      // 11.17 keeps one check number while the model is unchanged, so a repeat is stale only when the hooks
      // recorded a model write since the last time this number was seen
      if (r.status === "ERRORS" && last.id != null && r.checkId === last.id && wroteSince(last.at)) r.status = "STALE";
      sawId(r.checkId);
      if (await askAgain(r)) { again = true; continue; }
      if (r.status !== "STALE" || tries >= retries) break;
      tries++;
      await wait(waitMs);
      continue;
    }
    let a = args(doc);
    if (!a) { r = { status: "UNKNOWN", errors: 0, checkId: null, first: "NO TYPE: on 11.12.x every document is named with its type; pass --type <$Type>" }; break; }
    try { text = await client.call("ped_check_errors", a); } catch (e) { text = `CALL FAILED ${e.message}`; }
    if (guessed && shape === "filters" && refusesFilters(text)) {
      shape = "documents";
      a = args(doc);
      if (!a) { r = { status: "UNKNOWN", errors: 0, checkId: null, first: "NO TYPE: on 11.12.x every document is named with its type; pass --type <$Type>" }; break; }
      try { text = await client.call("ped_check_errors", a); } catch (e) { text = `CALL FAILED ${e.message}`; }
    }
    r = parseCheck(text);
    if (r.status === "ERRORS" && last.id != null && r.checkId === last.id) r.status = "STALE";
    sawId(r.checkId);
    if (await askAgain(r)) { again = true; continue; }
    if (r.status !== "STALE" || tries >= retries) break;
    tries++;
    await wait(waitMs);
  }
  const tag = r.status === "ERRORS" ? `ERRORS ${r.errors}` : r.status;
  console.log(`${tag.padEnd(10)} ${doc}${r.checkId != null ? `  (Check ID ${r.checkId})` : ""}${r.status === "STALE" ? `  repeated after ${tries + 1} tr${tries ? "ies" : "y"}` : ""}${again ? "  (asked again: the first clean answer since Studio Pro opened)" : ""}${r.first ? `  ${r.first}` : ""}`);
  if (r.status === "ERRORS") for (const l of r.lines.slice(0, 5)) console.log(`           ${l.trim()}`);
  results.push({ doc, status: r.status, errors: r.errors, checkId: r.checkId });
}

const count = (s) => results.filter((r) => r.status === s).length;
const summary = { checked: results.length, clean: count("CLEAN"), errors: count("ERRORS"), stale: count("STALE"), unknown: count("UNKNOWN"), lastCheckId: last.id ?? null, results };
console.log(JSON.stringify(summary));
process.exit(summary.errors ? 1 : summary.stale || summary.unknown ? 3 : 0);
