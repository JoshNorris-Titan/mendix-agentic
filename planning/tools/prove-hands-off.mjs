// SPB-278: runs one small ticket with no person on a Studio Pro version's own test app, from the plan to a pushed ticket
// branch, and says pass or fail with what stopped it. The longest test of a version: about half an hour, and it starts real
// Claude sessions on this account, so it uses the account's allowance. Everything else is prove-version.mjs.
//   node planning/tools/prove-hands-off.mjs <version> [--minutes 75] [--out <dir>]
//   node planning/tools/prove-hands-off.mjs <version> --restore     after a run that was killed: stops what it left, puts the app back
// Writes <out>/<version>-hands-off.json and .md (default planning/reviews/version-runs). The file says fail from the start and
// is only turned to pass at the end, so a run that is killed never reads as one that passed.
// What runs is the suite's own hands-off run (the autonomous skill's run.mjs), from this checkout, for these sessions only.
// It is given --unproven, the flag the suite has for proof runs, since proving a version is what this is for: that is typed on
// a command line, never a setting, so no project gets it from here, and the version table isn't changed.
// The approval: the command presses Approve on the suite's review page itself (prove-version/hands-off.mjs pressApprove).
// The result is judged from the app's own remote and a fresh copy of the branch, not from what the session said.
// Uses the mouse and keyboard (the app is started from Studio Pro's Run menu). A real project is refused (session.mjs refusal).
// Exit: 0 pass; 1 fail; 2 refused, or usage.
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { VERSIONS } from "../../plugins/mendix-agentic/lib/studio-pro-versions.mjs";
import { runPart } from "./prove-version/core.mjs";
import { cleanEnv, judge, makeWorkspace, pressApprove, processes, save, sessionsOf, stopRun, ticketId, units, unlist, FLOW } from "./prove-version/hands-off.mjs";
import { runSettings } from "./prove-version/parts/screen.mjs";
import { AUTO, Session, SUITE, wait } from "./prove-version/session.mjs";
import { baselineFile, putBackLeft, takeTurn } from "./prove-version/turn.mjs";

const argv = process.argv.slice(2);
const has = (n) => argv.includes(n) && !!argv.splice(argv.indexOf(n), 1);
const opt = (n) => { const i = argv.indexOf(n); return i < 0 ? null : argv.splice(i, 2)[1] ?? ""; };
const stop = (m) => { console.error(m); process.exit(2); };

// --guard <ticket> <folder> <pid>: started beside a run by the run itself. If this command is killed, Windows ends what it
// started but not the Claude session, which would go on working in the app with nobody to end it: this stops it.
if (has("--guard")) {
  const [ticket, ws, pid] = argv, there = () => { try { process.kill(Number(pid), 0); return true; } catch (e) { return e.code === "EPERM"; } };
  while (there()) await wait(4);
  await stopRun([ticket, ws]); process.exit(0);
}

const restoreOnly = has("--restore"), limit = Number(opt("--minutes") ?? 75), outDir = path.resolve(opt("--out") ?? path.join(import.meta.dirname, "../reviews/version-runs")), [version] = argv;
if (!version || argv.length > 1 || !(limit > 0 && limit <= 180)) stop("usage: node planning/tools/prove-hands-off.mjs <version> [--minutes <up to 180>] [--out <dir>] [--restore]");
let s; try { s = new Session(version); } catch (e) { stop(e.message); }
fs.mkdirSync(outDir, { recursive: true });
const file = path.join(outDir, `${version}-hands-off`), ws = path.join(s.ws, "hands-off"), last = path.join(s.ws, "hands-off-last"), noted = path.join(s.ws, "hands-off.json");
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
const say = (m) => console.log(`${new Date().toISOString().slice(11, 19)} ${m}`);
takeTurn(s, stop);

