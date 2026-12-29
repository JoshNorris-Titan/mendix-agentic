// Parks the current ticket when a step has no route: nothing is pushed, the checkout goes back to the ticket's
// restore point (start.mjs), commits made for the ticket kept under a ref of their own, and copies kept of every
// changed file the reset takes away, the plan's Status says which step stopped it and why, and the review pages show
// the park as a setup gap. Run it instead of guessing or leaving half-done work. The ticket's side repo (the
// project's own tests repo, side-repos.mjs) is put back too: the
// tests' working copy removed. A ticket started on its own branch ends back on main, its empty branch deleted from the remote.
// Usage: node park.mjs --step "<step>" --why "<reason>" [--evidence "<what was tried, what it said>"]
// Exit 0 when parked and verified; exit 1 with the reason when any part didn't happen.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cfg, currentTicket, planPath } from "./approvals.mjs";
import { undoSide } from "./side-repos.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : undefined; };
const step = arg("step"), why = arg("why"), evidence = arg("evidence") ?? "";
const fail = (msg) => { console.error(`PARK FAILED: ${msg}`); process.exit(1); };
if (!step || !why) fail('Usage: node park.mjs --step "<step>" --why "<reason>" [--evidence "..."]');

const ticket = currentTicket();
const stateFile = path.join(path.dirname(cfg.currentTicketFile), "tickets", `${ticket}.json`);
if (!fs.existsSync(stateFile)) fail(`no restore point for ${ticket || "(no current ticket)"}; was it started with start.mjs?`);
const state = JSON.parse(fs.readFileSync(stateFile, "utf8"));
const git = (...a) => execFileSync("git", ["-C", state.checkout, ...a], { encoding: "utf8" }).trim();

// 1. nothing of this ticket may be on the remote
const remote = git("ls-remote", "origin", `refs/heads/ticket/${ticket}`);
if (remote && !remote.startsWith(state.restore)) fail(`ticket/${ticket} is already on the remote (${remote.split(/\s/)[0]}); a park can't take it back`);

// 2. Studio Pro mustn't have the app open while files change under it
let closed;
try { closed = execFileSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(here, "close-app.ps1"), "-App", cfg.app], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim(); }
catch (e) { fail(`Studio Pro didn't close, so nothing was reset: ${String(e.stderr || e.message).trim().split("\n").pop().trim()}`); }
console.log(closed);
// Studio Pro may have saved a person's edit as it closed (SPB-301): just now, or in an earlier close that nothing here knows of (a park
// that stopped because something then held the app open, commit.mjs, a close by hand). So every changed file is
// copied before the reset takes it away, always; without the copies, no reset
let copies = "";
{
  const to = path.join(path.dirname(cfg.currentTicketFile), "tickets", `${ticket}-changed-files-${Date.now()}`), top = git("rev-parse", "--show-toplevel"), saved = closed.match(/took it for unsaved: (.*)/)?.[1]?.trim();
  try {
    const files = execFileSync("git", ["-C", state.checkout, "status", "--porcelain", "-z", "-uall", "--no-renames"], { encoding: "utf8", maxBuffer: 1 << 28 }).split("\0").filter(Boolean).map((l) => l.slice(3)).filter((f) => fs.existsSync(path.join(top, f)));
    for (const f of files) { const at = path.join(to, f); fs.mkdirSync(path.dirname(at), { recursive: true }); fs.copyFileSync(path.join(top, f), at); }
    if (files.length) copies = `${saved ? ` Studio Pro saved something as it closed (${saved}).` : ""} The ${files.length} changed file(s) as they were are kept in ${to}.`;
  } catch (e) { fail(`${saved ? `Studio Pro saved something as it closed (${saved}), and the` : "the"} changed files couldn't be copied to ${to} (${e.message.split("\n")[0]}), so nothing was reset`); }
}

