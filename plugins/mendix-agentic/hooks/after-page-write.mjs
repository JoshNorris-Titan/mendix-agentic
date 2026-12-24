// PostToolUse / PostToolUseFailure on pg_patch_page and lisp_run_script (a script that changes no page ends here at once).
// Re-reads each page the call changed and compares it with the before-record model-preflight.mjs kept, reporting what the
// write lost that the error check can't see: widgets gone, captions and bindings gone, actions changed (so who can see a
// button may have changed), sections reordered, styling gone, and design properties stripped inside a Data grid 2, which
// only Josh can set back by hand.
//
// A failed (timed-out) write can still land, and a script's commands before the failed one stay, so those are compared too.
import fs from "node:fs";
import path from "node:path";
import { readEvent, projectDir, loadProject, stateDir, reply, pagesChanged, SCRIPTS } from "./lib.mjs";

const event = readEvent();
if (!event) process.exit(0);
const { pages } = pagesChanged(event.tool_name, event.tool_input);
if (!pages.length) process.exit(0);
const dir = projectDir(event);
const project = loadProject(dir);
if (!project) process.exit(0);
const eventName = event.hook_event_name || "PostToolUse";
const GUARD = path.join(SCRIPTS, "page-guard.mjs");
const said = [];
const done = () => {
  if (said.length) reply({ hookSpecificOutput: { hookEventName: eventName, additionalContext: said.join("\n") } });
  process.exit(0);
};

// this call's before-record of a page, or null (a new page, or one that couldn't be read: nothing to compare)
function recordOf(name) {
  const pagesDir = path.join(stateDir(dir), "pages", name);
  try {
    for (const f of fs.readdirSync(pagesDir).filter((x) => x.endsWith(".json") && !x.endsWith(".after.json")).sort().reverse()) {
      const file = path.join(pagesDir, f), record = JSON.parse(fs.readFileSync(file, "utf8"));
      if (!event.tool_use_id || !record.toolUseId || record.toolUseId === event.tool_use_id) return record.before ? { file, record } : null;
    }
  } catch {}
  return null;
}
const todo = pages.map((p) => ({ ...p, ...recordOf(p.name) })).filter((p) => p.record);
if (!todo.length) process.exit(0);

const { connect } = await import("../skills/studio-pro-authoring/scripts/lib/mcp.mjs");
const { extractFacts, compareFacts } = await import("../skills/studio-pro-authoring/scripts/lib/page-facts.mjs");
const unread = ({ name, file }, why) => said.push(`The page check after this write ${why} ${name}. Re-read it yourself and compare with ${file} (page-guard.mjs check) before going on.`);

// One deadline for all the re-reads, under the hook's 60 s limit, so Claude always hears something.
let at = 0;
setTimeout(() => { for (const p of todo.slice(at)) unread(p, "ran out of time re-reading"); done(); }, 45000).unref();

let mcp = null;
for (; at < todo.length; at++) {
  const page = todo[at], { name, file, record } = page, [moduleName, pageName] = name.split(".");
  let after;
  try {
    mcp ??= await connect(project.mcpPort, { timeoutMs: 20000 });
    after = JSON.parse(await mcp.call("pg_read_page", { moduleName, pageName, depth: 200 }));
  } catch (e) {
    const why = e.message.split("\n")[0];
    if (page.deleted && /not found|does not exist|could not find/i.test(e.message)) said.push(`${name} is gone, as this write asked. What it held is kept in ${file}.`);
    else unread(page, `could not re-read (${why})`);
    continue;
  }
  try { fs.writeFileSync(file.replace(/\.json$/, ".after.json"), JSON.stringify(after)); } catch {}

  const findings = compareFacts(extractFacts(record.before), extractFacts(after));
  if (!findings.length) continue;
  const grid = findings.filter((f) => f.kind === "GRID-STYLE");
  const rest = findings.filter((f) => f.kind !== "GRID-STYLE");
  said.push(`Page check on ${name} after this write: ${findings.length} change(s) the error check can't see. Each one must be what the change intended; anything else is damage to repair now.`);
  for (const f of rest) said.push(`- ${f.kind}: ${f.text}`);
  if (grid.length) {
    said.push("Stripped inside a data grid (the connection can't write these back; they go on Josh's list to set by hand in Studio Pro, reported in the build report):");
    for (const f of grid) said.push(`- ${f.text}`);
  }
  said.push(`Before-value record: ${file}. To put the page back exactly: node "${GUARD}" revert "${file}" prints the pg_patch_page call.`);
}
done();