// The app stopped and closed, however far the run got, and everything the run started gone. Java first through Studio Pro's
// own Stop; what is left of the running app once Studio Pro is closed was this run's too, as it runs from the test app's folder.
async function closeAll(ticket) {
  await stopRun([ticket, ws], say);
  const up = await fetch(`http://localhost:${s.port + 400}/`, { signal: AbortSignal.timeout(5000) }).then(() => true, (e) => e.cause?.code !== "ECONNREFUSED");
  if (up && s.isOpen()) say(`stopping the app: ${s.ps(path.join(AUTO, "run-app.ps1"), ["-Action", "stop", "-Port", String(s.port + 400)], 400).out.split("\n").at(-1)}`);
  s.close();
  const dep = path.join(s.dir, "deployment").replaceAll("\\", "/").toLowerCase();
  for (const p of processes()) if (/^javaw?\.exe$/i.test(p.name) && p.cmd.replaceAll("\\", "/").toLowerCase().includes(dep)) { say(`stopped the app's own ${p.name} ${p.pid}`); try { process.kill(p.pid, "SIGKILL"); } catch {} }
}
const clear = () => { unlist(ws); fs.rmSync(ws, { recursive: true, force: true, maxRetries: 10, retryDelay: 1000 }); fs.rmSync(noted, { force: true }); };

// what an earlier run left
const before = readJson(noted);
try {
  if (before) await closeAll(before.ticket);
  const put = putBackLeft(s); if (before) clear();
  if (before && before.file) { const r = readJson(`${before.file}.json`); if (r?.ticket === before.ticket && !r.restored) save({ ...r, restored: "by a later run or --restore, as it was found" }, before.file); }
  if (restoreOnly) { console.log(put || before ? "done" : "nothing to put back"); process.exit(0); }
} catch (e) { stop(e.message); }
let base; try { base = s.baseline(); } catch (e) { stop(e.message); }

