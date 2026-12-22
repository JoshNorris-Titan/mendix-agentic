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
// Not logged: an ask, the Stop hook's "finish the error check first", an error check that lists errors (the check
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
import { readSettings } from "./settings.mjs";
import { readScript, responseText, results } from "./lisp.mjs";

export const MAX_ENTRIES = 150;
export const MAX_BYTES = 100_000;
export const MAX_ERROR = 180;
const LOCK_MS = 150;
const STALE_LOCK_MS = 10_000;
const MCP = "mcp__mendix__";

export const logFile = (dir) => path.join(dir, ".claude", "state", "failures.json");

// ---------- the short form ----------

const TYPE_NAME = /^[A-Z]\w*\$\w+$/; // Queues$Queue: Mendix's own type names
const COMMAND_NAME = /^(mx|mxcli|git|vc|docker)( [a-z][a-z-]*)?$/; // 'mx convert', in the suite's own refusals
const HANDLER_NAME = /^(vc_[a-z_]+|mendix_app|install_marketplace_module)$/;
const KNOWN_WORDS = new Set(["Studio", "Pro", "Mendix", "MCP", "Marketplace", "Claude", "Josh", "Atlas", "Java", "Jira"]);
const keptQuote = (s) => TYPE_NAME.test(s) || COMMAND_NAME.test(s) || HANDLER_NAME.test(s);

// The parameter faults in a validation message's JSON, as "code path (expected x)": names of parameters, never values.
function faults(json) {
  const out = [];
  const word = (s) => (/^[\w$/.-]{1,40}$/.test(s) ? s : "…");
  for (const m of json.matchAll(/"code":\s*"([a-z_]+)"/g)) out.push(m[1]);
  for (const m of json.matchAll(/"expected":\s*"([a-z]+)"/g)) out.push(`expected ${m[1]}`);
  for (const m of json.matchAll(/"(?:keys|path)":\s*\[([^\]]*)\]/g)) { const w = [...m[1].matchAll(/"([^"]*)"/g)].map((x) => word(x[1])); if (w.length) out.push(w.join("/")); }
  for (const m of json.matchAll(/"((?:\/[\w$-]{1,40}){1,8})":\s*"(Expected \w+, (?:got|received) \w+|Required)"/g)) out.push(`${m[1]}: ${m[2]}`);
  return [...new Set(out)].slice(0, 4).join(", ");
}

