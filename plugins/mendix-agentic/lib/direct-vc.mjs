// Claude's own commit and push over Studio Pro's connection (its vc_commit and vc_push handlers), on a Studio Pro
// it is proven on (SPB-153). The handler hook (hooks/guard-handlers.mjs) runs checkBefore() before each call and denies it on
// a refusal; hooks/after-vc.mjs runs checkAfter() once Studio Pro has answered and tells Claude what really happened.
// These are vc.mjs's checks for a commit and a push, minus what only its Studio Pro window needed:
//   * the message: there, not starting with a dash, no word the project's outward.forbid bans
//   * the branch: the one checked out is the one Josh's latest message names, when it names one ("commit to main")
//   * the changes: no agent file (CLAUDE.md, .claude, .mxcli …) among them, which the commit would take
//   * the server: the branch is on it, it can be reached, and it has nothing the branch lacks. When it has, Studio Pro
//     must combine first, which its connection can't: that stays vc.mjs's job (Josh, SPB-153)
//   * a push has something to push
//   * a commit: a private constant without a value in the active run configuration (lib/private-constants.mjs,
//     SPB-125), an error Studio Pro counts that mx check doesn't, is named as a note: vc_commit goes through
//     all the same, and the commit doesn't carry it (SPB-300); a check that can't run is a note
//   * a commit: no error in the app (errorsBefore, asked last): vc_commit asks nothing about one and commits (SPB-300). Not known counts as no: vc.mjs then commits through that window
//   * Studio Pro isn't showing its version-control sign-in box (lib/sign-in-box.mjs, read-only); a look that fails is
//     a note and the step goes ahead, as in vc.mjs
// Every other version (up to 11.14 has no handlers) keeps vc.mjs, and a
// hands-off run keeps commit.mjs: both refused by the hook before anything here runs.
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { keptInCheckout } from "./settings.mjs";
import { ASK_FIRST, clearBeforeCommit, CLEAR_LIMIT, clearNote, clearRefusal, modelWrites, saveCommand } from "./model-writes.mjs";
import { boxedBefore, cancelQuestion, LATE_MS, LOCK_MS, provenVersion, whenLockFree } from "./vc-connection.mjs";
import { findSignInBox, PROBE_MS, signInMessage } from "./sign-in-box.mjs";
import { asksFor, branchNamedFor } from "./vc-words.mjs";
import { trackedChanges } from "./after-sign-in.mjs";
import { askServer, fetchProblem, netGit } from "./net-git.mjs";
import { STRAYS } from "../skills/studio-pro-authoring/scripts/workspace-doctor.mjs";
import { findForbidden, outwardRules } from "../hooks/outward.mjs";
import { checkPrivateConstants } from "./private-constants.mjs";
import { answerKind, TIMED } from "./vc-answer.mjs";
import { BY_HAND, whoServes } from "./connection-owner.mjs";
import { appErrorsWithin, checkFile, named, noteCheck, readCheck } from "./commit-check.mjs";

export const STEP = { vc_commit: "commit", vc_push: "push" };
// the commit or push step a handler name is, or null (own names only: "constructor" is no step)
export const stepOf = (name) => (Object.hasOwn(STEP, name) ? STEP[name] : null);
// where the state note for a handler's call is kept (one per handler, so a commit and a push in one turn don't share it)
export const noteFile = (dir, handler) => path.join(dir, ".claude", "state", `direct-vc-${handler}.json`);

// This project commits and pushes by calling Studio Pro directly: its Studio Pro is proven for it (studio-pro-versions.mjs)
export const directRoute = (project) => !!project && provenVersion(project.studioProVersion);

// the branch's server branch: { remote, branch } from its upstream (origin/ticket/X-1 → origin, ticket/X-1), or null
function upstreamOf(tryGit) {
  const remote = tryGit("config", `branch.${tryGit("rev-parse", "--abbrev-ref", "HEAD")}.remote`);
  const full = tryGit("rev-parse", "--abbrev-ref", "@{u}");
  if (!remote || !full || !full.startsWith(remote + "/")) return null;
  return { remote, branch: full.slice(remote.length + 1) };
}

function gitIn(checkout, left = () => 20000) {
  const git = (...a) => execFileSync("git", ["-C", checkout, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: Math.min(20000, left()) }).trim();
  const tryGit = (...a) => { try { return git(...a); } catch { return null; } };
  return { git, tryGit };
}

