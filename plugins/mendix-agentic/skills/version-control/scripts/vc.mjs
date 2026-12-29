// version-control: the one way Claude commits, pushes, pulls or changes branch in a project's Mendix
// checkout. A commit, push or pull needs no ask; a branch change runs only when Josh has asked for it in his latest
// message. The guard-vc hook enforces that and issues the one-use pass (lib/vc-pass.mjs) this script requires before
// it does anything. For a branch change his message is the confirmation. Raw git in the checkout stays read-only.
//
//   commit -m "<message>"   Studio Pro's own Commit, then Commit and Push (Studio Pro open on the checkout)
//   push                    Studio Pro's own Push, for commits not yet pushed (Studio Pro open)
//   pull                    Studio Pro's own Pull (Studio Pro open). Never pushes: uncommitted changes are first
//                           committed locally (Studio Pro's Commit locally), and a combine's result stays here (SPB-047)
//   switch <branch>         check out an existing branch (Studio Pro closed, no uncommitted changes)
//   branch <name>           create a branch from the current one, publish it and switch to it (Studio Pro closed,
//                           no uncommitted changes). Studio Pro can't show a branch with nothing on the server.
//
// Commit and push go through Studio Pro so the commit carries Studio Pro's own metadata note; a commit made from the
// command line leaves it out. Where Studio Pro's connection has its own commit and push (vc_commit, vc_push) and is proven on them
// (studio-pro-versions.mjs directCommit, lib/vc-connection.mjs) they go through that, with no window, refusing first while Studio
// Pro shows its version-control sign-in box (SPB-074), and over any error in the app, which Studio Pro's window asks about and its
// connection doesn't (SPB-300, lib/commit-check.mjs); on any other version, for a commit that must combine
// with newer work on the server, and when it can't be told whether the app has errors, through Studio Pro's Version Control window (sp-merge.ps1) as before. Branch changes are git's own with Studio Pro closed: no commit is made, so nothing
// lacks a note, and Studio Pro's branch manager is unreliable to drive (found when this was built).
// When the server has moved on: a commit while the server has newer work, or a pull with new commits on both
// sides, has Studio Pro combine them, by the rebase or merge the guard's pass carries (rebase unless Josh's message
// says merge). A commit pushes the result; a pull leaves it here for a push. A clash is backed out in Studio Pro
// (Abort), nothing is pushed, and the clashing files are named; a commit the step made stays as a local commit.
// The commit message is held to the project's outward.forbid words. Run from the workspace: it acts on the workspace it is run in.
// Before every step it prints what it is about to do (project, checkout, branch, step, commit message). A later change took
// out the Windows Yes/No box this used to show here: it often never reached Josh's screen, and for
// a branch change his message asking for it is the confirmation (a commit, push or pull needs none).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { keptInCheckout, readSettings } from "../../../lib/settings.mjs";
import { spend, takePass, unspend, untouched } from "../../../lib/vc-pass.mjs";
import { settleMpr } from "../../../lib/mpr-settle.mjs";
import { boxedBefore, landsLate, open as openVc, nothingToCommit, pushClosing, whenLockFree } from "../../../lib/vc-connection.mjs";
import { ASK_FIRST, clearBeforeCommit, clearNote, clearRefusal, saveCommand } from "../../../lib/model-writes.mjs";
import { STRAYS } from "../../studio-pro-authoring/scripts/workspace-doctor.mjs";
import { findForbidden, outwardRules } from "../../../hooks/outward.mjs";
import { describeAfterSignIn, gitView, metSignIn, trackedChanges, waitForGit, windowsLeft } from "../../../lib/after-sign-in.mjs";
import { findSignInBox } from "../../../lib/sign-in-box.mjs";
import { askServer, fetchProblem, NET, netGit } from "../../../lib/net-git.mjs";
import { allProven, committedHere, localText, notes, outcomeText, ownCommit } from "../../../lib/commit-outcome.mjs";
import { checkPrivateConstants } from "../../../lib/private-constants.mjs";
import { appErrors, named } from "../../../lib/commit-check.mjs";
import { closeNotSent } from "../../../lib/direct-vc.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const SP_MERGE = path.join(here, "..", "..", "autonomous", "scripts", "sp-merge.ps1");
const IGNORE_LINES = path.join(path.dirname(SP_MERGE), "ignore-lines.ps1");
// Josh's message is spent for this step as soon as the pass is taken, so a second run started while this one
// is still getting ready finds it spent. Ending without success before announce() (nothing done yet: a refusal, or a
// git call that throws) gives it back; after announce() it stays, unless Studio Pro's step failed having changed
// nothing (lib/vc-pass.mjs untouched), which gives it back too.
let spentFor = null, acting = false;
process.on("exit", (code) => { if (code !== 0 && spentFor && !acting) unspend(spentFor, step); });
const refuse = (msg) => { console.error(`REFUSED: ${msg}`); process.exit(1); };

const argv = process.argv.slice(2);
const opt = (name) => { const i = argv.indexOf(name); if (i < 0) return null; const v = argv[i + 1]; argv.splice(i, 2); return v ?? ""; };
if (argv.includes("--workspace")) refuse("vc.mjs acts on the workspace it is run in; cd there instead of passing --workspace");
const workspace = path.resolve(findWorkspace());
const message = opt("-m") ?? opt("--message");
const [step, name] = argv;
const STEPS = ["commit", "push", "pull", "switch", "branch"];
if (!STEPS.includes(step)) refuse(`usage: vc.mjs ${STEPS.join("|")} …`);
// the guard-vc hook issues a one-use pass for this step (for a branch change, only when Josh's latest message asks for
// it); without one, nothing happens
const pass = takePass(step, step === "switch" || step === "branch" ? name ?? null : null, workspace);
// the rebase or merge comes from the guard's pass (rebase, or merge when Josh's message says so), never from the
// command line; the pass is spent
if (argv.some((a) => /^--?(combine|rebase|merge)$/i.test(a))) refuse("how to combine comes from the guard's pass (rebase, or merge when Josh's message says so), not from a flag");
if (pass.error) refuse(`${pass.error} (for ${workspace}). vc.mjs runs only as its own command, right after the guard allows this step, in the workspace: cd "<workspace>" && node "<suite>/skills/version-control/scripts/vc.mjs" ${step} …`);
spend(pass.message, step);
spentFor = pass.message;

function findWorkspace() {
  for (let d = process.cwd(); ; d = path.dirname(d)) {
    if (fs.existsSync(path.join(d, ".claude", "mendix-project.json"))) return d;
    if (path.dirname(d) === d) return process.cwd();
  }
}

