// Stop / SubagentStop: Claude cannot finish while a model document it wrote has not been
// through a clean ped_check_errors.
//
// On SubagentStop only the documents that subagent wrote count, so a read-only reviewer
// is never held up by the main session's work.
//
// Parked documents (skills/studio-pro-authoring/scripts/park.mjs, with a reason) do not block:
// an unattended run parks what a stale checker or a missing Studio Pro step will not let it
// clear, and carries on. They are reported to Josh once per set, and a later clean check
// clears them.
//
// Loop safety: Claude Code ends the turn anyway after eight blocks in a row. This hook
// blocks once per set of unchecked documents. If Claude stops again with the same set
// (stop_hook_active and nothing cleared), it lets the turn end with a loud warning to
// the user instead, so a down Studio Pro cannot burn eight turns.
import { agentsOf, blocksOf, wholeAppHow, readEvent, projectDir, loadLedger, saveLedger, livePending, reply, loadProject, errorCheckShape, errorCheckCalls, SCRIPTS } from "./lib.mjs";
import path from "node:path";
import { WHOLE_APP } from "../lib/lisp.mjs";

const event = readEvent();
if (!event) process.exit(0);
const dir = projectDir(event);
const ledger = loadLedger(dir);

// which documents owe a check isn't known: held up once, by the main session, and then said
if (ledger.unread) {
  if (event.hook_event_name === "SubagentStop") process.exit(0);
  const what = "Which model documents still owe an error check can't be told: .claude/state/ledger.json is held by another program.";
  reply(event.stop_hook_active ? { systemMessage: `Warning: ${what} Nothing in it was changed.` }
    : { decision: "block", reason: `${what} Run the error check on every document you changed and fix what it reports, then finish. If it is still held then, say so plainly to Josh.` });
  process.exit(0);
}

const isSubagent = event.hook_event_name === "SubagentStop";
const mine = (p) => !isSubagent || (event.agent_id && agentsOf(p).includes(event.agent_id));
const pending = Object.values(livePending(dir, ledger)).filter(mine);
const parked = Object.values(ledger.parked || {}).filter(mine);

if (pending.length === 0) {
  if (parked.length === 0) process.exit(0);
  const parkedSig = `parked:${parked.map((p) => p.name).sort().join("|")}`;
  if (ledger.lastParkedNotice === parkedSig) process.exit(0);
  ledger.lastParkedNotice = parkedSig;
  saveLedger(dir, ledger);
  reply({
    systemMessage:
      `${parked.length} model document(s) are parked, not yet through a clean error check: ` +
      parked.map((p) => `${p.name} (${p.reason})`).join("; ") +
      ". They are re-checked in the final pass.",
  });
  process.exit(0);
}

const names = pending.map((p) => p.name).sort();
const who = isSubagent ? String(event.agent_id) : "main", signature = names.join("|"), blocks = blocksOf(ledger);

if (event.stop_hook_active && blocks[who] === signature) {
  reply({
    systemMessage: `Warning: ${names.length} model document(s) were changed and never passed the error check: ${names.join(", ")}. Run the error check on them (ped_check_errors, or check-errors on 11.17) before saving in Studio Pro.`,
  });
  process.exit(0);
}

delete blocks[who]; ledger.lastBlock = Object.fromEntries([...Object.entries(blocks).slice(-20), [who, signature]]);
// not saved, the next stop couldn't tell it was held up for these already: then only the first one is
if (!saveLedger(dir, ledger) && event.stop_hook_active) {
  reply({ systemMessage: `Warning: ${names.length} model document(s) were changed and never passed the error check: ${names.join(", ")}. .claude/state/ledger.json, the list of them, can't be changed just now.` });
  process.exit(0);
}
// The call's argument shape depends on the Studio Pro version (lib/studio-pro-versions.mjs).
const version = loadProject(dir)?.studioProVersion, shape = errorCheckShape(version), whole = names.includes(WHOLE_APP) ? wholeAppHow(version) : null;
const calls = errorCheckCalls(pending.filter((p) => !whole || p.name !== WHOLE_APP).sort((a, b) => a.name.localeCompare(b.name)));
const how =
  shape === "script"
    ? `On this project's Studio Pro the check is a script command: lisp_run_script with ${calls.script.join(" ")} (one script may hold them all). `
    : shape === "documents"
    ? (whole ? `For ${WHOLE_APP}: ${whole}, and once that is clean take the entry off the list: node "${path.join(SCRIPTS, "park.mjs")}" "${WHOLE_APP}" --reason "mx check clean". ` : "") + (whole && names.length === 1 ? "" : `On this project's Studio Pro it takes a documents list and has no filters: ped_check_errors ${calls.documents}. `)
    : shape === "filters"
      ? `On this project's Studio Pro it takes filters: ped_check_errors ${calls.filters.join(", then ")} (a domain model's prefix is its module name). `
      : "The call depends on the Studio Pro version: where the connection has lisp_run_script, the script " + calls.script.join(" ") + "; otherwise read ped_check_errors's input schema: " +
        `if it takes documents, ped_check_errors ${calls.documents}; ` +
        `if it takes filters, ped_check_errors ${calls.filters.join(", then ")} (a domain model's prefix is its module name). `;
reply({
  decision: "block",
  reason:
    `These model documents were written but have not passed the error check: ${names.join(", ")}. ` +
    "Run the error check on them and fix anything it reports before finishing. " + how +
    "An answer of `Could not find '<name>'` is not a pass. " +
    "If the checker is stale (the same Check ID after a write) or the document waits on a Studio Pro step, park it with " +
    "skills/studio-pro-authoring/scripts/park.mjs <name> --reason \"<what clears it>\" and carry on. " +
    "If Studio Pro is unreachable, say so plainly to Josh instead.",
});
process.exit(0);
