// Shared helpers for the mendix-agentic hooks.
//
// Every hook reads one JSON event on stdin and answers on stdout. State lives in
// <workspace>/.claude/state/, which the workspace .gitignore excludes, so the auto-push
// never commits it.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readSettings, SETTINGS_FILE } from "../lib/settings.mjs";
import { readScript, checkCommands, pageWrites, WHOLE_APP } from "../lib/lisp.mjs";
import { recordRefusal } from "../lib/failures.mjs";
import { fact } from "../lib/studio-pro-versions.mjs";
import { readShared, withLock, writeShared } from "../lib/shared-file.mjs";
import { handlerKind } from "../lib/handlers.mjs";
import { accountHome, connectionPort, folderKeys, norm } from "../lib/connection-port.mjs";
export { handlerWrites } from "../lib/handlers.mjs";

export const MCP_PREFIX = "mcp__mendix__";
// The tools that run a shell command (SPB-296), its text in tool_input.command. Monitor runs it in Git Bash, in the background, and
// takes a WebSocket (ws) in its place (its own schema, Claude Code 2.1.357). hooks.json's shell matchers name the same three, and so
// does require-approval.mjs, which loads nothing from here.
export const SHELL_TOOLS = new Set(["Bash", "PowerShell", "Monitor"]);

// The suite's authoring scripts, for messages that tell Claude what to run.
export const SCRIPTS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "studio-pro-authoring", "scripts");

// Studio Pro connection tools that change the model. write_file and
// install_marketplace_module change the checkout but are not documents the error check
// can validate, so they get a checkpoint but no ledger entry.
export const MODEL_WRITE_TOOLS = new Set([
  "ped_create_document",
  "ped_update_document",
  "ped_create_module",
  "pg_patch_page",
  "lisp_run_script", // 11.17: a write only when its script has a write command (isModelWrite)
]);
// Is this connection call a model write? Every MODEL_WRITE_TOOLS call is, except an 11.17 script whose commands only
// read (find-document, list-folder, read, describe, check-errors).
export function isModelWrite(toolName, input) {
  const tool = toolName.startsWith(MCP_PREFIX) ? toolName.slice(MCP_PREFIX.length) : toolName;
  if (tool === "lisp_run_script") return readScript(input && input.script).writes;
  return MODEL_WRITE_TOOLS.has(tool);
}
// Which kind of connection this Studio Pro serves: "documents" (ped_create_document, ped_update_document,
// ped_check_errors, ...) or "script" (one lisp_run_script tool), from lib/studio-pro-versions.mjs. null for a version
// it wasn't proven on, or none: read the connection's own tool list then.
export const connectionKind = (version) => fact(version, "connection");

let lastEvent = null; // the call this hook was started for, so reply() can log a refusal of it
// `text`: the event when the hook has read stdin itself already.
export function readEvent(text) {
  try {
    return (lastEvent = JSON.parse(text ?? (fs.readFileSync(0, "utf8") || "{}")));
  } catch {
    return null;
  }
}

export function projectDir(event) {
  return process.env.CLAUDE_PROJECT_DIR || (event && event.cwd) || process.cwd();
}

// The workspace's project settings, through the suite's one reader (lib/settings.mjs): every default
// filled in, checkoutDir resolved (default "main"). Absent, or a file that doesn't parse, means "not a
// suite workspace": hooks that need it stay quiet rather than guess. A model write doesn't: pre-write.mjs refuses it
// when the file is there and can't be read (unreadableSettings: why, or null).
export function loadProject(dir) {
  const s = readSettings(dir);
  return s && !s.error ? s : null;
}
export function unreadableSettings(dir) {
  const s = readSettings(dir);
  if (s) return s.error || null;
  const f = path.join(dir, SETTINGS_FILE);
  try { fs.readFileSync(f); return null; } catch (e) { return e.code === "ENOENT" || e.code === "ENOTDIR" ? null : `${f}: ${e.code}`; }
}

export function stateDir(dir) {
  const d = path.join(dir, ".claude", "state");
  fs.mkdirSync(d, { recursive: true });
  return d;
}

