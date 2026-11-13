// Checks that a gate may start for a ticket, from the approvals in its plan file (approvals.mjs).
// Usage: node gate.mjs 3 [ticket] [--app <app>]   Gate 3, the build (the only gate held for an approval); ticket defaults to the current one (config.mjs currentTicketFile)
// --app: the app about to be written; refused unless it's the config's own app (as model.mjs does)
// Exit 0 and "ok" when the gate may start; exit 1 and the reason when it may not.
import { cfg, checkGate, currentTicket } from "./approvals.mjs";

const args = process.argv.slice(2);
const ai = args.indexOf("--app");
const app = ai >= 0 ? args.splice(ai, 2)[1] : null;
const gate = Number(args[0]);
const ticket = args[1] ?? currentTicket();
const r = app !== null && app.toLowerCase() !== cfg.app.toLowerCase()
  ? { ok: false, reason: `the current ticket is on ${cfg.app}; writes to ${app} aren't covered by its approval` }
  : checkGate(ticket, gate);
console.log(r.ok ? `ok: Gate ${gate} may start for ${ticket} (approved ${r.at})` : `REFUSED: ${r.reason}`);
process.exit(r.ok ? 0 : 1);
