// box-commit: commits the current ticket's work in the app checkout and pushes it to ticket/<id>, never anywhere else.
// Refuses, committing and pushing nothing, when the following hold. Only "nothing to commit" and a failed `mx check`
// are found after Studio Pro has been closed (the default path), so those two refusals leave it closed:
//   - the target branch isn't ticket/<id> (main included), or the checkout is on any branch but main or ticket/<id>
//   - anything is red: the approval (gate.mjs developer), the review and QA as recorded in <workspace>/.claude/state/autonomous/tickets/<id>-gates.json
//     ({"code-reviewer": "green", "qa-tester": "green"}, written when each passes), or `mx check` on the checkout
//   - the project allows no new end-to-end specs (tests.newEndToEnd: false) and the run added a spec file (*.test.* or
//     *.spec.*; not a fixture, and not a moved spec) to its tests repo
//   - the remote has no refs/notes/mx_metadata (Studio Pro can't merge or commit later without it)
//   - committing through Studio Pro's window (--via studio-pro up to 11.14): a private constant with no value on
//     this machine in the active run configuration (lib/private-constants.mjs, SPB-125), an error Studio Pro's commit
//     refuses that mx check misses (over the connection, from 11.15.0, the commit goes through over it: a note)
//   - committing over the connection: another app's Studio Pro answers on this project's port (lib/connection-owner.mjs, SPB-300)
//   - there is nothing to commit, or the review or QA was recorded (gate-result.mjs) on files other than these
//     (Studio Pro closed or settled first)
// The generated action files Studio Pro rewrote by itself aren't the ticket's: once every check has passed they are put
// back, copies kept, and named (SET ASIDE, set-aside.mjs, SPB-299). The commit takes everything else in the checkout.
// Run again after a push that failed, it pushes the commit it made then (<id>-commit.json) instead of refusing.
// Two ways to commit, after the same checks:
//   default            Studio Pro is closed first (a model write reaches the .mpr ~5 s after the call returns,
//                      proven in testing), then git commits and pushes from the command line (no Studio Pro note)
//   --via studio-pro   Studio Pro must be open on ticket/<id>; waits until the .mpr has been still for 8 s, then
//                      Studio Pro commits and pushes, which adds Studio Pro's note: through its connection's own
//                      vc_commit and vc_push from 11.15.0 (lib/vc-connection.mjs, no window; it refuses first while
//                      Studio Pro shows its version-control sign-in box, SPB-074: park, only Josh answers it; any
//                      push that fails or times out after its commit parks too, SPB-085), else
//                      sp-commit.ps1 presses its Commit and Push (11.12 to 11.14, a version the suite isn't proven on, and when it
//                      isn't certain that this app's Studio Pro answers on the port)
// The workspace picks one with autonomous.commitVia ("git", the default, or "studio-pro"); --via overrides it.
// Once the app is pushed, the ticket's side repo (the project's own tests repo, side-repos.mjs) is
// committed and pushed to its ticket/<id> too; a side push that fails is reported, not fatal, since the app is in.
// Usage: node commit.mjs [--to <branch>] [--via git|studio-pro]
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cfg, checkGate, currentTicket, planPath } from "./approvals.mjs";
import { settleMpr } from "../../../lib/mpr-settle.mjs";
import { runMx } from "../../../lib/mx-path.mjs";
import { open as openVc, landsLate, provenVersion, pushClosing, pushRefusal } from "../../../lib/vc-connection.mjs";
import { fingerprint } from "./gate-result.mjs";
import { GATES, GATE_NAMES, notGreen } from "./gates-file.mjs";
import { findForbidden, outwardRules } from "../../../hooks/outward.mjs";
import { addedTestFiles, commitSide } from "./side-repos.mjs";
import { lostText, rewritten, setAside, ticketOf } from "./set-aside.mjs";
import { writeWhole } from "./start-record.mjs";
import { checkPrivateConstants } from "../../../lib/private-constants.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const MX = cfg.mx; // MENDIX_MX when set, else the install folder's (lib/mx-path.mjs)
let after = ""; // what a refusal adds once generated files were put back
const refuse = (msg) => { console.error(`REFUSED: ${msg}${after}`); process.exit(1); };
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
// tests.newEndToEnd false: the run may fix an end-to-end spec but never add one. Any spec file the run added to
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

