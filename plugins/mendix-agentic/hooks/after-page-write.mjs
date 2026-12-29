// PostToolUse / PostToolUseFailure on pg_patch_page, ped_update_document and lisp_run_script (a call that changes no page ends
// here at once).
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
const { noSuchPage, notCompared, pageFindings, readOwnFor, renamedTo } = await import("../skills/studio-pro-authoring/scripts/lib/page-own.mjs");
const { titleCalls, withWords } = await import("../skills/studio-pro-authoring/scripts/lib/page-title.mjs");
const unread = ({ name, file }, why) => said.push(`The page check after this write ${why} ${name}. Re-read it yourself and compare with ${file} (page-guard.mjs check) before going on.`);

// One deadline for all the re-reads, under the hook's 60 s limit, so Claude always hears something.
let at = 0;
setTimeout(() => { for (const p of todo.slice(at)) unread(p, "ran out of time re-reading"); if (todo.length > 10) said.push(`This script changed ${todo.length} pages, more than the check can re-read in its time: send at most 10 in one script.`); done(); }, 45000).unref();

let mcp = null;
for (; at < todo.length; at++) {
  const page = todo[at], { name, file, record } = page, [moduleName, pageName] = name.split(".");
  const keep = (o) => { try { fs.writeFileSync(file.replace(/\.json$/, ".after.json"), JSON.stringify(o)); } catch {} };
  let after, own = null, raw = "", renamed = null;
  try {
    mcp ??= await connect(project.mcpPort, { timeoutMs: 20000 });
    const read = async (n) => { raw = await mcp.call("pg_read_page", { moduleName, pageName: n, depth: 200 }); return raw; };
    await read(pageName);
    if (!page.deleted && record.own && noSuchPage(raw) && (renamed = await renamedTo(mcp, record))) await read(renamed.split(".")[1]);
    after = JSON.parse(raw);
  } catch (e) {
    const why = (raw || e.message).split("\n")[0].slice(0, 300), gone = noSuchPage(raw || e.message);
    if (gone && page.deleted) { keep({ deleted: true }); said.push(`${name} is gone, as this write asked. What it held is kept in ${file}; node "${GUARD}" revert "${file}" says how to bring it back.`); }
    else if (gone) said.push(`${name} isn't there any more after this write, which didn't delete it: it may have been renamed. What it held is kept in ${file}. Find the page (find-document) before going on.`);
    else unread(page, `could not re-read (${why})`);
    continue;
  }
  if (record.own) {
    try { own = await readOwnFor(mcp, renamed ?? name); } catch (e) { said.push(`${name}: its own settings that pg_read_page leaves out (name, address, documentation) could not be re-read (${e.message.split("\n")[0]}). Read them yourself: ${!record.own.$id ? `ped_read_document on ${renamed ?? name}` : `(read (Pages$Page ${renamed ?? name} :depth 1))`}.`); }
  }
  keep({ page: after, own, ...(renamed ? { renamed } : {}) });
  if (renamed) said.push(`This write renamed ${name} to ${renamed}. Studio Pro changes a button that opens the page with it; tests and documents that name the page are yours to change.`);

  // pg_patch_page took the title's other languages along (up to 11.15): the calls that put them back, whatever else the write was for.
  // New words the write gave the title stay, in the language whose words it replaced
  const lost = record.patches && own && typeof after.title === "string" ? titleCalls(name, withWords(record.own.title, record.before.title, after.title), own.title, { texts: false }) : [];
  if (lost.length) said.push(`This write left the title of ${name} in one language, as any pg_patch_page does up to Studio Pro 11.15. Put the others back now, with ped_update_document, one call at a time and in this order (a later pg_patch_page on the page takes them again, so do it last):`, ...lost.map((c) => JSON.stringify(c)));
  if (notCompared(record).length) said.push(`This write named ${notCompared(record).join(", ")} on ${name}, which isn't among what is kept and compared: read it back yourself.`);

  const findings = pageFindings(record.before, record.own, after, own);
  if (!findings.length) continue;
  const grid = findings.filter((f) => f.kind === "GRID-STYLE");
  const rest = findings.filter((f) => f.kind !== "GRID-STYLE");
  said.push(`Page check on ${name} after this write: ${findings.length} change(s) the error check can't see. Each one must be what the change intended; anything else is damage to repair now.`);
  for (const f of rest) said.push(`- ${f.kind}: ${f.text}`);
  if (grid.length) {
    said.push("Stripped inside a data grid (the connection can't write these back; they go on Josh's list to set by hand in Studio Pro, reported in the build report):");
    for (const f of grid) said.push(`- ${f.text}`);
  }
  said.push(`Before-value record: ${file}. To put the page back: node "${GUARD}" revert "${file}" prints what to send.`);
}
done();
