// Shared helpers for the mendix-agentic hooks.
//
// Every hook reads one JSON event on stdin and answers on stdout. State lives in
// <workspace>/.claude/state/, which the workspace .gitignore excludes, so the auto-push
// never commits it.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readSettings } from "../lib/settings.mjs";
import { readScript, checkCommands } from "../lib/lisp.mjs";
import { recordRefusal } from "../lib/failures.mjs";

export const MCP_PREFIX = "mcp__mendix__";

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
// Which kind of connection this Studio Pro serves: "documents" (11.12.x and 11.15.x: ped_create_document,
// ped_update_document, ped_check_errors, ...) or "script" (11.17.x: one lisp_run_script tool, tested-limits.md's 11.17
// section). null for a version neither was tested on (11.13, 11.14, 11.16, 12.x, 10.x) or no version: read the
// connection's own tool list then.
export function connectionKind(version) {
  const m = String(version ?? "").match(/^(\d+)\.(\d+)\.(\d+)/);
  if (!m) return null;
  const [maj, min] = m.slice(1).map(Number);
  if (maj === 11 && min === 17) return "script";
  if (maj === 11 && (min === 12 || min === 15)) return "documents";
  return null;
}

let lastEvent = null; // the call this hook was started for, so reply() can log a refusal of it
export function readEvent() {
  try {
    return (lastEvent = JSON.parse(fs.readFileSync(0, "utf8") || "{}"));
  } catch {
    return null;
  }
}

export function projectDir(event) {
  return process.env.CLAUDE_PROJECT_DIR || (event && event.cwd) || process.cwd();
}

// The workspace's project settings, through the suite's one reader (lib/settings.mjs): every default
// filled in, checkoutDir resolved (default "main"). Absent, or a file that doesn't parse, means "not a
// suite workspace": hooks that need it stay quiet rather than guess.
export function loadProject(dir) {
  const s = readSettings(dir);
  return s && !s.error ? s : null;
}

export function stateDir(dir) {
  const d = path.join(dir, ".claude", "state");
  fs.mkdirSync(d, { recursive: true });
  return d;
}

// pending: written, not yet through a clean error check. parked: moved out of pending by
// skills/studio-pro-authoring/scripts/park.mjs with a reason; reported, never blocking.
const EMPTY_LEDGER = { pending: {}, parked: {}, writes: [], lastBlock: null, lastCheckId: null, lastCheckAt: null };

export function loadLedger(dir) {
  try {
    return { ...EMPTY_LEDGER, ...JSON.parse(fs.readFileSync(path.join(stateDir(dir), "ledger.json"), "utf8")) };
  } catch {
    return structuredClone(EMPTY_LEDGER);
  }
}