// pending: written, not yet through a clean error check. parked: moved out of pending by
// skills/studio-pro-authoring/scripts/park.mjs with a reason; reported, never blocking. What Studio Pro's
// checks said is in last-check.json (lib/error-check.mjs).
const EMPTY_LEDGER = { pending: {}, parked: {}, writes: [], lastBlock: null };

// A ledger that isn't there is empty. One that is there and can't be read isn't: taken for empty and saved, it would clear what
// others owe (SPB-311). Held by another program: { unread: true }, which livePending says and saveLedger never writes. Not
// JSON: { damaged: true }, with the whole app owing a check, and saving puts a copy of the old one aside first.
// Writes that couldn't be put in it are in files of their own beside it (recordLate) and count as in it; the next hook that
// changes it puts them in (SPB-329). So whatever reads the list reads it here, never the file itself.
// Those are read first: one that goes meanwhile is in the ledger by then.
const loaded = new WeakMap(); // a ledger as it was read, and the late files that went into it
export function loadLedger(dir) {
  const late = lateWrites(dir), ledger = readLedger(path.join(dir, ".claude", "state", "ledger.json"));
  if (!ledger.unread) for (const { write, file } of late) if (write) addWrites(ledger, write, true); else ledger.pending[docKey(WHOLE_APP)] ??= wholeApp(timeOf(file));
  loaded.set(ledger, { was: structuredClone(ledger), late: late.filter((l) => !l.held).map((l) => l.file) });
  return ledger;
}
const wholeApp = (at) => ({ name: WHOLE_APP, type: "", firstAt: at, lastAt: at, agentId: null, toolUseIds: [] });
// since when a damaged file counts: its own time, the same at each read, so one clean check can clear it
const timeOf = (file) => { try { return Math.round(fs.statSync(file).mtimeMs); } catch { return Date.now(); } };
function readLedger(file) {
  const empty = structuredClone(EMPTY_LEDGER); let text;
  try { text = readShared(file); } catch (e) { return e.code === "ENOENT" ? empty : { ...empty, unread: true }; }
  const plain = (o) => o && typeof o === "object" && !Array.isArray(o);
  try { const read = JSON.parse(text), l = { ...empty, ...read }; if (plain(read) && plain(l.pending) && plain(l.parked) && Array.isArray(l.writes)) return l; } catch {}
  return { ...empty, damaged: true, pending: { [docKey(WHOLE_APP)]: wholeApp(timeOf(file)) } };
}

// ---- writes the ledger couldn't take ----
// One file for each, so nothing has to be waited for: ledger-late-<when>-<process>-<n>.json, holding what addWrites takes.
const LATE = /^ledger-late-\d+-\d+-\d+\.json$/;
let lateCount = 0;
function recordLate(dir, write) { writeShared(path.join(stateDir(dir), `ledger-late-${write.at}-${process.pid}-${lateCount++}.json`), JSON.stringify(write)); }
// → [{ file, write }]; write null: there is one, and it can't be read (held: for now, by another program)
function lateWrites(dir) {
  const out = []; let names; try { names = fs.readdirSync(path.join(dir, ".claude", "state")).filter((n) => LATE.test(n)).sort(); } catch { return out; }
  for (const n of names) {
    const file = path.join(dir, ".claude", "state", n);
    try { const write = JSON.parse(readShared(file)); if (!Array.isArray(write?.docs)) throw new Error("no write"); out.push({ file, write }); }
    catch (e) { if (e.code === "ENOENT") continue; out.push({ file, write: null, held: !!e.code }); if (e.code) break; } // don't wait for each
  }
  return out;
}
export const UNREAD = "(can't be told: .claude/state/ledger.json, the list of them, can't be read or changed just now)";

// The pending entries that really owe an error check. A write another hook refused
// never reached Studio Pro; before-write.mjs runs beside those hooks
// and records it anyway. Filtered here, in memory only: the ledger on disk keeps every entry.
export function livePending(dir, ledger) {
  if (ledger.unread) return { unread: { name: UNREAD, type: "", agentId: null } };
  const refused = loadRefused(dir);
  const out = {};
  for (const [k, p] of Object.entries(ledger.pending || {})) {
    if (refused.size && Array.isArray(p.toolUseIds) && p.toolUseIds.length && p.toolUseIds.every((id) => refused.has(id))) continue;
    out[k] = p;
  }
  return out;
}

