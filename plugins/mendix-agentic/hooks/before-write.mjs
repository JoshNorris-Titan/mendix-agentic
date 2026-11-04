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
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { readEvent, projectDir, loadProject, stateDir, loadLedger, saveLedger, docKey, documentsWritten } from "./lib.mjs";

const event = readEvent();
if (!event) process.exit(0);
const dir = projectDir(event);
const now = Date.now();

// A write the naming check refuses never reaches Studio Pro, so it must not leave an
// unchecked ledger entry behind (the naming hook runs separately and denies it).
let refusedByNaming = false;
try {
  const { checkNaming, loadRules } = await import("./naming-check.mjs");
  const rules = loadProject(dir) ? loadRules() : null;
  refusedByNaming = !!rules && checkNaming(String(event.tool_name || ""), event.tool_input, rules).length > 0;
} catch {}

try {
  const docs = refusedByNaming ? [] : documentsWritten(event.tool_name || "", event.tool_input);
  if (docs.length) {
    const ledger = loadLedger(dir);
    for (const d of docs) {
      const k = docKey(d.name);
      const prev = ledger.pending[k];
      ledger.pending[k] = {
        name: d.name,
        type: d.type,
        firstAt: prev ? prev.firstAt : now,
        lastAt: now,
        agentId: event.agent_id || null,
        // An entry from before 1.3.0 has no ids: "legacy" keeps a later refused call from erasing it.
        toolUseIds: [...(prev ? prev.toolUseIds || ["legacy"] : []), event.tool_use_id].filter(Boolean).slice(-50),
      };
      ledger.writes.push({ at: now, name: d.name, toolUseId: event.tool_use_id || null });
    }
    saveLedger(dir, ledger);
  }
} catch (e) {
  process.stderr.write(`before-write: ledger not updated (${e.message})\n`);
}

// execute_handler is matched only so a Marketplace install gets a restore point; other
// handlers change nothing in the checkout.
const isHandler = String(event.tool_name || "").endsWith("execute_handler");
const isInstall = isHandler && String((event.tool_input && event.tool_input.name) || "").toLowerCase() === "install_marketplace_module";
const project = (isHandler && !isInstall) || refusedByNaming ? null : loadProject(dir);
if (project) {
  let line;
  try {
    const sha = execFileSync("git", ["-C", project.checkoutDir, "stash", "create"], { encoding: "utf8", timeout: 20000 }).trim();
    line = sha
      ? `${new Date(now).toISOString()}\t${sha}\t${event.tool_name}\trestore: git -C "${project.checkoutDir}" checkout ${sha} -- *.mpr mprcontents/`
      : `${new Date(now).toISOString()}\t(clean)\t${event.tool_name}\tworking tree matches HEAD`;
  } catch (e) {
    line = `${new Date(now).toISOString()}\t(failed)\t${event.tool_name}\t${e.message.split("\n")[0]}`;
  }
  try {
    fs.appendFileSync(path.join(stateDir(dir), "checkpoints.log"), line + "\n");
  } catch {}
}
process.exit(0);
