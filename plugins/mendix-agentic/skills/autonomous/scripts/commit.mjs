// box-commit: commits the current ticket's work in the app checkout and pushes it to ticket/<id>, never anywhere else.
// Refuses, committing and pushing nothing, when the following hold. Only "nothing to commit" and a failed `mx check`
// are found after Studio Pro has been closed (the default path), so those two refusals leave it closed:
//   - the target branch isn't ticket/<id> (main included), or the checkout is on any branch but main or ticket/<id>
//   - any gate is red: the approvals (gate.mjs 4), Gates 5 and 6 as recorded in <workspace>/.claude/state/autonomous/tickets/<id>-gates.json
//     ({"5": "green", "6": "green"}, written when each gate passes), or `mx check` on the checkout
//   - the project allows no new end-to-end specs (tests.newEndToEnd: false) and the run added a spec file (*.test.* or
//     *.spec.*; not a fixture, and not a moved spec) to its tests repo
//   - the remote has no refs/notes/mx_metadata (Studio Pro can't merge or commit later without it, SPB-027)
//   - there is nothing to commit, or Gate 5 or 6 was recorded (gate-result.mjs) on files other than these
//     (Studio Pro closed or settled first; SPB-071)
// Two ways to commit, after the same checks:
//   default            Studio Pro is closed first (a model write reaches the .mpr ~5 s after the call returns,
//                      SPB-026), then git commits and pushes from the command line (no Studio Pro note; SPB-027)
//   --via studio-pro   Studio Pro must be open on ticket/<id>; waits until the .mpr has been still for 8 s, then
//                      sp-commit.ps1 presses Studio Pro's own Commit and Push, which adds Studio Pro's note
// The workspace picks one with autonomous.commitVia ("git", the default, or "studio-pro"); --via overrides it.
// Once the app is pushed, the ticket's side repos (the project's own mirror and tests repos, side-repos.mjs) are
// committed and pushed to their ticket/<id> too; a side push that fails is reported, not fatal, since the app is in.
// Usage: node commit.mjs [--to <branch>] [--via git|studio-pro]
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cfg, checkGate, currentTicket, planPath } from "./approvals.mjs";
import { fingerprint } from "./gate-result.mjs";
import { findForbidden, outwardRules } from "../../../hooks/outward.mjs";
import { addedTestFiles, commitSide } from "./side-repos.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const MX = cfg.mx;
const refuse = (msg) => { console.error(`REFUSED: ${msg}`); process.exit(1); };
const ticket = currentTicket();
if (!ticket) refuse("no current ticket (start.mjs)");
const want = `ticket/${ticket}`;
const i = process.argv.indexOf("--to");
const to = i > 0 ? process.argv[i + 1] : want;
if (to !== want) refuse(`box-commit only pushes to ${want}, not ${to}`);
const git = (...a) => execFileSync("git", ["-C", cfg.checkout, ...a], { encoding: "utf8" }).trim();
const side = JSON.parse(fs.readFileSync(path.join(path.dirname(cfg.currentTicketFile), "tickets", `${ticket}.json`), "utf8")).side ?? [];
// a side repo off its ticket branch would get the run's changes committed elsewhere; find out before the app commits
for (const s of side) {
  let on;
  try { on = execFileSync("git", ["-C", s.dir, "rev-parse", "--abbrev-ref", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim(); }
  catch { refuse(`the ${s.kind} repo the ticket started with isn't at ${s.dir} any more`); }
  if (on !== want) refuse(`the ${s.kind} repo (${s.dir}) is on ${on}, not ${want}`);
}
// tests.newEndToEnd false (SPB-129): the run may fix an end-to-end spec but never add one. Any spec file the run added to
// its copy of the tests repo, committed or not, refuses the commit before the app goes in.
if (cfg.settings.tests.newEndToEnd === false) {
  const added = addedTestFiles(side);
  if (added.length) refuse(`this project allows no new end-to-end specs (tests.newEndToEnd: false), and the run added ${added.length} new spec file(s) to the tests repo: ${added.join(", ")}. Remove them, or park for Josh to ask for one by name`);
}

// --via wins; otherwise the workspace's autonomous.commitVia (a project whose CLI commits break its deploys says studio-pro)
const v = process.argv.indexOf("--via");
const via = v > 0 ? process.argv[v + 1] : cfg.commitVia;
if (!["git", "studio-pro"].includes(via)) refuse(`unknown --via ${via}`);
const viaStudioPro = via === "studio-pro";
const head = git("rev-parse", "--abbrev-ref", "HEAD");
if (viaStudioPro && head !== want) refuse(`Studio Pro commits to the branch it's on, and the checkout is on ${head}, not ${want}`);
if (head !== "main" && head !== want) refuse(`the checkout is on ${head}; expected main (to branch from) or ${want}`);

// every gate green
const red = [];
const approvals = checkGate(ticket, 4);
if (!approvals.ok) red.push(`approvals: ${approvals.reason}`);
const gatesFile = path.join(path.dirname(cfg.currentTicketFile), "tickets", `${ticket}-gates.json`);
const gates = fs.existsSync(gatesFile) ? JSON.parse(fs.readFileSync(gatesFile, "utf8")) : {};
for (const g of ["5", "6"]) if (gates[g] !== "green") red.push(`Gate ${g}: ${gates[g] ?? "no result recorded"}`);
if (red.length) refuse(`a gate is red:\n  ${red.join("\n  ")}`);
if (!git("ls-remote", "origin", "refs/notes/mx_metadata")) refuse("the remote has no refs/notes/mx_metadata; Studio Pro couldn't merge or commit this later");
// the commit message goes to the app's server: hold it to the project's outward-wording limits (SPB-106)
const title = (fs.readFileSync(planPath(ticket), "utf8").match(/^# \S+ — (.+)$/m) ?? [])[1] ?? "box commit";
const project = cfg.settings;
// the git route adds a second line naming the suite; Studio Pro's commit carries the title only
const GIT_NOTE = "Committed by the mendix-agentic autonomous mode (commit.mjs).";
const rules = outwardRules(project);
const inTitle = findForbidden(`${ticket}: ${title}`, rules);
if (inTitle.length) refuse(`the commit message "${ticket}: ${title}" has ${inTitle.map((w) => `"${w}"`).join(", ")} in it, which outward.forbid forbids; reword the plan's title line`);
const inNote = viaStudioPro ? [] : findForbidden(GIT_NOTE, rules);
if (inNote.length) refuse(`a commit through git adds the line "${GIT_NOTE}", and outward.forbid forbids ${inNote.map((w) => `"${w}"`).join(", ")}; commit through Studio Pro (autonomous.commitVia "studio-pro", or --via studio-pro)`);

const mpr = fs.readdirSync(cfg.checkout).find((f) => f.endsWith(".mpr"));
const ps = (script, ...args) => execFileSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script, ...args], { encoding: "utf8" }).trim();
if (viaStudioPro) {
  // the last write is on disk once the .mpr has stopped changing
  const mtime = () => fs.statSync(path.join(cfg.checkout, mpr)).mtimeMs;
  let last = mtime(), still = Date.now();
  while (Date.now() - still < 8000) { await new Promise((r) => setTimeout(r, 1000)); const m = mtime(); if (m !== last) { last = m; still = Date.now(); } }
} else {
  // Studio Pro closed, so the last write is on disk and nothing changes under git
  console.log(ps(path.join(here, "close-app.ps1"), "-App", cfg.app));
}
if (!git("status", "--porcelain")) refuse("nothing to commit");
// Gates 5 and 6 must have passed on exactly these files: a result recorded before a later change doesn't count (SPB-071)
const now = fingerprint();
const stale = ["5", "6"].filter((g) => gates[`${g}_tree`] !== now);
if (stale.length) refuse(`Gate ${stale.join(" and ")} passed on other files than these (recorded ${stale.map((g) => (gates[`${g}_tree`] ?? "none").slice(0, 10)).join(", ")}, now ${now.slice(0, 10)}); run it again`);
const check = spawnSync(MX, ["check", path.join(cfg.checkout, mpr)], { encoding: "utf8" });
if (check.status !== 0) refuse(`mx check failed (exit ${check.status}):\n${(check.stdout + check.stderr).trim().split("\n").slice(-8).join("\n")}`);
console.log(`mx check: ${check.stdout.trim().split("\n").pop()}`);

const commitSides = () => { for (const line of commitSide(ticket, side, `${ticket}: ${title}`)) console.log(line); };
if (viaStudioPro) {
  console.log(ps(path.join(here, "sp-commit.ps1"), "-App", cfg.app, "-Message", `${ticket}: ${title}`));
  const local = git("rev-parse", "HEAD"), remote = git("ls-remote", "origin", `refs/heads/${want}`).split(/\s/)[0];
  if (local !== remote) refuse(`Studio Pro committed, but the remote ${want} is ${remote}, not ${local}`);
  let note = "";
  try { note = git("notes", "--ref=mx_metadata", "show", local); } catch {}
  if (!note) refuse(`Studio Pro's commit ${local.slice(0, 10)} has no mx_metadata note`);
  console.log(`committed and pushed ${local.slice(0, 10)} to ${want} through Studio Pro; note: ${note.slice(0, 120)}`);
  commitSides();
  process.exit(0);
}
if (head === "main") git("switch", "-c", want);
git("add", "-A");
git("commit", "-q", "-m", `${ticket}: ${title}`, "-m", GIT_NOTE);
git("push", "-q", "origin", `HEAD:refs/heads/${want}`);
const local = git("rev-parse", "HEAD"), remote = git("ls-remote", "origin", `refs/heads/${want}`).split(/\s/)[0];
if (local !== remote) refuse(`pushed, but the remote ${want} is ${remote}, not ${local}`);
console.log(`committed and pushed ${local.slice(0, 10)} to ${want}`);
commitSides();