// everything green
const red = [];
const approvals = checkGate(ticket, "developer");
if (!approvals.ok) red.push(`approvals: ${approvals.reason}`);
const gatesFile = path.join(path.dirname(cfg.currentTicketFile), "tickets", `${ticket}-gates.json`);
const gates = fs.existsSync(gatesFile) ? JSON.parse(fs.readFileSync(gatesFile, "utf8")) : {};
red.push(...notGreen(gates));
if (red.length) refuse(`not everything is green:\n  ${red.join("\n  ")}`);
if (!git("ls-remote", "origin", "refs/notes/mx_metadata")) refuse("the remote has no refs/notes/mx_metadata; Studio Pro couldn't merge or commit this later");
// the commit message goes to the app's server: hold it to the project's outward-wording limits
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
  await settleMpr(path.join(cfg.checkout, mpr));
  // SPB-125: Studio Pro's commit refuses an app with a private constant that has no value in the active run
  // configuration (CE7159, which mx check doesn't see); name them first, so the run parks with the fix. Not on the git
  // route, which commits without Studio Pro's check. From 11.15.0 the commit goes over the connection (vc_commit), which goes
  // through over errors (SPB-300; mx check above all else guards against those): notes, and the commit goes ahead. A check that
  // can't run is a note.
  const pc = checkPrivateConstants({ mpr: path.join(cfg.checkout, mpr), version: project.studioProVersion, noteOnly: provenVersion(project.studioProVersion) });
  if (!pc.checked) console.log(`note: couldn't check the private constants (${pc.reason})`);
  else if (pc.refuse) refuse(`${pc.lines.join("\n")}\nNothing was committed or pushed; park for Josh (only he has the values).`);
  else for (const l of pc.lines.filter((x) => /^note:/.test(x))) console.log(l);
} else {
  // Studio Pro closed, so the last write is on disk and nothing changes under git
  let closed; try { closed = execFileSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(here, "close-app.ps1"), "-App", cfg.app], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim(); }
  catch (e) { refuse(`Studio Pro didn't close, so nothing was committed: ${String(e.stderr || e.message).trim().split("\n").pop().trim()}`); }
  console.log(closed);
}
// A commit this script made whose push didn't get through is pushed now, never made again. madeFile says which commit that
// is: its sha once it was seen, or, when this script was stopped first, the commit it was made on and the files it was made of.
const madeFile = path.join(path.dirname(cfg.currentTicketFile), "tickets", `${ticket}-commit.json`);
const AGAIN = "Run commit.mjs again: it pushes that commit and makes no other. If that fails too, park, which keeps the commit";
const onRemote = () => git("ls-remote", "origin", `refs/heads/${want}`).split(/\s/)[0];
const unpushed = () => {
  let m; try { m = JSON.parse(fs.readFileSync(madeFile, "utf8")); } catch { return null; }
  const at = git("rev-parse", "HEAD"); if (head !== want) return null;
  if (m?.sha ? m.sha === at : m?.parent && m.parent === git("rev-parse", "HEAD^") && m.tree === git("rev-parse", "HEAD^{tree}")) return { sha: at, lines: Array.isArray(m.lines) ? m.lines : [] };
  return null;
};
// Studio Pro answers a push only once its box is closed: a push that didn't go shows an Error box, and the call times out.
// That box is closed here, so that it is known to have failed and Studio Pro can be used and closed again
// (one from before the push is left and named: lib/vc-connection.mjs pushClosing). Over a connection no longer proven this app's,
// through Studio Pro's window
const windowPush = () => ps(path.join(here, "sp-merge.ps1"), "-Step", "push", "-App", cfg.app);
async function pushOver(conn) {
  const p = await pushClosing(conn, () => { try { return ps(path.join(here, "sp-commit.ps1"), "-App", cfg.app, "-Unsent"); } catch { return ""; } });
  if (!p.unproven) return p;
  console.log(`note: ${p.text}; pushing through Studio Pro's window`);
  return { ok: true, text: windowPush() };
}
async function pushMade({ sha, lines }) {
  for (const line of lines) console.log(line);
  if (onRemote() === sha) console.log(`${sha.slice(0, 10)} was already on the remote`);
  else try {
    if (!viaStudioPro) git("push", "-q", "origin", `HEAD:refs/heads/${want}`);
    else {
      const conn = await openVc(project.mcpPort, { mpr: path.join(cfg.checkout, mpr) });
      if (conn) { const stop = pushRefusal(await pushOver(conn), sha.slice(0, 10)); if (stop) refuse(stop); }
      else console.log(windowPush());
    }
  } catch (e) { refuse(`the commit ${sha.slice(0, 10)}, made earlier, still isn't pushed: ${`${e.stderr || e.message}`.trim()}\nPark, which keeps the commit`); }
  finish("an earlier try's commit, pushed now: ");
  process.exit(0);
}
// what the remote and Studio Pro's note say once it is pushed, then the side repo
function finish(how) {
  const local = git("rev-parse", "HEAD"), remote = onRemote(), by = viaStudioPro ? "Studio Pro committed" : "pushed";
  if (local !== remote) refuse(`${by}, but the remote ${want} is ${remote}, not ${local}`);
  let note = "";
  if (viaStudioPro) { try { note = git("notes", "--ref=mx_metadata", "show", local); } catch {} if (!note) refuse(`Studio Pro's commit ${local.slice(0, 10)} has no mx_metadata note`); }
  console.log(`${how}committed and pushed ${local.slice(0, 10)} to ${want}${viaStudioPro ? ` through Studio Pro; note: ${note.slice(0, 120)}` : ""}`);
  for (const line of commitSide(ticket, side, `${ticket}: ${title}`)) console.log(line);
}
const at = ticketOf(cfg, ticket), judged = await rewritten(at);
// what a start took out of the ticket's files: it may be why a result is stale, or why there is nothing to commit
const erased = lostText(judged).map((l) => `\n${l}`).join("");
// commits here that the remote doesn't have, when the note of the one this script made is gone or damaged
const waiting = () => {
  const sha = git("rev-parse", "HEAD"); if (head !== want || onRemote() === sha) return "";
  const n = git("log", "--oneline", "HEAD", "--not", "--remotes"); if (!n) return "";
  return `, but ${want} has commits here that aren't on the remote, and ${fs.existsSync(madeFile) ? `the note of the one this script made is damaged or of another commit (${madeFile})` : "there is no note that this script made one"}, so nothing was pushed:\n${n}\nPark, which keeps them`;
};
const nothing = async (why) => { const made = unpushed(); if (made) await pushMade(made); refuse(`${why}${waiting()}${erased}`); };

