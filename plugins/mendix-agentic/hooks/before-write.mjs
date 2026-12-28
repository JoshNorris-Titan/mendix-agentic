// Part of pre-write.mjs (PreToolUse on Studio Pro write tools); runs on its own too, for the tests.
//
// 1. Records the documents this write touches in the ledger BEFORE the write is sent (a project-level update, with no
//    document name, in the write log only: it owes no error check, but it can wait for a save). A
//    write that hits the 30 s connection timeout reports as a failure but still lands, so
//    recording only after success would miss exactly the risky case.
// 2. Takes a restore point of the Mendix checkout with `git stash create`, which captures
//    the .mpr and mprcontents/ in one commit object without touching the working tree.
//    It covers the last SAVED state only; unsaved Studio Pro edits are not on disk.
//
// Never blocks the write: every failure here is logged and the tool call goes ahead. recordWrite returns what Claude must be
// told then: a write that couldn't be recorded at all (SPB-329).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { readEvent, projectDir, loadProject, stateDir, documentsWritten, recordWrites, projectLevelWrites, recordLogOnly, isMain, isModelWrite, handlerWrites, wholeAppHow, MCP_PREFIX } from "./lib.mjs";

export function recordWrite(event) {
  const toolName = String(event.tool_name || "");
  if (!toolName.startsWith(MCP_PREFIX)) return;
  // Studio Pro 11.17: a script that only reads gets no restore point and owes no check
  if (toolName.endsWith("lisp_run_script") && !isModelWrite(toolName, event.tool_input)) return;
  const dir = projectDir(event), project = loadProject(dir);
  // a handler that changes nothing in the app (lib/handlers.mjs) gets neither, too
  if (toolName.endsWith("execute_handler") && !handlerWrites(event.tool_input && event.tool_input.name)) return;
  const now = Date.now(); let note;
  try {
    recordWrites(dir, event, documentsWritten(toolName, event.tool_input), now);
    // a project-level update (no documentName): in the write log only, owing no check (SPB-075)
    recordLogOnly(dir, event, projectLevelWrites(toolName, event.tool_input), now);
  } catch (e) {
    process.stderr.write(`before-write: ledger not updated (${e.message})\n`);
    const how = wholeAppHow(project?.studioProVersion);
    note = `This write couldn't be put in the list of what still owes an error check (.claude/state/ledger.json: ${e.message}), so nothing will ask for its check. The whole app owes one: ${how ? `${how}. Do that` : "run the error check over all of it"} before you finish, and fix what it reports.`;
  }

  if (!project) return note;
  let line;
  try {
    const sha = execFileSync("git", ["-C", project.checkoutDir, "stash", "create"], { encoding: "utf8", timeout: 20000 }).trim();
    line = sha
      ? `${new Date(now).toISOString()}\t${sha}\t${toolName}\trestore: git -C "${project.checkoutDir}" checkout ${sha} -- *.mpr mprcontents/`
      : `${new Date(now).toISOString()}\t(clean)\t${toolName}\tworking tree matches HEAD`;
  } catch (e) {
    line = `${new Date(now).toISOString()}\t(failed)\t${toolName}\t${e.message.split("\n")[0]}`;
  }
  try {
    fs.appendFileSync(path.join(stateDir(dir), "checkpoints.log"), line + "\n");
  } catch {}
  return note;
}

if (isMain(import.meta.url)) {
  const event = readEvent();
  if (event) recordWrite(event);
  process.exit(0);
}
