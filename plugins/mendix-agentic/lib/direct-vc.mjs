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
//     SPB-125), an error Studio Pro counts that mx check doesn't, is named as a note, never a refusal: whether
//     vc_commit refuses an app with errors is unproven (SPB-124); a check that can't run is a note too
//   * Studio Pro isn't showing its version-control sign-in box (lib/sign-in-box.mjs, read-only); a look that fails is
//     a note and the step goes ahead, as in vc.mjs
// Every other version (up to 11.14 has no handlers; on 11.15.0 vc_commit waited behind a Sign In box, SPB-069) keeps vc.mjs, and a
// hands-off run keeps commit.mjs: both refused by the hook before anything here runs.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { keptInCheckout } from "./settings.mjs";
import { provenVersion } from "./vc-connection.mjs";
import { findSignInBox, signInMessage } from "./sign-in-box.mjs";
import { asksFor, branchNamedFor } from "./vc-words.mjs";
import { trackedChanges } from "./after-sign-in.mjs";
import { askServer, fetchProblem } from "./net-git.mjs";
import { STRAYS } from "../skills/studio-pro-authoring/scripts/workspace-doctor.mjs";
import { findForbidden, outwardRules } from "../hooks/outward.mjs";
import { checkPrivateConstants } from "./private-constants.mjs";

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
  if (noFetch) return no(`${noFetch} can't tell whether the server has newer work; ${/lock file/.test(noFetch) ? "then" : "check the connection and"} ${step} again`);
  const behind = Number(tryGit("rev-list", "--count", "HEAD..@{u}") ?? 0);
  if (behind > 0) return no(`the server has ${behind} commit(s) ${branch} doesn't, and Studio Pro's connection can't combine them. Use version-control instead (node <suite>/skills/version-control/scripts/vc.mjs ${step === "commit" ? 'commit -m "<message>"' : "pull, then vc.mjs push"}), which combines through Studio Pro`);
  if (step === "push") {
    const ahead = Number(tryGit("rev-list", "--count", "@{u}..HEAD") ?? NaN);
    if (!(ahead > 0)) return no("nothing to push: the server already has every commit on this branch");
  }

  const box = signIn(project.mprPath);
  if (box.state === "present") return no(signInMessage(step));
  if (box.state !== "absent") notes.push(`couldn't look for Studio Pro's sign-in box (${box.detail}); going on with the ${step}`);
  return { ok: true, head: tryGit("rev-parse", "HEAD"), branch, notes };
}

// After Studio Pro answered (or the call failed). before: HEAD as checkBefore saw it, or null.
// → { ok, text }: text tells Claude what happened, from git, never from Studio Pro's words alone.
export function checkAfter({ handler, project, answer = "", failed = false, before = null }) {
  const step = STEP[handler];
  const { tryGit } = gitIn(project.checkoutDir);
  const head = tryGit("rev-parse", "HEAD");
  const branch = tryGit("rev-parse", "--abbrev-ref", "HEAD");
  const note = head ? !!tryGit("notes", "--ref=mx_metadata", "show", head) : false;
  const said = String(answer).trim();
  const unsure = failed || /timed out|timeout|aborted/i.test(said);
  if (step === "commit") {
    const made = !!head && !!before && head !== before;
    if (made) return { ok: true, text: `committed ${head.slice(0, 10)} on ${branch}; Studio Pro note: ${note ? "yes" : "MISSING"}. Not pushed yet: push it now (vc_push), then tell Josh the commit and how the push ended.` };
    if (unsure) return { ok: false, text: `Studio Pro's commit didn't answer in time (${said || "no answer"}). It may still land: a box in Studio Pro (a sign-in, say) holds it until someone answers. Never commit again; tell Josh, and check git log after he has dealt with Studio Pro.` };
    if (!before) return { ok: OK.vc_commit.test(said), text: `Studio Pro answered: ${said || "nothing"}. ${branch} is at ${head ? head.slice(0, 10) : "?"}; check git log before going on.` };
    return { ok: false, text: `no commit was made (${branch} is still at ${before.slice(0, 10)}). Studio Pro answered: ${said || "nothing"}. Put right what it says, then commit again.` };
  }
  // the branch the push goes to on the server (its upstream), not one of the same local name
  const up = upstreamOf(tryGit) ?? { remote: "origin", branch };
  const asked = askServer(project.checkoutDir, up.branch, { remote: up.remote, tries: 1, timeoutMs: 40_000, quietSec: 20 }), remote = asked.tip;
  if (!asked.known) return { ok: false, text: `the server couldn't be asked whether it has ${head ? head.slice(0, 10) : "the commit"}, so whether the push landed couldn't be told. Never commit it again; when the server answers, push again: that says when there is nothing to push. Studio Pro answered: ${said || "nothing"}` };
  if (remote && remote === head) return { ok: true, text: `pushed: the server's ${up.branch} is at ${head.slice(0, 10)}, level with the checkout; Studio Pro note: ${note ? "yes" : "MISSING"}.` };
  if (unsure) return { ok: false, text: `Studio Pro's push didn't answer in time (${said || "no answer"}), and the server's ${up.branch} is ${remote ? remote.slice(0, 10) : "missing"}, not ${head ? head.slice(0, 10) : "?"}. It may still land once Studio Pro is answered: tell Josh, and check the server's branch before pushing again.` };
  return { ok: false, text: `NOT pushed: the server's ${up.branch} is ${remote ? remote.slice(0, 10) : "missing"}, the checkout is at ${head ? head.slice(0, 10) : "?"}. The commit is here, only not on the server: never commit it again. Studio Pro answered: ${said || "nothing"}.` };
}
