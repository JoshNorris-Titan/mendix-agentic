// PreToolUse on Studio Pro write tools.
//
// 1. Records the documents this write touches in the ledger BEFORE the write is sent. A
//    write that hits the 30 s connection timeout reports as a failure but still lands, so
//    recording only after success would miss exactly the risky case.
// 2. Takes a restore point of the Mendix checkout with `git stash create`, which captures
//    the .mpr and mprcontents/ in one commit object without touching the working tree.
//    It covers the last SAVED state only; unsaved Studio Pro edits are not on disk.
//
// Never blocks the write: every failure here is logged and the tool call goes ahead.
import { hookEvent } from "./shell-gate.mjs";

const event = hookEvent();
const { execFileSync } = await import("node:child_process");
const { default: fs } = await import("node:fs");
const { default: path } = await import("node:path");
const { projectDir, loadProject, stateDir, documentsWritten, recordWrites } = await import("./lib.mjs");
const dir = projectDir(event);
const now = Date.now();

// A write the naming check refuses never reaches Studio Pro, so it must not leave an
// unchecked ledger entry behind (the naming hook runs separately and denies it).
let refusedByNaming = false;
try {
  const { checkNaming, projectRules } = await import("./naming-check.mjs");
  const rules = projectRules(loadProject(dir));
  refusedByNaming = !!rules && checkNaming(String(event.tool_name || ""), event.tool_input, rules).length > 0;
} catch {}
try {
  recordWrites(dir, event, refusedByNaming ? [] : documentsWritten(event.tool_name || "", event.tool_input), now);
} catch (e) {
  process.stderr.write(`before-write: ledger not updated (${e.message})\n`);
}

// execute_handler is matched only so a Marketplace install gets a restore point; other
// handlers change nothing in the checkout.
const isHandler = String(event.tool_name || "").endsWith("execute_handler");
const isInstall = isHandler && String((event.tool_input && event.tool_input.name) || "").toLowerCase() === "install_marketplace_module";
const project = (isHandler && !isInstall) || refusedByNaming ? null : loadProject(dir);
const label = event.tool_name;
if (project) {
  let line;
  try {
    const sha = execFileSync("git", ["-C", project.checkoutDir, "stash", "create"], { encoding: "utf8", timeout: 20000 }).trim();
    line = sha
      ? `${new Date(now).toISOString()}\t${sha}\t${label}\trestore: git -C "${project.checkoutDir}" checkout ${sha} -- *.mpr mprcontents/`
      : `${new Date(now).toISOString()}\t(clean)\t${label}\tworking tree matches HEAD`;
  } catch (e) {
    line = `${new Date(now).toISOString()}\t(failed)\t${label}\t${e.message.split("\n")[0]}`;
  }
  try {
    fs.appendFileSync(path.join(stateDir(dir), "checkpoints.log"), line + "\n");
  } catch {}
}
process.exit(0);