export function liveWrites(dir, ledger) {
  const refused = loadRefused(dir);
  return refused.size ? ledger.writes.filter((w) => !w.toolUseId || !refused.has(w.toolUseId)) : ledger.writes;
}

// Tool calls a suite hook refused (builder-scope.mjs, model-preflight.mjs), by
// tool_use_id, one per line, appended so parallel hooks can't lose each other's lines. A "-<id>" line, written up to
// 3.4.0 for a call Josh was asked about and allowed, takes one back.
const refusedFile = (dir) => path.join(dir, ".claude", "state", "refused.log");

// Only calls the ledger holds are asked about, so answer() leaves the others out (a read refused in a loop would push a
// refused write out of the last 2,000). Kept bounded: two hooks cutting it at the same moment can lose a line, and a
// refused write then owes a check it doesn't need.
export function recordRefused(dir, toolUseId) {
  if (toolUseId) try { stateDir(dir); appendLine(refusedFile(dir), toolUseId, 200000, 2000); } catch {}
}
function appendLine(file, line, maxBytes, keep) {
  let size = 0; try { size = fs.statSync(file).size; } catch {}
  if (size > maxBytes) fs.writeFileSync(file, fs.readFileSync(file, "utf8").split("\n").filter(Boolean).slice(-keep).join("\n") + "\n");
  fs.appendFileSync(file, `${line}\n`);
}

function loadRefused(dir) {
  const set = new Set();
  try {
    for (const line of fs.readFileSync(refusedFile(dir), "utf8").split("\n").slice(-2000)) {
      if (!line) continue;
      if (line.startsWith("-")) set.delete(line.slice(1));
      else set.add(line);
    }
  } catch {}
  return set;
}

// When a write call really went out: pre-write.mjs notes it once its checks let the call go (the ledger's `at` is from before
// them, and they can take a minute), and after-tool.mjs when it returned. By tool_use_id, one line each, appended so parallel
// hooks can't lose each other's lines. lib/mpr-settle.mjs and lib/error-check.mjs read it.
const sentFile = (dir) => path.join(dir, ".claude", "state", "sent.log");
const sentLines = (dir) => { try { return fs.readFileSync(sentFile(dir), "utf8").split("\n").filter(Boolean); } catch { return []; } };
export function recordSent(dir, id, now = Date.now()) {
  if (!id) return;
  try { appendLine(sentFile(dir), `${id}\t${now}`, 50000, 200); } catch {}
}
export function recordReturned(dir, id, now = Date.now()) {
  if (id && sentLines(dir).some((l) => l.startsWith(`${id}\t`))) try { fs.appendFileSync(sentFile(dir), `${id}\t${now}\n`); } catch {}
}
// When an error check was asked for, by tool_use_id: connection-app.mjs notes it just before the call goes out (asked.log). The
// hook after it only knows when the answer came, which can be half a minute later. null: not noted.
const askedFile = (dir) => path.join(dir, ".claude", "state", "asked.log");
export const isCheck = (tool, input) => tool === `${MCP_PREFIX}ped_check_errors` || (tool === `${MCP_PREFIX}lisp_run_script` && /check-errors/.test(String(input?.script ?? "")));
export function recordAsked(dir, id, now = Date.now()) { if (id) try { appendLine(askedFile(dir), `${id}\t${now}`, 50000, 200); } catch {} }
export function askedFor(dir, id) {
  if (!id) return null;
  try { const at = Number(fs.readFileSync(askedFile(dir), "utf8").split("\n").findLast((l) => l.startsWith(`${id}\t`))?.split("\t")[1]); return at > 0 && at <= Date.now() ? at : null; } catch { return null; }
}
// Map of id → { sent, returned }; returned is null while it is out
export function loadSent(dir) {
  const m = new Map();
  for (const l of sentLines(dir)) { const [id, t] = l.split("\t"), had = m.get(id); m.set(id, had ? { ...had, returned: Number(t) } : { sent: Number(t), returned: null }); }
  return m;
}