if (!git("status", "--porcelain")) await nothing("nothing to commit");
// The review and QA must have passed on exactly these files: a result recorded before a later change doesn't count. A
// generated file a start wrote and nobody touched since is left out of both; any other change to one counts
const now = fingerprint(cfg.checkout, judged.aside);
if (now === git("rev-parse", "HEAD^{tree}")) await nothing("nothing to commit: the only changes are generated files Studio Pro rewrote by itself");
const stale = GATES.filter((g) => gates[`${g}_tree`] !== now);
if (stale.length) refuse(`${stale.map((g) => GATE_NAMES[g]).join(" and ")} passed on other files than these (recorded ${stale.map((g) => (gates[`${g}_tree`] ?? "none").slice(0, 10)).join(", ")}, now ${now.slice(0, 10)}); run it again${erased}`);
if (cfg.mxMissing) refuse(`mx check can't run: ${cfg.mxMissing}`);
if (cfg.mxFrom === "MENDIX_MX") console.log(`mx: ${MX} (from MENDIX_MX)`);
const check = runMx(MX, ["check", path.join(cfg.checkout, mpr)]);
if (check.error) refuse(`mx check didn't run: ${check.error}`);
if (check.status !== 0) refuse(`mx check failed (exit ${check.status}):\n${check.out.split("\n").slice(-8).join("\n")}`);
console.log(`mx check: ${check.out.split("\n").pop()}`);

