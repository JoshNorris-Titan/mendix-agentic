// Shared helpers for the mendix-agentic hooks.
//
// Every hook reads one JSON event on stdin and answers on stdout. State lives in
// <workspace>/.claude/state/, which the workspace .gitignore excludes, so the auto-push
// never commits it.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readSettings } from "../lib/settings.mjs";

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

function liveWrites(dir, ledger) {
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

// The mirror's port (SPB-151). `npm run port -- <Page> --apply …` writes a page into the live model from
// a Node script, over its own connection, so the hooks keyed on the mendix tools never see it. The
// shell hooks call this to treat that command as the page write it is. Returns null for anything else:
// a dry run (no --apply), `port:report`, or a command that only mentions the port.
// { page: the page argument as typed, mcpPort: the port it was pointed at (--port, MIRROR_MCP_PORT) or null }
const SHELL_TOOLS = new Set(["Bash", "PowerShell"]);
const PORT_VALUED = new Set(["--tsx", "--fresh", "--donor", "--rename", "--mode", "--out", "--instance", "--port", "--frozen-ok", "--prefix", "-C", "--workspace", "-w"]);

function shellWords(command) {
  // Words, honouring quotes; the operators that end a command (; & | && || newline) are words of their own.
  const out = [];
  let cur = null;
  let q = null;
  const s = String(command || "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === q) q = null;
      else cur += c;
      continue;
    }
    if (c === '"' || c === "'") { q = c; cur = cur ?? ""; continue; }
    if (/\s/.test(c) && c !== "\n") { if (cur !== null) out.push(cur); cur = null; continue; }
    if (c === "\n" || c === ";" || c === "&" || c === "|") {
      if (cur !== null) out.push(cur);
      cur = null;
      out.push(";");
      continue;
    }
    cur = (cur ?? "") + c;
  }
  if (cur !== null) out.push(cur);
  return out;
}

export function portWrite(toolName, input) {
  if (!SHELL_TOOLS.has(String(toolName || ""))) return null;
  const command = String((input && input.command) || "");
  if (!/port/i.test(command) || !/--apply\b/.test(command)) return null;
  const words = shellWords(command);
  const segments = [[]];
  for (const w of words) w === ";" ? segments.push([]) : segments[segments.length - 1].push(w);
  for (const seg of segments) {
    let at = -1;
    for (let i = 0; i < seg.length; i++) {
      const base = seg[i].replace(/\\/g, "/").split("/").pop().toLowerCase();
      // `npm run port`, `npm run-script port`, `pnpm run port`, `npm.cmd run port`
      if ((seg[i] === "run" || seg[i] === "run-script") && seg[i + 1] === "port" && seg.slice(0, i).some((x) => /^(npm|pnpm|yarn)(\.cmd|\.ps1)?$/i.test(x.replace(/\\/g, "/").split("/").pop()))) { at = i + 2; break; }
      // `node --import tsx scripts/port.mjs`, `npx tsx scripts/port.mjs`
      if (base === "port.mjs") { at = i + 1; break; }
    }
    if (at < 0) continue;
    const args = seg.slice(at);
    if (!args.includes("--apply")) continue;
    let page = null;
    let port = null;
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === "--") continue;
      if (PORT_VALUED.has(a)) {
        if (a === "--port") port = Number(args[i + 1]) || null;
        i++;
        continue;
      }
      if (a.startsWith("-")) continue;
      if (page === null) page = a;
    }
    const env = command.match(/MIRROR_MCP_PORT\s*=\s*["']?(\d+)/);
    return { page, mcpPort: port ?? (env ? Number(env[1]) : Number(process.env.MIRROR_MCP_PORT) || null) };
  }
  return null;
}

// The port takes a page as `Module.Page` or by its bare name (the mirror's registry, src/pages/registry.ts →
// findPage). The ledger and the error check need the qualified name: a bare one is looked up among the
// mirror's pulled pages (fixtures/model/<Module.Page>.json). null when it can't be told.
export function portPageName(arg, project) {
  if (!arg) return null;
  if (arg.includes(".")) return arg;
  const dir = project && project.mirrorDir ? path.join(project.mirrorDir, "fixtures", "model") : null;
  if (!dir) return null;
  let hits = [];
  try {
    hits = fs.readdirSync(dir)
      .filter((f) => f.toLowerCase().endsWith(".json"))
      .map((f) => f.slice(0, -5))
      .filter((n) => n.includes(".") && n.slice(n.indexOf(".") + 1).toLowerCase() === arg.toLowerCase());
  } catch {}
  return hits.length === 1 ? hits[0] : null;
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

// Does a connection write save itself on this Studio Pro version (studio-pro-authoring/reference/tested-limits.md,
// "Does a write save itself?")? Only the tested versions answer true: 11.12.6 and 11.15.x (disk matches the model after
// every write). false for 11.12 before 11.12.6 (11.12.2's evidence is mixed: Titan Time's notes say writes waited for
// Ctrl+S, the WebCoQuote proof copy's say they reached disk). null for every other version (untested: 11.12.7+, 11.13,
// 11.14, 11.16+, 12.x, 10.x) and when the version isn't set or can't be read. Anything but true keeps the save note.
export function writesSaveThemselves(version) {
  const m = String(version ?? "").match(/^(\d+)\.(\d+)\.(\d+)/);
  if (!m) return null;
  const [maj, min, patch] = m.slice(1).map(Number);
  if (maj === 11 && min === 15) return true;
  if (maj === 11 && min === 12) return patch === 6 ? true : patch < 6 ? false : null;
  return null;
}

export function summary(dir, project) {
  const ledger = loadLedger(dir);
  const pending = Object.values(livePending(dir, ledger)).map((p) => p.name);
  // On a version whose writes save themselves nothing is ever "live but not on disk" (SPB-161): the .mpr's own
  // time need not move on a write (a module or document lands under mprcontents/), so the save-time test misfires.
  if (writesSaveThemselves(project && project.studioProVersion) === true) return { pending, unsavedNames: null };
  const saved = lastSaveTime(project);
  const unsaved = saved == null ? null : liveWrites(dir, ledger).filter((w) => w.at > saved);
  const unsavedNames = unsaved == null ? null : [...new Set(unsaved.map((w) => w.name))];
  return { pending, unsavedNames };
}

export function reply(obj) {
  process.stdout.write(JSON.stringify(obj));
}