// The port this workspace's Studio Pro connection really uses, or null when nothing sets it
export { connectionPort };

// Connections of this session to a Studio Pro under another name than "mendix" (SPB-309): the suite's hooks watch the tools
// of the server of that name only (MCP_PREFIX, hooks.json), so a write through "mendix-studio-pro" gets no restore point, no
// which-app check and no error check. From the same three places as connectionPort. A server here is one on this machine whose
// address (or, started as a program, whose command) ends in /mcp, and that uses this app's port, has Mendix or Studio Pro
// in its name, or says it is Studio Pro when it is asked. One switched off for this project is left out, and one that says it is
// something else. → [{ name, port, from, sure }]; sure: false when only its name says so. `ask(port)` → the name the server
// gives itself, or null; seam for the tests.
export async function unwatchedConnections(dir, project, { home = accountHome(), ask = askServer } = {}) {
  const read = (...f) => { try { return JSON.parse(fs.readFileSync(path.join(...f), "utf8")); } catch { return null; } };
  const user = read(home, ".claude.json"), projects = Object.entries(user?.projects ?? {});
  const entry = folderKeys(dir).map((d) => projects.find(([k]) => norm(k) === d)?.[1]).find(Boolean);
  const off = new Set([entry, read(dir, ".claude", "settings.json"), read(dir, ".claude", "settings.local.json"), read(home, "settings.json")]
    .flatMap((s) => [s?.disabledMcpServers, s?.disabledMcpjsonServers]).filter(Array.isArray).flat());
  const own = new Set([project?.mcpPort, connectionPort(dir, home)].filter(Boolean)), found = new Map();
  for (const [from, servers] of [["~/.claude.json, this project's part", entry?.mcpServers], [".mcp.json", read(dir, ".mcp.json")?.mcpServers], ["~/.claude.json", user?.mcpServers]]) {
    for (const [name, server] of Object.entries(servers && typeof servers === "object" ? servers : {})) {
      const port = Number(JSON.stringify(server ?? "").match(/https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\]):(\d+)\/mcp\b/i)?.[1]);
      if (name !== "mendix" && port && !off.has(name) && !found.has(name)) found.set(name, { name, port, from });
    }
  }
  const NAMED = /mendix|studio[-_ ]?pro/i, all = await Promise.all([...found.values()].map(async (s) => {
    if (own.has(s.port)) return { ...s, sure: true };
    const says = await ask(s.port);
    if (says ? !NAMED.test(says) : !NAMED.test(s.name)) return null;
    return { ...s, sure: /studio[-_ ]?pro/i.test(says ?? "") };
  }));
  return all.filter(Boolean);
}
// at most 1.5 s: session start waits for it
async function askServer(port) {
  try {
    const { connect } = await import("../lib/mcp-rpc.mjs");
    return (await Promise.race([connect(port, { timeoutMs: 1500, client: "mendix-agentic-hook" }), new Promise((r) => setTimeout(r, 1500, null).unref())]))?.init?.serverInfo?.name ?? null;
  } catch { return null; }
}

