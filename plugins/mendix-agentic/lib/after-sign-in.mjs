// SPB-243: what really happened after Studio Pro's version-control Sign In box was cancelled.
// sp-merge.ps1 cancels the box (only a person can answer it) and fails the step. But on 11.12.2 and 11.17.0, against a
// file:// remote, Studio Pro carried on after the cancel: a push reached the server, a pull moved HEAD to the server's
// commit, a rebase ran, a commit held behind the box was made (planning/reviews/SPB-203-evidence). Told "failed", a
// session may run the step again. So vc.mjs, when a step failed on the box, waits a bounded time for Studio Pro to
// finish or stop (git stops changing), then reads git (HEAD, and the server's branch asked of the server itself) and
// says what happened: landed, half landed, nothing done, or not sure.
// Read-only git commands only (rev-parse, symbolic-ref, ls-remote, merge-base, rev-list, status); nothing is fetched,
// pushed or changed.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { netGit } from "./net-git.mjs";

// sp-merge.ps1's failure when it met the box and cancelled it (ui.ps1 Get-SignInRefusal, before or after the step had
// started). Not the 11.17 connection's "answer Studio Pro's sign-in box first" (a box left for Josh, nothing cancelled).
export const SIGN_IN_CANCELLED = /Studio Pro ask(?:s|ed) to sign in to the version control server/;
export const metSignIn = (failed) => SIGN_IN_CANCELLED.test(String(failed ?? ""));

// the windows the failure named as left open (Get-SignInRefusal: "<what>. <why>: look at Studio Pro and deal with it
// there first"; Wait-CommitClosed adds "Studio Pro's Commit window was still open after 3 minutes"), or ""
export function windowsLeft(failed) {
  const s = String(failed ?? "");
  const out = [];
  const m = s.match(/'Keep me signed in'(?:, then ask again)?\.\s*(.+?):\s*look at Studio Pro and deal with it there first/);
  if (m) out.push(m[1]);
  if (/Commit window was still open after 3 minutes/.test(s)) out.push("Studio Pro's Commit window was still open after 3 minutes");
  return out.join("; ");
}

