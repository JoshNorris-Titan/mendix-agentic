// box-merge: merges a green ticket's branch into main through Studio Pro, one ticket at a time, and reports.
//   1. waits its turn (one merge at a time: <workspace>/.claude/state/autonomous/merge.lock; a lock whose process has died is taken over)
//   2. checks: the ticket's review and QA are green, ticket/<id> is on the remote, the remote has the notes ref,
//      Studio Pro is open on main, and the tree is clean (Studio Pro's line-ending rewrite of the generated
//      exclusion .scss is put back first, since it alone blocks a merge; so are generated action files that a start in a
//      session Josh drove rewrote and nobody changed since, copies kept: set-aside.mjs sessionWrote, SPB-307)
//   3. catches main up through Studio Pro's Pull, never `git pull` under an open Studio Pro
//   4. merges ticket/<id> through Studio Pro; a conflict is aborted and the ticket parked (exit 2)
//   5. proves again: `mx check` once the .mpr has been still for 8 s; a failure is aborted and parked (exit 2)
//   6. concludes the merge with Studio Pro's Commit and Push, and checks the remote main is the two-parent merge
// Every outcome is a line in <workspace>/.claude/state/autonomous/merges.log and in <workspace>/.claude/state/autonomous/tickets/<id>-gates.json under "merge".
// Undo: node merge.mjs --revert <merge commit>  reverts it through Studio Pro's Revert a Commit, proves, pushes.
// Usage: node merge.mjs <ticket> | --revert <sha>
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cfg, validTicket } from "./approvals.mjs";
import { notGreen } from "./gates-file.mjs";
import { putBack, sessionWrote } from "./set-aside.mjs";
import { settleMpr } from "../../../lib/mpr-settle.mjs";
import { runMx } from "../../../lib/mx-path.mjs";
import { ASK_FIRST, saveCommand } from "../../../lib/model-writes.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const MX = cfg.mx; // MENDIX_MX when set, else the install folder's (lib/mx-path.mjs)
const state = path.dirname(cfg.currentTicketFile);
const lockFile = path.join(state, "merge.lock");
const SCSS = "themesource/atlas_core/web/_generated-exclusion-variables.scss";
const git = (...a) => execFileSync("git", ["-C", cfg.checkout, ...a], { encoding: "utf8" }).trim();
const mpr = fs.readdirSync(cfg.checkout).find((f) => f.endsWith(".mpr"));
const stamp = () => new Date().toISOString();
const log = (msg) => { const line = `${stamp()} ${msg}`; fs.appendFileSync(path.join(state, "merges.log"), line + "\n"); console.log(line); };
// what clears a step Studio Pro stopped to ask about unsaved changes (ui.ps1 Get-QuestionRefusal), as vc.mjs gives it; else "".
// Not while that window is still open: what it said then is to press Cancel there, and a save would find the window in its way (lib/vc-connection.mjs)
const saveFirst = (said) => (/\bUNSAVED:/.test(said) && !/ still open /.test(said) ? `. Save the app first: ${saveCommand(cfg.mpr)}. ${ASK_FIRST}` : "");
function sp(step, ...args) {
  const r = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(here, "sp-merge.ps1"), "-Step", step, "-App", cfg.app, ...args], { encoding: "utf8" });
  if (r.status !== 0) { const said = (r.stderr || r.stdout).trim().split("\n")[0].trim(); throw new Error(`Studio Pro ${step}: ${said}${saveFirst(said)}`); }
  return r.stdout.trim().split("\n").pop();
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const settle = () => settleMpr(path.join(cfg.checkout, mpr), { say: log });
function mxCheck() {
  if (cfg.mxMissing) return { ok: false, text: `mx check can't run: ${cfg.mxMissing}` };
  const r = runMx(MX, ["check", path.join(cfg.checkout, mpr)]);
  if (r.error) return { ok: false, text: `mx check didn't run: ${r.error}` };
  return { ok: r.status === 0, text: r.out.split("\n").slice(-4).join(" | ") };
}