// 3. back to the restore point: tracked files reset, untracked ones removed (ignored ones, such as dev add-ons, stay)
// what the reset throws away: uncommitted changes, and any local commits made since the restore point
const commits = git("log", "--oneline", `${state.restore}..HEAD`);
// commits aren't lost with the reset: a ref of their own keeps them (commit.mjs's commit whose push failed, say)
const PARKED = "refs/mendix-agentic/parked/";
if (commits) { const tip = git("rev-parse", "HEAD"); git("update-ref", `${PARKED}${ticket}-${tip.slice(0, 10)}`, tip); }
// all there are, also when an earlier park made them and there is nothing new; T-1's aren't T-1-2's
const refs = git("for-each-ref", "--sort=-committerdate", "--format=%(refname)", PARKED).split("\n").filter((r) => r.startsWith(`${PARKED}${ticket}-`) && /^[0-9a-f]{10}$/.test(r.slice(PARKED.length + ticket.length + 1)));
const kept = refs.map((ref) => ` The ticket's commit(s), up to ${ref.slice(-10)}, are kept in the checkout under ${ref}: git branch <name> ${ref.slice(-10)} brings them back.`).join("");
const changed = [commits && `commits:\n${commits}`, git("status", "--porcelain")].filter(Boolean).join("\n");
git("reset", "--hard", state.restore);
git("clean", "-fd");
const after = git("status", "--porcelain"), head = git("rev-parse", "HEAD");
if (after || head !== state.restore) fail(`the checkout isn't back at ${state.restore}: HEAD ${head}, status:\n${after}`);
console.log(`reset to ${state.restore.slice(0, 10)}; discarded:\n${changed || "(nothing)"}${kept && `\n${kept.trim()}`}${copies && `\n${copies.trim()}`}`);
let sides;
try { sides = undoSide(ticket, state.side); } catch (e) { fail(`the checkout is back, but a side repo isn't: ${e.message}`); }
for (const line of sides) console.log(line);
// a ticket started on its own branch (start.mjs --branch) pushed that branch at its restore point, main's commit; with
// nothing of the ticket on it, it goes, so a park leaves nothing on a shared server, and the checkout goes back
// to main. Only a branch whose restore point is main's own commit: one started anywhere else may hold earlier work.
const onMain = (() => { try { return git("rev-parse", "main") === state.restore; } catch { return false; } })();
if (state.branch === `ticket/${ticket}` && onMain) {
  const quiet = { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" };
  if (remote) {
    try { execFileSync("git", ["-C", state.checkout, "push", "-q", "origin", "--delete", `ticket/${ticket}`], { env: quiet, stdio: ["ignore", "pipe", "pipe"], timeout: 120000 }); console.log(`deleted the empty ticket/${ticket} from the remote`); }
    catch (e) { console.log(`ticket/${ticket} stays on the remote, empty (at the restore point): its delete failed: ${e.message.split("\n").find((l) => /fatal|error/i.test(l)) ?? e.message.split("\n")[0]}`); }
  }
  // a second park finds this already done
  try {
    if (git("rev-parse", "--abbrev-ref", "HEAD") !== "main") git("switch", "-q", "main");
    if (git("branch", "--list", `ticket/${ticket}`)) git("branch", "-q", "-D", `ticket/${ticket}`);
  } catch (e) { fail(`the checkout is reset, but couldn't go back to main: ${e.message.split("\n")[0]}`); }
  console.log(`checkout back on main at ${git("rev-parse", "--short=10", "HEAD")}`);
}

// 4. the plan's Status says so (the top line and the Status section)
const plan = planPath(ticket);
const note = `Parked at "${step}": ${why}. The checkout was reset to ${state.restore.slice(0, 10)} and nothing was pushed.${kept}${copies} A setup gap to close before this ticket can run.`;
if (fs.existsSync(plan)) {
  let t = fs.readFileSync(plan, "utf8").replace(/\r\n/g, "\n");
  t = t.replace(/^\*\*Status:\*\*.*$/m, `**Status:** Parked · **Updated:** ${new Date().toISOString().slice(0, 10)}`);
  t = /\n## Status\n/.test(t) ? t.replace(/(\n## Status\n)[\s\S]*?(?=\n## |$)/, `$1\n${note}\n`) : t.trimEnd() + `\n\n## Status\n\n${note}\n`;
  fs.writeFileSync(plan, t);
}

// 5. the parked page and the index
const manifest = path.join(path.dirname(stateFile), `${ticket}-parked.json`);
fs.writeFileSync(manifest, JSON.stringify({ ticket, step, why, evidence, restore: state.restore, discarded: [changed, kept.trim(), copies.trim(), ...sides].filter(Boolean).join("\n"), parkedAt: new Date().toISOString() }, null, 2));
console.log(execFileSync("node", [path.join(here, "page.mjs"), "parked", manifest], { encoding: "utf8" }).trim());
console.log(`parked ${ticket}`);