const project = readSettings(workspace);
if (!project || project.error) refuse(`no readable .claude/mendix-project.json in ${workspace}${project?.error ? `: ${project.error}` : ""}`);
const checkout = project.checkoutDir;
const mpr = project.mprPath;
if (!mpr || !fs.existsSync(mpr)) refuse(`no .mpr in ${checkout}`);
// a command that asks the server has a time limit and can't prompt (lib/net-git.mjs)
const git = (...a) => {
  if (!NET.has(a[0])) return execFileSync("git", ["-C", checkout, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 1 << 28 }).trim();
  const r = netGit(checkout, a);
  if (r.status !== 0) throw Object.assign(new Error(r.stderr || `git ${a[0]} failed`), r);
  return r.stdout.trim();
};
const tryGit = (...a) => { try { return git(...a); } catch { return null; } };

// Studio Pro is open on this checkout when its lock file names a running studiopro process
function studioProOpen() {
  let id;
  try { id = JSON.parse(fs.readFileSync(`${mpr}.lock`, "utf8")).ProcessId; } catch { return false; }
  try {
    const out = execFileSync("tasklist", ["/FI", `PID eq ${id}`, "/NH"], { encoding: "utf8" });
    return /studiopro/i.test(out);
  } catch { return false; }
}
// SPB-305: Studio Pro's box for a commit whose push didn't go ("... could not be sent to the remote repository") is closed, and
// named in the step's words; left open it would hold the next step
const NOT_SENT = /could not be sent to the remote repository/i;
// was: the windows open before the step (null: not known). A box that was open then is another step's, and is left
const notSent = (r, was) => { if (boxedBefore(was) || !r.failed || !(NOT_SENT.test(r.failed) || /didn't finish/.test(r.failed))) return r; const said = closeNotSent(mpr); return said ? { failed: `FAILED: ${said}` } : r; };
// ... and the ignore lines Studio Pro adds as its Commit window opens go again, once it is known that no commit was made and none is
// under way: by the step's words (ignore-lines.ps1 Test-NoCommitComing) and with no window of a commit or question open. Else they
// stay, since a commit under way would take the file without them, or lack them on disk; said, for a person to see
function windowCommit(was0, ...args) {
  const file = path.join(checkout, ".gitignore"), at = tryGit("rev-parse", "HEAD"), read = () => { try { return fs.readFileSync(file); } catch { return null; } }, was = read();
  const r = notSent(sp("-Step", "commit", ...args), was0), now = read();
  if (!was && now && at && tryGit("rev-parse", "HEAD") === at) console.log("note: Studio Pro made a .gitignore for its Commit window (there was none), and it was left there");
  if (was && now && now.length > was.length && at && tryGit("rev-parse", "HEAD") === at) {
    const open = r.failed ? windowsOpen() : null, calm = !!open && !open.some((n) => /^(Prepare commit|Commit|Committing|Pushing|Sign In|Question|Warning|Error)$/i.test(n));
    if (calm) {
      // through files: a long .gitignore doesn't fit on a command line
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mx-ignore-"));
      try {
        fs.writeFileSync(path.join(dir, "was"), was); fs.writeFileSync(path.join(dir, "said"), r.failed);
        execFileSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", IGNORE_LINES, "-IgnoreMpr", mpr, "-IgnoreFrom", dir], { stdio: "ignore", timeout: 60_000 });
      } catch {} finally { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); }
    }
    if ((read()?.length ?? 0) > was.length) console.log("note: Studio Pro added lines to .gitignore for its Commit window, and they were left there: it isn't certain that no commit is coming, or something else is in them");
  }
  return r;
}
// one Studio Pro step; { failed } with Studio Pro's message when it doesn't end the expected way. MENDIX_VC_RUN tells
// sp-merge.ps1 it is being driven by this script (its -Mpr route refuses otherwise).
const sp = (...args) => {
  try {
    return execFileSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", SP_MERGE, "-Mpr", mpr, ...args],
      { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, MENDIX_VC_RUN: "1" } }).trim();
  } catch (e) {
    // the script's own FAILED line; else PowerShell's first line, which carries the message
    const lines = String(e.stderr || e.stdout || e.message).trim().split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    return { failed: lines.find((l) => /^FAILED:/.test(l)) ?? lines[0] ?? "Studio Pro's step failed" };
  }
};
// Before announcing a step that goes through Studio Pro's window: with no desktop (Remote Desktop closed or dropped) its
// menus can't open, and a Windows question on the screen keeps the front, so refuse while nothing has been done. Other failures are left to the step itself.
const needDesktop = () => {
  const r = sp("-Step", "check");
  if (r.failed && /\b(DISCONNECTED|BLOCKED-BY-PROMPT):/.test(r.failed)) refuse(`${r.failed.replace(/^FAILED:\s*/, "")}. Nothing was committed, pulled or pushed`);
};
// Studio Pro's connection's own commit and push where proven (studio-pro-versions.mjs directCommit, 11.15.0 to 11.18.0) and where the
// Studio Pro that answers is this app's (lib/connection-owner.mjs), else null (its window). The same answers as sp():
// a line on success, { failed } with Studio Pro's words otherwise. A call that timed out says "didn't finish", so the
// step counts as unsettled (lib/vc-pass.mjs) and the callers' git checks decide what happened.
let conn = null;
// Studio Pro's sign-in box showing before the step: nothing was sent (lib/sign-in-box.mjs), so "FAILED: answer Studio
// Pro's sign-in box first: ..." leaves everything untouched and his ask stands.
const boxFirst = (r) => r.signIn && !r.timedOut ? { failed: `FAILED: ${r.text}` } : null;
// { unproven } when it isn't certain any more that this app's Studio Pro answers there: nothing was sent, and the window does it
async function connCommit(msg, { local = false } = {}) {
  const from = tryGit("rev-parse", "HEAD"), c = await conn.commit(msg);
  // just past the connection's 30 s it often lands all the same: waited for a little, so that git's facts below have it
  if (c.timedOut && !c.signIn && from) await landsLate(() => tryGit("rev-parse", "HEAD") !== from);
  if (c.unproven) return { unproven: c.text };
  if (c.otherApp) return { failed: `FAILED: ${c.text}` };
  if (!c.ok) return boxFirst(c) ?? { failed: c.timedOut ? `FAILED: Studio Pro's commit over its connection didn't finish (${c.text})` : `FAILED: Studio Pro's commit over its connection: ${c.text}` };
  if (local) return `committed locally through Studio Pro's connection (${c.text})`;
  const p = await pushOver();
  if (!p.ok) return { failed: p.otherApp || boxFirst(p) ? `FAILED: committed, but Studio Pro's push wasn't sent: ${p.text}` : p.timedOut ? `FAILED: committed, but Studio Pro's push over its connection didn't finish (${p.text})` : `FAILED: committed, but Studio Pro's push over its connection failed: ${p.text}` };
  return `committed and pushed through Studio Pro's connection (${c.text} ${p.text})`;
}
// (lib/vc-connection.mjs pushClosing closes a "could not be sent" box); over a connection no longer proven, through the window
async function pushOver() {
  const p = await pushClosing(conn, () => closeNotSent(mpr)); if (!p.unproven) return p;
  console.log(`note: ${p.text}; pushing through Studio Pro's window`);
  const r = sp("-Step", "push"); return r.failed ? { ok: false, text: r.failed.replace(/^FAILED:\s*/, "") } : { ok: true, text: r };
}
// a commit over the connection, or through the window when the connection turns out not to be proven this app's
async function commitVia(msg, was, extra = [], opts = {}) {
  const r = await connCommit(msg, opts); if (!r.unproven) return r;
  console.log(`note: ${r.unproven}; committing through Studio Pro's window`);
  return windowCommit(was, "-Message", msg, ...extra);
}
// the connection answers for another app: nothing goes over it, and what the session read over it can be that app's
const refuseOther = (what) => { if (conn?.otherApp) refuse(`${conn.otherApp}. Nothing was ${what}`); };
async function connPush() {
  const p = await pushOver();
  return p.ok ? `pushed through Studio Pro's connection (${p.text})` : boxFirst(p) ?? { failed: p.timedOut ? `FAILED: Studio Pro's push over its connection didn't finish (${p.text})` : `FAILED: Studio Pro's push over its connection: ${p.text}` };
}
const branchNow = () => git("rev-parse", "--abbrev-ref", "HEAD");
// What the step is about to do, printed before it acts; the commit message's blank lines folded.
// It is also where the step starts acting: from here a refusal leaves Josh's message spent for this step.
function announce(what, msg = null) {
  acting = true;
  const facts = [`Doing: ${what}`, `Project: ${project.name || path.basename(workspace)}`, `Checkout: ${checkout}`, `Branch now: ${branchNow()}`];
  if (msg != null) facts.push(`Commit message: ${msg.replace(/\r/g, "").replace(/\n{2,}/g, "\n")}`);
  console.log(facts.join("\n"));
}
const ahead = () => Number(tryGit("rev-list", "--count", "@{u}..HEAD") ?? NaN);
const behindBy = () => Number(tryGit("rev-list", "--count", "HEAD..@{u}") ?? 0);
const HOW = { rebase: "REBASE (your work goes on top of the server's)", merge: "MERGE (both lines kept, joined by a merge commit)" };
// What the server's branch has of a commit here, asked of the server: "has" (its tip, or under newer work), "lacks", or
// "unknown" (it didn't answer, or its tip couldn't be fetched to look). Never said to be missing without its word.
// tip: its id, "" for no such branch, null when it didn't answer. The fetch takes the
// branch's commits only: the checkout's own refspecs can carry Studio Pro's notes, and would overwrite unpushed ones.
function serverSays(sha, branch) {
  const s = askServer(checkout, branch), tip = s.known ? s.tip : null;
  if (tip === null || !sha) return { is: "unknown", tip };
  if (!tip) return { is: "lacks", tip };
  if (tip === sha) return { is: "has", tip };
  if (tryGit("cat-file", "-e", `${tip}^{commit}`) == null) tryGit("fetch", "-q", "--no-tags", "--refmap=", "origin", `refs/heads/${branch}`);
  if (tryGit("cat-file", "-e", `${tip}^{commit}`) == null) return { is: "unknown", tip };
  try { git("merge-base", "--is-ancestor", sha, tip); return { is: "has", tip }; } catch (e) { return { is: e.status === 1 ? "lacks" : "unknown", tip }; }
}
const levelText = ({ tip }, sha) => tip === sha ? "level with the server" : `on the server, with newer work on top (server has ${tip.slice(0, 10)})`;
const noteText = (sha) => `Studio Pro note: ${tryGit("notes", "--ref=mx_metadata", "show", sha) ? "yes" : "MISSING"}`;
const stepSaid = (r) => (r.failed ?? r).replace(/^FAILED:\s*/, "").replace(/\. The work is combined here by .*$/s, "").replace(/\.$/, "");
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
// Studio Pro's windows, read-only (lib/sign-in-box.mjs), or null when the look failed
const windowsOpen = () => { const l = findSignInBox(mpr); return l.state === "failed" ? null : (l.windows ?? []).filter((n) => n && n !== "Notification Stack"); };
// The windows a step left, { left, look }: those open now that weren't before it. A progress window goes by itself, and
// a busy Studio Pro can't be looked at, so four looks. A window the step's own words call still open counts, whatever
// the look says. look: what couldn't be seen; with no look before the step, the windows open now may be older ones.
async function windowsLeftBy(r, before) {
  let now = null, left = [];
  for (let i = 0; i < 4 && (!now || left.length); i++) {
    if (i) await pause(3000);
    now = windowsOpen();
    const was = [...(before ?? [])];
    left = (now ?? []).filter((n) => { const k = was.indexOf(n); if (k >= 0) was.splice(k, 1); return k < 0; });
  }
  const look = !now ? "Studio Pro's windows couldn't be looked at: look at Studio Pro before the next version-control step"
    : !before && left.length ? `Open in Studio Pro, perhaps since before the step (it couldn't be looked at then): ${left.join(", ")}. Look at Studio Pro before the next version-control step` : "";
  if (!before) left = [];
  const said = (r.failed ?? r).match(/\bIts ([\w ]+?) (?:window )?is still open in Studio Pro/)?.[1] ?? (/still open/i.test(r.failed ?? r) ? "a window of the step" : null);
  return { left: said && !left.includes(said) ? [...left, said] : left, look };
}
// SPB-294: what a commit started from, read before it, for concludeCommit (and localFacts) after it
const commitStart = (msg, server) => ({ before: git("rev-parse", "HEAD"), branch: branchNow(), message: msg, server, had: [server, tryGit("rev-parse", "--verify", "-q", "@{u}")],
  files: trackedChanges(checkout, { untracked: true }), windows: windowsOpen() });