// 1. one at a time
// The lock is created and written in one call. A lock that can't be read yet (mid-write) or is under 10 s old counts
// as held. A lock whose process has died is taken over by renaming it aside, which only one waiter can do; if what
// was renamed turns out not to be the dead one (another waiter got there first and made a new lock), it goes back.
const readLock = (file) => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; } };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
async function takeLock(label) {
  const until = Date.now() + 30 * 60 * 1000;
  let said = false;
  for (;;) {
    try { fs.writeFileSync(lockFile, JSON.stringify({ pid: process.pid, label, at: stamp() }), { flag: "wx" }); return; }
    catch (e) { if (e.code !== "EEXIST") throw e; }
    let raw = "", age = 0;
    try { raw = fs.readFileSync(lockFile, "utf8"); age = Date.now() - fs.statSync(lockFile).mtimeMs; } catch { continue; }
    const held = readLock(lockFile);
    // stale: its process is dead and it's over 10 s old, or it never became readable in a minute (a crashed writer)
    if (held ? !alive(held.pid) && age > 10000 : age > 60000) {
      const aside = `${lockFile}.stale-${process.pid}`;
      try { fs.renameSync(lockFile, aside); } catch { continue; }
      let moved = null;
      try { moved = fs.readFileSync(aside, "utf8"); } catch {}
      if (moved === raw) { fs.rmSync(aside, { force: true }); log(`took over a stale merge lock (${held ? `pid ${held.pid}, ${held.label}` : "unreadable"})`); }
      else { try { fs.renameSync(aside, lockFile); } catch {} }
      continue;
    }
    const who = held ? `${held.label} (pid ${held.pid})` : "another merge";
    if (!said) { log(`${label}: waiting for ${who} to finish`); said = true; }
    if (Date.now() > until) throw new Error(`waited 30 minutes for ${who}`);
    await sleep(2000);
  }
}
// only ever this merge's own lock
const releaseLock = () => { if (readLock(lockFile)?.pid === process.pid) fs.rmSync(lockFile, { force: true }); };

// said with every outcome once files were put back: the next start in this Studio Pro would fail, whatever became of the merge
let reopen = "";
function onMainAndClean() {
  const lock = path.join(cfg.checkout, mpr + ".lock");
  if (!fs.existsSync(lock)) throw new Error("Studio Pro isn't open on the app; box-merge works through it (open-app.ps1)");
  if (git("rev-parse", "--abbrev-ref", "HEAD") !== "main") throw new Error(`the checkout is on ${git("rev-parse", "--abbrev-ref", "HEAD")}, not main`);
  let dirty = git("status", "--porcelain");
  if (dirty.split("\n").some((l) => l.endsWith(SCSS))) { git("checkout", "--", SCSS); dirty = git("status", "--porcelain"); }
  const wrote = dirty ? sessionWrote(cfg) : null;
  if (wrote && !wrote.only) throw new Error(`the checkout has uncommitted changes, which block Studio Pro's merge:\n${dirty}${wrote.why}`);
  if (!git("ls-remote", "origin", "refs/notes/mx_metadata")) throw new Error("the remote has no refs/notes/mx_metadata; Studio Pro can't fetch");
  if (!wrote) return;
  reopen = ". Generated files were put back while Studio Pro was open, and it won't write them again: close it and open it again before the app is started, or that start fails (Compilation of Java actions failed)";
  putBack(wrote.at, wrote.files);
  log(`put back ${wrote.files.length} generated file(s) an earlier start of the app rewrote (${wrote.files.join(", ")}); the rewritten ones are kept in ${wrote.at.copies}`);
}