// Reads the ledger, has `change(ledger)` change it and saves it, with no other hook in between (SPB-329). `change` must be quick,
// and can be run again. Throws when it can't be read or saved: what is on disk then stays.
export function changeLedger(dir, change) {
  const file = path.join(stateDir(dir), "ledger.json");
  for (let tries = 3; ;) try {
    return withLock(file, (still) => {
      const ledger = loadLedger(dir), { late } = loaded.get(ledger);
      if (ledger.unread) throw new Error("ledger.json can't be read just now");
      change(ledger);
      still();
      if (ledger.damaged) { try { fs.copyFileSync(file, `${file}.damaged-${Date.now()}`); } catch (e) { if (e.code !== "ENOENT") throw e; } delete ledger.damaged; }
      // Keep the write log bounded; it only feeds "writes since your last save".
      ledger.writes = ledger.writes.slice(-500);
      writeShared(file, JSON.stringify(ledger, null, 2));
      for (const f of late) try { fs.rmSync(f, { force: true }); } catch {} // left there it adds nothing twice (addWrites)
      return ledger;
    });
  } catch (e) { if (!/ was taken over$/.test(e.message) || !--tries) throw e; }
}
// Saves what was changed in a ledger since loadLedger gave it; what other hooks changed meanwhile stays, and an entry one of
// them wrote again isn't cleared. The ledger given then has theirs too. false: not saved, what is on disk stays, and the
// ledger given is unread from then on, so nothing in it is taken for done.
export function saveLedger(dir, ledger) {
  if (ledger.unread) return false;
  const was = loaded.get(ledger)?.was ?? structuredClone(EMPTY_LEDGER);
  try {
    const now = changeLedger(dir, (on) => mergeLedger(on, was, ledger));
    for (const k of Object.keys(ledger)) delete ledger[k];
    Object.assign(ledger, now); loaded.set(ledger, { was: structuredClone(now), late: [] });
    return true;
  } catch (e) { process.stderr.write(`ledger not saved (${e.message})\n`); ledger.unread = true; return false; }
}
// Which set of documents each one that stopped was last held up for: { "main" or the subagent's id: its names }. One for all of them
// (a text, up to 3.4.x) made two subagents that owe the same document forget each other's, and neither could stop. null: none.
export const blocksOf = (ledger) => (ledger.lastBlock && typeof ledger.lastBlock === "object" ? { ...ledger.lastBlock } : {});
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function mergeLedger(on, was, mine) {
  for (const b of ["pending", "parked"]) {
    const [from, to] = [was[b] ?? {}, mine[b] ?? {}], there = (on[b] ??= {});
    for (const k of new Set([...Object.keys(from), ...Object.keys(to)])) {
      if (same(from[k], to[k])) continue;
      if (same(there[k], from[k])) { if (to[k]) there[k] = to[k]; else delete there[k]; }
      // another hook wrote it meanwhile: it still owes its check, for both
      else if (to[k] && there[k]) there[k] = { ...there[k], ...(agentsOf(to[k]).length ? { agents: [...new Set([...agentsOf(to[k]), ...agentsOf(there[k])])] } : {}), firstAt: Math.min(there[k].firstAt, to[k].firstAt), toolUseIds: [...new Set([...(to[k].toolUseIds ?? []), ...(there[k].toolUseIds ?? [])])].slice(-50) };
      else if (to[k]) there[k] = to[k];
    }
  }
  if (!same(was.lastParkedNotice, mine.lastParkedNotice)) on.lastParkedNotice = mine.lastParkedNotice;
  if (!same(was.lastBlock, mine.lastBlock)) {
    // two that stop at once each keep their own
    const [a, b, c] = [was, mine, on].map((l) => blocksOf(l)); for (const k of Object.keys(b)) if (a[k] !== b[k]) c[k] = b[k];
    on.lastBlock = mine.lastBlock ? c : null;
  }
  // the write log: a hook takes its own call's writes out, or marks them failed
  const id = (w) => `${w.at}|${w.name}|${w.toolUseId}`, had = new Set(was.writes.map(id)), kept = new Map(mine.writes.map((w) => [id(w), w]));
  on.writes = on.writes.filter((w) => !had.has(id(w)) || kept.has(id(w)));
  for (const w of on.writes) if (kept.get(id(w))?.failed) w.failed = true;
}

export const docKey = (name) => String(name || "").trim().toLowerCase();

