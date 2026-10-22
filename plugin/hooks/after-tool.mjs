// PostToolUse / PostToolUseFailure on Studio Pro write tools and on ped_check_errors.
//
// After a write: a one-line ledger (what is still unchecked, what is unsaved) replaces
// Titan Time's four-line reminder, which repeated itself on every write.
// After an error check that came back clean: clears exactly the documents it checked.
import { readEvent, projectDir, loadProject, loadLedger, saveLedger, docKey, summary, reply, MCP_PREFIX } from "./lib.mjs";

const event = readEvent();
if (!event) process.exit(0);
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
  if (clean) {
    if (Array.isArray(input.documents) && input.documents.length) {
      // Studio Pro 11.12: an explicit list of documents.
      for (const d of input.documents) delete ledger.pending[docKey(d.documentName)];
    } else {
      // Studio Pro 11.15: optional filters. A name prefix covers every document whose
      // qualified name starts with it (a module name covers the module's domain model and
      // documents); a type covers documents of that type; no filter covers everything.
      const f = input.filters || {};
      const prefix = f.documentNamePrefix ? docKey(f.documentNamePrefix) : null;
      const type = f.documentType || null;
      for (const [k, p] of Object.entries(ledger.pending)) {
        if ((!prefix || k.startsWith(prefix)) && (!type || p.type === type)) delete ledger.pending[k];
      }
    }
    ledger.lastBlock = null;
    saveLedger(dir, ledger);
  }
  const left = Object.values(ledger.pending).map((p) => p.name);
  if (left.length) say(`Still unchecked after this error check: ${left.join(", ")}.`);
  process.exit(0);
}

// A write tool.
const { pending, unsavedNames } = summary(dir, loadProject(dir));
const parts = [];
if (eventName === "PostToolUseFailure") {
  parts.push("This write reported a failure, but a timed-out write can still land: re-read the document before retrying, never re-send blindly.");
}
if (pending.length) parts.push(`Unchecked until ped_check_errors runs clean on them: ${pending.join(", ")}.`);
if (unsavedNames && unsavedNames.length) parts.push(`Written since Josh's last save (live in Studio Pro, not on disk): ${unsavedNames.length} document(s).`);
if (parts.length) say(parts.join(" "));
process.exit(0);