// an agent file among the changes would ship with the app (vc.mjs agentFiles)
export function agentFiles(project, changed) {
  const AGENT = [...STRAYS, ".mxcli"];
  const key = (p) => p.replace(/\\/g, "/").toLowerCase();
  const under = (f, s) => { const k = key(f), a = key(s); return k === a || k.startsWith(a + "/") || k.includes("/" + a + "/") || k.endsWith("/" + a); };
  return changed.filter((f) => AGENT.some((s) => under(f, s) && !keptInCheckout(project, s)));
}

// Before a vc_commit or vc_push: { ok: true, head, notes: [...] } or { ok: false, reason }.
// said: Josh's latest message (lib/vc-words.mjs latestWords().text), or null.
// The guard's time, from its start, inside its limit in hooks.json (235 s): these checks and the errors end by GUARD.checks, the last
// look by GUARD.all. until: when the checks have to be over; each command gets at most what is left, and out of time is a no.
// GUARD_OVER: the longest that one command can go past it (the two looks of private-constants.mjs, or git being stopped)
// Before a commit that would wait behind Studio Pro's unsaved question, clearing that comes in between (saveFirst), at most GUARD.save, and
// only when the checks were over by GUARD.saveBy. What it took is added to both ends (guardEnds), up to what the limit holds.
export const GUARD = { checks: 70_000, errorsLeast: 5_000, all: 105_000, saveBy: 45_000, save: CLEAR_LIMIT + LOCK_MS }, GUARD_OVER = 20_000;
export const guardEnds = (started, took = 0) => {
  const last = GUARD.saveBy + GUARD.save + GUARD.errorsLeast;
  return took ? { checks: started + Math.min(GUARD.checks + took, last), all: started + Math.min(GUARD.all + took, last + GUARD.all - GUARD.checks) } : { checks: started + GUARD.checks, all: started + GUARD.all };
};
export function checkBefore({ handler, payload = {}, project, said = null, until = Infinity, signIn = findSignInBox, privates = checkPrivateConstants }) {
  const left = () => Math.max(1000, until - Date.now()), late = () => Date.now() >= until;
  const step = STEP[handler];
  const no = (reason) => ({ ok: false, reason });
  const checkout = project.checkoutDir;
  if (!checkout || !fs.existsSync(path.join(checkout, ".git"))) return no(`there is no git checkout at ${checkout}, so nothing can be checked before the ${step}`);
  const slow = () => no(`the checks before the ${step} took longer than they may (a slow server or a busy computer); call ${handler} again`);
  const { tryGit } = gitIn(checkout, left);
  const branch = tryGit("rev-parse", "--abbrev-ref", "HEAD");
  if (!branch || branch === "HEAD") return no(`the checkout isn't on a branch, so there is nothing to ${step} to`);
  const notes = [];

  if (step === "commit") {
    const message = typeof payload.message === "string" ? payload.message : "";
    if (!message.trim()) return no('a commit needs a message: { "message": "<ticket key>: <what changed>" }');
    if (/^\s*-/.test(message)) return no("the message can't start with a dash; start it with the ticket key");
    const bad = findForbidden(message, outwardRules(project));
    if (bad.length) return no(`the message has ${bad.map((w) => `"${w}"`).join(", ")} in it, which this project's outward.forbid forbids; reword it`);
  }

  // his message named a branch ("commit to main") that isn't the one checked out
  const target = said && asksFor(said, step) ? branchNamedFor(said, step) : null;
  if (target && target.toLowerCase() !== branch.toLowerCase()) return no(`Josh's message names branch ${target}, but the checkout is on ${branch}, and a ${step} only acts on the branch checked out. Tell him; switching branches is its own step (version-control, vc.mjs switch), with Studio Pro closed`);

  if (step === "commit") {
    const changed = trackedChanges(checkout, { untracked: true, timeoutMs: Math.min(20_000, left()) });
    if (late()) return slow();
    if (!changed) return no("git couldn't say what is changed in the checkout (git status failed), so the changes can't be checked; run it again");
    const agent = agentFiles(project, changed);
    if (agent.length) return no(`these agent files are among the checkout's changes and Studio Pro's commit would take them: ${agent.join(", ")}. Move them out or have the checkout's git ignore them first`);
    const pc = privates({ mpr: project.mprPath, version: project.studioProVersion, noteOnly: true });
    if (!pc.checked) notes.push(`couldn't check the private constants (${pc.reason})`);
    else if (pc.refuse) return no(pc.lines.join("\n"));
    else notes.push(...pc.lines.filter((l) => /^\s*note:/.test(l)).map((l) => l.trim().replace(/^note:\s*/, "")));
  }

  if (late()) return slow();
  const up = upstreamOf(tryGit);
  if (!up) return no(`branch ${branch} has no branch on the server, so Studio Pro can't push it; create branches with version-control (vc.mjs branch)`);
  // the hook that asks has little time (GUARD), so git gives up sooner here than in vc.mjs
  const noFetch = fetchProblem(checkout, { remote: up.remote, timeoutMs: Math.min(40_000, left()), quietSec: 20 });
  if (noFetch) return no(`${noFetch.why} can't tell whether the server has newer work; ${noFetch.first} ${step} again`);
  const behind = Number(tryGit("rev-list", "--count", "HEAD..@{u}") ?? 0);
  if (behind > 0) return no(`the server has ${behind} commit(s) ${branch} doesn't, and Studio Pro's connection can't combine them. Use version-control instead (node <suite>/skills/version-control/scripts/vc.mjs ${step === "commit" ? 'commit -m "<message>"' : "pull, then vc.mjs push"}), which combines through Studio Pro`);
  if (step === "push") {
    const ahead = Number(tryGit("rev-list", "--count", "@{u}..HEAD") ?? NaN);
    if (!(ahead > 0)) return no("nothing to push: the server already has every commit on this branch");
  }

  if (late()) return slow();
  const box = signIn(project.mprPath, { timeoutMs: Math.min(PROBE_MS, left()) });
  if (box.state === "present") return no(signInMessage(step));
  if (late()) return slow();
  if (box.state !== "absent") notes.push(`couldn't look for Studio Pro's sign-in box (${box.detail}); going on with the ${step}`);
  return { ok: true, head: tryGit("rev-parse", "HEAD"), branch, notes, windows: box.windows ?? null, looked: box.state === "absent" };
}

