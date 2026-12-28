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
import { boxedBefore, cancelQuestion, LATE_MS, provenVersion, whenLockFree } from "./vc-connection.mjs";
import { findSignInBox, signInMessage } from "./sign-in-box.mjs";
import { asksFor, branchNamedFor } from "./vc-words.mjs";
import { trackedChanges } from "./after-sign-in.mjs";
import { askServer, fetchProblem } from "./net-git.mjs";
import { STRAYS } from "../skills/studio-pro-authoring/scripts/workspace-doctor.mjs";
import { findForbidden, outwardRules } from "../hooks/outward.mjs";
import { checkPrivateConstants } from "./private-constants.mjs";
import { appErrorsWithin, checkFile, named, noteCheck, readCheck } from "./commit-check.mjs";

export const STEP = { vc_commit: "commit", vc_push: "push" };
// the commit or push step a handler name is, or null (own names only: "constructor" is no step)
export const stepOf = (name) => (Object.hasOwn(STEP, name) ? STEP[name] : null);
// where the state note for a handler's call is kept (one per handler, so a commit and a push in one turn don't share it)
export const noteFile = (dir, handler) => path.join(dir, ".claude", "state", `direct-vc-${handler}.json`);
// Studio Pro's answers on success (as lib/vc-connection.mjs reads them)
export const OK = { vc_commit: /Committed successfully/i, vc_push: /Push succeeded/i };

// This project commits and pushes by calling Studio Pro directly: its Studio Pro is proven for it (studio-pro-versions.mjs)
export const directRoute = (project) => !!project && provenVersion(project.studioProVersion);

// the branch's server branch: { remote, branch } from its upstream (origin/ticket/X-1 → origin, ticket/X-1), or null
function upstreamOf(tryGit) {
  const remote = tryGit("config", `branch.${tryGit("rev-parse", "--abbrev-ref", "HEAD")}.remote`);
  const full = tryGit("rev-parse", "--abbrev-ref", "@{u}");
  if (!remote || !full || !full.startsWith(remote + "/")) return null;
  return { remote, branch: full.slice(remote.length + 1) };
}