// Records documents as written and owing an error check (pending), and in the write log. before-write.mjs calls it
// before a connection write is sent. One the ledger can't take now (another program holds it) is kept beside it; throws when that
// can't be done either.
export function recordWrites(dir, event, docs, now = Date.now()) {
  if (docs.length) record(dir, { at: now, id: event.tool_use_id || null, agentId: event.agent_id || null, docs });
}
function record(dir, write) {
  try { changeLedger(dir, (ledger) => addWrites(ledger, write)); } catch { recordLate(dir, write); }
}
// Every subagent that wrote a document since its last clean check: each still owes it, whoever wrote last.
export const agentsOf = (p) => [...new Set([...(p?.agents ?? []), p?.agentId].filter(Boolean))];
// write: { at, id, agentId, docs, logOnly }. once: one that is in the write log already is left out
function addWrites(ledger, { at: now, id, agentId, docs, logOnly }, once = false) {
  if (once && docs.every((d) => ledger.writes.some((w) => w.at === now && w.toolUseId === id && w.name === d.name))) return;
  docs.forEach((d, i) => {
    if (logOnly) { ledger.writes.push({ at: now, name: d.name, toolUseId: id, logOnly: true }); return; }
    // a create named by a binding stands in as "Module.(new Type)" until its answer names it: one entry per create,
    // keyed by this call, so two such creates don't share an entry and another call can't take this one's name
    const k = d.unnamed ? `${docKey(d.name)}#${id || now}#${i}` : docKey(d.name);
    // one kept beside the list can be older than what is in it: the newest write says who and when
    const prev = ledger.pending[k], older = prev?.lastAt > now, agents = [...new Set([...agentsOf(prev), agentId].filter(Boolean))].slice(-20);
    ledger.pending[k] = {
      name: d.name,
      // two documents under one name (a module's domain model and its module security, on 11.17 where a check takes
      // a type) keep no type: their check then covers every type under that name
      type: prev && prev.type !== d.type ? "" : d.type,
      firstAt: prev ? Math.min(prev.firstAt, now) : now,
      lastAt: older ? prev.lastAt : now,
      agentId: older ? prev.agentId : agentId,
      ...(agents.length > 1 || (agents.length && (older ? prev.agentId : agentId) !== agents[0]) ? { agents } : {}),
      toolUseIds: [...(prev && Array.isArray(prev.toolUseIds) ? prev.toolUseIds : []), id].filter(Boolean).slice(-50),
    };
    ledger.writes.push({ at: now, name: d.name, toolUseId: id });
  });
}

// A connection write with no document name: a project-level document (ped_update_document on Settings$ProjectSettings,
// as turning on OQL v2 does, with no documentName). documentsWritten leaves it out, since no error check can name it, so
// it owes no check; but it is a write, and on a version whose writes wait for a save it waits too. recordLogOnly puts
// it in the write log alone (not pending) under "(project) <documentType>", so "written since the last save" (the
// after-write note, mx-check.mjs) sees it (SPB-075).
export function projectLevelWrites(toolName, input) {
  const tool = toolName.startsWith(MCP_PREFIX) ? toolName.slice(MCP_PREFIX.length) : toolName;
  if (tool === "ped_update_document" && input && !input.documentName) return [{ name: `(project) ${input.documentType || "settings"}` }];
  return [];
}

export function recordLogOnly(dir, event, writes, now = Date.now()) {
  if (writes.length) record(dir, { at: now, id: event.tool_use_id || null, docs: writes, logOnly: true });
}

