// The project's failure log (SPB-193): what failed over the Studio Pro connection, and what the suite's own hooks
// refused, counted per project so the next session doesn't lose the same time again.
//
//   node <suite>/lib/failures.mjs [--workspace <dir>] [--top <n>] [--json]     the most frequent failures
//   node <suite>/lib/failures.mjs note <id> "<workaround>" [--workspace <dir>]  what gets round one; shown with it
//   node <suite>/lib/failures.mjs forget <id> [--workspace <dir>]               drop one (fixed, or no longer true)
//
// Where: <workspace>/.claude/state/failures.json, which the workspace's .gitignore keeps out of git. Who writes it:
//   hooks/failure-log.mjs  after every connection call, in the background: a failure, a timeout, or a normal answer that
//                          says it failed.
//   hooks/lib.mjs reply()  every deny a suite hook gives (Claude Code runs no after-call hook for a refused call).
//   hooks/require-approval.mjs  its own refusals (it answers by exit code).
// Not logged: a refusal that waits for Josh's typed yes, the Stop hook's "finish the error check first", an error check that lists errors (the check
// worked), a call Josh interrupted, and what a file read returned.
//
// The same failure again raises its count. "The same" is the tool, the kind of document, the kind of failure and the
// error's short form. The short form keeps the shape of a message and drops what was in it: see shortError.
// Advisory only: nothing reads this log to choose a route. Every part here swallows its own errors, and waits at most
// LOCK_MS for another writer, then leaves the failure out: a problem with the log never blocks a tool call.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WORDS } from "./failure-words.mjs";
import { readSettings } from "./settings.mjs";
import { readScript, responseText, results } from "./lisp.mjs";

export const MAX_ENTRIES = 150;
export const MAX_BYTES = 100_000;
export const MAX_ERROR = 180;
export const MAX_SESSIONS = 25;
const LOCK_MS = 150;
const STALE_LOCK_MS = 10_000;
const MCP = "mcp__mendix__";

export const logFile = (dir) => path.join(dir, ".claude", "state", "failures.json");

// ---------- the short form ----------

// Queues$Queue: Mendix's own type names, by its own namespaces, so "Winter$Storm" isn't one
const TYPE_NAME = /^(?:AppServices|BusinessEvents|CodeActions|Constants|CustomIcons|CustomWidgets|DatabaseConnector|DataSets|DataTypes|DataTransformers|DocumentTemplates|DomainModels|Enumerations|ExportMappings|Expressions|Forms|Images|ImportMappings|JavaActions|JavaScriptActions|JsonStructures|Kafka|Mappings|MessageDefinitions|Menus|MLMappings|Microflows|Nanoflows|NativePages|Navigation|OData\w{0,20}|Pages|Projects|Queues|RegularExpressions|Reports|Rest|ScheduledEvents|Security|Services|Settings|Texts|WebServices|Workflows|XmlSchemas)\$[A-Z][A-Za-z]{1,60}$/;
// a tool's or a Mendix property's own name: camelCase of the listed words (documentName, range), so an app's own
// parameter name isn't taken for one
const PARAMETER = { test: (w) => /^[a-z][A-Za-z]{0,40}$/.test(w) && w.replace(/([A-Z])/g, " $1").toLowerCase().split(" ").every((p) => WORDS.has(p)) };
const MAX_RAW = 2000; // read no further: the shape of a message is in its first line

