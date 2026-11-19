// Checks that a gate may start for a ticket (approvals.mjs).
// Usage: node gate.mjs 3 [ticket] [--app <app>]   Gate 3, the build (the only gate held for an approval)
//   with a ticket: that ticket's plan approval on the review page (a hands-off run's gate)
//   without one:   the gate model writes check (writeGate): the current ticket's review-page approval in a hands-off
//                  run; in a session Josh drives, that or his Gate 1 approval with the plan written
// --app: the app about to be written; refused unless it's the config's own app (as model.mjs does)
// Exit 0 and "ok" when the gate may start; exit 1 and the reason when it may not.
import { cfg, checkGate, writeGate } from "./approvals.mjs";

const args = process.argv.slice(2);
const ai = args.indexOf("--app");
const app = ai >= 0 ? args.splice(ai, 2)[1] : null;
const gate = Number(args[0]);
const named = args[1];
const r = app !== null && app.toLowerCase() !== cfg.app.toLowerCase()
  ? { ok: false, reason: `the current ticket is on ${cfg.app}; writes to ${app} aren't covered by its approval` }
  : named !== undefined ? { ...checkGate(named, gate), ticket: named }
  : gate !== 3 ? { ok: false, reason: `unknown gate ${gate}` }
  : writeGate();
console.log(r.ok ? `ok: Gate ${gate} may start for ${r.ticket} (approved ${r.at})` : `REFUSED: ${r.reason}${r.fix ? `. ${r.fix}` : ""}`);
process.exit(r.ok ? 0 : 1);