// Before a vc_commit that passed checkBefore: documents the suite's scripts changed through the model service, which Studio Pro would ask
// about for the call's whole 30 s, are cleared of that (lib/model-writes.mjs, SPB-328). checkBefore's answer in, the same shape out;
// took: how long Studio Pro was looked at, 0 when it wasn't. What was saved is a note; unsaved work that isn't the suite's is a no
export function saveFirst(r, { project, started = Date.now(), clear = clearBeforeCommit, noted = modelWrites }) {
  if (!noted(project.mprPath).length) return { ...r, took: 0 };
  const from = Date.now();
  if (from > started + GUARD.saveBy) return { ok: false, took: 0, reason: "the checks before the commit took so long (a slow server or a busy computer) that there was no time left to save the document a suite script changed; call vc_commit again" };
  const c = clear(project.mprPath, { lockFree: whenLockFree }), no = clearRefusal(project.mprPath, c), took = Math.max(1, Date.now() - from);
  if (no) return { ok: false, took, reason: no };
  const note = clearNote(c); return { ...r, took, notes: note ? [...r.notes, note] : r.notes };
}

// Before a vc_commit that passed checkBefore: the reason not to send it over the app's errors, or null (SPB-300).
// ms: how long the hook can wait. The check goes on without it, so the next try finds it done; when that one runs out of time too, or
// the check that went on couldn't tell, the way out is named instead of asking for a third.
const ASKED_MS = 10 * 60_000;
export async function errorsBefore({ root, project, port = project.mcpPort, ms = 40_000, ask = appErrorsWithin }) {
  const start = Date.now(), old = readCheck(root), again = old && start - old.asked >= 0 && start - old.asked < ASKED_MS ? old : null;
  const r = await ask(root, ms, port), why = readCheck(root)?.why ?? r.why;
  if (r.running && !again) noteCheck(root, { asked: start });
  else if (!r.running) try { fs.rmSync(checkFile(root), { force: true }); } catch {}
  if (r.state === "clean") return null;
  if (r.state === "other") return `${r.why}. Nothing was committed`;
  if (r.state === "errors") return `the app has ${named(r)}. A commit over Studio Pro's connection goes through over errors, so the suite stops it here. Put them right (check-all.mjs, mx-check.mjs), then commit again`;
  if (r.running && !again) return "the app is still being checked for errors, which takes a minute or two after Studio Pro has opened. The check goes on: call vc_commit again in a minute";
  return `whether the app has errors couldn't be told (${r.running ? why : r.why}), and a commit over Studio Pro's connection would go through over them. Commit with version-control instead (node <suite>/skills/version-control/scripts/vc.mjs commit -m "<message>"): it goes through Studio Pro's Commit window, which asks for itself`;
}

