// version-control (SPB-240): the one way Claude commits, pushes, pulls or changes branch in a project's Mendix
// checkout, and only when Josh has asked for it in his latest message. The guard-vc hook enforces that: it refuses
// this script unless Josh's last message asks for the step, and issues the one-use pass (lib/vc-pass.mjs) this script
// requires before it does anything. His message is the confirmation (SPB-245). Raw git in the checkout stays read-only.
//
//   commit -m "<message>"   Studio Pro's own Commit, then Commit and Push (Studio Pro open on the checkout)
//   push                    Studio Pro's own Push, for commits not yet pushed (Studio Pro open)
//   pull                    Studio Pro's own Pull (Studio Pro open)
//   switch <branch>         check out an existing branch (Studio Pro closed, no uncommitted changes)
//   branch <name>           create a branch from the current one, publish it and switch to it (Studio Pro closed,
//                           no uncommitted changes). Studio Pro can't show a branch with nothing on the server.
//
// Commit and push go through Studio Pro so the commit carries Studio Pro's own metadata note; a commit made from the
// command line leaves it out. Branch changes are git's own with Studio Pro closed: no commit is made, so nothing
// lacks a note, and Studio Pro's branch manager is unreliable to drive (SPB-240 evidence).
// When the server has moved on (SPB-243): a commit while the server has newer work, or a pull with new commits on both
// sides, has Studio Pro combine them, by the rebase or merge the guard's pass carries, and push the result, but only
// when Josh's message covers the round (the pass's `combine`). A clash is backed out in Studio Pro (Abort), nothing is
// pushed, and the clashing files are named; a commit the step made stays as a local commit.
// The commit message is held to the project's outward.forbid words. Run from the workspace: it acts on the workspace it is run in.
// Before every step it prints what it is about to do (project, checkout, branch, step, commit message). SPB-245 took
// out the Windows Yes/No box that SPB-240 showed here: it often never reached Josh's screen, and his message asking for
// the step is the confirmation.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { keptInCheckout, readSettings } from "../../../lib/settings.mjs";
import { spend, takePass, unspend, untouched } from "../../../lib/vc-pass.mjs";
import { STRAYS } from "../../studio-pro-authoring/scripts/workspace-doctor.mjs";
import { findForbidden, outwardRules } from "../../../hooks/outward.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const SP_MERGE = path.join(here, "..", "..", "autonomous", "scripts", "sp-merge.ps1");
// Josh's message is spent for this step as soon as the pass is taken (SPB-245), so a second run started while this one
// is still getting ready finds it spent. Ending without success before announce() (nothing done yet: a refusal, or a
// git call that throws) gives it back; after announce() it stays, unless Studio Pro's step failed having changed
// nothing (SPB-291, lib/vc-pass.mjs untouched), which gives it back too.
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
// the guard-vc hook issues a one-use pass when Josh's latest message asks for this step; without one, nothing happens
const pass = takePass(step, step === "switch" || step === "branch" ? name ?? null : null, workspace);
// the rebase or merge comes from the guard's pass (Josh's own words), never from the command line; the pass is spent
if (argv.some((a) => /^--?(combine|rebase|merge)$/i.test(a))) refuse("how to combine comes from Josh's message, not from a flag; ask him");
if (pass.error) refuse(`${pass.error} (for ${workspace}). vc.mjs runs only as its own command, right after Josh asks for this step, in the workspace: cd "<workspace>" && node "<suite>/skills/version-control/scripts/vc.mjs" ${step} …`);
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
const git = (...a) => execFileSync("git", ["-C", checkout, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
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
// after a combine: the server's branch should be this checkout's HEAD, with Studio Pro's note on it
function checkPushed(what) {
  tryGit("fetch", "-q", "origin");
  const local = git("rev-parse", "HEAD");
  const remote = (tryGit("ls-remote", "origin", `refs/heads/${branchNow()}`) ?? "").split(/\s/)[0];
  const note = tryGit("notes", "--ref=mx_metadata", "show", local) ?? "";
  console.log(`${what}; ${branchNow()} at ${local.slice(0, 10)}; ${remote === local ? "level with the server" : `NOT level with the server (server has ${remote.slice(0, 10) || "nothing"})`}; Studio Pro note: ${note ? "yes" : "MISSING"}`);
  if (remote !== local) process.exit(1);
}
// Studio Pro's clash report: the files, then what was backed out
const clash = (failed, extra = "") => /CLASH:/.test(failed)
  ? `${failed.replace(/^FAILED:\s*/, "")}${extra} Nothing was pushed. Josh settles it in Studio Pro: Version Control > Pull, pick ${pass.combine === "merge" ? "Merge" : "Rebase"}, resolve the clash, then push.`
  : null;
// a rebase or merge Studio Pro left open (a back-out that didn't finish, a step that died part way): say so first, since
// any other step now would be wrong
function stillOpen(failed) {
  const p = (x) => tryGit("rev-parse", "--path-format=absolute", "--git-path", x);
  const open = [p("rebase-merge"), p("rebase-apply")].some((d) => d && fs.existsSync(d)) ? "rebase" : tryGit("rev-parse", "-q", "--verify", "MERGE_HEAD") ? "merge" : null;
  return open ? `${failed.replace(/^FAILED:\s*/, "")}. A ${open} is STILL OPEN in Studio Pro: nothing was pushed; do nothing else in the checkout. Josh settles or aborts it in Studio Pro (the ${open === "merge" ? "merge bar's Abort Merge" : "conflict window's Abort"}).` : null;
}

// his message named a branch ("commit to main") that isn't the one checked out: this would act on the wrong one
if (pass.target && ["commit", "push", "pull"].includes(step) && pass.target.toLowerCase() !== branchNow().toLowerCase()) refuse(`Josh's message names branch ${pass.target}, but the checkout is on ${branchNow()}, and ${step} only acts on the branch checked out. Tell him; switching branches is its own step (vc.mjs switch), with Studio Pro closed`);
if (["commit", "push", "pull"].includes(step) && !studioProOpen()) refuse(`${step} goes through Studio Pro's own Version Control, and Studio Pro isn't open on ${mpr}. Open it, then ask again.`);

if (step === "commit") {
  if (!message || !message.trim()) refuse('commit needs a message: vc.mjs commit -m "<message>"');
  // PowerShell -File would read a leading dash as a parameter name
  if (/^\s*-/.test(message)) refuse("the message can't start with a dash; start it with the ticket key");
  const bad = findForbidden(message, outwardRules(project));
  if (bad.length) refuse(`the message has ${bad.map((w) => `"${w}"`).join(", ")} in it, which this project's outward.forbid forbids; reword it`);
  // Studio Pro's Commit takes every change on disk: an agent file among them would ship with the app. Anywhere in the
  // tree (a nested CLAUDE.md or .claude too), and mxcli's catalog folder.
  const AGENT = [...STRAYS, ".mxcli"];
  const key = (p) => p.replace(/\\/g, "/").toLowerCase();
  const under = (f, s) => { const k = key(f), a = key(s); return k === a || k.startsWith(a + "/") || k.includes("/" + a + "/") || k.endsWith("/" + a); };
  // -z: paths unquoted, NUL-separated; a rename's entry is followed by its old path, which is checked too
  const changed = git("status", "--porcelain", "-z", "--untracked-files=all").split("\0").filter(Boolean).map((l) => (/^[ MADRCU?!]{2} /.test(l) ? l.slice(3) : l));
  const agent = changed.filter((f) => AGENT.some((s) => under(f, s) && !keptInCheckout(project, s)));
  if (agent.length) refuse(`these agent files are among the checkout's changes and Studio Pro's commit would take them: ${agent.join(", ")}. Move them out or have the checkout's git ignore them first`);
  if (tryGit("rev-parse", "--abbrev-ref", "@{u}") == null) refuse(`branch ${branchNow()} has no branch on the server, so Studio Pro can't push it; create branches with vc.mjs branch`);
  // the server has commits this branch lacks: Studio Pro only offers "commit and combine" (rebase or merge), which runs
  // only when Josh's message covers the whole round (SPB-243)
  if (tryGit("fetch", "-q", "origin") == null) refuse("couldn't reach the server (git fetch failed), so it can't tell whether the server has newer work; check the connection and ask again");
  const behind = behindBy();
  if (behind > 0 && !pass.combine) refuse(`the server has ${behind} commit(s) ${branchNow()} doesn't, so Studio Pro has to combine them with this commit (rebase or merge). Josh's message asked to commit but not to pull them in; ask him, e.g. "commit, pull and push" (add "merge" to merge instead of rebase)`);
  // Studio Pro's Commit takes its own in-memory model, so a connection write still reaching disk isn't lost; the .mpr
  // settling for 8 s (60 s at most) is only a pause so Studio Pro has taken the last call before its Commit window opens
  let last = fs.statSync(mpr).mtimeMs, still = Date.now();
  const settleBy = Date.now() + 60_000;
  while (Date.now() - still < 8000 && Date.now() < settleBy) { await new Promise((r) => setTimeout(r, 1000)); const m = fs.statSync(mpr).mtimeMs; if (m !== last) { last = m; still = Date.now(); } }
  const files = changed.length;
  const changes = `${files} file(s) changed on disk; model changes in Studio Pro aren't counted here`;
  announce(behind > 0
    ? `on ${branchNow()} through Studio Pro: COMMIT Josh's changes (${changes}), PULL the server's ${behind} newer commit(s) and combine them by ${HOW[pass.combine]}, then PUSH the result. If the two clash, nothing is pushed and the combine is backed out.`
    : `COMMIT AND PUSH on ${branchNow()} through Studio Pro (${changes}).`, message);
  const before = git("rev-parse", "HEAD");
  const serverNow = () => (tryGit("ls-remote", "origin", `refs/heads/${branchNow()}`) ?? "").split(/\s/)[0];
  const serverBefore = serverNow();
  const r = behind > 0 ? sp("-Step", "commit", "-Message", message, "-Combine", pass.combine) : sp("-Step", "commit", "-Message", message);
  if (r.failed) {
    // a Sign In or Error box during the push half, or a clash while combining, leaves a commit made but not pushed
    const now = tryGit("rev-parse", "HEAD");
    // any move of HEAD means Studio Pro committed (a rebase may have rewritten what was here, so no ancestry test)
    const made = !!now && now !== before;
    const kept = made ? ` Your changes ARE committed locally (${now.slice(0, 10)}) but not pushed: never commit them again.` : "";
    const open = stillOpen(r.failed), clashed = clash(r.failed, kept);
    // nothing committed AND nothing (say, older unpushed commits) reached the server
    if (untouched({ before, after: now, open: !!open, clash: !!clashed, failed: r.failed }) && untouched({ before: serverBefore, after: serverNow() })) {
      acting = false;
      refuse(`${r.failed}. Nothing was committed, so Josh's ask still stands: put right what stopped it, then run the commit again`);
    }
    refuse(open ?? clashed ?? (made ? `${r.failed}.${kept} When Josh asks, push it (vc.mjs push), or pull and push if the server is ahead` : `${r.failed}. Nothing was committed`));
  }
  console.log(r);
  if (behind > 0) { checkPushed(`committed, combined with the server's ${behind} commit(s) by ${pass.combine} and pushed`); process.exit(0); }
  const local = git("rev-parse", "HEAD");
  // the window closing with no commit looks the same as Josh pressing Cancel in it, so his ask stays spent
  if (local === before) refuse("Studio Pro's Commit window closed but no commit was made (if Josh cancelled it, don't run it again unless he asks)");
  tryGit("fetch", "-q", "origin");
  const remote = (tryGit("ls-remote", "origin", `refs/heads/${branchNow()}`) ?? "").split(/\s/)[0];
  const note = tryGit("notes", "--ref=mx_metadata", "show", local) ?? "";
  console.log(`committed ${local.slice(0, 10)} on ${branchNow()}; ${remote === local ? "pushed" : `NOT pushed (server has ${remote.slice(0, 10) || "nothing"})`}; Studio Pro note: ${note ? "yes" : "MISSING"}`);
  if (remote !== local) process.exit(1);
} else if (step === "push") {
  const n = ahead();
  if (!(n > 0)) refuse(Number.isNaN(n) ? `branch ${branchNow()} has no branch on the server` : "nothing to push");
  const serverAt = () => (tryGit("ls-remote", "origin", `refs/heads/${branchNow()}`) ?? "").split(/\s/)[0];
  const remoteBefore = serverAt();
  announce(`PUSH ${n} commit(s) on ${branchNow()} to the server through Studio Pro`);
  const r = sp("-Step", "push");
  // nothing reached the server: his ask still stands (SPB-291)
  const giveBack = (open = false, failed = "") => { if (untouched({ before: remoteBefore, after: serverAt(), open, failed })) acting = false; };
  if (r.failed) { const open = stillOpen(r.failed); giveBack(!!open, r.failed); refuse(open ?? r.failed); }
  console.log(r);
  const remote = serverAt();
  if (remote !== git("rev-parse", "HEAD")) giveBack();
  if (remote !== git("rev-parse", "HEAD")) refuse(`Studio Pro said pushed, but the server's ${branchNow()} is ${remote.slice(0, 10) || "missing"}`);
  console.log(`pushed ${n} commit(s) on ${branchNow()}`);
} else if (step === "pull") {
  if (tryGit("fetch", "-q", "origin") == null) refuse("couldn't reach the server (git fetch failed), so it can't tell whether both sides have new commits; check the connection and ask again");
  const mine = ahead(), theirs = behindBy();
  const both = mine > 0 && theirs > 0;
  if (both && !pass.combine) refuse(`${branchNow()} has ${mine} commit(s) not on the server and the server has ${theirs} new one(s), so Studio Pro has to combine them (rebase or merge) and the result has to be pushed. Josh's message asked to pull but not to push; ask him, e.g. "pull and push" (add "merge" to merge instead of rebase)`);
  // backing a clash out discards what the combine changed; uncommitted work must not be in the way of that
  const dirty = both ? git("status", "--porcelain", "--untracked-files=no") : "";
  if (dirty) refuse(`the checkout has uncommitted changes, and combining with the server's work could have to back out over them. Ask Josh for the whole round instead ("commit, pull and push"), which commits them first:\n${dirty.split("\n").slice(0, 10).join("\n")}`);
  announce(both
    ? `on ${branchNow()} through Studio Pro: PULL the server's ${theirs} newer commit(s), combine them with Josh's ${mine} unpushed commit(s) by ${HOW[pass.combine]}, then PUSH the result. If the two clash, nothing is pushed and the combine is backed out.`
    : `PULL the latest from the server into ${branchNow()} through Studio Pro`);
  const headBefore = tryGit("rev-parse", "HEAD");
  const r = both ? sp("-Step", "pull", "-Combine", pass.combine) : sp("-Step", "pull");
  // nothing pulled, nothing left open, not a clash Studio Pro backed out: his ask still stands (SPB-291)
  if (r.failed && untouched({ before: headBefore, after: tryGit("rev-parse", "HEAD"), open: !!stillOpen(r.failed), clash: /CLASH:/.test(r.failed), failed: r.failed })) acting = false;
  if (r.failed) refuse(stillOpen(r.failed) ?? clash(r.failed, ` Your ${mine} commit(s) are still here, not pushed.`) ?? r.failed);
  console.log(r);
  if (both) checkPushed(/nothing left to push/.test(r)
    ? `pulled ${theirs} commit(s); your ${mine} commit(s) were already on the server, so the ${pass.combine} left nothing to push`
    : `pulled ${theirs} commit(s), combined by ${pass.combine} and pushed`);
  else console.log(`${branchNow()} at ${git("rev-parse", "--short", "HEAD")}`);
} else {
  if (!name) refuse(`${step} needs a branch name`);
  if (studioProOpen()) refuse(`${step} changes the checkout's files, so Studio Pro must be closed first (it's open on ${mpr}). Close it, then ask again.`);
  // untracked files don't stop a switch (git refuses one it would overwrite, below)
  const dirty = git("status", "--porcelain", "--untracked-files=no");
  if (dirty) refuse(`the checkout has uncommitted changes; commit them (vc.mjs commit) or have Josh deal with them first:\n${dirty.split("\n").slice(0, 10).join("\n")}`);
  if (step === "switch") {
    if (tryGit("fetch", "-q", "origin") == null) refuse("couldn't reach the server (git fetch failed); check the connection and ask again");
    const local = tryGit("rev-parse", "--verify", "--quiet", `refs/heads/${name}`);
    const remote = tryGit("rev-parse", "--verify", "--quiet", `refs/remotes/origin/${name}`);
    if (!local && !remote) refuse(`no branch ${name} here or on the server`);
    announce(`SWITCH the checkout to branch ${name}`);
    try { git("switch", "-q", name); } catch (e) { acting = false; refuse(`git couldn't switch to ${name}: ${String(e.stderr || e.message).trim().split("\n")[0]}`); }
    console.log(`switched to ${name} (${git("rev-parse", "--short", "HEAD")}); open Studio Pro on it`);
  } else {
    if (tryGit("rev-parse", "--verify", "--quiet", `refs/heads/${name}`) || tryGit("ls-remote", "--exit-code", "origin", `refs/heads/${name}`)) refuse(`branch ${name} already exists; switch to it instead`);
    const from = branchNow();
    if (tryGit("check-ref-format", "--branch", name) == null) refuse(`${name} isn't a valid branch name`);
    announce(`CREATE branch ${name} from ${from}, PUBLISH it to the server and switch to it`);
    try { git("switch", "-q", "-c", name); } catch (e) { acting = false; refuse(`git couldn't create ${name}: ${String(e.stderr || e.message).trim().split("\n")[0]}`); }
    try { git("push", "-q", "-u", "origin", `HEAD:refs/heads/${name}`); }
    catch (e) {
      // Studio Pro can't use a branch that isn't on the server: undo the local one and stay where we were
      tryGit("switch", "-q", from); tryGit("branch", "-D", name);
      // nothing changed only if it's back where it was; then his ask isn't used up
      const back = branchNow() === from && !tryGit("rev-parse", "--verify", "--quiet", `refs/heads/${name}`);
      if (back) acting = false;
      else refuse(`couldn't publish ${name}, and couldn't put the checkout back: it is on ${branchNow()}${tryGit("rev-parse", "--verify", "--quiet", `refs/heads/${name}`) ? `, and the local branch ${name} still exists` : ""}. Tell Josh; don't try again until he has looked`);
      const lines = String(e.stderr || e.message).trim().split("\n");
      refuse(`couldn't publish ${name} (${(lines.find((l) => /^(fatal|error):/.test(l)) ?? lines[0]).trim()}); nothing changed, still on ${from}`);
    }
    console.log(`created ${name} from ${from} at ${git("rev-parse", "--short", "HEAD")}, published it and switched to it; open Studio Pro on it`);
  }
}
