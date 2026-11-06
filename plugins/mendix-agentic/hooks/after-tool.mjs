// PostToolUse / PostToolUseFailure on Studio Pro write tools and on ped_check_errors.
//
// After a write: a one-line ledger (what is still unchecked, what is unsaved) replaces
// Titan Time's four-line reminder, which repeated itself on every write.
// After an error check that came back clean: clears exactly the documents it checked.
// Also after the mirror's port write (`npm run port -- <Page> --apply`, a shell command, SPB-151):
// the same ledger line, and the reminder that the port's own error check does not clear the gate.
import fs from "node:fs";
import path from "node:path";
import { readEvent, projectDir, loadProject, loadLedger, saveLedger, livePending, docKey, summary, reply, stateDir, unrecordRefused, portWrite, MCP_PREFIX } from "./lib.mjs";

const event = readEvent();
if (!event) process.exit(0);
const port = portWrite(event.tool_name, event.tool_input);
if (/^(Bash|PowerShell)$/.test(String(event.tool_name || "")) && !port) process.exit(0);
const dir = projectDir(event);
const tool = String(event.tool_name || "").replace(MCP_PREFIX, "");
const eventName = event.hook_event_name || "PostToolUse";

const say = (text) =>
  reply({ hookSpecificOutput: { hookEventName: eventName, additionalContext: text } });

if (tool === "ped_check_errors") {
  if (eventName !== "PostToolUse") process.exit(0);
  const result = JSON.stringify(event.tool_response ?? "");
  const clean = /No errors found\./.test(result);
  const ledger = loadLedger(dir);
  const input = event.tool_input || {};
  const notes = [];
  if (clean) {
    // A clean check clears what it covers, parked documents included.
    for (const bucket of [ledger.pending, ledger.parked || {}]) {
      if (Array.isArray(input.documents)) {
        // Studio Pro 11.12: an explicit list of documents. An empty list checks nothing (11.12.6 answers
        // "No errors found." to it), so it clears nothing.
        for (const d of input.documents) delete bucket[docKey(d.documentName)];
      } else {
        // Studio Pro 11.15: optional filters. A name prefix covers every document whose
        // qualified name starts with it (a module name covers the module's domain model and
        // documents); a type covers documents of that type; no filter covers everything.
        const f = input.filters || {};
        const prefix = f.documentNamePrefix ? docKey(f.documentNamePrefix) : null;
        const type = f.documentType || null;
        for (const [k, p] of Object.entries(bucket)) {
          if ((!prefix || k.startsWith(prefix)) && (!type || p.type === type)) delete bucket[k];
        }
      }
    }
    ledger.lastBlock = null;
    ledger.lastParkedNotice = null;
  } else if (!input.pagination) {
    // A stale checker (11.15.0): an error listing repeats the previous Check ID although the
    // model was written in between, so its errors (and any clean result) may be old.
    const m = result.match(/Check ID:\s*(\d+)/);
    if (m) {
      const id = Number(m[1]);
      const wroteSince = ledger.lastCheckAt != null && ledger.writes.some((w) => w.at > ledger.lastCheckAt);
      if (id === ledger.lastCheckId && wroteSince) {
        notes.push(`This error check repeated Check ID ${id} although the model was written since the last one: the checker is probably stale and these errors may be old. Re-read the document and check once more; if the ID repeats again, park the document (skills/studio-pro-authoring/scripts/park.mjs <name> --reason "checker stale, Check ID ${id}") and carry on.`);
      }
      ledger.lastCheckId = id;
      ledger.lastCheckAt = Date.now();
    }
  }
  saveLedger(dir, ledger);
  const left = Object.values(livePending(dir, ledger)).map((p) => p.name);
  if (left.length) notes.push(`Still unchecked after this error check: ${left.join(", ")}.`);
  if (notes.length) say(notes.join(" "));
  process.exit(0);
}

// A write tool. One the preflight asked Josh about ran, so he allowed it: it is a real write
// again, and an unreachable server no longer asks for the rest of the session.
if (event.tool_use_id) {
  unrecordRefused(dir, event.tool_use_id);
  try {
    const file = path.join(stateDir(dir), "preflight.json");
    const st = JSON.parse(fs.readFileSync(file, "utf8"));
    if (st.askedToolUseId && st.askedToolUseId === event.tool_use_id) {
      st.unreachableAllowed = st.askedSession;
      st.askedToolUseId = null;
      fs.writeFileSync(file, JSON.stringify(st, null, 2));
    }
  } catch {}
}
if (tool === "execute_handler" && String((event.tool_input && event.tool_input.name) || "").toLowerCase() !== "install_marketplace_module") process.exit(0);
const { pending, unsavedNames } = summary(dir, loadProject(dir));
const parts = [];
if (port) {
  parts.push("The port wrote around the mendix tools, so its own error check doesn't count: run ped_check_errors on the page now, even if the port said it was clean or reverted.");
} else if (eventName === "PostToolUseFailure") {
  parts.push("This write reported a failure, but a timed-out write can still land: re-read the document before retrying, never re-send blindly.");
}
if (pending.length) parts.push(`Unchecked until ped_check_errors runs clean on them: ${pending.join(", ")}.`);
if (unsavedNames && unsavedNames.length) parts.push(`Written since Josh's last save (live in Studio Pro, not on disk): ${unsavedNames.length} document(s).`);
if (parts.length) say(parts.join(" "));
process.exit(0);
