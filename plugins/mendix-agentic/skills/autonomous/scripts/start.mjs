// Starts a ticket on the box: makes it the current ticket and records its restore point, the commit the checkout is
// on now. Refuses unless the checkout is clean, so the restore point is exactly what the ticket started from.
// Generated action files that a start in a session Josh drove rewrote, and nobody changed since, don't count (set-aside.mjs
// sessionWrote, SPB-307): put back, copies kept, once nothing is left that refuses, or, while Studio Pro has the app open, left as they are and
// on the ticket's record, so that its commit leaves them out (put back under an open Studio Pro, its next start would fail).
// With an app whose model can't be read for changes (MPR v1) a commit leaves nothing out, so there it refuses while it is open.
// park.mjs resets to it. With --branch it also creates ticket/<ticket> there and pushes it, so a Studio Pro opened
// afterwards is on that branch and sees it (an unpushed branch shows as "(, , Git)"). Studio Pro must be
// closed for that. A checkout still on an earlier ticket's branch goes back to main first, brought up to date with the
// remote (side-repos.mjs toMain), so tickets in a batch each start from the latest main. The project's own
// tests repo gets the ticket's branch too (side-repos.mjs startSide).
// Refuses a ticket already started, unless --restart.
// Usage: node start.mjs <ticket> [--branch] [--restart]
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { cfg, validTicket } from "./approvals.mjs";
import { branchRefusal, startSide, toMain, undoSide } from "./side-repos.mjs";
import { named, putBack, sessionWrote } from "./set-aside.mjs";
import { recordFile, writeWhole } from "./start-record.mjs";

const ticket = process.argv[2];
if (!validTicket(ticket)) { console.error("Usage: node start.mjs <ticket>"); process.exit(1); }
const git = (...a) => execFileSync("git", ["-C", cfg.checkout, ...a], { encoding: "utf8" }).trim();
const dir = path.join(path.dirname(cfg.currentTicketFile), "tickets");
// a second start would move the restore point to wherever the checkout is now, past the ticket's own work
if (fs.existsSync(path.join(dir, `${ticket}.json`)) && !process.argv.includes("--restart")) {
  console.error(`REFUSED: ${ticket} was already started (${path.join(dir, `${ticket}.json`)}); --restart to start it over from here`); process.exit(1);
}
const dirty = git("status", "--porcelain");
const wrote = dirty ? sessionWrote(cfg) : null;
if (wrote && !wrote.only) { console.error(`REFUSED: ${cfg.checkout} has uncommitted changes:\n${dirty}${wrote.why}`); process.exit(1); }
const open = fs.existsSync(`${cfg.mpr}.lock`);
const clean = () => {
  if (!wrote) return;
  try { putBack(wrote.at, wrote.files); } catch (e) { undoSide(ticket, side); console.error(`REFUSED: ${e.message}`); process.exit(1); }
  console.log(`put back ${wrote.files.length} generated file(s) an earlier start of the app rewrote, not the ticket's; the rewritten ones are kept in ${wrote.at.copies}\n${named(wrote.files)}`);
};
if (wrote && open && !process.argv.includes("--branch") && !fs.existsSync(path.join(cfg.checkout, "mprcontents"))) {
  console.error(`REFUSED: ${cfg.checkout} has ${wrote.files.length} generated file(s) an earlier start of the app rewrote. The ticket's commit would take them along, since this app's whole model is in one file (MPR v1). Close Studio Pro and run this again: it then puts them back\n${named(wrote.files)}`); process.exit(1);
}
let side = [];
if (process.argv.includes("--branch")) {
  if (open) {
    console.error("REFUSED: close Studio Pro before branching; it mustn't have the app open while git switches branch"); process.exit(1);
  }
  // found before anything moves, so a refusal leaves every repo as it was
  if (git("branch", "--list", `ticket/${ticket}`)) { console.error(`REFUSED: the checkout already has a ticket/${ticket} branch; a rerun of a ticket needs it deleted (here and on the remote) first`); process.exit(1); }
  const no = wrote ? branchRefusal(cfg.checkout, "the checkout", ticket) : null;
  if (no) { console.error(`REFUSED: --branch starts from main: ${no}`); process.exit(1); }
  const toSide = () => { try { side = startSide(ticket, process.argv.includes("--restart")); } catch (e) { console.error(`REFUSED: ${e.message}`); process.exit(1); } };
  if (wrote) { toSide(); clean(); }
  try { console.log(toMain(cfg.checkout, "the checkout")); }
  catch (e) { undoSide(ticket, side); console.error(`REFUSED: --branch starts from main: ${e.message}`); process.exit(1); }
  if (!wrote) toSide();
  for (const s of side) console.log(`${s.kind}: on ticket/${ticket} (${s.dir})`);
  try { git("switch", "-c", `ticket/${ticket}`); }
  catch (e) { undoSide(ticket, side); console.error(`REFUSED: couldn't create ticket/${ticket}: ${e.message.split("\n")[0]}`); process.exit(1); }
  try { git("push", "-q", "-u", "origin", `ticket/${ticket}`); }
  catch (e) {
    // leave things as they were, so a rerun can try again
    git("switch", "-q", "main"); git("branch", "-D", `ticket/${ticket}`); undoSide(ticket, side);
    console.error(`REFUSED: pushing ticket/${ticket} failed, so it was removed again: ${e.message.split("\n")[0]}`); process.exit(1);
  }
} else if (!open) clean();
const state = { ticket, checkout: cfg.checkout, restore: git("rev-parse", "HEAD"), branch: git("rev-parse", "--abbrev-ref", "HEAD"), side, startedAt: new Date().toISOString() };
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, `${ticket}.json`), JSON.stringify(state, null, 2) + "\n");
fs.writeFileSync(cfg.currentTicketFile, ticket);
// an earlier try's: what its starts did and the files they were kept in (start-record.mjs, set-aside.mjs), and the commit it
// made (commit.mjs). Moved aside, so that this try doesn't take them for its own and nothing kept is lost
const stamp = Date.now(), names = ["-starts.json", "-commit.json", "-starts", "-set-aside"].map((x) => `${ticket}${x}`);
const old = fs.readdirSync(dir).filter((f) => names.includes(f) || (f.startsWith(`${ticket}-starts.json.damaged-`) && !f.includes(".earlier-")));
for (const f of old) try { fs.renameSync(path.join(dir, f), path.join(dir, `${f}.earlier-${stamp}`)); }
  catch (e) { console.error(`FAILED: ${ticket} is started, but ${path.join(dir, f)}, an earlier try's, couldn't be moved aside (${e.message}). Move it away before going on, or this try takes it for its own`); process.exit(1); }
if (old.length) console.log(`an earlier try's files moved aside: ${old.map((f) => `${f}.earlier-${stamp}`).join(", ")}`);
if (wrote && open && !process.argv.includes("--branch")) {
  writeWhole(recordFile(cfg, ticket), { version: 1, files: wrote.entries, open: null });
  console.log(`${wrote.files.length} generated file(s) an earlier start of the app rewrote stay as they are while Studio Pro is open; the ticket's commit leaves them out, unless one of them or its action is changed before that\n${named(wrote.files)}`);
}
console.log(`started ${ticket}: restore point ${state.restore.slice(0, 10)} on ${state.branch}`);