// The last thing before the step is let go (the check for errors can take a minute): the windows open now and where the branch is, a
// Sign In box that came up meanwhile, and whose Studio Pro answers on the port the session uses, asked afresh (hooks/connection-app.mjs
// keeps its answer for a while). checkBefore's answer in, the same shape out
export function lookAgain(r, { handler, project, port = project.mcpPort, until = Date.now() + 60_000, signIn = findSignInBox, owner = whoServes }) {
  const left = () => Math.max(1000, until - Date.now()), step = STEP[handler], box = signIn(project.mprPath, { timeoutMs: Math.min(PROBE_MS, Math.ceil(left() / 2)) }), { tryGit } = gitIn(project.checkoutDir, left);
  if (box.state === "present") return { ok: false, reason: signInMessage(step) };
  const branch = tryGit("rev-parse", "--abbrev-ref", "HEAD");
  if (branch !== r.branch) return { ok: false, reason: `the checkout was on ${r.branch} when the checks began and is on ${branch ?? "no branch"} now` };
  const head = tryGit("rev-parse", "HEAD"), who = owner(port, project.mprPath, { ms: left() });
  if (who.is === "other") return { ok: false, reason: `${who.text}. ${BY_HAND}` };
  if (who.is !== "own") return { ok: false, reason: `the connection isn't proven to be this app's (${who.why}), and the ${step} could be another app's. Use version-control instead (node <suite>/skills/version-control/scripts/vc.mjs ${step === "commit" ? 'commit -m "<message>"' : "push"}): it goes through Studio Pro's own window when it can't prove it either` };
  return { ...r, head, windows: box.windows ?? null, looked: box.state === "absent" };
}

