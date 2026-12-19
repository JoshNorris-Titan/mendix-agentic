// SPB-243: what really happened after Studio Pro's version-control Sign In box was cancelled.
// sp-merge.ps1 cancels the box (only a person can answer it) and fails the step. But on 11.12.2 and 11.17.0, against a
// file:// remote, Studio Pro carried on after the cancel: a push reached the server, a pull moved HEAD to the server's
// commit, a rebase ran, a commit held behind the box was made (planning/reviews/SPB-203-evidence). Told "failed", a
// session may run the step again. So vc.mjs, when a step failed on the box, waits a bounded time for Studio Pro to
// finish or stop (git stops changing), then reads git (HEAD, and the server's branch asked of the server itself) and
// says what happened: landed, half landed, nothing done, or not sure.
// Read-only: git rev-parse, ls-remote and merge-base only; nothing is fetched, pushed or changed.
import { execFileSync } from "node:child_process";
import fs from "node:fs";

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

// git's view of a checkout, read-only. read(): { head, server, open } (server: the branch on the server, asked of the
// server; null when it can't be read); has(a, b): commit a is in b's history.
export function gitView(checkout, branch, { remote = "origin" } = {}) {
  const g = (...a) => { try { return execFileSync("git", ["-C", checkout, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim(); } catch { return null; } };
  const read = () => {
    const head = g("rev-parse", "HEAD");
    const server = (g("ls-remote", remote, `refs/heads/${branch}`) ?? "").split(/\s/)[0] || null;
    const p = (x) => g("rev-parse", "--path-format=absolute", "--git-path", x);
    const open = [p("rebase-merge"), p("rebase-apply")].some((d) => d && fs.existsSync(d)) || !!g("rev-parse", "-q", "--verify", "MERGE_HEAD");
    return { head, server, open };
  };
  const has = (a, b) => {
    if (!a || !b) return false;
    if (a === b) return true;
    try { execFileSync("git", ["-C", checkout, "merge-base", "--is-ancestor", a, b], { stdio: "ignore" }); return true; } catch { return false; }
  };
  return { read, has };
}

// Waits for Studio Pro to finish or stop: git unchanged for quietMs (and no rebase or merge open), at most maxMs.
// { state, settled, waitedMs }: settled false when git was still changing, or a rebase or merge still open, at the bound.
export async function waitForGit(read, { quietMs = 10_000, maxMs = 60_000, pollMs = 1_000, now = () => Date.now(), sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const start = now();
  let last = read(), since = now();
  const key = (s) => `${s.head}|${s.server}|${s.open}`;
  for (;;) {
    if (!last.open && now() - since >= quietMs) return { state: last, settled: true, waitedMs: now() - start };
    if (now() - start >= maxMs) return { state: last, settled: false, waitedMs: now() - start };
    await sleep(pollMs);
    const s = read();
    if (key(s) !== key(last)) { last = s; since = now(); }
  }
}

const short = (x) => (x ? x.slice(0, 10) : "missing");

// What git shows after the cancelled box, for the step: { outcome, text }.
//   outcome "landed": the step happened anyway; "half": a commit made but not pushed; "nothing": git shows nothing
//   done; "unsure": git moved, but not the way the step would move it, or was still changing at the bound.
// before / after: { head, server } (gitView's read). opts: branch; local (a commit that isn't pushed: Commit locally);
// how ("rebase" / "merge", a pull's combine); waitedSec; settled; has (gitView's has).
export function describeAfterSignIn(step, before, after, { branch = "the branch", local = false, how = "", waitedSec = 0, settled = true, has = () => false } = {}) {
  const read = `git read after waiting ${waitedSec} s for Studio Pro`;
  const moved = (k) => !!after[k] && after[k] !== before[k];
  const same = (k) => !!after[k] && after[k] === before[k];
  let outcome, text;
  if (step === "push") {
    if (moved("server") && after.server === after.head) {
      outcome = "landed";
      text = `PUSHED after the sign-in box was cancelled: Studio Pro carried on, and the server's ${branch} is now ${short(after.server)} (was ${short(before.server)}), level with the checkout (${read})`;
    } else if (same("server") && same("head")) {
      outcome = "nothing";
      text = `nothing was pushed: the server's ${branch} is still ${short(before.server)} and the checkout still ${short(before.head)} (${read})`;
    } else {
      outcome = "unsure";
      text = `the server's ${branch} is now ${short(after.server)} (was ${short(before.server)}) and the checkout ${short(after.head)} (was ${short(before.head)}): not what this push alone gives (${read}). Check git log and the server before pushing again`;
    }
  } else if (step === "pull") {
    const target = before.server;
    if (moved("head") && has(target, after.head)) {
      outcome = "landed";
      text = `PULLED after the sign-in box was cancelled: Studio Pro carried on, and ${branch} is now at ${short(after.head)} (was ${short(before.head)}) with the server's ${short(target)} in it${how ? `, combined by ${how}` : ""}; nothing pushed (${read})`;
    } else if (same("head")) {
      outcome = "nothing";
      text = `nothing was pulled: ${branch} is still at ${short(before.head)}, without the server's ${short(target)} (${read})`;
    } else {
      outcome = "unsure";
      text = `${branch} moved from ${short(before.head)} to ${short(after.head)}, but the server's ${short(target)} isn't in it: not what a pull gives (${read}). Check git log before doing anything else`;
    }
  } else {
    if (moved("head")) {
      const pushed = !local && after.server && after.server === after.head;
      outcome = local || pushed ? "landed" : "half";
      text = local
        ? `COMMITTED LOCALLY after the sign-in box was cancelled: Studio Pro carried on, and ${branch} is now at ${short(after.head)} (was ${short(before.head)}); not pushed (${read})`
        : pushed
          ? `COMMITTED AND PUSHED after the sign-in box was cancelled: Studio Pro carried on, and ${branch} and the server's ${branch} are now at ${short(after.head)} (was ${short(before.head)}) (${read})`
          : `COMMITTED after the sign-in box was cancelled: Studio Pro carried on, and ${branch} is now at ${short(after.head)} (was ${short(before.head)}), but NOT pushed: the server's ${branch} is ${short(after.server)} (${read}). Never commit again: push it (vc.mjs push)`;
    } else if (same("head") && (local || same("server"))) {
      outcome = "nothing";
      text = `nothing was committed: ${branch} is still at ${short(before.head)}${local ? "" : ` and the server's ${branch} at ${short(before.server)}`} (${read})`;
    } else {
      outcome = "unsure";
      text = `no commit here (${branch} still at ${short(before.head)}), but the server's ${branch} moved from ${short(before.server)} to ${short(after.server)} (${read}). Check git log and the server before committing again`;
    }
  }
  if (!settled) {
    text += `. Git was still changing, or a rebase or merge was open, when the wait ended: Studio Pro may still be at it; read git log again before doing anything`;
    if (outcome === "nothing") outcome = "unsure";
  }
  return { outcome, text };
}