const commit = execFileSync("git", ["-C", import.meta.dirname, "rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim(), changed = execFileSync("git", ["-C", SUITE, "status", "--porcelain", "."], { encoding: "utf8" }).trim();
const ticket = ticketId(version), t0 = Date.now(), run = { version, app: s.app, ticket, commit: `${commit}${changed ? " with changes not committed" : ""}`, started: new Date().toISOString(), limit, table: VERSIONS[version]?.handsOff ?? null, result: "fail", stopped: "it never finished: the command was stopped, or is still going" };
save(run, file); fs.writeFileSync(baselineFile(s), JSON.stringify(base)); fs.writeFileSync(noted, JSON.stringify({ ticket, file }));
let ended = null;   // why this command ended the run, if it did
const at = { s, ws, ticket, branch: base.branch, clone: path.join(s.ws, "hands-off-copy"), sessions: [], stopped: null };
let out = "", guard, server;
const start = (args, onOut) => { const c = spawn(process.execPath, args, { cwd: ws, env: { ...cleanEnv(), CLAUDE_PROJECT_DIR: ws, MENDIX_WORKSPACE: ws }, stdio: ["ignore", "pipe", "pipe"], windowsHide: true }); for (const o of [c.stdout, c.stderr]) o.setEncoding("utf8").on("data", onOut); return c; };

try {
  // the app as a project ready for hands-off has it: its own port, and the unit tests' remote control on. On its main, before the
  // ticket starts, so the ticket's branch holds the ticket's work and nothing of this.
  say(`${version}: opened in ${await s.open()} s; getting the app ready`);
  const wrote = Date.now(); await wait(1); const set = await runSettings(s); await s.toDisk(wrote); s.close();
  s.git("add", "-A"); s.git("commit", "-q", "-m", "Ready for a hands-off test run (SPB-278)"); s.git("push", "-q", "origin", `HEAD:refs/heads/${base.branch}`);
  const ready = s.mxCheck(); if (ready.errors.length) throw new Error(`the app isn't clean before the run: ${ready.errors[0]}`);
  fs.rmSync(ws, { recursive: true, force: true }); makeWorkspace(ws, s, ticket, set);
  Object.assign(at, { start: s.git("rev-parse", "HEAD"), before: s.refs(s.remote), was: units(s.mx, s.mpr, path.join(ws, "before.json")) });

  guard = spawn(process.execPath, [import.meta.filename, "--guard", ticket, ws, String(process.pid)], { detached: true, stdio: "ignore", windowsHide: true }); guard.unref();
  let served = ""; server = start([path.join(AUTO, "serve.mjs"), ticket], (d) => { served += d; });
  for (let i = 0; !/on 127\.0\.0\.1/.test(served); i++) { if (i > 40 || server.exitCode !== null) throw new Error(`the review page server didn't start: ${served.slice(-400)}`); await wait(0.5); }

  const c = start([path.join(AUTO, "run.mjs"), ticket, "--branch", "--unproven", "--poll", "5"], (d) => { out += d; process.stdout.write(d); });
  let left; c.on("exit", (code) => { left = code ?? -1; });
  let asked = false; const by = Date.now() + limit * 60000;
  process.once("SIGINT", () => { ended ??= "it was stopped by hand"; });
  while (left === undefined && !ended) {
    await wait(2);
    if (Date.now() > by) ended = `the time limit, ${limit} minutes, was reached in ${out.match(/phase \w: started/g)?.at(-1)?.replace(": started", "") ?? "the start"}`;
    if (!asked && /waiting for Josh to approve the plan/.test(out)) {
      asked = true; const plan = fs.readFileSync(path.join(ws, "work/plans", `${ticket}.md`), "utf8");
      // a plan for something else is no plan for this ticket: a person would see that
      if (!plan.includes(FLOW.split(".")[1])) ended = `the plan it wrote doesn't mention ${FLOW}, so it wasn't approved`;
      else try { say(`approve: ${await pressApprove(ws, ticket, s.entry.modelPort + 100)}`); } catch (e) { ended = `the plan couldn't be approved: ${e.message}`; }
    }
  }
  const rec = readJson(path.join(ws, ".claude/state/autonomous/tickets", `${ticket}-run.json`)), parked = readJson(path.join(ws, ".claude/state/autonomous/tickets", `${ticket}-parked.json`));
  at.outcome = rec?.outcome ?? null;
  if (ended) at.stopped = ended;
  else if (left !== 0) at.stopped = parked ? `the session parked it at "${parked.step}": ${parked.why}` : /^stopped|^parked/.test(rec?.outcome ?? "") ? rec.outcome : `it ended with exit ${left}: ${out.trim().split("\n").filter((l) => /REFUSED|Error/.test(l)).at(-1) ?? out.trim().split("\n").at(-1)}`;
} catch (e) { at.stopped = `before the run was under way: ${e.message}`; }

// everything off before anything is looked at, so nothing can still be moving
let shut = null; try { await closeAll(ticket); } catch (e) { shut = e.message; }
try { server?.kill(); } catch {}
at.sessions = sessionsOf(path.join(ws, ".claude/state/autonomous/kickoff")); run.sessions = at.sessions;
if (at.start) run.checks = (await runPart(judge(at), { log: console.log })).checks;
for (const m of out.match(/^MOVED: .*/gm) ?? []) (run.warnings ??= []).push(m); if (s.warnings.length) (run.warnings ??= []).push(...s.warnings);
const bad = Object.values(run.checks ?? {}).find((x) => x.result !== "pass");
run.stopped = at.stopped ?? (bad ? `${bad.what}: ${bad.result}. ${bad.said}` : run.checks ? null : "nothing was checked");
run.minutes = Math.round((Date.now() - t0) / 6000) / 10; run.finished = new Date().toISOString();
// what there is to read afterwards: the ticket's files, the run's record and the sessions' logs, on this machine only
fs.rmSync(last, { recursive: true, force: true }); fs.mkdirSync(last, { recursive: true }); fs.writeFileSync(path.join(last, "run.log"), out);
for (const d of ["work", ".claude/state/autonomous"]) if (fs.existsSync(path.join(ws, d))) fs.cpSync(path.join(ws, d), path.join(last, path.basename(d)), { recursive: true });
try { if (shut) throw new Error(shut); run.restored = s.restore(base); s.portBack(); fs.rmSync(baselineFile(s)); fs.rmSync(at.clone, { recursive: true, force: true }); clear(); }
catch (e) { run.restored = `NOT PUT BACK: ${e.message}`; run.stopped ??= run.restored; console.error(run.restored); }
if (!run.stopped) { run.result = "pass"; run.stopped = null; }
save(run, file);
console.log(`\n${version} hands-off: ${run.result.toUpperCase()}${run.stopped ? `, stopped by: ${run.stopped}` : ""}\n${run.minutes} minutes; ${file}.md; the run's own files: ${last}`);
process.exit(run.result === "pass" ? 0 : 1);