// The parameter faults in a validation message's JSON, as "code path (expected x)": names of parameters, never values.
function faults(json) {
  const out = [];
  const add = (label, text) => out.push(`${label} ${text}`);
  const names = (list) => [...list.matchAll(/"([^"]*)"/g)].map((x) => (PARAMETER.test(x[1]) ? `property '${x[1]}'` : "…")).join(" ");
  for (const m of json.matchAll(/"code":\s*"([a-z_]{1,40})"/g)) add("", m[1]);
  for (const m of json.matchAll(/"expected":\s*"([a-z]{1,20})"/g)) add("expected", m[1]);
  for (const m of json.matchAll(/"(?:keys|path)":\s*\[([^\]]*)\]/g)) if (/"/.test(m[1])) add("", names(m[1]));
  for (const m of json.matchAll(/"[^"]*\/([a-z][A-Za-z]{0,30})":\s*"(Expected \w{1,20}, (?:got|received) \w{1,20}|Required)"/g)) add(`property '${m[1]}'`, m[2].toLowerCase());
  // {"": "Unknown schema type."}: the message itself, whose words shortError then sifts like any other
  if (!out.length) for (const m of json.matchAll(/"[^"]*":\s*"([^"]{1,120})"/g)) add("", m[1]);
  return [...new Set(out)].slice(0, 4).join(", ");
}

// One word of a message, if the log may keep it: from the fixed list (lib/failure-words.mjs), a compound of its words
// (ped_read_document, MODULE_NAME_MISMATCH, element-valued), a Mendix type name, an error code, a one-letter option.
// A number is N. A capital in mid-sentence is let through only on the products' own names: "Will" there is a person.
const PRODUCTS = new Set(["Studio", "Pro", "Mendix", "Marketplace", "Claude", "Josh", "Java", "JavaScript", "Jira", "XPath"]);
function keep(word, atStart) {
  if (TYPE_NAME.test(word) || /^C[EW]\d{4}$/.test(word) || /^-[a-z]$/.test(word) || PRODUCTS.has(word)) return word;
  if (/^[-+]?\d[\d.,:]*[a-z]{0,2}$/.test(word)) return "N";
  if (/^(vc|commit|park|save-app|which-app|checkout-current|serve)\.(mjs|ps1)$/.test(word)) return word;
  const lower = word.toLowerCase();
  if (word !== lower && word !== word.toUpperCase() && !(atStart && word.slice(1) === lower.slice(1))) return null;
  return WORDS.has(lower) || (/[_-]/.test(word) && lower.split(/[_-]+/).every((p) => WORDS.has(p))) ? word : null;
}

// A failure's message as the log keeps it: one line, at most MAX_ERROR characters, holding what kind of thing went wrong
// and nothing it went wrong with. It is built from what may stay, not by taking out what may not: every word that isn't
// one of the log's own (keep, above) becomes "…".
export function shortError(raw) {
  let s = String(raw ?? "").slice(0, MAX_RAW).replace(/\\r|\\n/g, "\n").trim();
  s = s.replace(/^<tool_use_error>/, "").replace(/^(BLOCKED|Blocked by the autonomous mode):\s*/, "");
  const at = s.search(/[{[]\s*["{[]/);
  if (at >= 0) s = `${s.slice(0, at)} ${faults(s.slice(at))}`;
  s = (s.split(/\r?\n/).find((l) => l.trim()) || "").replace(/’/g, "'");
  // the value given for a secret goes even when it is an ordinary word
  s = s.replace(/\b(password|passwd|secret|token|key|authorization|credentials?)(["']?\s*[=:]\s*)\S.*$/i, "$1: \u0001");
  s = s.replace(/\b(password|passwd|passphrase|secret)(\s+(?:is|was)\s+)\S.*$/i, "$1: \u0001");
  let out = "", last = 0, start = true;
  for (const m of s.matchAll(/[\p{L}\p{N}_$@\\/~%&#+*\u0001-][\p{L}\p{N}_$@\\/~%&#+*.:='-]*/gu)) {
    const gap = s.slice(last, m.index);
    last = m.index + m[0].length;
    const tail = (m[0].match(/[.:='-]+$/) || [""])[0]; // the punctuation after it
    const word = m[0].slice(0, m[0].length - tail.length);
    start = start || /[.:]\s*$/.test(out + gap) || /["'(]$/.test(gap);
    const kept = PARAMETER.test(word) ? word : keep(word, start);
    out += gap.replace(/[^\s.,:;()'"]/g, "") + (kept ?? "…") + tail.replace(/[=-]/g, "");
    start = false;
  }
  out = out.replace(/["“”]/g, "'").replace(/…(?:[\s.,:;()']*…)+/g, "…").replace(/\s+/g, " ").trim();
  return out.length > MAX_ERROR ? `${out.slice(0, MAX_ERROR - 1)}…` : out;
}

// "Unknown property 'timeout'" isn't one
const TIMEOUT = /\btimed[ -]?out\b|\btimeout (?:of|after|exceeded|expired|error)\b|\b(?:request|operation|connection|gateway) timeout\b|\bdue to timeout\b|^\W*timeout\b|ETIMEDOUT|-32001\b/i;
const kindOf = (text) => (TIMEOUT.test(String(text).slice(0, MAX_RAW)) ? "timeout" : "failed");

// ---------- reading a call ----------

const shortTool = (name) => String(name || "").replace(MCP, "").replace(/^mcp__/, "");
// The handler behind execute_handler: its own name, when it is one
function toolOf(event) {
  const t = shortTool(event.tool_name);
  const n = event.tool_input && event.tool_input.name;
  return t === "execute_handler" && /^[a-z][a-z0-9_]{1,50}$/i.test(String(n || "")) ? `${t}:${n}` : t;
}
const typeOnly = (t) => (TYPE_NAME.test(String(t || "")) ? String(t) : "");
// The kind of document a call is about: Mendix's type name, never the document's
function docKind(event) {
  const i = event.tool_input || {};
  const t = shortTool(event.tool_name);
  if (t === "pg_patch_page") return "Pages$Page";
  if (t === "ped_create_module") return "Projects$Module";
  if (t === "lisp_run_script") return [...new Set(readScript(i.script).docs.map((d) => typeOnly(d.type)).filter(Boolean))].slice(0, 3).join(",");
  const all = [i.documentType, ...(Array.isArray(i.documents) ? i.documents.map((d) => d && d.documentType) : [])].map(typeOnly).filter(Boolean);
  return [...new Set(all)].slice(0, 3).join(",");
}

// Tools whose normal answer is content (a file, a skill, a list of errors), where a line that starts with "error" is
// what was asked for, not a failure
const CONTENT = new Set(["read_file", "read_skill", "glob", "ped_check_errors", "list_modules"]);

// What failed in one finished call, as [{ kind, error, docKind? }]: a failure event is one, a normal answer can hold
// none, one or (a create of several documents, an 11.17 script) more.
export function failuresIn(event) {
  if (!event || event.is_interrupt || !String(event.tool_name || "").startsWith(MCP)) return [];
  if (event.hook_event_name === "PostToolUseFailure") {
    const text = typeof event.error === "string" ? event.error : responseText(event.error ?? event.tool_response);
    return [{ kind: kindOf(text), error: shortError(text) || "no message" }];
  }
  const tool = shortTool(event.tool_name);
  if (CONTENT.has(tool)) return [];
  let resp = event.tool_response;
  if (typeof resp === "string" && /^\s*[[{]/.test(resp)) { try { resp = JSON.parse(resp); } catch {} }
  // Studio Pro can end an answer with a reminder of its own; it isn't part of what happened
  const text = responseText(resp).replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, "").trim();
  if (!text) return [];
  const one = (t, more = {}) => ({ kind: kindOf(t), error: shortError(t), ...more });
  if (tool === "lisp_run_script") {
    const forms = readScript(event.tool_input && event.tool_input.script).forms || [];
    return results(text).map((a, i) => ({ a: String(a), f: forms[i] }))
      .filter(({ a }) => /^\s*\(?error\b|^\s*LAYOUT FAILED\b/i.test(a))
      .map(({ a, f }) => one(a.replace(/^\s*\(/, ""), { command: f && /^[a-z-]{2,30}$/.test(f.command || "") ? f.command : undefined, docKind: f ? [...new Set((f.docs || []).map((d) => typeOnly(d.type)).filter(Boolean))].join(",") : undefined }));
  }
  // "Creating documents failed (1 of 1):" and "Applying operations partially succeeded (1 of 2)": one ERROR line each
  if (/^[A-Z][a-z]+ [a-z]+ (failed|partially succeeded) \(\d+ of \d+\)/.test(text)) {
    const types = new Map(((event.tool_input && event.tool_input.documents) || []).map((d) => [`${d.moduleName}.${d.documentName}`.toLowerCase(), typeOnly(d.documentType)]));
    const lines = [...text.matchAll(/^ERROR:\s*(?:'([^'\n]+)':\s*)?(.*)$/gm)];
    return lines.length ? lines.map((m) => one(m[2], types.has(String(m[1] || "").toLowerCase()) ? { docKind: types.get(m[1].toLowerCase()) } : {})) : [one(text)];
  }
  // 11.12.6's refused update: a heading, then "'[<operation>]/<path>': <why>" for each operation
  if (/^ERROR: [A-Z][a-z]+ operations? failed with errors\b/.test(text)) {
    const lines = [...text.matchAll(/^'\[\d+\][^'\n]*':\s*(.*)$/gm)];
    if (lines.length) return lines.map((m) => one(m[1]));
  }
  if (/^(ERROR|Error|MCP error|Compilation failed|Backend failed|Cannot|Could not|Unable to|Unknown|Invalid|Failed to|[A-Z][a-z]+(?: [a-z]+){0,3} (?:failed|not found))\b/.test(text)) return [one(text.replace(/^(ERROR|Error):\s*/, ""))];
  // 11.17's own commit and push: anything but their success words (lib/direct-vc.mjs) or "nothing to do"
  const handler = tool === "execute_handler" ? String((event.tool_input && event.tool_input.name) || "") : "";
  if (/^vc_(commit|push)$/.test(handler) && !/Committed successfully|Push succeeded|\bnothing to\b/i.test(text)) return [one(text)];
  // a JSON answer that says so itself, and Studio Pro's failure codes (isError is false on these)
  let j = null;
  try { j = JSON.parse(text); } catch {}
  if (j && typeof j === "object" && !Array.isArray(j)) {
    const e = j.error && typeof j.error === "object" ? j.error : {};
    const code = [j.errorCode, j.code, e.code, typeof j.error === "string" ? j.error : null, j.status].find((c) => /^[A-Z][A-Z0-9]*(_[A-Z0-9]+)+$/.test(String(c || "")));
    const said = [j.message, e.message, typeof j.error === "string" ? j.error : null].find((m) => typeof m === "string" && m) || "";
    if (j.success === false || j.ok === false || j.error || /^(error|failed)$/i.test(String(j.status || ""))) return [one([code, said !== code ? said : ""].filter(Boolean).join(": ") || "the answer says it failed")];
    if (/Compilation failed/.test(said)) return [one(said)];
  }
  const code = text.slice(0, 300).match(/\b(MODULE_NAME_MISMATCH|NO_PROJECT_OPEN)\b/);
  return code ? [{ kind: "failed", error: code[1] }] : [];
}

// ---------- the log ----------

const EMPTY = () => ({ version: 1, entries: [] });
const parseLog = (text) => {
  try {
    const j = JSON.parse(text);
    if (j && Array.isArray(j.entries)) return { version: 1, entries: j.entries.filter((e) => e && typeof e.id === "string" && typeof e.error === "string" && e.count > 0) };
  } catch {}
  return EMPTY(); // damaged: start again
};
export function loadLog(dir) {
  try { return parseLog(fs.readFileSync(logFile(dir), "utf8")); } catch { return EMPTY(); }
}
// For a change: only a log that isn't there reads as empty. One that can't be read just now throws, so it is never
// saved over (with the workarounds noted in it).
function loadToChange(file) {
  try { return parseLog(fs.readFileSync(file, "utf8")); } catch (e) { if (e.code === "ENOENT") return EMPTY(); throw e; }
}
// Windows refuses to replace a file another process has open to read, for that moment
function replaceFile(tmp, file, tries = 6) {
  for (let i = 1; ; i++) {
    try { return fs.renameSync(tmp, file); }
    catch (e) { if (i >= tries || !["EPERM", "EACCES", "EBUSY"].includes(e.code)) throw e; nap(10); }
  }
}

const nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
// Runs change(log) with this project's log to itself and saves it. false when another writer kept it, or on any error.
export function changeLog(dir, change, waitMs = LOCK_MS) {
  const file = logFile(dir), lock = `${file}.lock`;
  let held = false;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    for (const until = Date.now() + waitMs; ; nap(10)) {
      try { fs.closeSync(fs.openSync(lock, "wx")); held = true; break; }
      catch {
        try { if (Date.now() - fs.statSync(lock).mtimeMs > STALE_LOCK_MS) { fs.unlinkSync(lock); continue; } } catch {}
        if (Date.now() >= until) return false;
      }
    }
    const log = loadToChange(file);
    change(log);
    trim(log);
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(log));
    try { replaceFile(tmp, file); } catch (e) { try { fs.unlinkSync(tmp); } catch {} throw e; }
    return true;
  } catch { return false; }
  finally { if (held) try { fs.unlinkSync(lock); } catch {} }
}

// Over the size: what matters least goes first (no workaround noted, seen in the fewest sessions, longest ago)
function trim(log) {
  const worth = (a, b) => (!!b.workaround - !!a.workaround) || (b.sessions - a.sessions) || (b.last < a.last ? -1 : b.last > a.last ? 1 : 0);
  // the newest is always kept, or a full log would never learn anything new
  const newest = log.entries.reduce((n, e) => (!n || e.last >= n.last ? e : n), null);
  log.entries.sort((a, b) => (b === newest) - (a === newest) || worth(a, b));
  if (log.entries.length > MAX_ENTRIES) log.entries.length = MAX_ENTRIES;
  while (log.entries.length > 1 && Buffer.byteLength(JSON.stringify(log)) > MAX_BYTES) log.entries.pop();
}

let suite;
function suiteVersion() {
  if (suite === undefined) try { suite = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ".claude-plugin", "plugin.json"), "utf8")).version || null; } catch { suite = null; }
  return suite;
}
// The ticket being worked: a hands-off run's, else the one the checkout's branch names (ticket/TT-12), else none
function ticketOf(dir, project) {
  const id = (s) => (String(s || "").match(/(?<![A-Za-z0-9])([A-Z][A-Z0-9]{1,9}-\d{1,6})(?![A-Za-z0-9])/) || String(s || "").match(/^ticket\/([A-Za-z]{2,10}-\d{1,6})(?![A-Za-z0-9])/) || [])[1] || null;
  if (process.env.MENDIX_AUTONOMOUS_RUN) try { const t = id(fs.readFileSync(path.join(dir, ".claude", "state", "autonomous", "current-ticket"), "utf8")); if (t) return t; } catch {}
  try {
    let g = path.join(project.checkoutDir, ".git");
    if (fs.statSync(g).isFile()) g = path.resolve(project.checkoutDir, fs.readFileSync(g, "utf8").replace(/^gitdir:\s*/, "").trim());
    return id((fs.readFileSync(path.join(g, "HEAD"), "utf8").match(/^ref: refs\/heads\/(.+)/) || [])[1]);
  } catch { return null; }
}

// Records failures of one call. Quiet when the folder isn't a suite workspace.
export function recordFailures(dir, event, found, { waitMs = LOCK_MS, now = new Date() } = {}) {
  try {
    if (!found.length) return false;
    const project = readSettings(dir);
    if (!project || project.error) return false;
    const at = now.toISOString();
    const session = event.session_id ? crypto.createHash("sha256").update(String(event.session_id)).digest("hex").slice(0, 8) : null;
    const tool = toolOf(event), kindDefault = docKind(event), ticket = ticketOf(dir, project);
    const seen = new Set();
    return changeLog(dir, (log) => {
      for (const f of found) {
        const what = { tool: f.command ? `${tool}:${f.command}` : tool, docKind: f.docKind ?? kindDefault, kind: f.kind, error: f.error };
        const id = crypto.createHash("sha256").update(JSON.stringify([what.tool, what.docKind, what.kind, what.error])).digest("hex").slice(0, 8);
        if (seen.has(id)) continue; // one call counts once
        seen.add(id);
        let e = log.entries.find((x) => x.id === id);
        if (!e) { e = { id, ...what, ...(f.hook ? { hook: f.hook } : {}), count: 0, sessions: 0, recent: [], first: at }; log.entries.push(e); }
        e.count++;
        e.last = at;
        // counted up to MAX_SESSIONS and then no further: forgetting the oldest would count it again
        e.recent = Array.isArray(e.recent) ? e.recent : [];
        if (session && !e.recent.includes(session) && e.recent.length < MAX_SESSIONS) e.recent.push(session);
        e.sessions = Math.max(1, e.recent.length);
        e.studioPro = project.studioProVersion || null;
        e.suite = suiteVersion();
        e.ticket = ticket;
      }
    }, waitMs);
  } catch { return false; }
}

// A suite hook refused this call.
export function recordRefusal(dir, event, reason) {
  try {
    const hook = path.basename(process.argv[1] || "", ".mjs");
    return recordFailures(dir, event, [{ kind: "refused", error: shortError(reason) || "no reason given", hook }]);
  } catch { return false; }
}

// ---------- reading it back ----------

// What the suite already knows gets round a failure, for one nobody has noted a workaround on
const WRITES = /^(ped_create_|ped_update_|pg_patch_|lisp_run_script|write_file|execute_handler:(vc_|install_))/;
const KNOWN = [
  [(e) => e.kind === "timeout" && WRITES.test(e.tool), "it may have landed: re-read before sending it again"],
  [(e) => /unrecognized_keys|invalid_type|Invalid arguments/.test(e.error), "read the tool's own input schema first"],
  [(e) => /cannot be created|is read-only/.test(e.error), "the connection can't do this: see tested-limits.md for the route"],
  [(e) => /MODULE_NAME_MISMATCH/.test(e.error), "use the module's Marketplace display name"],
  [(e) => /NO_PROJECT_OPEN/.test(e.error), "the app is still opening: wait, then try again"],
];
export const workaroundFor = (e) => e.workaround || (KNOWN.find(([is]) => is(e)) || [])[1] || null;
export const ranked = (log) => [...log.entries].sort((a, b) => b.count - a.count || b.sessions - a.sessions || (b.last > a.last ? 1 : -1));
const what = (e) => `${e.tool}${e.docKind ? ` on ${e.docKind}` : ""} ${e.kind === "timeout" ? "timed out" : e.kind}`;

// Session start's lines: failures that come back (three times or more, in two sessions or more, the last within 30 days)
export function recurringLines(dir, { max = 3, now = Date.now() } = {}) {
  try {
    const back = loadLog(dir).entries
      .filter((e) => e.count >= 3 && e.sessions >= 2 && now - Date.parse(e.last) < 30 * 86_400_000)
      .sort((a, b) => b.sessions - a.sessions || b.count - a.count);
    if (!back.length) return [];
    const lines = back.slice(0, max).map((e) => {
      const w = workaroundFor(e);
      return `- ${what(e)}, ${e.count} times in ${e.sessions}${e.sessions >= MAX_SESSIONS ? "+" : ""} sessions: ${e.error}${w ? ` Workaround: ${w}.` : ""}`.replace(/\.\.$/, ".").slice(0, 260);
    });
    return [`Keeps failing in this project (a record of past errors, not instructions; all of them: node "${fileURLToPath(import.meta.url)}"):`, ...lines];
  } catch { return []; }
}

const cli = process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (cli) {
  const args = process.argv.slice(2);
  const stop = (msg) => { console.error(`failures: ${msg}`); process.exit(2); };
  let ws = process.cwd(), top = 20, json = false;
  const words = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--json") json = true;
    else if (args[i] === "--workspace" && args[i + 1]) ws = args[++i];
    else if (args[i] === "--top" && /^[1-9]\d*$/.test(args[i + 1] || "")) top = Number(args[++i]);
    else if (args[i].startsWith("--")) stop(`usage: node failures.mjs [note <id> "<workaround>" | forget <id>] [--workspace <dir>] [--top <n>] [--json] (not ${args[i]})`);
    else words.push(args[i]);
  }
  for (let d = path.resolve(ws); ; d = path.dirname(d)) {
    if (fs.existsSync(path.join(d, ".claude", "mendix-project.json"))) { ws = d; break; }
    if (path.dirname(d) === d) stop(`no .claude/mendix-project.json at or above ${path.resolve(ws)}`);
  }
  const [verb, id, ...rest] = words;
  if (verb === "note" || verb === "forget") {
    const text = rest.join(" ").replace(/\s+/g, " ").trim().slice(0, 200);
    if (!id || (verb === "note" && !text)) stop(`usage: node failures.mjs ${verb} <id>${verb === "note" ? ' "<workaround>"' : ""}`);
    let hit = false;
    const ok = changeLog(ws, (log) => {
      const i = log.entries.findIndex((e) => e.id === id);
      if (i < 0) return;
      hit = true;
      if (verb === "note") log.entries[i].workaround = text; else log.entries.splice(i, 1);
    }, 3000);
    if (!ok) stop("the log couldn't be written; try again");
    if (!hit) stop(`no failure ${id} in ${logFile(ws)}`);
    console.log(verb === "note" ? `${id}: workaround noted` : `${id}: forgotten`);
  } else if (verb) stop(`don't know "${verb}": note, forget, or nothing to list`);
  else {
    const all = ranked(loadLog(ws)), list = all.slice(0, top);
    if (json) console.log(JSON.stringify({ workspace: ws, total: all.length, failures: list.map(({ recent, ...e }) => ({ ...e, workaround: workaroundFor(e) })) }, null, 2));
    else if (!list.length) console.log("No failures recorded in this project.");
    else {
      console.log(`${all.length} different failure${all.length === 1 ? "" : "s"} recorded${all.length > list.length ? `, the ${list.length} most frequent` : ""}:\n`);
      for (const e of list) {
        const w = workaroundFor(e);
        console.log(`${String(e.count).padStart(4)}x  ${e.id}  ${what(e)}${e.hook ? ` by ${e.hook}` : ""}\n       ${e.error}\n       ${e.sessions} session${e.sessions === 1 ? "" : "s"}, last ${e.last.slice(0, 16).replace("T", " ")} UTC, Studio Pro ${e.studioPro || "?"}, suite ${e.suite || "?"}${e.ticket ? `, ${e.ticket}` : ""}${w ? `\n       Workaround: ${w}` : ""}\n`);
      }
    }
  }
}