// A failure's message as the log keeps it: one line, at most MAX_ERROR characters, holding what kind of thing went wrong
// and nothing it went wrong with. Taken out: anything quoted (but Mendix type names and command names), JSON (but the
// parameter faults), secrets by name, addresses, emails, paths, names of documents, long ids, and every number that
// isn't a CE/CW code. `own`: the suite's own refusal text. In anyone else's a capitalised word in mid-sentence is
// likely a name or a value, so it goes too. Known limit: a lower-case value a message gives bare, with no quotes and
// no label, can't be told from the message's own words.
export function shortError(raw, { own = false } = {}) {
  let s = String(raw ?? "").replace(/\\r|\\n/g, "\n").trim();
  s = s.replace(/^<tool_use_error>|<\/tool_use_error>$/g, "").replace(/^(BLOCKED|Blocked by the autonomous mode):\s*/, "");
  const at = s.search(/[{[]\s*["{[]/);
  if (at >= 0) { const f = faults(s.slice(at)); s = s.slice(0, at) + f; }
  s = s.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)[0] || "";
  s = s
    .replace(/\b(bearer|basic)\s+\S+/gi, "$1 <hidden>")
    .replace(/((?:pass(?:word|wd|phrase)?|pwd|secret|token|credentials?|authorization|cookie|api[-_ ]?key|access[-_ ]?key|private[-_ ]?key)[\w-]*)["']?\s*(?:=|:|\bis\b|\s)\s*(?!<hidden>)("[^"]*"|'[^']*'|\S+)/gi, "$1 <hidden>")
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/\S+/gi, "<url>")
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "<email>")
    .replace(/(?:\b[A-Za-z]:|\\\\[\w.$-]+)[\\/](?:[^\\/"'<>|:;,\n]{1,80}[\\/])*[^\s"'<>|:;,]*/g, "<path>")
    .replace(/(?<![\w"'`])(["'`])(.*?)\1(?!\w)/g, (m, q, t) => (keptQuote(t) ? `'${t}'` : "'…'"));
  // a quote left open: whatever follows it is what was quoted
  s = s.replace(/(?<![\w…])["'`](?!…'|[A-Z]\w*\$\w+'|(?:mx|mxcli|git|vc|docker)(?: [a-z-]+)?'|vc_|mendix_app'|install_).*$/, (m, i) => (i > 0 && s[i - 1] === "…" ? m : "'…'"));
  s = s
    .replace(/(?<![\w$])[A-Za-z_]\w*\.[A-Za-z_]\w*(?:\.\w+)*(?!\w)/g, (m) => (/\.(mjs|ps1|json|md)$/.test(m) ? m : "<name>"))
    .replace(/\b(?=[\w-]*\d)[A-Za-z0-9_-]{16,}\b/g, "<id>")
    .replace(/\b[A-Za-z0-9+/_-]{32,}={0,2}/g, "<id>")
    .replace(/\b(C[EW]\d{4})\b|\d+(?:[.,:]\d+)*/g, (m, code) => code || "N");
  if (!own) s = s.replace(/(?<=[a-z,>'] )[A-Z][\w-]*/g, (m) => (/^N[a-z]{0,2}$/.test(m) || KNOWN_WORDS.has(m) || /^C[EW]\d{4}$/.test(m) || /^[A-Z]+_[A-Z_]+$/.test(m) || /\$/.test(m) ? m : "…"));
  s = s.replace(/[\u0000-\u001f<>]*[\u0000-\u001f]+/g, " ").replace(/(…\s+)+…/g, "…").replace(/\s+/g, " ").trim();
  return s.length > MAX_ERROR ? `${s.slice(0, MAX_ERROR - 1)}…` : s;
}

const TIMEOUT = /\btimed?[ -]?out\b|\btimeout\b|ETIMEDOUT|-32001\b/i;
const kindOf = (text) => (TIMEOUT.test(text) ? "timeout" : "failed");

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
  const text = responseText(resp).trim();
  if (!text) return [];
  const one = (t, more = {}) => ({ kind: kindOf(t), error: shortError(t), ...more });
  if (tool === "lisp_run_script") {
    const forms = readScript(event.tool_input && event.tool_input.script).forms || [];
    return results(resp).map((a, i) => ({ a: String(a), f: forms[i] }))
      .filter(({ a }) => /^\s*\(?error\b/i.test(a))
      .map(({ a, f }) => one(a.replace(/^\s*\(/, ""), { command: f && /^[a-z-]{2,30}$/.test(f.command || "") ? f.command : undefined, docKind: f ? [...new Set((f.docs || []).map((d) => typeOnly(d.type)).filter(Boolean))].join(",") : undefined }));
  }
  if (/^Creating documents (failed|partially succeeded)/.test(text)) {
    const types = new Map(((event.tool_input && event.tool_input.documents) || []).map((d) => [`${d.moduleName}.${d.documentName}`.toLowerCase(), typeOnly(d.documentType)]));
    const lines = [...text.matchAll(/^ERROR:\s*(?:'([^']+)':\s*)?(.*)$/gm)];
    return lines.length ? lines.map((m) => one(m[2], { docKind: types.get(String(m[1] || "").toLowerCase()) })) : [one(text)];
  }
  if (/^(ERROR|Error|MCP error|Compilation failed)\b/.test(text)) return [one(text.replace(/^(ERROR|Error):\s*/, ""))];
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
export function loadLog(dir) {
  try {
    const j = JSON.parse(fs.readFileSync(logFile(dir), "utf8"));
    if (j && Array.isArray(j.entries)) return { version: 1, entries: j.entries.filter((e) => e && typeof e.id === "string" && typeof e.error === "string" && e.count > 0) };
  } catch {}
  return EMPTY();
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
    const log = loadLog(dir);
    change(log);
    trim(log);
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(log, null, 1));
    try { fs.renameSync(tmp, file); } catch (e) { try { fs.unlinkSync(tmp); } catch {} throw e; }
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
  while (log.entries.length > 1 && Buffer.byteLength(JSON.stringify(log, null, 1)) > MAX_BYTES) log.entries.pop();
}

let suite;
function suiteVersion() {
  if (suite === undefined) try { suite = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ".claude-plugin", "plugin.json"), "utf8")).version || null; } catch { suite = null; }
  return suite;
}
// The ticket being worked: a hands-off run's, else the one the checkout's branch names (ticket/TT-12), else none
function ticketOf(dir, project) {
  const id = (s) => (String(s || "").match(/(?<![A-Za-z0-9])([A-Za-z][A-Za-z0-9]{1,9}-\d{1,6})(?!\d)/) || [])[1] || null;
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
        if (!session || !(e.recent || []).includes(session)) { if (session || !e.sessions) e.sessions++; if (session) e.recent = [...(e.recent || []), session].slice(-10); }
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
    return recordFailures(dir, event, [{ kind: "refused", error: shortError(reason, { own: true }) || "no reason given", hook }]);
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
      return `- ${what(e)}, ${e.count} times in ${e.sessions} sessions: ${e.error}${w ? ` Workaround: ${w}.` : ""}`.replace(/\.\.$/, ".").slice(0, 420);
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