async function mergeTicket(ticket) {
  const gatesFile = path.join(state, "tickets", `${ticket}-gates.json`);
  const gates = fs.existsSync(gatesFile) ? JSON.parse(fs.readFileSync(gatesFile, "utf8")) : {};
  const record = (result) => { gates.merge = result; fs.writeFileSync(gatesFile, JSON.stringify(gates, null, 2) + "\n"); };
  const red = notGreen(gates);
  if (red.length) throw new Error(`${red.join("; ")}; only a green ticket merges`);
  const branch = `ticket/${ticket}`;
  if (!git("ls-remote", "origin", `refs/heads/${branch}`)) throw new Error(`${branch} isn't on the remote`);
  onMainAndClean();

  // 3. catch up
  const before = git("rev-parse", "HEAD");
  log(`${ticket}: pull: ${sp("pull")} (main ${before.slice(0, 7)} -> ${git("rev-parse", "--short", "HEAD")})`);
  git("fetch", "-q", "origin", "main");
  if (git("rev-parse", "HEAD") !== git("rev-parse", "origin/main")) throw new Error(`after Pull, main ${git("rev-parse", "--short", "HEAD")} isn't origin/main ${git("rev-parse", "--short", "origin/main")}`);
  const base = git("rev-parse", "HEAD");

  // 4. merge
  const outcome = sp("merge", "-Branch", branch);
  const park = (why) => {
    sp("abort");
    const back = git("rev-parse", "HEAD") === base && !git("status", "--porcelain") && !fs.existsSync(path.join(cfg.checkout, ".git", "MERGE_HEAD"));
    record(`parked: ${why}`);
    log(`${ticket}: PARKED: ${why}; merge aborted, main ${back ? "back at" : "NOT back at"} ${base.slice(0, 7)}, nothing pushed${reopen}`);
    process.exitCode = 2;
  };
  if (outcome === "conflict") return park(`merge conflict with main (${git("diff", "--name-only", "--diff-filter=U").replace(/\n/g, ", ")})`);

  // 5. prove again
  await settle();
  const check = mxCheck();
  if (!check.ok) return park(`mx check failed after the merge: ${check.text}`);
  log(`${ticket}: merged in Studio Pro; mx check: ${check.text.split(" | ").pop()}`);

  // 6. conclude and push
  sp("conclude", "-Message", `${ticket}: merge ${branch} into main (box-merge)`);
  const head = git("rev-parse", "HEAD"), remote = git("ls-remote", "origin", "refs/heads/main").split(/\s/)[0];
  const parents = git("log", "-1", "--format=%P", head).split(" ");
  if (remote !== head || parents.length !== 2) throw new Error(`after Commit and Push: HEAD ${head.slice(0, 7)} (${parents.length} parents), remote main ${remote.slice(0, 7)}`);
  record(`merged ${head.slice(0, 10)}`);
  log(`${ticket}: MERGED into main as ${head.slice(0, 7)} (parents ${parents.map((x) => x.slice(0, 7)).join(" ")}), pushed${reopen}`);
}

async function revert(sha) {
  onMainAndClean();
  const full = git("rev-parse", sha);
  log(`revert ${full.slice(0, 7)}: pull: ${sp("pull")}`);
  log(`revert ${full.slice(0, 7)}: ${sp("revert", "-Revision", full)}`);
  await settle();
  const check = mxCheck();
  if (!check.ok) throw new Error(`mx check failed after the revert (left uncommitted for a look): ${check.text}`);
  sp("commit", "-Message", `Revert ${full.slice(0, 10)} (box-merge --revert): ${git("log", "-1", "--format=%s", full)}`);
  const head = git("rev-parse", "HEAD"), remote = git("ls-remote", "origin", "refs/heads/main").split(/\s/)[0];
  if (remote !== head) throw new Error(`after Commit and Push: HEAD ${head.slice(0, 7)}, remote main ${remote.slice(0, 7)}`);
  log(`revert ${full.slice(0, 7)}: REVERTED as ${head.slice(0, 7)}, mx check: ${check.text.split(" | ").pop()}, pushed${reopen}`);
}

const [a, b] = process.argv.slice(2);
const label = a === "--revert" ? `revert ${b}` : a;
if (a === "--revert" ? !b : !validTicket(a)) { console.error("Usage: node merge.mjs <ticket> | --revert <sha>"); process.exit(1); }
// the mx check comes after Studio Pro has merged: an mx that can't run is refused before anything starts
if (cfg.mxMissing) { console.error(`REFUSED: mx check can't run, so nothing was merged: ${cfg.mxMissing}`); process.exit(1); }
await takeLock(label);
try {
  await (a === "--revert" ? revert(b) : mergeTicket(a));
} catch (e) {
  log(`${label}: FAILED: ${e.message}${reopen}`);
  process.exitCode = 1;
} finally {
  releaseLock();
}
