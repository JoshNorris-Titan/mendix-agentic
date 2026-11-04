// PreToolUse on Studio Pro write tools. Two jobs, both read-only:
//
// 1. Once per session (again if Studio Pro restarts), before the first write:
//    - prove which app the connection is serving, from outside the app
//      (studio-pro-authoring/scripts/lib/app-identity.mjs). A port served by a Studio Pro
//      that has another app open is denied.
//    - check the checkout is the current version of the app (lib/checkout.mjs). Behind the
//      server: denied, or a warning when the project sets "preflight": { "whenBehind": "warn" }.
//      Server unreachable: Josh is asked once.
// 2. Before every page write (pg_patch_page): read the page and keep it as the before-value
//    record in .claude/state/pages/, with who could see each widget in the last build. Undo in
//    Studio Pro does not cover a connection write, so this record is the way back.
//    after-page-write.mjs compares against it once the write is done.
//
// Set "preflight": { "enabled": false } to switch both off.
import fs from "node:fs";
import path from "node:path";
import { readEvent, projectDir, loadProject, stateDir, reply, recordRefused, MCP_PREFIX, SCRIPTS } from "./lib.mjs";
import { proveApp, lockOwner } from "../skills/studio-pro-authoring/scripts/lib/app-identity.mjs";
import { checkoutCurrent, whenBehind, describe } from "../skills/studio-pro-authoring/scripts/lib/checkout.mjs";
import { connect } from "../skills/studio-pro-authoring/scripts/lib/mcp.mjs";
import { extractFacts, gridStyling } from "../skills/studio-pro-authoring/scripts/lib/page-facts.mjs";
import { scanGates, buildTime } from "../skills/studio-pro-authoring/scripts/lib/role-gates.mjs";

const event = readEvent();
if (!event) process.exit(0);
const dir = projectDir(event);
const project = loadProject(dir);
if (!project || (project.preflight && project.preflight.enabled === false)) process.exit(0);
const tool = String(event.tool_name || "").replace(MCP_PREFIX, "");
const input = event.tool_input || {};
const session = event.session_id || "none";

const decide = (decision, reason, context) => {
  if (decision === "deny") recordRefused(dir, event.tool_use_id);
  reply({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: decision, permissionDecisionReason: reason, ...(context ? { additionalContext: context } : {}) } });
};

const stateFile = path.join(stateDir(dir), "preflight.json");
let state = {};
try { state = JSON.parse(fs.readFileSync(stateFile, "utf8")); } catch {}
const save = () => { try { fs.writeFileSync(stateFile, JSON.stringify(state, null, 2)); } catch {} };

let mcp = null;
const client = async () => {
  if (!mcp && project.mcpPort) mcp = await connect(project.mcpPort);
  return mcp;
};

const notes = [];
const lockPid = lockOwner(project.checkoutDir, project.mpr);
if (state.session !== session || state.lockPid !== lockPid || !state.proven) {
  const id = project.identity || {};
  const needsMcp = (Array.isArray(id.modules) && id.modules.length) || (id.marker && id.marker.path);
  let conn = null;
  if (needsMcp) { try { conn = await client(); } catch {} }
  const proof = await proveApp(project, { mcp: conn });
  if (proof.status === "wrong") {
    decide("deny", `This connection is not ${project.name || "this workspace's app"}:\n${proof.lines.join("\n")}\nOpen the right app in Studio Pro (or fix mcpPort in .claude/mendix-project.json) before writing. Check with: node "${path.join(SCRIPTS, "which-app.mjs")}"`);
    process.exit(0);
  }
  if (proof.status === "unknown") notes.push(`Which app the connection serves is not fully proven: ${proof.lines.filter((l) => !l.startsWith("ok")).join("; ")}.`);

  const cur = checkoutCurrent(project.checkoutDir, { timeout: 25000 });
  if (cur.status === "behind") {
    if (whenBehind(project) === "stop") {
      decide("deny", `${describe(cur)}\nStop and tell Josh (# Next Steps): he updates from Studio Pro, then the write is retried. A project that only wants a warning sets "preflight": { "whenBehind": "warn" }.`);
      process.exit(0);
    }
    notes.push(`Warning: ${describe(cur)} (this project only warns). Say so in the build report.`);
  } else if (cur.status === "unreachable" && state.askedUnreachable !== session) {
    state = { ...state, askedUnreachable: session };
    save();
    decide("ask", `The checkout is not proven current: ${cur.detail || "the server couldn't be asked"}. Write anyway?`);
    process.exit(0);
  } else if (cur.status === "unreachable") {
    notes.push(`Josh allowed writing to a checkout not proven current (${cur.detail}). Say so in the build report.`);
  }
  state = { ...state, session, lockPid, proven: proof.status, current: cur.status, at: new Date().toISOString(), lines: [...proof.lines, describe(cur)] };
  save();
}

if (tool === "pg_patch_page" && input.moduleName && input.pageName) {
  const name = `${input.moduleName}.${input.pageName}`;
  const pagesDir = path.join(stateDir(dir), "pages", name);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const record = { page: name, at: new Date().toISOString(), toolUseId: event.tool_use_id || null, patches: input.patches || [], before: null, beforeError: null };
  try {
    const conn = await client();
    const text = await conn.call("pg_read_page", { moduleName: input.moduleName, pageName: input.pageName, depth: 200 });
    if (/^(ERROR|Error)/.test(text) || /not found|does not exist/i.test(text.slice(0, 200))) record.beforeError = text.slice(0, 300);
    else record.before = JSON.parse(text);
  } catch (e) {
    record.beforeError = e.message.split("\n")[0];
  }
  const built = buildTime(project.checkoutDir);
  record.build = { at: built ? new Date(built).toISOString() : null, gates: built ? scanGates(project.checkoutDir, [name])[name] : null };
  try {
    fs.mkdirSync(pagesDir, { recursive: true });
    fs.writeFileSync(path.join(pagesDir, `${stamp}.json`), JSON.stringify(record));
  } catch (e) {
    notes.push(`The before-record of ${name} could not be written (${e.message}).`);
  }
  if (record.before) {
    const grid = gridStyling(extractFacts(record.before));
    if (grid.length) {
      notes.push(`${name} has a Data grid 2 with design properties inside its columns, which any write to this page can strip and the connection can't write back: ${grid.map((g) => `${g.widget} {${Object.entries(g.designProperties).map(([k, v]) => `${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`).join(", ")}}`).join("; ")}. After the write, any of these that are gone go on Josh's list to set by hand.`);
    }
  } else if (record.beforeError && !/not found|does not exist|unknown/i.test(record.beforeError)) {
    notes.push(`No before-record of ${name}: the page could not be read (${record.beforeError}). A revert of this write will need git.`);
  }
}

if (notes.length) reply({ hookSpecificOutput: { hookEventName: "PreToolUse", additionalContext: notes.join(" ") } });
process.exit(0);
