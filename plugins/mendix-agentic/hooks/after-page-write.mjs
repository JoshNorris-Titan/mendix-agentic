// PostToolUse / PostToolUseFailure on pg_patch_page. Re-reads the page and compares it with the
// before-record model-preflight.mjs kept, reporting what the write lost that the error check
// can't see: widgets gone, captions and bindings gone, actions changed (so who can see a
// button may have changed), sections reordered, styling gone, and design properties stripped
// inside a Data grid 2, which only Josh can set back by hand.
//
// A failed (timed-out) write can still land, so it is compared too.
import fs from "node:fs";
import path from "node:path";
import { readEvent, projectDir, loadProject, stateDir, reply, SCRIPTS } from "./lib.mjs";
import { connect } from "../skills/studio-pro-authoring/scripts/lib/mcp.mjs";
import { extractFacts, compareFacts } from "../skills/studio-pro-authoring/scripts/lib/page-facts.mjs";

const event = readEvent();
if (!event) process.exit(0);
const dir = projectDir(event);
const project = loadProject(dir);
if (!project || (project.preflight && project.preflight.enabled === false)) process.exit(0);
const input = event.tool_input || {};
if (!input.moduleName || !input.pageName) process.exit(0);
const name = `${input.moduleName}.${input.pageName}`;
const eventName = event.hook_event_name || "PostToolUse";
const say = (text) => reply({ hookSpecificOutput: { hookEventName: eventName, additionalContext: text } });

const pagesDir = path.join(stateDir(dir), "pages", name);
let file = null;
let record = null;
try {
  const files = fs.readdirSync(pagesDir).filter((f) => f.endsWith(".json") && !f.endsWith(".after.json")).sort().reverse();
  for (const f of files) {
    const r = JSON.parse(fs.readFileSync(path.join(pagesDir, f), "utf8"));
    if (!event.tool_use_id || !r.toolUseId || r.toolUseId === event.tool_use_id) { file = path.join(pagesDir, f); record = r; break; }
  }
} catch {}
if (!record || !record.before) process.exit(0); // a new page, or no before-record: nothing to compare

// One deadline for the whole re-read, under the hook's 60 s limit, so Claude always hears something.
setTimeout(() => {
  say(`The page check after this write ran out of time re-reading ${name}. Re-read it yourself and compare with ${file} (page-guard.mjs check) before going on.`);
  process.exit(0);
}, 45000).unref();

let after;
try {
  const mcp = await connect(project.mcpPort, { timeoutMs: 20000 });
  after = JSON.parse(await mcp.call("pg_read_page", { moduleName: input.moduleName, pageName: input.pageName, depth: 200 }));
} catch (e) {
  say(`The page check after this write could not re-read ${name} (${e.message.split("\n")[0]}). Re-read it yourself and compare with ${file} (page-guard.mjs check) before going on.`);
  process.exit(0);
}
try { fs.writeFileSync(file.replace(/\.json$/, ".after.json"), JSON.stringify(after)); } catch {}

const findings = compareFacts(extractFacts(record.before), extractFacts(after));
if (!findings.length) process.exit(0);
const grid = findings.filter((f) => f.kind === "GRID-STYLE");
const rest = findings.filter((f) => f.kind !== "GRID-STYLE");
const lines = [`Page check on ${name} after this write: ${findings.length} change(s) the error check can't see. Each one must be what the change intended; anything else is damage to repair now.`];
for (const f of rest) lines.push(`- ${f.kind}: ${f.text}`);
if (grid.length) {
  lines.push("Stripped inside a data grid (the connection can't write these back; they go on Josh's list to set by hand in Studio Pro, reported in the build report):");
  for (const f of grid) lines.push(`- ${f.text}`);
}
lines.push(`Before-value record: ${file}. To put the page back exactly: node "${path.join(SCRIPTS, "page-guard.mjs")}" revert "${file}" prints the pg_patch_page call.`);
say(lines.join("\n"));
process.exit(0);