// The model documents a write tool call touches, as qualified names. Names follow what
// ped_check_errors takes back: "Module.Document", or the bare module name for a domain
// model.
export function documentsWritten(toolName, input) {
  const tool = toolName.startsWith(MCP_PREFIX) ? toolName.slice(MCP_PREFIX.length) : toolName;
  input = input || {};
  const out = [];
  if (tool === "ped_create_document") {
    for (const d of input.documents || []) {
      const isDomainModel = /DomainModel/.test(d.documentType || "");
      out.push({
        name: isDomainModel ? d.moduleName : `${d.moduleName}.${d.documentName}`,
        type: d.documentType || "",
      });
    }
  } else if (tool === "ped_update_document") {
    out.push({ name: input.documentName, type: input.documentType || "" });
  } else if (tool === "pg_patch_page") {
    out.push({ name: `${input.moduleName}.${input.pageName}`, type: "Pages$Page" });
  } else if (tool === "ped_create_module") {
    out.push({ name: input.moduleName || input.name, type: "Projects$Module" });
  } else if (tool === "execute_handler") {
    // it names no documents, so the whole app owes a check; a module's own documents aren't checked one by one
    if (!["read", "run", "vc", "module"].includes(handlerKind(input.name))) out.push({ name: WHOLE_APP, type: "" });
  } else if (tool === "lisp_run_script") {
    // a create whose name is a binding, not a literal, is named after the call from Studio Pro's answer (after-tool.mjs);
    // until then it stands as "<Module>.(new <Type>)", which no brief lists, so a builder must spell its names out
    const docs = readScript(input.script).docs;
    for (const d of docs) out.push(d.name ? { name: d.name, type: d.type } : { name: `${d.module}.(new ${d.type})`, type: d.type, unnamed: true });
    // a mapping's mapAutomatically creates entities, attributes and associations: the module's domain model is written
    // too (11.17, SPB-071), so it owes a check of its own
    if (/[(\s]mapAutomatically\b/.test(String(input.script ?? ""))) {
      for (const d of docs) {
        const mod = d.module || (d.name && String(d.name).split(".")[0]);
        if (/^(ImportMappings\$ImportMapping|ExportMappings\$ExportMapping)$/.test(d.type) && mod && !out.some((o) => o.name === mod && o.type === "DomainModels$DomainModel")) out.push({ name: mod, type: "DomainModels$DomainModel" });
      }
    }
  }
  return out.filter((d) => d.name && !String(d.name).startsWith("undefined"));
}

// The pages a connection write changes, however it is made (lib/lisp.mjs, pageWrites): pg_patch_page names one, a script any number.
export function pagesChanged(toolName, input) {
  const tool = String(toolName || "").replace(MCP_PREFIX, "");
  if (tool === "pg_patch_page" && input?.moduleName && input?.pageName) return { pages: [{ name: `${input.moduleName}.${input.pageName}`, deleted: false }], others: [], unclear: null };
  return tool === "lisp_run_script" ? pageWrites(input?.script) : { pages: [], others: [], unclear: null };
}

// The checkout's .mpr, full path, or null.
export function mprPath(project) {
  if (!project) return null;
  try {
    return project.mpr
      ? path.join(project.checkoutDir, project.mpr)
      : fs.readdirSync(project.checkoutDir).filter((n) => n.toLowerCase().endsWith(".mpr")).map((n) => path.join(project.checkoutDir, n))[0] || null;
  } catch {
    return null;
  }
}

// The command that saves the checkout's Studio Pro (File > Save All, else Ctrl+S; confirmed on disk), so nobody asks Josh to save.
export function saveCommand(project, dir) {
  const script = path.resolve(SCRIPTS, "..", "..", "autonomous", "scripts", "save-app.ps1");
  const mpr = mprPath(project);
  const state = dir ? ` -StateDir "${path.join(dir, ".claude", "state")}"` : "";
  return `powershell -NoProfile -ExecutionPolicy Bypass -File "${script}" -Mpr "${mpr || "<checkout .mpr>"}"${state}`;
}

// Last time Studio Pro saved, read from the .mpr file's modified time.
export function lastSaveTime(project) {
  if (!project) return null;
  try {
    const mpr = mprPath(project);
    return mpr ? fs.statSync(mpr).mtimeMs : null;
  } catch {
    return null;
  }
}

// Does a connection write save itself on this Studio Pro version (studio-pro-authoring/reference/tested-limits.md,
// "Does a write save itself?")? true and false are proven (lib/studio-pro-versions.mjs); null is a version it wasn't
// proven on, or none set. Anything but true keeps the save note.
export const writesSaveThemselves = (version) => fact(version, "savesWrites");

// The argument shape the error check takes on this Studio Pro: "script" (the command check-errors through
// lisp_run_script), "filters" (`filters.documentNamePrefix`, `{}` checks the whole app) or "documents" (`documents:
// [{documentType, documentName}]` required; no whole-module or whole-app check). null on a version it wasn't proven on,
// or none set: read the tool's own input schema then.
export const errorCheckShape = (version) => fact(version, "errorCheck");

// What to do where a check of the whole app is owed and the error check takes only documents by name (11.12.x), or null where it
// can check the whole app. mx check does cover the app, from disk; no clean answer over the connection clears this entry.
export function wholeAppHow(version) {
  if (errorCheckShape(version) !== "documents") return null;
  return `the error check on ${version} takes documents by name and has no check of the whole app. Check each document you changed by name, save, then run node "${path.join(SCRIPTS, "mx-check.mjs")}", which checks the whole saved app`;
}

// The ped_check_errors call(s) that check these written documents, in each shape. A module (ped_create_module) is
// checked through its domain model, whose name is the module's: the check clears both.
export function errorCheckCalls(docs) {
  const entry = (d) => ({
    documentType: d.type === "Projects$Module" ? "DomainModels$DomainModel" : d.type || "<its type>",
    documentName: d.name,
  });
  const seen = new Set();
  const documents = docs.map(entry).filter((e) => !seen.has(e.documentName.toLowerCase()) && seen.add(e.documentName.toLowerCase()));
  return {
    documents: JSON.stringify({ documents }),
    filters: docs.some((d) => d.name === WHOLE_APP) ? ["{}"] : docs.map((d) => JSON.stringify({ filters: { documentNamePrefix: d.name } })),
    script: checkCommands(docs),
  };
}

export function summary(dir, project) {
  const ledger = loadLedger(dir);
  const pending = Object.values(livePending(dir, ledger)).map((p) => p.name);
  // On a version whose writes save themselves nothing is ever "live but not on disk": the .mpr's own
  // time need not move on a write (a module or document lands under mprcontents/), so the save-time test misfires.
  if (writesSaveThemselves(project && project.studioProVersion) === true) return { pending, unsavedNames: null };
  let saved = lastSaveTime(project);
  // save-app.ps1's last attempt (saved, or nothing reached disk): writes before it aren't offered for saving again.
  try { const a = JSON.parse(fs.readFileSync(path.join(dir, ".claude", "state", "save-attempt.json"), "utf8").replace(/^﻿/, "")); if (saved != null && a.at > saved) saved = a.at; } catch {}
  const unsaved = saved == null ? null : liveWrites(dir, ledger).filter((w) => w.at > saved);
  const unsavedNames = unsaved == null ? null : [...new Set(unsaved.map((w) => w.name))];
  return { pending, unsavedNames };
}

// Every hook answers through this. A deny also goes in the project's failure log (SPB-193): Claude Code runs no
// after-call hook for a call that was refused.
export function reply(obj) {
  process.stdout.write(JSON.stringify(obj));
  const h = obj && obj.hookSpecificOutput;
  if (h && h.permissionDecision === "deny" && lastEvent) recordRefusal(projectDir(lastEvent), lastEvent, h.permissionDecisionReason);
}

// Is this call one before-write.mjs puts in the ledger? One that can't be read counts as one.
function inLedger({ tool_name: tool, tool_input: input }) {
  try { return !!(documentsWritten(String(tool || ""), input).length || projectLevelWrites(String(tool || ""), input).length); } catch { return true; }
}

// A pre-write part's answer ({ decision?, reason?, context?, show?, waiting? }) as the hook's reply. A deny is recorded
// as refused, so the write owes no error check. `show` is put before Josh; `waiting` (for his yes) keeps the deny out of
// the failure log.
export function answer(dir, event, d) {
  if (!d) return;
  if (d.decision === "deny" && inLedger(event)) recordRefused(dir, event.tool_use_id);
  const out = { hookEventName: "PreToolUse" };
  if (d.decision) Object.assign(out, { permissionDecision: d.decision, permissionDecisionReason: d.reason });
  if (d.context) out.additionalContext = d.context;
  const all = { ...(d.show ? { systemMessage: d.show } : {}), hookSpecificOutput: out };
  if (d.waiting) process.stdout.write(JSON.stringify(all)); else reply(all);
}

// True when the module at `metaUrl` is the script node was started with (a part run on its own, as the tests do).
export function isMain(metaUrl) {
  return !!process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(metaUrl).toLowerCase();
}
