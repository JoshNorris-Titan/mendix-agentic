// A new app's setup approval (approvals.mjs setupGate; SPB-097). mendix-starter's new-mendix-project skips the gates:
// Josh starting it approves its steps. This records that for the scripts that write through the model service
// (model.mjs, jobs.mjs, restructure.mjs), whose gate would otherwise wait for a Project Manager approval setup never has.
//   node setup-approval.mjs begin    mark this workspace's setup as under way: once, in the starter's step 5.4, right
//                                    after the workspace's git repo and settings are made; end removes it (SPB-132,
//                                    setup-begin.mjs). Only in a workspace that is evidently new: its own git repo,
//                                    not shallow, not inside another repo, nothing in it older than 24 hours. Needs no
//                                    .mpr yet. The mark counts only for this folder, for 30 days from begin or the
//                                    last start
//   node setup-approval.mjs begin --josh   the same without the "evidently new" check (and over a mark past its 30
//                                    days), for a setup really still under way that can't show it. Josh's own step:
//                                    it refuses inside a Claude Code session
//   node setup-approval.mjs start    record it (or renew it on a resumed setup): 24 hours, this workspace's app only
//   node setup-approval.mjs end      end it for good, after setup's final pass; start then refuses. It makes
//                                    .claude/state/setup-approval.ended, which start and the gate honour first, so an
//                                    end racing a start still wins; if it can't, it says exactly what to do by hand
//   node setup-approval.mjs status   whether it opens the gate now, and why not
// start refuses in a hands-off run, without work/setup.md, once any ticket work exists (a Project Manager record, a plan, a
// current ticket, MENDIX_TICKET), after end, over a record that doesn't read, and where setup isn't under way: no
// begin marker that counts here, and no setup approval for this app that ran out in the last 3 days (an older
// starter's setup, begun before begin existed). begin refuses in the first five of those cases (it never looks at the
// last), over a begin marker that doesn't count here for any reason but its age (never written over), and, without
// --josh, in a workspace that isn't evidently new. An end that races a begin or a start wins. The approval also
// stops counting the moment ticket work starts.
// Run from the workspace root (or set MENDIX_WORKSPACE). Exit 0 done / open, 1 refused / closed.
// begin loads only setup-begin.mjs: in step 5.4 the workspace has no .mpr yet, so its settings (config.mjs, which
// approvals.mjs loads) don't read

const cmd = process.argv[2];
try {
  if (cmd === "begin") {
    const extra = process.argv.slice(3);
    if (extra.some((a) => a !== "--josh")) { console.error("Usage: node setup-approval.mjs begin [--josh]"); process.exit(1); }
    const { beginSetupAt, findSetupWorkspace } = await import("./setup-begin.mjs");
    const ws = findSetupWorkspace();
    if (!ws) throw new Error("REFUSED: no workspace: no .claude/mendix-project.json here or above (or set MENDIX_WORKSPACE)");
    const r = beginSetupAt(ws, Date.now(), { josh: extra.includes("--josh") });
    console.log(r.kept ? `setup already under way in ${r.workspace} since ${r.begun}` : `setup under way in ${r.workspace} since ${r.begun} (.claude/state/setup-approval.begun): setup-approval.mjs start can record setup's approval once the workspace's settings read`);
  } else if (cmd === "start") {
    const { startSetupApproval } = await import("./approvals.mjs");
    const r = startSetupApproval();
    console.log(`setup approval recorded for ${r.app} until ${r.until}: model writes through the model service pass until setup ends, ticket work starts, or then`);
  } else if (cmd === "end") {
    const { endSetupApproval } = await import("./approvals.mjs");
    const r = endSetupApproval();
    console.log(`setup approval ended at ${r.ended} (.claude/state/setup-approval.ended); model writes now wait for a ticket's own approval${r.recordNotUpdated ? ` (the record itself couldn't be rewritten, ${r.recordNotUpdated}; the end marker is what counts)` : ""}${r.begunNotRemoved ? ` (.claude/state/setup-approval.begun couldn't be removed, ${r.begunNotRemoved}; it no longer counts)` : ""}`);
  } else if (cmd === "status") {
    const { setupGate } = await import("./approvals.mjs");
    const r = setupGate();
    console.log(r.ok ? `open: setup approval since ${r.at}, until ${r.until}` : `closed: ${r.reason}`);
    process.exit(r.ok ? 0 : 1);
  } else {
    console.error("Usage: node setup-approval.mjs begin [--josh]|start|end|status");
    process.exit(1);
  }
} catch (e) { console.error(e.message); process.exit(1); }