// the tracked files with changes (git status; untracked: every untracked file too), or null when git can't say
export function trackedChanges(checkout, { timeoutMs = 15_000, untracked = false } = {}) {
  try {
    const out = execFileSync("git", ["-C", checkout, "status", "--porcelain", "-z", `--untracked-files=${untracked ? "all" : "no"}`], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: timeoutMs, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" } });
    return out.split("\0").filter(Boolean).map((l) => (/^[ MADRCU?!]{2} /.test(l) ? l.slice(3) : l)).sort();
  } catch { return null; }
}

// git's view of a checkout, read-only. read(): { head, onBranch, server, open[, changed] }: head is the branch's own ref
// (refs/heads/<branch>), not HEAD, so a detached HEAD left at the server's commit isn't read as the branch moving;
// onBranch: HEAD is that branch (false when detached or on another); server: the branch on the server, asked of the
// server (null when it can't be read, the 15 s limit included); open: a rebase or merge in progress.
// changed (with changes: true, for a commit): trackedChanges.
// has(a, b): commit a is in b's history; count(range): rev-list --count of the range, or null.
// Every git call has a 15 s limit and can't prompt (a server asking for a sign-in fails at once instead).
export function gitView(checkout, branch, { remote = "origin", timeoutMs = 15_000, changes = false } = {}) {
  const env = { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" };
  const run = (a, stdio = ["ignore", "pipe", "pipe"]) => execFileSync("git", ["-C", checkout, ...a], { encoding: "utf8", stdio, timeout: timeoutMs, env, windowsHide: true });
  const g = (...a) => { try { return run(a).trim(); } catch { return null; } };
  const read = () => {
    const head = g("rev-parse", "--verify", "-q", `refs/heads/${branch}`);
    const onBranch = g("symbolic-ref", "-q", "HEAD") === `refs/heads/${branch}`;
    const asked = netGit(checkout, ["ls-remote", remote, `refs/heads/${branch}`], { timeoutMs });
    const server = (asked.status === 0 ? asked.stdout.trim() : "").split(/\s/)[0] || null;
    const p = (x) => g("rev-parse", "--path-format=absolute", "--git-path", x);
    const open = [p("rebase-merge"), p("rebase-apply")].some((d) => d && fs.existsSync(d)) || !!g("rev-parse", "-q", "--verify", "MERGE_HEAD");
    return changes ? { head, onBranch, server, open, changed: trackedChanges(checkout, { timeoutMs }) } : { head, onBranch, server, open };
  };
  const has = (a, b) => {
    if (!a || !b) return false;
    if (a === b) return true;
    try { run(["merge-base", "--is-ancestor", a, b], "ignore"); return true; } catch { return false; }
  };
  const count = (range) => { const n = g("rev-list", "--count", range); return n == null ? null : Number(n); };
  return { read, has, count };
}

// Waits for Studio Pro to finish or stop: git unchanged for quietMs (and no rebase or merge open), at most maxMs.
// { state, settled, waitedMs }: settled false when git was still changing, or a rebase or merge still open, at the bound.
export async function waitForGit(read, { quietMs = 10_000, maxMs = 60_000, pollMs = 1_000, now = () => Date.now(), sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const start = now();
  let last = read(), since = now();
  const key = (s) => `${s.head}|${s.onBranch}|${s.server}|${s.open}|${JSON.stringify(s.changed ?? null)}`;
  for (;;) {
    if (!last.open && now() - since >= quietMs) return { state: last, settled: true, waitedMs: now() - start };
    if (now() - start >= maxMs) return { state: last, settled: false, waitedMs: now() - start };
    await sleep(pollMs);
    const s = read();
    if (key(s) !== key(last)) { last = s; since = now(); }
  }
}

const short = (x) => (x ? x.slice(0, 10) : "missing");

// the failure said the step had started (the box came after it was under way, or a window of the step was still
// open): Studio Pro may still finish it, so a quiet git isn't "nothing done"
export const startedFailure = (failed) => /after the step had started|may still finish it|didn't finish|still open/i.test(String(failed ?? "")) || !!windowsLeft(failed);

// What git shows after the cancelled box, for the step: { outcome, text }.
//   "landed": the step happened anyway and nothing of Studio Pro's is left open; "landed-open": it happened, but a
//   window the step left is still open in Studio Pro (the next step would meet it); "half": a commit made but not
//   pushed; "nothing": git shows nothing done and the box came before the step began; "unsure": anything else (git
//   moved some other way, still changing or a rebase or merge open at the bound, HEAD off the branch, the server not
//   read, or nothing landed yet on a step that had started).
// before / after: gitView's read (a commit's with changed: the tracked files with changes). opts: branch; failed
// (sp-merge.ps1's failure line); local (Commit locally: nothing pushed); how ("rebase" / "merge": a pull's combine, or a
// commit's when the server was ahead); waitedSec; settled; has, count (gitView's); windowsNow: Studio Pro's windows
// looked at again after the wait (an array of names; null when that look failed; left out when there was no look).
export function describeAfterSignIn(step, before, after, { branch = "the branch", failed = "", local = false, how = "", waitedSec = 0, settled = true, has = () => false, count = () => null, windowsNow } = {}) {
  const read = `git read after waiting ${waitedSec} s for Studio Pro`;
  const moved = (k) => !!after[k] && after[k] !== before[k];
  const same = (k) => !!after[k] && after[k] === before[k];
  const left = windowsLeft(failed);
  const started = startedFailure(failed);
  const unsure = (why) => ({ outcome: "unsure", text: `not sure what happened: ${why} (${read}). Read git log and the server's ${branch} again before doing anything, and tell Josh; don't run the step again until that shows it didn't land` });
  // git that can't be read as a finished step: never landed, never nothing
  if (!settled) return unsure(`git was still changing, or a rebase or merge was open, when the wait ended: Studio Pro may still be at it`);
  if (after.open) return unsure(`a rebase or merge is still open in the checkout`);
  if (after.onBranch === false) return unsure(`HEAD isn't on ${branch} any more (detached, or on another branch)`);
  if (!after.head) return unsure(`${branch} couldn't be read`);
  if (!(step === "commit" && local) && !after.server) return unsure(`the server's ${branch} couldn't be read`);
  let outcome, text;
  if (step === "push") {
    if (moved("server") && after.server === after.head) {
      outcome = "landed";
      text = `PUSHED after the sign-in box was cancelled: Studio Pro carried on, and the server's ${branch} is now ${short(after.server)} (was ${short(before.server)}), level with the checkout (${read})`;
    } else if (same("server") && same("head")) {
      outcome = "nothing";
      text = `nothing was pushed: the server's ${branch} is still ${short(before.server)} and the checkout still ${short(before.head)} (${read})`;
    } else {
      return unsure(`the server's ${branch} is now ${short(after.server)} (was ${short(before.server)}) and the checkout ${short(after.head)} (was ${short(before.head)}): not what this push alone gives`);
    }
  } else if (step === "pull") {
    const target = before.server;
    if (moved("head") && has(target, after.head)) {
      // a combine must keep the work that was here: merge, the old HEAD in the new one's history; rebase, commits on
      // top of the server's (a reset to the server's commit would also have the server's commit in it)
      const kept = !how ? true : how === "merge" ? has(before.head, after.head) : (count(`${target}..${after.head}`) ?? 0) > 0;
      if (!kept) return unsure(`${branch} is now at ${short(after.head)} with the server's ${short(target)} in it, but the work that was here (${short(before.head)}) isn't on top of it: not what a ${how} gives`);
      outcome = "landed";
      text = `PULLED after the sign-in box was cancelled: Studio Pro carried on, and ${branch} is now at ${short(after.head)} (was ${short(before.head)}) with the server's ${short(target)} in it${how ? `, combined by ${how}` : ""}; nothing pushed (${read})`;
    } else if (same("head")) {
      outcome = "nothing";
      text = `nothing was pulled: ${branch} is still at ${short(before.head)}, without the server's ${short(target)} (${read})`;
    } else {
      return unsure(`${branch} moved from ${short(before.head)} to ${short(after.head)}, but the server's ${short(target)} isn't in it: not what a pull gives`);
    }
  } else {
    if (moved("head")) {
      // a commit is a NEW commit on the branch: not one the server already had (a pull's fast-forward moves HEAD too),
      // on top of what was here unless the work was combined, and the changed files taken (a combine of commits that
      // were already here moves HEAD without taking them)
      const isNew = !before.server || !has(after.head, before.server);
      const onTop = how ? true : has(before.head, after.head);
      const before0 = Array.isArray(before.changed) ? before.changed : null, after0 = Array.isArray(after.changed) ? after.changed : null;
      const taken = before0 && before0.length ? !!after0 && !before0.some((f) => after0.includes(f)) : !how;
      if (!isNew) return unsure(`${branch} moved from ${short(before.head)} to ${short(after.head)}, a commit the server already had: no new commit of yours (a pull, not a commit)`);
      if (!onTop) return unsure(`${branch} moved from ${short(before.head)} to ${short(after.head)}, which doesn't have what was here in it: not what a commit gives`);
      if (!taken) return unsure(before0 && before0.length
        ? `${branch} moved from ${short(before.head)} to ${short(after.head)}, but the changed files are still changed (${(after0 ?? []).filter((f) => before0.includes(f)).slice(0, 5).join(", ") || "git status couldn't be read"}): the changes weren't committed`
        : `${branch} moved from ${short(before.head)} to ${short(after.head)} by a ${how}, and with no changed files on disk git can't tell a new commit from older ones combined`);
      const pushed = !local && after.server === after.head;
      outcome = local || pushed ? "landed" : "half";
      text = local
        ? `COMMITTED LOCALLY after the sign-in box was cancelled: Studio Pro carried on, and ${branch} is now at ${short(after.head)} (was ${short(before.head)}); not pushed (${read})`
        : pushed
          ? `COMMITTED AND PUSHED after the sign-in box was cancelled: Studio Pro carried on, and ${branch} and the server's ${branch} are now at ${short(after.head)} (was ${short(before.head)}) (${read})`
          : `COMMITTED after the sign-in box was cancelled: Studio Pro carried on, and ${branch} is now at ${short(after.head)} (was ${short(before.head)}), but NOT pushed: the server's ${branch} is ${short(after.server)} (${read}). Never commit again: push it (vc.mjs push); if the server is ahead, pull first (vc.mjs pull, which combines without pushing), then push`;
    } else if (same("head") && (local || same("server"))) {
      outcome = "nothing";
      text = `nothing was committed: ${branch} is still at ${short(before.head)}${local ? "" : ` and the server's ${branch} at ${short(before.server)}`} (${read})`;
    } else {
      return unsure(`no commit here (${branch} still at ${short(before.head)}), but the server's ${branch} moved from ${short(before.server)} to ${short(after.server)}`);
    }
  }
  // nothing in git yet, but the step was under way when the box came: Studio Pro may still carry it out
  if (outcome === "nothing" && started) {
    const what = step === "push" ? "pushed" : step === "pull" ? "pulled" : "committed";
    return { outcome: "unsure", text: `nothing has been ${what} yet: ${text.replace(/^nothing was \w+: /, "")}. But the step had started when the box came${left ? ` (${left})` : ""}, so Studio Pro may still finish it: never run the ${step} again; tell Josh, and check git log after he has dealt with Studio Pro` };
  }
  // done, but a window of the step may still be open in Studio Pro: the next step would meet it. The look made after the
  // wait decides when there is one (a window that opened during the wait, a push's Information box, a combine's Rebase
  // complete, counts); without it, the windows the failure named, and a combine's own end window
  const open = windowsNow === undefined
    ? (left ? left : how ? `Studio Pro's ${how === "merge" ? "merge" : "Rebase complete"} window may be still open` : "")
    : windowsNow === null ? "Studio Pro's windows couldn't be looked at after the wait, so one of the step's may be still open"
    : windowsNow.filter((n) => n && n !== "Notification Stack").length ? `Studio Pro's ${windowsNow.filter((n) => n && n !== "Notification Stack").join(", ")} window is still open` : "";
  if (outcome === "landed" && open) {
    return { outcome: "landed-open", text: `${text}. But ${open}: Josh closes it in Studio Pro before the next version-control step` };
  }
  if (outcome === "half" && open) text += `. ${open}: Josh closes it in Studio Pro first`;
  return { outcome, text };
}
