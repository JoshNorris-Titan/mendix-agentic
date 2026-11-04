// Runs one ticket through the gates with no person but Josh's two approvals (studio-pro-box SPB-028, SPB-086). Each
// phase is an unattended session started by kickoff.ps1 -Print; between phases this waits for Josh's approval on the
// review page (serve.mjs must be running) and then continues the same session, so nobody has to tell the agent to go on.
//   Phase A  Gates 1-2: the plan and its review page, then the session ends
//   wait     the plan approved (approvals.mjs, as Gate 3 checks it)
//   Phase B  Gate 3: the mirror and its review page; skipped when the approved plan says "**Mirror:** skipped"
//   wait     the mirror approved (as Gate 4 checks it)
//   Phase C  Gates 4-7: build, review, verify, box-commit to ticket/<id>, the summary page
// A phase ends when its session's process exits; anything the session left running is stopped then and listed in the
// phase's record (session.ps1, SPB-113).
// What each phase does is in the autonomous skill's reference/run.md; the prompts only name the phase. A phase that parks
// (park.mjs writes <servedDir>/<ticket>/parked.html) ends the run. Times, sessions and logs are recorded in
// <workspace>/.claude/state/autonomous/tickets/<ticket>-run.json; time spent waiting for Josh is kept apart from the agent's time.
// The ticket's text is <workspace>/work/tickets/<ticket>.md. Run from the workspace.
// A done run closes Studio Pro and puts the side repos back (side-repos.mjs leaveSide), so the next ticket in a batch
// can start; the checkout stays on ticket/<id> until then (start.mjs takes it back to main).
// Usage: node run.mjs <ticket> [--branch] [--from B|C] [--poll <seconds>] [--unproven]
//   --branch  start the ticket on its own branch (start.mjs --branch); the box's normal start
//   --from    pick up a run that stopped, continuing its recorded session from that phase
//   --unproven  allow a Studio Pro version the routes aren't proven on (an onboarding's own proof runs)
import { spawnSync, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cfg, checkGate, planPath, validTicket } from "./approvals.mjs";
import { leaveSide } from "./side-repos.mjs";
import { endedByRun, leftRunning, runToExit } from "./exit-wait.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const ticket = args[0];
const opt = (name) => { const i = args.indexOf(name); return i > 0 ? args[i + 1] : undefined; };
const from = opt("--from");
const pollMs = Number(opt("--poll") ?? 15) * 1000;
if (!validTicket(ticket) || ticket.startsWith("-") || (from && !["B", "C"].includes(from)) || !(pollMs > 0)) {
  console.error("Usage: node run.mjs <ticket> [--branch] [--from B|C] [--poll <seconds>] [--unproven]"); process.exit(1);
}
if (!cfg.proven && !args.includes("--unproven")) {
  console.error(`REFUSED: Studio Pro ${cfg.version} isn't one the routes are proven on (config.mjs PROVEN_VERSIONS); --unproven for an onboarding's proof runs`); process.exit(1);
}
if (!fs.existsSync(path.join(cfg.workspace, "work", "tickets", `${ticket}.md`))) {
  console.error(`REFUSED: no ticket text at ${path.join(cfg.workspace, "work", "tickets", `${ticket}.md`)}`); process.exit(1);
}
const served = path.join(cfg.servedDir, ticket);
const stateFile = path.join(path.dirname(cfg.currentTicketFile), "tickets", `${ticket}-run.json`);
const now = () => new Date().toISOString();
const say = (msg) => console.log(`${now().slice(11, 19)} ${msg}`);
let state = fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, "utf8")) : null;
if (from && !state?.sessionId) { console.error(`REFUSED: --from needs a recorded run with a session (${stateFile})`); process.exit(1); }
if (!from && state) { console.error(`REFUSED: ${ticket} already has a run (${stateFile}); --from B|C to pick it up`); process.exit(1); }
// a parked page left from an earlier attempt would read as this run parking
if (!from && fs.existsSync(path.join(served, "parked.html"))) {
  console.error(`REFUSED: ${path.join(served, "parked.html")} is from an earlier attempt; move it away first`); process.exit(1);
}
state ??= { ticket, startedAt: now(), sessionId: null, phases: [], waits: [], outcome: null };
const save = () => { fs.mkdirSync(path.dirname(stateFile), { recursive: true }); fs.writeFileSync(stateFile, JSON.stringify(state, null, 2) + "\n"); };
const finish = (outcome, code) => {
  for (const w of state.waits) w.end ??= now();
  state.outcome = outcome; state.endedAt = now(); save(); say(`run ${outcome}`); process.exit(code);
};

