// Stop / SubagentStop: Claude cannot finish while a model document it wrote has not been
// through a clean ped_check_errors.
//
// On SubagentStop only the documents that subagent wrote count, so a read-only reviewer
// is never held up by the main session's work.
//
// Loop safety: Claude Code ends the turn anyway after eight blocks in a row. This hook
// blocks once per set of unchecked documents. If Claude stops again with the same set
// (stop_hook_active and nothing cleared), it lets the turn end with a loud warning to
// the user instead, so a down Studio Pro cannot burn eight turns.
import { readEvent, projectDir, loadLedger, saveLedger, reply } from "./lib.mjs";

const event = readEvent();
if (!event) process.exit(0);
const dir = projectDir(event);
const ledger = loadLedger(dir);

const isSubagent = event.hook_event_name === "SubagentStop";
const pending = Object.values(ledger.pending).filter((p) => !isSubagent || (event.agent_id && p.agentId === event.agent_id));
if (pending.length === 0) process.exit(0);

const names = pending.map((p) => p.name).sort();
const signature = `${isSubagent ? event.agent_id : "main"}:${names.join("|")}`;

if (event.stop_hook_active && ledger.lastBlock === signature) {
  reply({
    systemMessage: `Warning: ${names.length} model document(s) were changed and never passed the error check: ${names.join(", ")}. Run ped_check_errors on them before saving in Studio Pro.`,
  });
  process.exit(0);
}

ledger.lastBlock = signature;
saveLedger(dir, ledger);
reply({
  decision: "block",
  reason:
    `These model documents were written but have not passed ped_check_errors: ${names.join(", ")}. ` +
    "Run ped_check_errors on each (filters.documentNamePrefix set to the document's qualified name, or the module name for a domain model) and fix anything it reports before finishing. " +
    "If Studio Pro is unreachable, say so plainly to Josh instead.",
});
process.exit(0);