// ---- what holds a step that ran out of time (SPB-305) ----
const SP_COMMIT = fileURLToPath(new URL("../skills/autonomous/scripts/sp-commit.ps1", import.meta.url));
// The box Studio Pro shows for a push that didn't go ("... could not be sent to the remote repository"): closed, and what it
// said returned; "" when there is none, or none could be looked for
export const UNSENT_MS = 60_000, SERVER_MS = 40_000, FETCH_MS = 15_000;
export function closeNotSent(mpr) {
  const r = whenLockFree(() => spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", SP_COMMIT, "-Mpr", mpr, "-Unsent"], { encoding: "utf8", timeout: UNSENT_MS, windowsHide: true }));
  return r.status === 0 ? String(r.stdout ?? "").replace(/\s+/g, " ").trim() : "";
}
// { signIn: true } | { said, over } | null. said: the box by its words; over: it is answered and the step went no further.
// was: the windows open before the step, null when not known; a question or box from before it isn't this step's, so it is only named.
// Known limit: an unsaved-changes question a person opens themselves while the step runs looks the same, and is answered Cancel
function heldBy({ step, mpr, was, signIn, question, notSent }) {
  const look = signIn(mpr), open = look.windows ?? [];
  if (look.state === "present") return { signIn: true, said: "Studio Pro is showing its version-control Sign In box, which holds it until Josh answers it" };
  if (step === "push" && !boxedBefore(was) && open.some((w) => w === "Error" || w === "Warning")) { const said = notSent(mpr); if (said) return { said, over: !/ still open /.test(said) }; }
  if (open.includes("Question")) {
    if (!was || was.includes("Question")) return { said: "Studio Pro has a question open, which may be what holds it: Josh answers it there" };
    const said = question(mpr, step);
    if (/^UNSAVED:/.test(said)) return { said: said.replace(/^UNSAVED:\s*/, ""), over: !/ still open /.test(said), unsaved: true };
    return { said: said || "Studio Pro asks a question, which holds it: Josh answers it there" };
  }
  const boxes = open.filter((w) => w === "Error" || w === "Warning");
  return boxes.length ? { said: `Studio Pro has a box open (${boxes.join(", ")})${was && boxedBefore(was) ? ", as it had before this step" : ", which may be what holds it"}: read it there` } : null;
}
const nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// Does the server's branch have this commit: { is: "has" (its tip, or under newer work) | "lacks" | "unknown", tip, branch }. A tip that isn't
// here (a colleague's) is fetched to look under it, the branch's commits only (as vc.mjs's serverSays); tip null: no answer
function onServer(checkout, tryGit, local, sha, { timeoutMs = 15_000, quietSec = 10 } = {}) {
  const { remote, branch } = upstreamOf(tryGit) ?? { remote: "origin", branch: local }, s = askServer(checkout, branch, { remote, tries: 1, timeoutMs, quietSec });
  if (!s.known) return { is: "unknown", tip: null, branch };
  const { tip } = s, here = () => tryGit("cat-file", "-e", `${tip}^{commit}`) !== null;
  if (!tip || !sha) return { is: "lacks", tip, branch };
  if (tip === sha) return { is: "has", tip, branch };
  if (!here()) netGit(checkout, ["fetch", "-q", "--no-tags", "--refmap=", remote, `refs/heads/${branch}`], { timeoutMs: FETCH_MS, quietSec: 10 });
  return { is: !here() ? "unknown" : tryGit("merge-base", "--is-ancestor", sha, tip) !== null ? "has" : "lacks", tip, branch };
}

// After Studio Pro answered (or the call failed). before: HEAD as checkBefore saw it, or null.
// → { ok, text }: text tells Claude what happened, from git, never from Studio Pro's words alone.
// A commit that ran out of time is looked for in git for lateMs, and on the server (SPB-305). was: the windows open before it.
export function checkAfter({ handler, project, answer = "", failed = false, before = null, was = null, lateMs = LATE_MS, signIn = findSignInBox, question = cancelQuestion, notSent = closeNotSent }) {
  const step = STEP[handler];
  const { tryGit } = gitIn(project.checkoutDir);
  let head = tryGit("rev-parse", "HEAD");
  const branch = tryGit("rev-parse", "--abbrev-ref", "HEAD");
  const said = String(answer).trim();
  // only Studio Pro's own refusal ("There are no changes to commit.") is over, or a call that never reached it (lib/vc-answer.mjs)
  const kind = answerKind(handler, said, { failed }), unsure = kind === "late", never = kind === "never";
  const inWords = unsure && (!said || TIMED.test(said)) ? "didn't answer in time" : `ended with "${said.slice(0, 300)}"`, noAnswer = !said || TIMED.test(said) ? `${inWords} (${said || "no answer"})` : `${inWords}, which isn't an answer of Studio Pro's`;
  let held = null;
  if (step === "commit" && unsure) {
    const landed = () => !!before && (head = tryGit("rev-parse", "HEAD")) !== before;
    if (!landed()) held = heldBy({ step, mpr: project.mprPath, was, signIn, question, notSent });
    for (const end = Date.now() + (held?.signIn ? 0 : held?.over ? Math.min(lateMs, 3000) : lateMs); !landed() && before && Date.now() < end;) nap(500);
  }
  const note = head ? !!tryGit("notes", "--ref=mx_metadata", "show", head) : false;
  if (step === "commit") {
    const made = !!head && !!before && head !== before;
    if (made && kind !== "ok") {
      const s = onServer(project.checkoutDir, tryGit, branch, head).is, at = head.slice(0, 10);
      return { ok: s === "has", text: `Studio Pro's commit ${inWords}, but it landed: ${at} on ${branch}; Studio Pro note: ${note ? "yes" : "MISSING"}. ${s === "has" ? "The server has it too: nothing is left to do" : s === "lacks" ? "It is NOT on the server yet: push it now (vc_push)" : "Whether the server has it couldn't be told, since it couldn't be asked: vc_push says when there is nothing to push"}. Never commit it again.` };
    }
    if (made) return { ok: true, text: `committed ${head.slice(0, 10)} on ${branch}; Studio Pro note: ${note ? "yes" : "MISSING"}. Not pushed yet: push it now (vc_push), then tell Josh the commit and how the push ended.` };
    const none = before ? `there is NO new commit: ${branch} is still at ${before.slice(0, 10)}, here and so on the server` : `${branch} is at ${head ? head.slice(0, 10) : "?"}, and where it was before isn't known`;
    if (never) return { ok: false, text: `the commit never reached Studio Pro (${said}): nothing was sent, so none is coming. ${none[0].toUpperCase()}${none.slice(1)}. See that Studio Pro is open on this app and its connection answers, then commit again.` };
    if (unsure && held?.over) return { ok: false, text: `${before ? `no commit was made (${branch} is still at ${before.slice(0, 10)}), and none is coming` : `the commit was stopped, so none is coming; ${none}, so check git log first`}: ${held.said}. ${held.unsaved ? `Save the app first (${saveCommand(project.mprPath)}), then commit again. ${ASK_FIRST}` : "Put that right, then commit again"}.` };
    if (unsure) return { ok: false, text: `Studio Pro's commit ${noAnswer}. Right now ${none}. ${held ? `${held.said}. The commit may still land once that is answered` : "It may still land"}. Never commit again; tell Josh, and read git log after Studio Pro is done or he has dealt with it.` };
    if (!before) return { ok: kind === "ok", text: `Studio Pro answered: ${said || "nothing"}. ${branch} is at ${head ? head.slice(0, 10) : "?"}; check git log before going on.` };
    return { ok: false, text: `no commit was made (${branch} is still at ${before.slice(0, 10)}). Studio Pro answered: ${said.replace(/\.$/, "") || "nothing"}. Put right what it says, then commit again.` };
  }
  // the branch the push goes to on the server (its upstream), not one of the same local name
  const up = onServer(project.checkoutDir, tryGit, branch, head, { timeoutMs: SERVER_MS, quietSec: 20 }), remote = up.tip;
  if (up.is === "unknown") return { ok: false, text: `${remote === null ? "the server couldn't be asked whether it has" : `the server's ${up.branch} is at ${remote.slice(0, 10)}, which couldn't be brought in to see if it holds`} ${head ? head.slice(0, 10) : "the commit"}, so whether the push landed couldn't be told. Never commit it again; when the server answers, push again: that says when there is nothing to push. Studio Pro answered: ${said || "nothing"}` };
  if (up.is === "has") {
    // the commit can be there and Studio Pro still show its "could not be sent" box (seen on 11.17.0, its note's push refused): left
    // open it would hold the next step
    const box = kind !== "ok" ? heldBy({ step, mpr: project.mprPath, was, signIn, question, notSent }) : null;
    return { ok: true, text: `pushed: the server's ${up.branch} ${remote === head ? `is at ${head.slice(0, 10)}, level with the checkout` : `has ${head.slice(0, 10)}, with newer work on top (it is at ${remote.slice(0, 10)})`}; Studio Pro note: ${note ? "yes" : "MISSING"}.${!box ? "" : box.over ? " Studio Pro took it for not sent and showed a box, which is closed now; its note may not be on the server until the next push." : ` ${box.said}.`}` };
  }
  held = unsure ? heldBy({ step, mpr: project.mprPath, was, signIn, question, notSent }) : null;
  if (held?.over) return { ok: false, text: `NOT pushed: ${held.said}. The commit ${head ? head.slice(0, 10) : ""} is here, only not on the server: never commit it again. ${held.unsaved ? `Save the app first (${saveCommand(project.mprPath)}; ${ASK_FIRST[0].toLowerCase()}${ASK_FIRST.slice(1)}), then push` : "Push"} again (vc_push).` };
  if (never) return { ok: false, text: `NOT pushed: the push never reached Studio Pro (${said}), so nothing was sent. The commit ${head ? head.slice(0, 10) : ""} is here: never commit it again. See that Studio Pro is open on this app and its connection answers, then push again (vc_push).` };
  if (unsure) return { ok: false, text: `Studio Pro's push ${noAnswer}, and the server's ${up.branch} is ${remote ? remote.slice(0, 10) : "missing"}, not ${head ? head.slice(0, 10) : "?"}. ${held ? `${held.said}. ` : ""}It may still land once Studio Pro is answered: tell Josh, and check the server's branch before pushing again.` };
  return { ok: false, text: `NOT pushed: the server's ${up.branch} is ${remote ? remote.slice(0, 10) : "missing"}, the checkout is at ${head ? head.slice(0, 10) : "?"}. The commit is here, only not on the server: never commit it again. Studio Pro answered: ${said || "nothing"}.` };
}