// the review page has to be up before Josh is asked to use it
const reviewUrl = `http://127.0.0.1:${cfg.reviewPort}`;
try { await fetch(`${reviewUrl}/status?ticket=${ticket}`, { signal: AbortSignal.timeout(5000) }); }
catch { console.error(`REFUSED: the review page server isn't answering on ${reviewUrl}; start it first (node serve.mjs, from the workspace)`); process.exit(1); }

async function phase(name, prompt, first) {
  const ps = ["-NoProfile", "-File", path.join(here, "kickoff.ps1"), "-Ticket", ticket, "-Print", "-Prompt", prompt];
  if (first && args.includes("--branch")) ps.push("-Branch");
  if (args.includes("--unproven")) ps.push("-Unproven");
  if (!first) ps.push("-Resume", "-SessionId", state.sessionId);
  const rec = { phase: name, start: now() };
  state.phases.push(rec); save();
  say(`phase ${name}: started`);
  // moves on when the phase's process exits, even if something the session started still holds its output (SPB-113)
  const r = await runToExit("powershell", ps);
  rec.end = now(); rec.exit = r.status;
  // what the session left running, stopped as it ended (session.ps1)
  rec.leftRunning = leftRunning(r.stdout);
  // a session that wrote its result but stayed alive, ended by session.ps1 (SPB-163); it counts by that result
  rec.endedByRun = endedByRun(r.stdout);
  rec.log = /log (\S+\.jsonl)/.exec(r.stdout ?? "")?.[1] ?? null;
  // the session to continue is the one the log's init line names (claude -p --resume can hand back a new id, and
  // hook events before init may still carry the old one)
  if (rec.log && fs.existsSync(rec.log)) {
    for (const line of fs.readFileSync(rec.log, "utf8").split(/\r?\n/)) {
      try { const m = JSON.parse(line); if (m.type === "system" && m.subtype === "init" && m.session_id) { state.sessionId = m.session_id; break; } } catch {}
    }
    rec.result = (() => { for (const line of fs.readFileSync(rec.log, "utf8").split(/\r?\n/).reverse()) {
      try { const m = JSON.parse(line); if (m.type === "result") return { subtype: m.subtype, isError: m.is_error, turns: m.num_turns, costUsd: m.total_cost_usd }; } catch {}
    } return null; })();
  }
  save();
  if (fs.existsSync(path.join(served, "parked.html"))) finish(`parked in phase ${name} (see ${path.join(served, "parked.html")})`, 2);
  if (r.status !== 0) finish(`stopped: phase ${name} ended with exit ${r.status}${rec.log ? `; log ${rec.log}` : ""}`, 1);
  // a session can end in an error (out of turns, an API error) and still exit 0
  if (!rec.result || rec.result.isError || rec.result.subtype !== "success") {
    finish(`stopped: phase ${name}'s session ended ${rec.result ? `in ${rec.result.subtype}` : "with no result"}; log ${rec.log}`, 1);
  }
  say(`phase ${name}: finished`);
}