const putBack = (files) => { if (files.length) after = `\nBefore this, ${files.length} generated file(s) Studio Pro rewrote were put back as the last commit has them: ${files.join(", ")}. The rewritten ones are kept in ${at.copies}.${viaStudioPro
  ? " Studio Pro is still open and won't write them again: close it and open it again (close-app.ps1, then open-app.ps1) before the app is started, or that start fails (Compilation of Java actions failed)." : ""}`; };
let lines = [];
try { const r = await setAside(at); lines = r.lines; for (const l of lines) console.log(l); putBack(r.files); } catch (e) { putBack(e.putBack ?? []); refuse(`${e.message}. Nothing was committed or pushed`); }
// a step that fails from here on (a commit hook, the push, Studio Pro's window) is refused too, so that it says the above
const was = git("rev-parse", "HEAD"), tried = { parent: was, tree: fingerprint(cfg.checkout), lines };
writeWhole(madeFile, tried);
// the commit there is now, noted for the next try; "" when none was made
const committedNow = () => { const sha = git("rev-parse", "HEAD"); if (sha === was) return ""; writeWhole(madeFile, { ...tried, sha }); return sha.slice(0, 10); };
process.on("uncaughtException", (e) => { let sha = ""; try { sha = committedNow(); } catch {}
  refuse(`${e.message.trim()}\n${sha ? `The commit ${sha} was made here, but it isn't known to be on the remote. ${AGAIN}` : "No commit was made"}`); });

if (viaStudioPro) {
  // the connection proves whose Studio Pro answers (SPB-300) and looks for its sign-in box (read-only, SPB-074) before its commit
  // and push, by this .mpr
  // clear: false: nothing is saved between the review and this commit; gate-result.mjs did that before the review's green (SPB-301, SPB-328)
  const conn = await openVc(project.mcpPort, { mpr: path.join(cfg.checkout, mpr), clear: false });
  if (conn?.otherApp) refuse(`${conn.otherApp}. Nothing was committed or pushed; park`);
  const c = conn ? await conn.commit(`${ticket}: ${title}`) : null;
  if (c?.unproven) console.log(`note: ${c.text}; committing through Studio Pro's window`);
  if (c && !c.unproven) {
    // a commit past the connection's 30 s often lands just after it (the first one of a new clone); seen, it is noted and pushed
    let made = committedNow(); if (!made && c.timedOut && !c.signIn) made = await landsLate(committedNow);
    if (!made && c.otherApp) refuse(`${c.text}. Nothing was committed or pushed; park`);
    if (!made && c.signIn && !c.timedOut) refuse(`${c.text}. Nothing was committed or pushed; park (only Josh can sign in)`);
    if (!made) refuse(c.timedOut ? `Studio Pro's commit over its connection didn't finish (${c.text}); no commit yet, but Studio Pro may still make it once a box in it (a sign-in, say) is answered. Don't commit again; Josh checks Studio Pro` : `Studio Pro's commit over its connection made no commit: ${c.text}`);
    const p = await pushOver(conn);
    console.log(`Studio Pro's connection: ${c.text} ${p.text}`);
    // any push that didn't succeed is refused: timed out (it may still land), the sign-in box, or an outright failure (SPB-085)
    const stop = pushRefusal(p, git("rev-parse", "HEAD").slice(0, 10));
    if (stop) refuse(stop);
  } else console.log(ps(path.join(here, "sp-commit.ps1"), "-App", cfg.app, "-Message", `${ticket}: ${title}`));
} else {
  if (head === "main") git("switch", "-c", want);
  git("add", "-A");
  git("commit", "-q", "-m", `${ticket}: ${title}`, "-m", GIT_NOTE);
  git("push", "-q", "origin", `HEAD:refs/heads/${want}`);
}
committedNow();
finish("");