// what git here shows after it. The files are looked at again for a few seconds: Studio Pro may still be writing
async function localFacts(c) {
  const head = tryGit("rev-parse", "HEAD"), made = ownCommit(tryGit, { before: c.before, had: c.had, head, message: c.message });
  // files its commit has: changed again since, by a hook or Studio Pro, not left out of it
  const taken = made.is === "yes" ? new Set((tryGit("diff", "--name-only", "--no-renames", "-z", `${made.sha}^`, made.sha) ?? "").split("\0")) : new Set();
  let left = null, again = [];
  for (let i = 0; i < 3 && (!left || left.length); i++) {
    if (i) await pause(2000);
    const now = trackedChanges(checkout, { untracked: true });
    const still = c.files && now && now.filter((f) => c.files.includes(f));
    left = still && still.filter((f) => !taken.has(f)); again = (still ?? []).filter((f) => taken.has(f));
    if (head === c.before) break;
  }
  return { head, before: c.before, branch: c.branch, onBranch: tryGit("symbolic-ref", "-q", "HEAD") === `refs/heads/${c.branch}`, made, left, again };
}
// The end of every commit, however Studio Pro's step ended: r is its line, or { failed }. The facts decide
// (lib/commit-outcome.mjs): exit 0 only when all are proven. What is known here is printed before the server is asked.
async function concludeCommit(r, c, { behind = 0 } = {}) {
  const f = await localFacts(c), failed = r.failed ?? "";
  console.log(`Here: ${localText(f)}`);
  f.server = serverSays(f.head, c.branch);
  const open = stillOpen(failed), settled = { before: c.before, after: f.head, failed };
  // nothing committed AND nothing (say, older unpushed commits) reached the server
  if (failed && untouched({ ...settled, open: !!open, clash: /CLASH:/.test(failed) }) && untouched({ before: c.server, after: f.server.tip })) {
    acting = false;
    refuse(`${/\bNOT-COMBINED:/.test(failed) ? `Studio Pro said it made the commit, but git shows none (${c.branch} is still at ${c.before.slice(0, 10)}). It said: ${stepSaid(r)}` : failed}. Nothing was committed: put right what stopped it, then run the commit again.${saveFirst(failed)}`);
  }
  if (open) refuse(open);
  if (/CLASH:/.test(failed)) refuse(clash(failed, ` ${outcomeText({ ...f, windows: [], look: "" }).replace(/\. (Push it|When the server answers)[^]*$/, "")}.`));
  if (f.made.is === "no" && f.head === c.before) {
    // the window closing with no commit looks the same as Josh pressing Cancel in it, so his ask stays spent
    if (!failed) refuse("Studio Pro's Commit window closed but no commit was made (if Josh cancelled it, don't run it again unless he asks)");
    refuse(/didn't finish/.test(failed) ? `${failed}. No commit yet, but Studio Pro may still make it: a box in Studio Pro (a sign-in, say) holds it until someone answers. Never run the commit again; tell Josh, and check git log after he has dealt with Studio Pro`
      : `${failed}. Nothing was committed.${saveFirst(failed)}`);
  }
  const w = await windowsLeftBy(r, c.windows); f.windows = w.left; f.look = w.look;
  if (allProven(f)) {
    const at = `${c.branch} at ${f.head.slice(0, 10)}; ${levelText(f.server, f.head)}; ${noteText(f.head)}`;
    console.log(failed ? `${f.head.slice(0, 10)} on ${c.branch} is ${levelText(f.server, f.head)}, so it is committed and pushed: never commit or push it again. Studio Pro's step ended with: ${stepSaid(r)}. ${noteText(f.head)}`
      : behind > 0 ? `${r}\ncommitted, combined with the server's ${behind} commit(s) by ${pass.combine} and pushed; ${at}` : `${r}\ncommitted ${f.head.slice(0, 10)} on ${c.branch}; pushed; ${at}`);
    if (notes(f)) console.log(`${notes(f)}.`);
    process.exit(0);
  }
  const save = saveFirst(failed);
  refuse(`${failed ? stepSaid(r) : `Studio Pro's step ended with "${stepSaid(r)}", but not all of that is proven`}. ${outcomeText(f, { notCombined: /\bNOT-COMBINED:/.test(failed), save: save && `${save.trim()}. Then: ` })}`);
}
function checkPulled(theirs, serverBefore, how) {
  tryGit("fetch", "-q", "origin");
  const local = git("rev-parse", "HEAD");
  const left = behindBy(), server = serverNow(), n = ahead();
  const note = tryGit("notes", "--ref=mx_metadata", "show", local) ?? "";
  console.log(`pulled ${theirs} commit(s)${how ? `, ${how}` : ""}; ${branchNow()} at ${local.slice(0, 10)}; nothing pushed${n > 0 ? `: ${n} commit(s) wait to be pushed (vc.mjs push)` : ""}; Studio Pro note: ${note ? "yes" : "MISSING"}`);
  if (left > 0) { console.log(`but the server still has ${left} commit(s) ${branchNow()} doesn't`); process.exit(1); }
  if (server !== null && serverBefore !== null && server !== serverBefore) console.log(`note: the server's ${branchNow()} moved during the pull (now ${server.slice(0, 10) || "missing"}); someone else pushed, or check Studio Pro`);
}
// SPB-243: sp-merge.ps1 met Studio Pro's version-control Sign In box and cancelled it (only a person can answer it).
// Studio Pro may carry on: on 11.12.2 and 11.17.0, against a file:// remote, a push, a pull, a rebase and a held commit
// all landed after the cancel (SPB-203). So wait for git to stop changing (10 s still, about 60 s at most, plus one git
// read: up to about 90 s more with a slow server; Studio Pro is never touched meanwhile), look again (read-only) at the
// windows Studio Pro has open, then say what git shows (lib/after-sign-in.mjs): landed, landed with a window left open,
// half, nothing, or unsure. before: the { head, server[, changed] } read before the step; branch: the branch it was on.
async function afterSignIn(kind, before, branch, failed, opts = {}) {
  console.log(`Studio Pro asked to sign in to the version control server, and the box was cancelled or may still be open; waiting about 60 s at most for Studio Pro to finish or stop, then reading git`);
  const view = gitView(checkout, branch, { changes: kind === "commit" });
  const w = await waitForGit(view.read);
  // the windows open now (the probe lib/sign-in-box.ps1 lists them, read-only); a look that fails is null, never "none"
  const look = findSignInBox(mpr);
  const windowsNow = look.state === "failed" ? null : (look.windows ?? []);
  const d = describeAfterSignIn(kind, before, w.state, { branch, failed, has: view.has, count: view.count, settled: w.settled, waitedSec: Math.round(w.waitedMs / 1000), windowsNow, ...opts });
  const left = windowsLeft(failed);
  // the windows left are in the text already for landed-open and half, and for unsure when they made it so
  const named = left && !d.text.includes(left);
  const note = `Sign in once in Studio Pro with 'Keep me signed in' (each Studio Pro version keeps its own sign-in), so the next step isn't stopped${named ? `. ${left}: look at Studio Pro` : ""}`;
  return { ...d, state: w.state, note };
}
// landed, but a window the step left is still open in Studio Pro: said as done (never run it again), exit 1 so the
// next step waits for Josh to close it (SPB-243 review)
const landedOpen = (a, extra = "") => { console.log(`${a.text}.${extra}\n${a.note}`); process.exit(1); };
const SIGNED_OUT = "Studio Pro asked to sign in to the version control server, and the box was cancelled or may still be open";
// SPB-294: what to run when Studio Pro stopped a step to ask about unsaved changes (ui.ps1 Get-QuestionRefusal), else ""
const saveFirst = (failed) => /\bUNSAVED:/.test(failed) ? ` Save the app first: ${saveCommand(mpr)}${failed.includes(ASK_FIRST) ? "" : `. ${ASK_FIRST}`}` : "";
// Studio Pro's clash report: the files, then what was backed out
const clash = (failed, extra = "") => /CLASH:/.test(failed)
  ? `${failed.replace(/^FAILED:\s*/, "")}${extra} Nothing was pushed. Josh settles it in Studio Pro: Version Control > Pull, pick ${pass.combine === "merge" ? "Merge" : "Rebase"}, resolve the clash, then push.`
  : null;
// a rebase or merge Studio Pro left open (a back-out that didn't finish, a step that died part way): say so first, since
// any other step now would be wrong
function stillOpen(failed) {
  const p = (x) => tryGit("rev-parse", "--path-format=absolute", "--git-path", x);
  const open = [p("rebase-merge"), p("rebase-apply")].some((d) => d && fs.existsSync(d)) ? "rebase" : tryGit("rev-parse", "-q", "--verify", "MERGE_HEAD") ? "merge" : null;
  return open ? `${failed.replace(/^FAILED:\s*/, "")}.${saveFirst(failed) && `${saveFirst(failed)}.`} A ${open} is STILL OPEN in Studio Pro: nothing was pushed; do nothing else in the checkout. Josh settles or aborts it in Studio Pro (the ${open === "merge" ? "merge bar's Abort Merge" : "Abort Rebase in the bar across its window, or the conflict window's Abort"}).` : null;
}

// every change on disk, which Studio Pro's Commit takes, a rename's old path too (lib/after-sign-in.mjs)
const changedFiles = () => trackedChanges(checkout, { untracked: true, timeoutMs: 120_000 }) ?? refuse("git couldn't say what is changed in the checkout (git status failed), so the changes can't be checked; run it again");
// an agent file among the changes would ship with the app. Anywhere in the tree (a nested CLAUDE.md or .claude too),
// and mxcli's catalog folder.
function agentFiles(changed) {
  const AGENT = [...STRAYS, ".mxcli"];
  const key = (p) => p.replace(/\\/g, "/").toLowerCase();
  const under = (f, s) => { const k = key(f), a = key(s); return k === a || k.startsWith(a + "/") || k.includes("/" + a + "/") || k.endsWith("/" + a); };
  return changed.filter((f) => AGENT.some((s) => under(f, s) && !keptInCheckout(project, s)));
}
const forbidden = (msg) => findForbidden(msg, outwardRules(project));
// SPB-125: a private constant with no value in the active run configuration is an error to Studio Pro (CE7159) that mx
// check and check-all.mjs don't see, so its commit refuses with "the app has errors". Named here, before anything is
// done (his ask is given back). A check that can't run is a note, never a refusal.
// noteOnly: the commit goes over Studio Pro's connection (vc_commit), which doesn't refuse over them (SPB-300): the gaps are
// notes and the step goes ahead.
function privateConstantsFirst(what, noteOnly) {
  const r = checkPrivateConstants({ mpr, version: project.studioProVersion, noteOnly });
  if (!r.checked) { console.log(`note: couldn't check the private constants (${r.reason}); going on`); return; }
  if (r.refuse) refuse(`${r.lines.join("\n")}\nNothing was ${what}.`);
  for (const l of r.lines.filter((x) => /^\s*note:/.test(x))) console.log(l.trim());
}
// SPB-300: before a commit over the connection, which asks nothing about errors. true: none, go ahead that way. An error
// refuses. Not known: false, and the commit goes through Studio Pro's window, which asks for itself (answered No).
// before it, over the connection: the documents a suite script changed that Studio Pro would hold the commit over are saved (SPB-328)
function clearFirst(what) {
  let c; try { c = clearBeforeCommit(mpr, { lockFree: whenLockFree }); } catch (e) { console.log(`note: the look for unsaved documents failed (${e.message})`); return true; }
  const no = clearRefusal(mpr, c), note = clearNote(c);
  if (no) refuse(`${no}. Nothing was ${what}`);
  if (note) console.log(`note: ${note}`);
  return true;
}
async function noErrors(what) {
  const r = await appErrors({ root: workspace, project });
  if (r.state === "other") refuse(`${r.why}. Nothing was ${what}`);
  if (r.state === "errors") refuse(`the app has ${named(r)}. Nothing was ${what}: put them right (check-all.mjs, mx-check.mjs), then run it again`);
  if (r.state !== "clean") console.log(`note: whether the app has errors couldn't be told (${r.why}), so the commit goes through Studio Pro's Commit window, which asks for itself`);
  return r.state === "clean";
}
// the server's branch: its id, "" for no such branch, null when it didn't answer (never compare a null)
const serverNow = () => { const s = askServer(checkout, branchNow()); return s.known ? s.tip : null; };

// his message named a branch ("commit to main") that isn't the one checked out: this would act on the wrong one
if (pass.target && ["commit", "push", "pull"].includes(step) && pass.target.toLowerCase() !== branchNow().toLowerCase()) refuse(`Josh's message names branch ${pass.target}, but the checkout is on ${branchNow()}, and ${step} only acts on the branch checked out. Tell him; switching branches is its own step (vc.mjs switch), with Studio Pro closed`);
if (["commit", "push", "pull"].includes(step) && !studioProOpen()) refuse(`${step} goes through Studio Pro's own Version Control, and Studio Pro isn't open on ${mpr}. Open it, then run it again.`);
// the connection proves whose Studio Pro answers (SPB-300) and looks for its sign-in box (read-only, SPB-074) before each commit and
// push, by this .mpr
if (["commit", "push", "pull"].includes(step)) conn = await openVc(project.mcpPort, { mpr });

if (step === "commit") {
  if (!message || !message.trim()) refuse('commit needs a message: vc.mjs commit -m "<message>"');
  // PowerShell -File would read a leading dash as a parameter name
  if (/^\s*-/.test(message)) refuse("the message can't start with a dash; start it with the ticket key");
  const bad = forbidden(message);
  if (bad.length) refuse(`the message has ${bad.map((w) => `"${w}"`).join(", ")} in it, which this project's outward.forbid forbids; reword it`);
  const changed = changedFiles();
  const agent = agentFiles(changed);
  if (agent.length) refuse(`these agent files are among the checkout's changes and Studio Pro's commit would take them: ${agent.join(", ")}. Move them out or have the checkout's git ignore them first`);
  if (tryGit("rev-parse", "--abbrev-ref", "@{u}") == null) refuse(`branch ${branchNow()} has no branch on the server, so Studio Pro can't push it; create branches with vc.mjs branch`);
  // the server has commits this branch lacks: Studio Pro only offers "commit and combine" (rebase or merge), by the
  // way the guard's pass carries
  const noFetch = fetchProblem(checkout, { branch: branchNow() });
  if (noFetch) refuse(`${noFetch.why} can't tell whether the server has newer work; ${noFetch.first} run it again`);
  const behind = behindBy();
  if (behind > 0 && !pass.combine) refuse(`the server has ${behind} commit(s) ${branchNow()} doesn't, so Studio Pro has to combine them with this commit, and the guard's pass carries no way to combine (rebase or merge). Run the commit again through the guard`);
  if (behind === 0) refuseOther("committed or pushed");
  // Studio Pro's Commit takes its own in-memory model, so a connection write still reaching disk isn't lost; the .mpr
  // settling for 8 s (60 s at most) is only a pause so Studio Pro has taken the last call before its Commit window opens
  await settleMpr(mpr, { maxMs: 60_000 });
  // read once the model has settled on disk
  privateConstantsFirst("committed", !!conn && behind === 0);
  const files = changed.length;
  const changes = `${files} file(s) changed on disk; model changes in Studio Pro aren't counted here`;
  // the connection's own list of changes (its in-memory model too): nothing there and nothing on disk is nothing to commit
  if (conn && behind === 0 && !files && nothingToCommit(await conn.changes())) refuse("nothing to commit: Studio Pro lists no changed documents or files, and git sees none");
  const viaConn = !!conn && behind === 0 && clearFirst("committed") && await noErrors("committed");
  if (!viaConn) needDesktop();
  announce(behind > 0
    ? `on ${branchNow()} through Studio Pro: COMMIT Josh's changes (${changes}), PULL the server's ${behind} newer commit(s) and combine them by ${HOW[pass.combine]}, then PUSH the result. If the two clash, nothing is pushed and the combine is backed out.`
    : `COMMIT AND PUSH on ${branchNow()} through Studio Pro${viaConn ? "'s connection, no window" : ""} (${changes}).`, message);
  const serverBefore = serverNow();
  const start = commitStart(message, serverBefore), { before, branch: branch0 } = start;
  const changedBefore = trackedChanges(checkout);
  const r = behind > 0 ? windowCommit(start.windows, "-Message", message, "-Combine", pass.combine) : viaConn ? await commitVia(message, start.windows) : windowCommit(start.windows, "-Message", message);
  if (r.failed && metSignIn(r.failed)) {
    // SPB-243: what git shows after the box was cancelled, never a bare failure
    const a = await afterSignIn("commit", { head: before, server: serverBefore, changed: changedBefore }, branch0, r.failed, { how: behind > 0 ? pass.combine : "" });
    const open = stillOpen(r.failed);
    if (open) refuse(open);
    if (["landed", "landed-open", "half"].includes(a.outcome) && !committedHere(await localFacts(start))) await concludeCommit(r, start, { behind });
    const noteLine = () => ` Studio Pro note: ${tryGit("notes", "--ref=mx_metadata", "show", a.state.head) ? "yes" : "MISSING"}.`;
    if (a.outcome === "landed") { console.log(`${a.text}.${noteLine()}\n${a.note}`); process.exit(0); }
    if (a.outcome === "landed-open") landedOpen(a, noteLine());
    // nothing done and the box came before the step began (its Commit window): his ask still stands, as before
    if (a.outcome === "nothing" && untouched({ before, after: a.state.head, failed: r.failed }) && untouched({ before: serverBefore, after: a.state.server })) acting = false;
    refuse(`${SIGNED_OUT}: ${a.text}. ${a.note}`);
  }
  await concludeCommit(r, start, { behind });
} else if (step === "push") {
  const n = ahead();
  if (!(n > 0)) refuse(Number.isNaN(n) ? `branch ${branchNow()} has no branch on the server` : "nothing to push");
  // the tracking branch can be behind the server: an earlier push that landed without its word
  if (serverSays(git("rev-parse", "HEAD"), branchNow()).is === "has") { console.log(`nothing to push: the server already has ${git("rev-parse", "--short=10", "HEAD")} on ${branchNow()}`); process.exit(0); }
  let says = null; // what the server said after the push; asked once, since a silent one takes two minutes
  const serverAt = () => (says ? says.tip : serverNow());
  const remoteBefore = serverAt();
  const headBefore = git("rev-parse", "HEAD"), branch0 = branchNow();
  // the connection's push starts a pull flow in Studio Pro when the server has moved on, so it is used only when it hasn't
  const viaConn = !!conn && fetchProblem(checkout, { branch: branch0 }) === null && behindBy() === 0;
  if (viaConn) refuseOther("pushed");
  const windowsBefore = windowsOpen();
  if (!viaConn) needDesktop();
  announce(`PUSH ${n} commit(s) on ${branchNow()} to the server through Studio Pro${viaConn ? "'s connection" : ""}`);
  const r = viaConn ? await connPush() : notSent(sp("-Step", "push"), windowsBefore);
  // nothing reached the server: his ask still stands
  const giveBack = (open = false, failed = "") => { if (untouched({ before: remoteBefore, after: serverAt(), open, failed })) acting = false; };
  if (r.failed && metSignIn(r.failed)) {
    // SPB-243: what git shows after the box was cancelled, never a bare failure
    const a = await afterSignIn("push", { head: headBefore, server: remoteBefore }, branch0, r.failed);
    const open = stillOpen(r.failed);
    if (open) refuse(open);
    if (a.outcome === "landed") { console.log(`${a.text}.\n${a.note}`); console.log(`pushed ${n} commit(s) on ${branch0}`); process.exit(0); }
    if (a.outcome === "landed-open") landedOpen(a);
    giveBack(false, r.failed);
    refuse(`${SIGNED_OUT}: ${a.text}. ${a.note}`);
  }
  // the push can land all the same: late, or without its word. What is known here first, then the server is asked
  const head = tryGit("rev-parse", "HEAD"), onBranch = tryGit("symbolic-ref", "-q", "HEAD") === `refs/heads/${branch0}`;
  if (r.failed) console.log(`Here: HEAD is ${head === headBefore ? "still" : "now"} ${(head ?? "missing").slice(0, 10)}${onBranch ? ` on ${branch0}` : `, not on ${branch0} any more`}`);
  says = serverSays(headBefore, branch0);
  if (r.failed && says.is === "has" && !stillOpen(r.failed)) {
    const { left, look } = await windowsLeftBy(r, windowsBefore), still = onBranch && head === headBefore, clean = still && !left.length;
    console.log(`${headBefore.slice(0, 10)} is ${levelText(says, headBefore)}, so it is pushed: never push it again. Studio Pro's step ended with: ${stepSaid(r)}.${look && ` ${look}.`}${clean ? "" : still ? ` Still open in Studio Pro: ${left.join(", ")}: Josh closes it before the next version-control step.` : " HEAD moved meanwhile: read git log before anything else, and tell Josh."}`);
    process.exit(clean ? 0 : 1);
  }
  if (r.failed) { const open = stillOpen(r.failed); giveBack(!!open, r.failed); refuse(open ?? `${r.failed}${says.is === "unknown" ? ". Whether it was pushed couldn't be told, since the server couldn't be asked: when it answers, run vc.mjs push again, which says when there is nothing to push" : ""}${saveFirst(r.failed) && `.${saveFirst(r.failed)}`}`); }
  console.log(r);
  if (says.is !== "has") giveBack();
  if (says.is !== "has") refuse(`Studio Pro said pushed, but ${says.is === "lacks" ? `the server's ${branchNow()} is ${says.tip.slice(0, 10) || "missing"}` : "the server couldn't be asked whether it has it"}`);
  console.log(`pushed ${n} commit(s) on ${branchNow()}`);
} else if (step === "pull") {
  // A pull never pushes (SPB-047). Uncommitted changes are committed here first, through Studio Pro's Commit locally,
  // since Studio Pro won't pull over them (its warning, left open, greys Pull out) and backing a clash out discards
  // what the combine changed. The combined result stays here until a push.
  if (tryGit("rev-parse", "--abbrev-ref", "@{u}") == null) refuse(`branch ${branchNow()} has no branch on the server, so there is nothing to pull from`);
  const noFetch = fetchProblem(checkout, { branch: branchNow() });
  if (noFetch) refuse(`${noFetch.why} can't tell whether the server has new work; ${noFetch.first} run it again`);
  const theirs = behindBy(), mine0 = ahead();
  // nothing new on the server: nothing to bring down, so nothing is committed first either
  if (!(theirs > 0)) {
    console.log(`nothing to pull: the server has nothing ${branchNow()} doesn't${mine0 > 0 ? `; ${mine0} commit(s) here are not pushed` : ""}`);
    process.exit(0);
  }
  // changes to tracked files are what Studio Pro won't pull over and what start a commit first (untracked files alone
  // don't, as before); once one does, Studio Pro's commit takes every change on disk, so all of them are checked
  const changed = git("status", "--porcelain", "--untracked-files=no") ? changedFiles() : [];
  // the ticket key in the branch name ("TT-834", "feature/tt-834-x"); not a word like release-2026 or hotfix-2
  const key = [...branchNow().matchAll(/(?:^|[^A-Za-z0-9])([A-Za-z]{2,10}-\d+)(?![0-9])/g)].map((m) => m[1])
    .find((k) => !/^(release|hotfix|feature|bugfix|fix|version|ver|rc|v)-/i.test(k));
  const saveMsg = `${key ? `${key.toUpperCase()} ` : ""}local changes saved before pull`;
  if (changed.length) {
    const agent = agentFiles(changed);
    if (agent.length) refuse(`the checkout has uncommitted changes the pull would commit first, and these agent files are among them: ${agent.join(", ")}. Move them out or have the checkout's git ignore them, then pull again`);
    const bad = forbidden(saveMsg);
    if (bad.length) refuse(`the commit made before the pull would say "${saveMsg}", and ${bad.map((w) => `"${w}"`).join(", ")} is forbidden by this project's outward.forbid; commit the changes yourself (vc.mjs commit), then pull`);
    refuseOther("committed and the pull didn't run");
    await settleMpr(mpr, { maxMs: 60_000 });
    privateConstantsFirst("committed and the pull didn't run", !!conn);
  }
  const viaConn = changed.length > 0 && !!conn && clearFirst("committed and the pull didn't run") && await noErrors("committed and the pull didn't run");
  const both = mine0 > 0 || changed.length > 0;
  if (both && !pass.combine) refuse(`${branchNow()} has work not on the server and the server has ${theirs} new commit(s), so Studio Pro has to combine them, and the guard's pass carries no way to combine (rebase or merge). Run the pull again through the guard`);
  needDesktop(); // the pull itself always goes through the window, so check before the local commit too
  const save = changed.length ? `COMMIT your ${changed.length} changed file(s) LOCALLY (not pushed; model changes in Studio Pro aren't counted here), then ` : "";
  announce(both
    ? `on ${branchNow()} through Studio Pro: ${save}PULL the server's ${theirs} newer commit(s) and combine them with your work by ${HOW[pass.combine]}. Nothing is pushed. If the two clash, the combine is backed out.`
    : `PULL the latest from the server into ${branchNow()} through Studio Pro`, changed.length ? saveMsg : null);
  const serverBefore = serverNow();
  const branch0 = branchNow();
  let saved = null;
  if (changed.length) {
    const start = commitStart(saveMsg, serverBefore), before = start.before;
    const changedBefore = trackedChanges(checkout);
    const c = viaConn ? await commitVia(saveMsg, start.windows, ["-Local"], { local: true }) : windowCommit(start.windows, "-Message", saveMsg, "-Local");
    if (c.failed && metSignIn(c.failed)) {
      // SPB-243: what git shows after the box was cancelled. The pull itself doesn't run either way
      const a = await afterSignIn("commit", { head: before, server: serverBefore, changed: changedBefore }, branch0, c.failed, { local: true });
      const f = await localFacts(start);
      if ((a.outcome === "landed" || a.outcome === "landed-open") && committedHere(f)) refuse(`${a.text}: your changes ARE committed locally (${a.state.head.slice(0, 10)}), not pushed: never commit them again. The pull didn't run; run it again. ${a.note}`);
      refuse(`${SIGNED_OUT}: ${a.text}. The pull didn't run. ${a.note}`);
    }
    const now = tryGit("rev-parse", "HEAD");
    // HEAD moved: only this commit, with nothing it was to take left on disk, is "committed" (SPB-294)
    const f = now !== before ? await localFacts(start) : null;
    if (f && !committedHere(f)) refuse(`${stepSaid(c)}. ${localText(f)}. The pull didn't run. Read git log and git status before anything else, and tell Josh`);
    if (c.failed && f) refuse(`${c.failed}. Your changes ARE committed locally (${now.slice(0, 10)}), not pushed: never commit them again. The pull didn't run; run it again`);
    // SPB-200: a failure in the Commit window already says whether it was cancelled ("nothing was committed") or may
    // be still open; that isn't said twice
    const said = (f) => /nothing was committed|may be still open|may still go through/i.test(f) ? "The pull didn't run" : "Nothing was committed and the pull didn't run";
    if (c.failed) refuse(/NO-LOCAL:/.test(c.failed)
      ? `${c.failed.replace(/^FAILED:\s*(NO-LOCAL:\s*)?/, "")}. ${said(c.failed)}: tell Josh; he commits or sets the changes aside himself, then pulls`
      : `${c.failed}. ${said(c.failed)}.${saveFirst(c.failed)}`);
    if (now === before) refuse("Studio Pro's Commit window closed but no commit was made, so the pull didn't run (if Josh cancelled it, leave it)");
    const serverThen = serverNow();
    if (serverThen === null || serverBefore === null) refuse(`your changes were committed (${now.slice(0, 10)}), but the server couldn't be asked whether its ${branchNow()} moved while that ran, so the pull didn't run. When it answers, run it again`);
    if (serverThen !== serverBefore) refuse(`your changes were committed (${now.slice(0, 10)}), but the server's ${branchNow()} moved while that ran; the pull didn't run. Tell Josh before doing anything else`);
    saved = now;
    console.log(`committed your changes locally as ${now.slice(0, 10)} (not pushed)`);
  }
  const mine = ahead();
  const headBefore = tryGit("rev-parse", "HEAD");
  const r = both ? sp("-Step", "pull", "-Combine", pass.combine) : sp("-Step", "pull");
  const kept = saved ? ` Your changes are committed locally as ${saved.slice(0, 10)}: never commit them again.` : "";
  if (r.failed && metSignIn(r.failed)) {
    // SPB-243: what git shows after the box was cancelled, never a bare failure
    const a = await afterSignIn("pull", { head: headBefore, server: serverBefore }, branch0, r.failed, { how: both ? pass.combine : "" });
    const open = stillOpen(r.failed);
    if (open) refuse(open);
    if (a.outcome === "landed" || a.outcome === "landed-open") {
      console.log(`${a.text}.\n${a.note}`);
      checkPulled(theirs, serverBefore, both ? `combined with your ${mine} commit(s) by ${pass.combine}` : "");
      process.exit(a.outcome === "landed" ? 0 : 1);
    }
    if (a.outcome === "nothing" && untouched({ before: headBefore, after: a.state.head, failed: r.failed })) acting = false;
    refuse(`${SIGNED_OUT}: ${a.text}.${kept} ${a.note}`);
  }
  // nothing pulled, nothing left open, not a clash Studio Pro backed out: his ask still stands
  if (r.failed && untouched({ before: headBefore, after: tryGit("rev-parse", "HEAD"), open: !!stillOpen(r.failed), clash: /CLASH:/.test(r.failed), failed: r.failed })) acting = false;
  if (r.failed) refuse(stillOpen(r.failed) ?? clash(r.failed, ` Your ${mine} commit(s) are still here, not pushed.${kept}`) ?? `${r.failed}.${kept}${saveFirst(r.failed)}`);
  console.log(r);
  checkPulled(theirs, serverBefore, both ? `combined with your ${mine} commit(s) by ${pass.combine}` : "");
} else {
  if (!name) refuse(`${step} needs a branch name`);
  // already there (and, for a new branch, already on the server): the ask is met and no file changes, so Studio Pro
  // may stay open. A rerun of a request whose branch step already ran lands here (SPB-072 proof).
  // only the server's own "no such branch" makes a name free; no answer is no answer
  const there = step === "branch" ? askServer(checkout, name) : null;
  if (there && !there.known) refuse(`the server couldn't be asked whether it has a branch ${name}, so nothing was created; ${there.first} ask again`);
  if (branchNow() === name && (step === "switch" || there.tip)) {
    console.log(`already on ${name}${step === "branch" ? " (the branch is on the server; this doesn't say its commits are)" : ""}, at ${git("rev-parse", "--short", "HEAD")}; nothing to do`);
    process.exit(0);
  }
  if (studioProOpen()) refuse(`${step} changes the checkout's files, so Studio Pro must be closed first (it's open on ${mpr}). Close it, then ask again.`);
  // untracked files don't stop a switch (git refuses one it would overwrite, below)
  const dirty = git("status", "--porcelain", "--untracked-files=no");
  if (dirty) refuse(`the checkout has uncommitted changes; commit them (vc.mjs commit) or have Josh deal with them first:\n${dirty.split("\n").slice(0, 10).join("\n")}`);
  if (step === "switch") {
    const noFetch = fetchProblem(checkout, { branch: name });
    if (noFetch) refuse(`${noFetch.why} can't tell where the server's ${name} is; ${noFetch.first} ask again`);
    const local = tryGit("rev-parse", "--verify", "--quiet", `refs/heads/${name}`);
    const remote = tryGit("rev-parse", "--verify", "--quiet", `refs/remotes/origin/${name}`);
    if (!local && !remote) refuse(`no branch ${name} here or on the server`);
    announce(`SWITCH the checkout to branch ${name}`);
    try { git("switch", "-q", name); } catch (e) { acting = false; refuse(`git couldn't switch to ${name}: ${String(e.stderr || e.message).trim().split("\n")[0]}`); }
    console.log(`switched to ${name} (${git("rev-parse", "--short", "HEAD")}); open Studio Pro on it`);
  } else {
    if (tryGit("rev-parse", "--verify", "--quiet", `refs/heads/${name}`) || there.tip) refuse(`branch ${name} already exists; switch to it instead`);
    const from = branchNow();
    if (tryGit("check-ref-format", "--branch", name) == null) refuse(`${name} isn't a valid branch name`);
    announce(`CREATE branch ${name} from ${from}, PUBLISH it to the server and switch to it`);
    try { git("switch", "-q", "-c", name); } catch (e) { acting = false; refuse(`git couldn't create ${name}: ${String(e.stderr || e.message).trim().split("\n")[0]}`); }
    // the empty lease: refused when the server has the branch by now, so an existing one is never moved
    try { git("push", "-q", "-u", `--force-with-lease=refs/heads/${name}:`, "origin", `HEAD:refs/heads/${name}`); }
    catch (e) {
      // it can have landed all the same (a push stopped at its limit): then only the link to it is missing here
      const got = askServer(checkout, name, { tries: 1 }), landed = got.known && got.tip === git("rev-parse", "HEAD")
        && tryGit("fetch", "-q", "--no-tags", "--refmap=", "origin", `refs/heads/${name}:refs/remotes/origin/${name}`) != null && tryGit("branch", "-q", "-u", `origin/${name}`) != null;
      if (!landed) {
        // Studio Pro can't use a branch that isn't on the server: undo the local one and stay where we were
        tryGit("switch", "-q", from); tryGit("branch", "-D", name);
        // nothing changed only if it's back where it was; then his ask isn't used up
        const back = branchNow() === from && !tryGit("rev-parse", "--verify", "--quiet", `refs/heads/${name}`);
        if (back) acting = false;
        else refuse(`couldn't publish ${name}, and couldn't put the checkout back: it is on ${branchNow()}${tryGit("rev-parse", "--verify", "--quiet", `refs/heads/${name}`) ? `, and the local branch ${name} still exists` : ""}. Tell Josh; don't try again until he has looked`);
        const lines = String(e.stderr || e.message).trim().split("\n");
        if (e.timedOut) refuse(`couldn't publish ${name}: the server didn't answer in time, so it may have the branch all the same; still on ${from}. When it answers, look with git ls-remote before asking again`);
        refuse(`couldn't publish ${name} (${(lines.find((l) => /^(fatal|error):/.test(l)) ?? lines[0]).trim()}); nothing changed, still on ${from}`);
      }
    }
    console.log(`created ${name} from ${from} at ${git("rev-parse", "--short", "HEAD")}, published it and switched to it; open Studio Pro on it`);
  }
}