async function waitFor(gate, page) {
  const rec = { gate, start: now() };
  state.waits.push(rec); save();
  say(`waiting for Josh to approve the ${page}: ${cfg.links?.review ?? reviewUrl}/${ticket}/${page}.html (on this machine ${reviewUrl}/${ticket}/${page}.html)`);
  for (;;) {
    if (checkGate(ticket, gate).ok) break;
    if (fs.existsSync(path.join(served, "parked.html"))) finish("parked while waiting for an approval", 2);
    await new Promise((r) => setTimeout(r, pollMs));
  }
  rec.end = now(); save();
  say(`the ${page} is approved`);
}

// the plan skips the mirror, or the project leaves the mirror step out altogether (workflow.skip, lib/settings.mjs)
const mirrorSkipped = () => cfg.skip.includes("mirror") || (fs.existsSync(planPath(ticket)) && /^\*\*Mirror:\*\* skipped/m.test(fs.readFileSync(planPath(ticket), "utf8")));
if (!from) {
  await phase("A", `Ticket ${ticket}: run Phase A of the mendix-agentic:autonomous skill, Gates 1 and 2. The ticket is work/tickets/${ticket}.md.`, true);
  if (!fs.existsSync(path.join(served, "plan.html"))) finish("stopped: phase A ended without writing the plan page", 1);
}
if (from !== "C") {
  await waitFor(3, "plan");
  if (!mirrorSkipped()) {
    await phase("B", `Josh approved the plan for ${ticket} on the review page. Run Phase B of the mendix-agentic:autonomous skill, Gate 3.`, false);
    if (!fs.existsSync(path.join(served, "mirror.html"))) finish("stopped: phase B ended without writing the mirror page", 1);
  }
}
await waitFor(4, mirrorSkipped() ? "plan" : "mirror");
await phase("C", `${mirrorSkipped() ? "The plan says the mirror is skipped and it is approved" : "Josh approved the mirror"} for ${ticket}. Run Phase C of the mendix-agentic:autonomous skill, Gates 4 to 7.`, false);

// done means pushed: the remote's ticket branch is the checkout's commit, and the summary page is there
const git = (...a) => { try { return execFileSync("git", ["-C", cfg.checkout, ...a], { encoding: "utf8" }).trim(); } catch { return ""; } };
const head = git("rev-parse", "HEAD");
const remote = git("ls-remote", "origin", `refs/heads/ticket/${ticket}`).split(/\s+/)[0];
state.pushed = { branch: `ticket/${ticket}`, local: head, remote: remote || null };
// start.mjs --branch pushes the restore point itself, so a branch still there means nothing was committed
const restore = JSON.parse(fs.readFileSync(path.join(path.dirname(cfg.currentTicketFile), "tickets", `${ticket}.json`), "utf8")).restore;
if (head === restore) finish(`stopped: the checkout is still at the ticket's restore point ${restore.slice(0, 10)}; nothing was committed`, 1);
if (!remote || remote !== head) finish(`stopped: ticket/${ticket} on the remote (${remote || "missing"}) isn't the checkout's commit (${head})`, 1);
if (!fs.existsSync(path.join(served, "summary.html"))) finish("stopped: pushed, but phase C wrote no summary page", 1);
// ready for the next ticket: Studio Pro closed (start.mjs --branch needs it), the side repos back on main
const close = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(here, "close-app.ps1"), "-App", cfg.app], { encoding: "utf8" });
say(close.status === 0 ? close.stdout.trim().split("\n").pop() : `Studio Pro didn't close: ${(close.stdout + close.stderr).trim().split("\n").pop()}`);
state.leftSide = leaveSide(ticket, JSON.parse(fs.readFileSync(path.join(path.dirname(cfg.currentTicketFile), "tickets", `${ticket}.json`), "utf8")).side);
for (const line of state.leftSide) say(line);
finish(`done: ticket/${ticket} pushed at ${head.slice(0, 10)}; summary ${cfg.links?.review ?? reviewUrl}/${ticket}/summary.html`, 0);