function gitIn(checkout) {
  const git = (...a) => execFileSync("git", ["-C", checkout, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 20000 }).trim();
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
export function checkBefore({ handler, payload = {}, project, said = null, signIn = findSignInBox, privates = checkPrivateConstants }) {
  const step = STEP[handler];
  const no = (reason) => ({ ok: false, reason });
  const checkout = project.checkoutDir;
  if (!checkout || !fs.existsSync(path.join(checkout, ".git"))) return no(`there is no git checkout at ${checkout}, so nothing can be checked before the ${step}`);
  const { tryGit } = gitIn(checkout);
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
    const changed = trackedChanges(checkout, { untracked: true, timeoutMs: 20_000 });
    if (!changed) return no("git couldn't say what is changed in the checkout (git status failed), so the changes can't be checked; run it again");
    const agent = agentFiles(project, changed);
    if (agent.length) return no(`these agent files are among the checkout's changes and Studio Pro's commit would take them: ${agent.join(", ")}. Move them out or have the checkout's git ignore them first`);
    const pc = privates({ mpr: project.mprPath, version: project.studioProVersion, noteOnly: true });
    if (!pc.checked) notes.push(`couldn't check the private constants (${pc.reason})`);
    else if (pc.refuse) return no(pc.lines.join("\n"));
    else notes.push(...pc.lines.filter((l) => /^\s*note:/.test(l)).map((l) => l.trim().replace(/^note:\s*/, "")));
  }

  const up = upstreamOf(tryGit);
  if (!up) return no(`branch ${branch} has no branch on the server, so Studio Pro can't push it; create branches with version-control (vc.mjs branch)`);
  // the hook that asks has 90 s in all, so git gives up sooner here than in vc.mjs
  const noFetch = fetchProblem(checkout, { remote: up.remote, timeoutMs: 40_000, quietSec: 20 });
  if (noFetch) return no(`${noFetch.why} can't tell whether the server has newer work; ${noFetch.first} ${step} again`);
  const behind = Number(tryGit("rev-list", "--count", "HEAD..@{u}") ?? 0);
  if (behind > 0) return no(`the server has ${behind} commit(s) ${branch} doesn't, and Studio Pro's connection can't combine them. Use version-control instead (node <suite>/skills/version-control/scripts/vc.mjs ${step === "commit" ? 'commit -m "<message>"' : "pull, then vc.mjs push"}), which combines through Studio Pro`);
  if (step === "push") {
    const ahead = Number(tryGit("rev-list", "--count", "@{u}..HEAD") ?? NaN);
    if (!(ahead > 0)) return no("nothing to push: the server already has every commit on this branch");
  }

  const box = signIn(project.mprPath);
  if (box.state === "present") return no(signInMessage(step));
  if (box.state !== "absent") notes.push(`couldn't look for Studio Pro's sign-in box (${box.detail}); going on with the ${step}`);
  return { ok: true, head: tryGit("rev-parse", "HEAD"), branch, notes, windows: box.windows ?? null, looked: box.state === "absent" };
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

// After the check for errors, which can take a minute: the windows open now and where the branch is, right before the step is sent,
// and a Sign In box that came up meanwhile. checkBefore's answer in, the same shape out
export function lookAgain(r, { handler, project, signIn = findSignInBox }) {
  const step = STEP[handler], box = signIn(project.mprPath), { tryGit } = gitIn(project.checkoutDir);
  if (box.state === "present") return { ok: false, reason: signInMessage(step) };
  const branch = tryGit("rev-parse", "--abbrev-ref", "HEAD");
  if (branch !== r.branch) return { ok: false, reason: `the checkout was on ${r.branch} when the checks began and is on ${branch ?? "no branch"} now` };
  return { ...r, head: tryGit("rev-parse", "HEAD"), windows: box.windows ?? null, looked: box.state === "absent" };
}

// ---- what holds a step that ran out of time (SPB-305) ----
const SP_COMMIT = fileURLToPath(new URL("../skills/autonomous/scripts/sp-commit.ps1", import.meta.url));
// The box Studio Pro shows for a push that didn't go ("... could not be sent to the remote repository"): closed, and what it
// said returned; "" when there is none, or none could be looked for
export const UNSENT_MS = 60_000, SERVER_MS = 40_000;
export function closeNotSent(mpr) {
  const r = whenLockFree(() => spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", SP_COMMIT, "-Mpr", mpr, "-Unsent"], { encoding: "utf8", timeout: UNSENT_MS, windowsHide: true }));
  return r.status === 0 ? String(r.stdout ?? "").replace(/\s+/g, " ").trim() : "";
}
// { signIn: true } | { said, over } | null. said: the box by its words; over: it is answered and the step went no further.
// was: the windows open before the step, null when not known; a question or box from before it isn't this step's, so it is only named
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

// Does the server's branch have this commit: "has" (its tip, or under newer work), "lacks", or "unknown"
function onServer(checkout, tryGit, branch, sha) {
  const up = upstreamOf(tryGit) ?? { remote: "origin", branch }, s = askServer(checkout, up.branch, { remote: up.remote, tries: 1, timeoutMs: 15_000, quietSec: 10 });
  if (!s.known) return "unknown";
  if (s.tip === sha) return "has";
  return s.tip && tryGit("cat-file", "-e", `${s.tip}^{commit}`) === null ? "unknown" : s.tip && tryGit("merge-base", "--is-ancestor", sha, s.tip) !== null ? "has" : "lacks";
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
  // a refusal in Studio Pro's own words ("There are no changes to commit.") is over; one with none, or a connection that broke, may not be
  const late = /timed out|timeout|aborted|did not receive a response/i.test(said), unsure = late || (failed && (!said || /ECONN|EPIPE|socket|network|fetch failed|terminated|disconnected|connection (was )?(closed|lost)|interrupt/i.test(said)));
  const inWords = failed && !unsure ? `ended with "${said.slice(0, 300)}"` : "didn't answer in time";
  let held = null;
  if (step === "commit" && unsure) {
    const landed = () => !!before && (head = tryGit("rev-parse", "HEAD")) !== before;
    if (!landed()) held = heldBy({ step, mpr: project.mprPath, was, signIn, question, notSent });
    for (const end = Date.now() + (held?.signIn ? 0 : held?.over ? Math.min(lateMs, 3000) : lateMs); !landed() && before && Date.now() < end;) nap(500);
  }
  const note = head ? !!tryGit("notes", "--ref=mx_metadata", "show", head) : false;
  if (step === "commit") {
    const made = !!head && !!before && head !== before;
    if (made && (unsure || failed)) {
      const s = onServer(project.checkoutDir, tryGit, branch, head), at = head.slice(0, 10);
      return { ok: s === "has", text: `Studio Pro's commit ${inWords}, but it landed: ${at} on ${branch}; Studio Pro note: ${note ? "yes" : "MISSING"}. ${s === "has" ? "The server has it too: nothing is left to do" : s === "lacks" ? "It is NOT on the server yet: push it now (vc_push)" : "Whether the server has it couldn't be told, since it couldn't be asked: vc_push says when there is nothing to push"}. Never commit it again.` };
    }
    if (made) return { ok: true, text: `committed ${head.slice(0, 10)} on ${branch}; Studio Pro note: ${note ? "yes" : "MISSING"}. Not pushed yet: push it now (vc_push), then tell Josh the commit and how the push ended.` };
    const none = before ? `there is NO new commit: ${branch} is still at ${before.slice(0, 10)}, here and so on the server` : `${branch} is at ${head ? head.slice(0, 10) : "?"}, and where it was before isn't known`;
    if (unsure && held?.over && before) return { ok: false, text: `no commit was made (${branch} is still at ${before.slice(0, 10)}), and none is coming: ${held.said}. ${held.unsaved ? `Save the app first (skills/autonomous/scripts/save-app.ps1 -Mpr "${project.mprPath}" -ForCommit), then commit again` : "Put that right, then commit again"}.` };
    if (unsure) return { ok: false, text: `Studio Pro's commit didn't answer in time (${said || "no answer"}). Right now ${none}. ${held ? `${held.said}. The commit may still land once that is answered` : "It may still land"}. Never commit again; tell Josh, and read git log after Studio Pro is done or he has dealt with it.` };
    if (!before) return { ok: OK.vc_commit.test(said), text: `Studio Pro answered: ${said || "nothing"}. ${branch} is at ${head ? head.slice(0, 10) : "?"}; check git log before going on.` };
    return { ok: false, text: `no commit was made (${branch} is still at ${before.slice(0, 10)}). Studio Pro answered: ${said || "nothing"}. Put right what it says, then commit again.` };
  }
  // the branch the push goes to on the server (its upstream), not one of the same local name
  const up = upstreamOf(tryGit) ?? { remote: "origin", branch };
  const asked = askServer(project.checkoutDir, up.branch, { remote: up.remote, tries: 1, timeoutMs: SERVER_MS, quietSec: 20 }), remote = asked.tip;
  if (!asked.known) return { ok: false, text: `the server couldn't be asked whether it has ${head ? head.slice(0, 10) : "the commit"}, so whether the push landed couldn't be told. Never commit it again; when the server answers, push again: that says when there is nothing to push. Studio Pro answered: ${said || "nothing"}` };
  if (remote && remote === head) {
    // the commit can be there and Studio Pro still show its "could not be sent" box (seen on 11.17.0, its note's push refused): left
    // open it would hold the next step
    const box = unsure || failed ? heldBy({ step, mpr: project.mprPath, was, signIn, question, notSent }) : null;
    return { ok: true, text: `pushed: the server's ${up.branch} is at ${head.slice(0, 10)}, level with the checkout; Studio Pro note: ${note ? "yes" : "MISSING"}.${!box ? "" : box.over ? " Studio Pro took it for not sent and showed a box, which is closed now; its note may not be on the server until the next push." : ` ${box.said}.`}` };
  }
  held = unsure ? heldBy({ step, mpr: project.mprPath, was, signIn, question, notSent }) : null;
  if (held?.over) return { ok: false, text: `NOT pushed: ${held.said}. The commit ${head ? head.slice(0, 10) : ""} is here, only not on the server: never commit it again. ${held.unsaved ? `Save the app first (skills/autonomous/scripts/save-app.ps1 -Mpr "${project.mprPath}" -ForCommit), then push` : "Push"} again (vc_push).` };
  if (unsure) return { ok: false, text: `Studio Pro's push didn't answer in time (${said || "no answer"}), and the server's ${up.branch} is ${remote ? remote.slice(0, 10) : "missing"}, not ${head ? head.slice(0, 10) : "?"}. ${held ? `${held.said}. ` : ""}It may still land once Studio Pro is answered: tell Josh, and check the server's branch before pushing again.` };
  return { ok: false, text: `NOT pushed: the server's ${up.branch} is ${remote ? remote.slice(0, 10) : "missing"}, the checkout is at ${head ? head.slice(0, 10) : "?"}. The commit is here, only not on the server: never commit it again. Studio Pro answered: ${said || "nothing"}.` };
}