// The pending entries that really owe an error check. A write another hook refused (or one Josh
// is still being asked about) never reached Studio Pro; before-write.mjs runs beside those hooks
// and records it anyway. Filtered here, in memory only: the ledger on disk keeps every entry, so
// a call Josh allows later (after-tool.mjs takes it back) still owes its check.
export function livePending(dir, ledger) {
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

// Tool calls a suite hook refused or asked about (builder-scope.mjs, model-preflight.mjs), by
// tool_use_id, one per line, appended so parallel hooks can't lose each other's lines. A call
// that was asked about and then ran is taken back with a "-<id>" line (after-tool.mjs).
const refusedFile = (dir) => path.join(stateDir(dir), "refused.log");

export function recordRefused(dir, toolUseId) {
  if (toolUseId) try { fs.appendFileSync(refusedFile(dir), `${toolUseId}\n`); } catch {}
}

export function unrecordRefused(dir, toolUseId) {
  if (toolUseId) try { fs.appendFileSync(refusedFile(dir), `-${toolUseId}\n`); } catch {}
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

// The port this workspace's Studio Pro connection really uses: the "mendix" server's URL, by
// Claude Code's precedence: local scope (~/.claude.json, this project's entry), then the
// project's .mcp.json, then user scope (~/.claude.json). null when none defines it.
// ~/.claude.json lives in CLAUDE_CONFIG_DIR when that is set (one folder per account).
export function connectionPort(dir, home = process.env.CLAUDE_CONFIG_DIR || process.env.USERPROFILE || process.env.HOME || "") {
  const portOf = (servers) => {
    const url = servers && servers.mendix && servers.mendix.url;
    try { return url ? Number(new URL(url).port) || null : null; } catch { return null; }
  };
  let user = null;
  try { user = JSON.parse(fs.readFileSync(path.join(home, ".claude.json"), "utf8")); } catch {}
  if (user && user.projects) {
    const want = path.resolve(dir).replace(/\\/g, "/").toLowerCase();
    for (const [k, v] of Object.entries(user.projects)) {
      if (path.resolve(k).replace(/\\/g, "/").toLowerCase() === want) {
        const p = portOf(v && v.mcpServers);
        if (p) return p;
      }
    }
  }
  try {
    const p = portOf(JSON.parse(fs.readFileSync(path.join(dir, ".mcp.json"), "utf8")).mcpServers);
    if (p) return p;
  } catch {}
  return user ? portOf(user.mcpServers) : null;
}

export function saveLedger(dir, ledger) {
  // Keep the write log bounded; it only feeds "writes since your last save".
  ledger.writes = ledger.writes.slice(-500);
  const file = path.join(stateDir(dir), "ledger.json");
  fs.writeFileSync(file + ".tmp", JSON.stringify(ledger, null, 2));
  fs.renameSync(file + ".tmp", file);
}

export const docKey = (name) => String(name || "").trim().toLowerCase();

// Records documents as written and owing an error check (pending), and in the write log. before-write.mjs calls it
// before a connection write is sent.
export function recordWrites(dir, event, docs, now = Date.now()) {
  if (!docs.length) return;
  const ledger = loadLedger(dir);
  docs.forEach((d, i) => {
    // a create named by a binding stands in as "Module.(new Type)" until its answer names it: one entry per create,
    // keyed by this call, so two such creates don't share an entry and another call can't take this one's name
    const k = d.unnamed ? `${docKey(d.name)}#${event.tool_use_id || now}#${i}` : docKey(d.name);
    const prev = ledger.pending[k];
    ledger.pending[k] = {
      name: d.name,
      // two documents under one name (a module's domain model and its module security, on 11.17 where a check takes
      // a type) keep no type: their check then covers every type under that name
      type: prev && prev.type !== d.type ? "" : d.type,
      firstAt: prev ? prev.firstAt : now,
      lastAt: now,
      agentId: event.agent_id || null,
      toolUseIds: [...(prev && Array.isArray(prev.toolUseIds) ? prev.toolUseIds : []), event.tool_use_id].filter(Boolean).slice(-50),
    };
    ledger.writes.push({ at: now, name: d.name, toolUseId: event.tool_use_id || null });
  });
  saveLedger(dir, ledger);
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
  if (!writes.length) return;
  const ledger = loadLedger(dir);
  for (const w of writes) ledger.writes.push({ at: now, name: w.name, toolUseId: event.tool_use_id || null, logOnly: true });
  saveLedger(dir, ledger);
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
// "Does a write save itself?")? Only the tested versions answer true: 11.12.6 and 11.15.x (disk matches the model after
// every write). false for 11.12 before 11.12.6 (on 11.12.2 a create reaches disk but the updates after it wait for a save,
// SPB-055; that explains the earlier mixed notes). null for every other version (untested: 11.12.7+, 11.13,
// 11.14, 11.16+, 12.x, 10.x) and when the version isn't set or can't be read. Anything but true keeps the save note.
export function writesSaveThemselves(version) {
  const m = String(version ?? "").match(/^(\d+)\.(\d+)\.(\d+)/);
  if (!m) return null;
  const [maj, min, patch] = m.slice(1).map(Number);
  if (maj === 11 && (min === 15 || min === 17)) return true; // 11.17: create and update both on disk (SPB-066 probe)
  if (maj === 11 && min === 12) return patch === 6 ? true : patch < 6 ? false : null;
  return null;
}

// The argument shape ped_check_errors takes on this Studio Pro (11.17: "script", where the check is the script command
// check-errors through lisp_run_script): "filters" on 11.15.x
// (`filters.documentNamePrefix`, `{}` checks the whole app), "documents" on 11.12.x (`documents: [{documentType,
// documentName}]` required; no whole-module or whole-app check). null when the version isn't set or is one neither
// shape was tested on (11.13, 11.14, 11.16 and later, 12.x, 10.x): read the tool's own input schema then. Like
// writesSaveThemselves, only tested versions get an answer.
export function errorCheckShape(version) {
  const m = String(version ?? "").match(/^(\d+)\.(\d+)\.(\d+)/);
  if (!m) return null;
  const [maj, min] = m.slice(1).map(Number);
  if (maj === 11 && min === 17) return "script";
  if (maj === 11 && min === 15) return "filters";
  if (maj === 11 && min === 12) return "documents";
  return null;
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
    filters: docs.map((d) => JSON.stringify({ filters: { documentNamePrefix: d.name } })),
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

// A pre-write part's answer ({ decision?, reason?, context? }) as the hook's reply. A deny or an ask is recorded
// as refused, so the write owes no error check until it lands (after-tool.mjs takes an allowed ask back).
export function answer(dir, event, d) {
  if (!d) return;
  if (d.decision === "deny" || d.decision === "ask") recordRefused(dir, event.tool_use_id);
  const out = { hookEventName: "PreToolUse" };
  if (d.decision) Object.assign(out, { permissionDecision: d.decision, permissionDecisionReason: d.reason });
  if (d.context) out.additionalContext = d.context;
  reply({ hookSpecificOutput: out });
}

// True when the module at `metaUrl` is the script node was started with (a part run on its own, as the tests do).
export function isMain(metaUrl) {
  return !!process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(metaUrl).toLowerCase();
}
