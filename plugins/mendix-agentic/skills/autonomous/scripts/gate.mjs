// Checks that the Developer may start for a ticket (approvals.mjs).
// Usage: node gate.mjs developer [ticket] [--app <app>]   the build (the only role held for an approval here)
//   with a ticket: that ticket's plan approval on the review page (a hands-off run's gate)
//   without one:   the gate model writes check (writeGate): the current ticket's review-page approval in a hands-off
//                  run; in a session Josh drives, that or his approval of the summary and the design with the plan written
// --app: the app about to be written; refused unless it's the config's own app (as model.mjs does)
// Exit 0 and "ok" when the gate may start; exit 1 and the reason when it may not.
import { cfg, checkGate, writeGate } from "./approvals.mjs";

const args = process.argv.slice(2);
const ai = args.indexOf("--app");
const app = ai >= 0 ? args.splice(ai, 2)[1] : null;
const gate = args[0];
const named = args[1];
const r = app !== null && app.toLowerCase() !== cfg.app.toLowerCase()
  ? { ok: false, reason: `the current ticket is on ${cfg.app}; writes to ${app} aren't covered by its approval` }
  : named !== undefined ? { ...checkGate(named, gate), ticket: named }
  : gate !== "developer" ? { ok: false, reason: `unknown gate ${gate} (the only one is "developer")` }
  : writeGate();
console.log(r.ok ? `ok: the Developer may start for ${r.ticket} (approved ${r.at})` : `REFUSED: ${r.reason}${r.fix ? `. ${r.fix}` : ""}`);
process.exit(r.ok ? 0 : 1);
