// Shared helpers for the mendix-agentic hooks.
//
// Every hook reads one JSON event on stdin and answers on stdout. State lives in
// <workspace>/.claude/state/, which the workspace .gitignore excludes, so the auto-push
// never commits it.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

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
]);

export function readEvent() {
  try {
    return JSON.parse(fs.readFileSync(0, "utf8") || "{}");
  } catch {
    return null;
  }
}

export function projectDir(event) {
  return process.env.CLAUDE_PROJECT_DIR || (event && event.cwd) || process.cwd();
}

// The workspace's project file. Absent means "not a starter workspace": hooks that need
// it stay quiet rather than guess.
export function loadProject(dir) {
  const file = path.join(dir, ".claude", "mendix-project.json");
  try {
    const cfg = JSON.parse(fs.readFileSync(file, "utf8"));
    cfg.checkoutDir = path.resolve(dir, cfg.checkout || "app");
    return cfg;
  } catch {
    return null;
  }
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
  let l;
  try {
    l = { ...EMPTY_LEDGER, ...JSON.parse(fs.readFileSync(path.join(stateDir(dir), "ledger.json"), "utf8")) };
  } catch {
    return structuredClone(EMPTY_LEDGER);
  }
  // A write another hook refused never reached Studio Pro. before-write.mjs runs beside those
  // hooks and records it anyway, so drop what only refused calls put there.
  const refused = loadRefused(dir);
  if (refused.size) {
    for (const [k, p] of Object.entries(l.pending)) {
      if (Array.isArray(p.toolUseIds) && p.toolUseIds.length && p.toolUseIds.every((id) => refused.has(id))) delete l.pending[k];
    }
    l.writes = l.writes.filter((w) => !w.toolUseId || !refused.has(w.toolUseId));
  }
  return l;
}

// Tool calls a suite hook refused (builder-scope.mjs, model-preflight.mjs), by tool_use_id.
export function recordRefused(dir, toolUseId) {
  if (!toolUseId) return;
  const file = path.join(stateDir(dir), "refused.json");
  let ids = [];
  try { ids = JSON.parse(fs.readFileSync(file, "utf8")); } catch {}
  ids.push(toolUseId);
  try { fs.writeFileSync(file, JSON.stringify(ids.slice(-200))); } catch {}
}

function loadRefused(dir) {
  try { return new Set(JSON.parse(fs.readFileSync(path.join(stateDir(dir), "refused.json"), "utf8"))); } catch { return new Set(); }
}

export function saveLedger(dir, ledger) {
  // Keep the write log bounded; it only feeds "writes since your last save".
  ledger.writes = ledger.writes.slice(-500);
  const file = path.join(stateDir(dir), "ledger.json");
  fs.writeFileSync(file + ".tmp", JSON.stringify(ledger, null, 2));
  fs.renameSync(file + ".tmp", file);
}

export const docKey = (name) => String(name || "").trim().toLowerCase();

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
  }
  return out.filter((d) => d.name && !String(d.name).startsWith("undefined"));
}

// Last time the user saved in Studio Pro, read from the .mpr file's modified time.
export function lastSaveTime(project) {
  if (!project) return null;
  try {
    const mpr = project.mpr
      ? path.join(project.checkoutDir, project.mpr)
      : fs.readdirSync(project.checkoutDir).filter((n) => n.toLowerCase().endsWith(".mpr")).map((n) => path.join(project.checkoutDir, n))[0];
    return mpr ? fs.statSync(mpr).mtimeMs : null;
  } catch {
    return null;
  }
}

export function summary(dir, project) {
  const ledger = loadLedger(dir);
  const pending = Object.values(ledger.pending).map((p) => p.name);
  const saved = lastSaveTime(project);
  const unsaved = saved == null ? null : ledger.writes.filter((w) => w.at > saved);
  const unsavedNames = unsaved == null ? null : [...new Set(unsaved.map((w) => w.name))];
  return { pending, unsavedNames };
}

export function reply(obj) {
  process.stdout.write(JSON.stringify(obj));
}
