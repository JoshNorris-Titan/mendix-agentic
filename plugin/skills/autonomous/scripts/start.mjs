// Starts a ticket on the box: makes it the current ticket and records its restore point, the commit the checkout is
// on now. Refuses unless the checkout is clean, so the restore point is exactly what the ticket started from.
// park.mjs resets to it. With --branch it also creates ticket/<ticket> there and pushes it, so a Studio Pro opened
// afterwards is on that branch and sees it (an unpushed branch shows as "(, , Git)", SPB-027). Studio Pro must be
// closed for that.
// Refuses a ticket already started, unless --restart.
// Usage: node start.mjs <ticket> [--branch] [--restart]
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { cfg, validTicket } from "./approvals.mjs";

const ticket = process.argv[2];
if (!validTicket(ticket)) { console.error("Usage: node start.mjs <ticket>"); process.exit(1); }
const git = (...a) => execFileSync("git", ["-C", cfg.checkout, ...a], { encoding: "utf8" }).trim();
const dir = path.join(path.dirname(cfg.currentTicketFile), "tickets");
// a second start would move the restore point to wherever the checkout is now, past the ticket's own work
if (fs.existsSync(path.join(dir, `${ticket}.json`)) && !process.argv.includes("--restart")) {
  console.error(`REFUSED: ${ticket} was already started (${path.join(dir, `${ticket}.json`)}); --restart to start it over from here`); process.exit(1);
}
const dirty = git("status", "--porcelain");
if (dirty) { console.error(`REFUSED: ${cfg.checkout} has uncommitted changes:\n${dirty}`); process.exit(1); }
if (process.argv.includes("--branch")) {
  if (fs.existsSync(path.join(cfg.checkout, fs.readdirSync(cfg.checkout).find((f) => f.endsWith(".mpr")) + ".lock"))) {
    console.error("REFUSED: close Studio Pro before branching; it mustn't have the app open while git switches branch"); process.exit(1);
  }
  if (git("rev-parse", "--abbrev-ref", "HEAD") !== "main") { console.error("REFUSED: --branch starts from main"); process.exit(1); }
  git("switch", "-c", `ticket/${ticket}`);
  try { git("push", "-q", "-u", "origin", `ticket/${ticket}`); }
  catch (e) {
    // leave things as they were, so a rerun can try again
    git("switch", "-q", "main"); git("branch", "-D", `ticket/${ticket}`);
    console.error(`REFUSED: pushing ticket/${ticket} failed, so it was removed again: ${e.message.split("\n")[0]}`); process.exit(1);
  }
}
const state = { ticket, checkout: cfg.checkout, restore: git("rev-parse", "HEAD"), branch: git("rev-parse", "--abbrev-ref", "HEAD"), startedAt: new Date().toISOString() };
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, `${ticket}.json`), JSON.stringify(state, null, 2) + "\n");
fs.writeFileSync(cfg.currentTicketFile, ticket);
console.log(`started ${ticket}: restore point ${state.restore.slice(0, 10)} on ${state.branch}`);
