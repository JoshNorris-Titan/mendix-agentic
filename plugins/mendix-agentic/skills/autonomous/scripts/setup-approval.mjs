// A new app's setup approval (approvals.mjs setupGate; SPB-097). mendix-starter's new-mendix-project skips the gates:
// Josh starting it approves its steps. This records that for the scripts that write through the model service
// (model.mjs, jobs.mjs, restructure.mjs), whose gate would otherwise wait for a Gate 1 approval setup never has.
//   node setup-approval.mjs begin    mark this workspace's setup as under way: once, in the starter's first step
//                                    (scaffold-workspace), after the ledger; end removes it (SPB-132). Only in a
//                                    workspace that is evidently new: its own git repo, with no commits yet or a
//                                    history that starts at most 24 hours ago
//   node setup-approval.mjs begin --josh   the same without the "evidently new" check, for a setup really still
//                                    under way that can't show it (resumed on another machine or copy, stopped before
//                                    begin ran). Josh's own step: it refuses inside Claude Code (CLAUDECODE set)
//   node setup-approval.mjs start    record it (or renew it on a resumed setup): 24 hours, this workspace's app only
//   node setup-approval.mjs end      end it for good, after setup's final pass; start then refuses. It makes
//                                    .claude/state/setup-approval.ended, which start and the gate honour first, so an
//                                    end racing a start still wins; if it can't, it says exactly what to do by hand
//   node setup-approval.mjs status   whether it opens the gate now, and why not
// start refuses in a hands-off run, without work/setup.md, once any ticket work exists (a Gate 1 record, a plan, a
// current ticket, MENDIX_TICKET), after end, over a record that doesn't read, and where setup isn't under way: no good
// begin marker for this app, and no setup approval that ran out in the last 3 days (an older starter's setup, begun
// before begin existed). begin refuses in the same cases bar the last, and also over a begin marker that isn't this
// app's good one (never written over it) and, without --josh, in a workspace that isn't evidently new. An end that
// races a begin or a start wins. The approval also stops counting the moment ticket work starts.
// Run from the workspace root (or set MENDIX_WORKSPACE). Exit 0 done / open, 1 refused / closed.
import { beginSetup, endSetupApproval, setupGate, startSetupApproval } from "./approvals.mjs";

const cmd = process.argv[2];
try {
  if (cmd === "begin") {
    const extra = process.argv.slice(3);
    if (extra.some((a) => a !== "--josh")) { console.error("Usage: node setup-approval.mjs begin [--josh]"); process.exit(1); }
    const r = beginSetup(Date.now(), { josh: extra.includes("--josh") });
    console.log(r.kept ? `setup already under way for ${r.app} since ${r.begun}` : `setup under way for ${r.app} since ${r.begun} (.claude/state/setup-approval.begun): setup-approval.mjs start can record setup's approval now`);
  } else if (cmd === "start") {
    const r = startSetupApproval();
    console.log(`setup approval recorded for ${r.app} until ${r.until}: model writes through the model service pass until setup ends, ticket work starts, or then`);
  } else if (cmd === "end") {
    const r = endSetupApproval();
    console.log(`setup approval ended at ${r.ended} (.claude/state/setup-approval.ended); model writes now wait for a ticket's own approval${r.recordNotUpdated ? ` (the record itself couldn't be rewritten, ${r.recordNotUpdated}; the end marker is what counts)` : ""}${r.begunNotRemoved ? ` (.claude/state/setup-approval.begun couldn't be removed, ${r.begunNotRemoved}; it no longer counts)` : ""}`);
  } else if (cmd === "status") {
    const r = setupGate();
    console.log(r.ok ? `open: setup approval since ${r.at}, until ${r.until}` : `closed: ${r.reason}`);
    process.exit(r.ok ? 0 : 1);
  } else {
    console.error("Usage: node setup-approval.mjs begin [--josh]|start|end|status");
    process.exit(1);
  }
} catch (e) { console.error(e.message); process.exit(1); }
