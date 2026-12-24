// SPB-278: runs one small ticket with no person on a Studio Pro version's own test app, from the plan to a pushed ticket
// branch, and says pass or fail with what stopped it. The longest test of a version: 15 to 25 minutes, and it starts real
// Claude sessions on this account, so it uses the account's allowance. Everything else is prove-version.mjs.
//   node planning/tools/prove-hands-off.mjs <version> [--minutes 35] [--out <dir>]
//   node planning/tools/prove-hands-off.mjs <version> --restore     after a run that was killed: stops what it left, puts the app back
// Writes <out>/<version>-hands-off.json and .md (default planning/reviews/version-runs). The file says fail from the start and
// is only turned to pass at the end, so a run that is killed never reads as one that passed.
// What runs is the suite's own hands-off run (the autonomous skill's run.mjs), from this checkout, for these sessions only.
// It is given --unproven, the flag the suite has for proof runs, since proving a version is what this is for: that is typed on
// a command line, never a setting, so no project gets it from here, and the version table isn't changed.
// The approval: the command presses Approve on the suite's review page itself (prove-version/hands-off.mjs pressApprove).
// The result is judged from the app's own remote and a fresh copy of the branch, not from what the session said.
// Two processes: this one only watches, holds the version's turn, and puts the app back; the work is done by a second one it
// starts. So the time limit covers every stage, getting ready included, even one that never comes back to its own clock: past
// it the work is asked to stop, and a few minutes later (JUDGING) it is ended, which is a fail that names the stage.
// Uses the mouse and keyboard (the app is started from Studio Pro's Run menu). A real project is refused (session.mjs refusal).
// Exit: 0 pass; 1 fail; 2 refused, or usage.
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { VERSIONS } from "../../plugins/mendix-agentic/lib/studio-pro-versions.mjs";
import { runPart } from "./prove-version/core.mjs";
import { brokeOff, cleanEnv, judge, makeWorkspace, moved, namesPath, pressApprove, processes, putNote, record, save, sessionsOf, shownRed, stopRun, stopThese, testsIn, ticketId, units, unlist, verdict, watched, FLOW, MARK } from "./prove-version/hands-off.mjs";
import { runSettings } from "./prove-version/parts/screen.mjs";
import { AUTO, Session, SUITE, wait } from "./prove-version/session.mjs";
import { baselineFile, handsOffFile, putBackLeft, takeTurn } from "./prove-version/turn.mjs";

const argv = process.argv.slice(2);
const has = (n) => argv.includes(n) && !!argv.splice(argv.indexOf(n), 1);
const opt = (n) => { const i = argv.indexOf(n); return i < 0 ? null : argv.splice(i, 2)[1] ?? ""; };
const stop = (m) => { console.error(m); process.exit(2); };

const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
const writeJson = (f, v) => { fs.writeFileSync(`${f}.${process.pid}`, JSON.stringify(v)); fs.renameSync(`${f}.${process.pid}`, f); };   // whole or not at all: a killed command can't leave half of it

// --guard <the run's note> <pid>: started beside a run by the run itself. If this command is killed, Windows ends the worker
// too but not the Claude session, which would go on working in the app with nobody to end it: this stops it, and notes when.
if (has("--guard")) {
  const [noted, pid] = argv, run = readJson(noted), there = () => { try { process.kill(Number(pid), 0); return true; } catch (e) { return e.code === "EPERM"; } };
  while (there()) await wait(4);
  const n = readJson(noted); if (!run || n?.ticket !== run.ticket) process.exit(0);   // it ended by itself
  writeJson(noted, { ...n, died: Date.now() });
  try { await stopRun(n.own); process.exit(0); } catch { process.exit(1); }   // --restore looks again, and says what is left
}

if (argv.some((a, i) => a === "--out" && (argv[i + 1] ?? "--").startsWith("--"))) stop("--out needs a folder");
const restoreOnly = has("--restore"), worker = opt("--worker"), limit = Number(opt("--minutes") ?? 35), JUDGING = 8, outDir = path.resolve(opt("--out") ?? path.join(import.meta.dirname, "../reviews/version-runs")), [version] = argv;
if (!version || argv.length > 1 || worker === "" || !(limit > 0 && limit <= 120)) stop("usage: node planning/tools/prove-hands-off.mjs <version> [--minutes <up to 120>] [--out <dir>] [--restore]");
let s; try { s = new Session(version); } catch (e) { stop(e.message); }
fs.mkdirSync(outDir, { recursive: true });
const file = path.join(outDir, `${version}-hands-off`), ws = path.join(s.ws, "hands-off"), last = path.join(s.ws, "hands-off-last"), noted = handsOffFile(s), owned = path.join(s.ws, "hands-off-processes.json");
const say = (m) => console.log(`${new Date().toISOString().slice(11, 19)} ${m}`);

// The app stopped and closed, however far the run got, and everything the run started gone. Java first through Studio Pro's
// own Stop; what is left of the running app once Studio Pro is closed was this run's too: it runs from the test app's folder,
// started since the run began, and the run has the app to itself.
async function closeAll(own) {
  await stopRun(own, say);
  const up = await fetch(`http://localhost:${s.port + 400}/`, { signal: AbortSignal.timeout(5000) }).then(() => true, (e) => e.cause?.code !== "ECONNREFUSED");
  if (up && s.isOpen()) say(`stopping the app: ${s.ps(path.join(AUTO, "run-app.ps1"), ["-Action", "stop", "-Port", String(s.port + 400)], 400).out.split("\n").at(-1)}`);
  s.close();
  const java = processes().filter((p) => /^javaw?\.exe$/i.test(p.name) && p.at >= own.since && namesPath(p.cmd, path.join(s.dir, "deployment")));
  for (const x of stopThese(java)) say(`the app's own java ${x}`);
  await stopRun(own, say);   // and what Studio Pro had started, now that it is closed
}
const clear = () => { unlist(ws); fs.rmSync(ws, { recursive: true, force: true, maxRetries: 10, retryDelay: 1000 }); fs.rmSync(path.join(s.ws, "hands-off-copy"), { recursive: true, force: true, maxRetries: 10, retryDelay: 1000 }); fs.rmSync(owned, { force: true }); fs.rmSync(noted, { force: true }); };

// what there is to read afterwards: the ticket's files, the run's record and the sessions' logs, on this machine only
const keep = () => { fs.rmSync(last, { recursive: true, force: true }); fs.mkdirSync(last, { recursive: true }); for (const [d, to] of [["work", "work"], [".claude/state/autonomous", "autonomous"], ["run.log", "run.log"]]) if (fs.existsSync(path.join(ws, d))) fs.cpSync(path.join(ws, d), path.join(last, to), { recursive: true }); };
// Everything a run that didn't put the app back left: its processes, the app, its folder. Its result says so, and why it
// failed: the first cause stays, and what came of putting the app back is said beside it.
async function putRight(why, until) {
  const n = readJson(noted); if (!n) return putBackLeft(s);
  const r = readJson(`${n.file}.json`), ours = r?.ticket === n.ticket && r.result !== "pass" ? r : null, broke = ours && brokeOff(ours, n, why, until);
  const note = (x) => save(Object.assign(ours, x), n.file);
  if (broke) note({ ...broke, sessions: sessionsOf(path.join(ws, ".claude/state/autonomous/kickoff")) });
  try { await closeAll(n.own); putBackLeft(s, { handsOff: true }); if (fs.existsSync(ws)) keep(); clear(); } catch (e) { if (ours) note(putNote(ours, e.message)); throw e; }
  if (ours) note(putNote(ours));
  return true;
}
if (!worker) {
  takeTurn(s, stop);
  let put; try { put = await putRight("the command was killed"); } catch (e) { stop(`NOT PUT BACK: ${e.message}`); }
  if (restoreOnly) { console.log(put ? "done" : "nothing to put back"); process.exit(0); }
  let base; try { base = s.baseline(); } catch (e) { stop(e.message); }
  // it says fail, under this run's own ticket, before there is a worker that could die without a word
  const ticket = ticketId(version), commit = execFileSync("git", ["-C", import.meta.dirname, "rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim(), changed = execFileSync("git", ["-C", path.resolve(SUITE, "../.."), "status", "--porcelain", "plugins/mendix-agentic", "planning/tools"], { encoding: "utf8" }).trim();
  const began = Date.now(), run = { version, app: s.app, ticket, commit: `${commit}${changed ? " with changes not committed" : ""}`, started: new Date(began).toISOString(), limit, table: VERSIONS[version]?.handsOff ?? null, result: "fail", stopped: "it never finished: the command was stopped, or is still going" };
  save(run, file); writeJson(baselineFile(s), base); fs.rmSync(owned, { force: true });
  writeJson(noted, { ticket, file, at: began, own: { ticket, since: began, file: owned, mpr: s.mpr } });
  spawn(process.execPath, [import.meta.filename, "--guard", noted, String(process.pid)], { detached: true, stdio: "ignore", windowsHide: true }).unref();
  process.on("SIGINT", () => {});   // Ctrl-C reaches the work too, which ends the run and puts the app back
  const { code, late } = await watched([import.meta.filename, version, "--worker", ticket, "--minutes", String(limit), "--out", outDir], (limit + JUDGING) * 60000, { env: { ...cleanEnv(), [MARK]: ticket } });
  let again = false; try { again = await putRight(late ? `the run was ended ${limit + JUDGING} minutes after it began, past its limit of ${limit}` : `the command broke off (exit ${code})`, Date.now()); } catch (e) { again = true; console.error(`NOT PUT BACK: ${e.message}`); }
  const v = verdict(readJson(`${file}.json`), { ticket, code, again, file });
  console.log(`\n${version} hands-off: ${v.text}; the run's own files: ${last}`); process.exit(v.pass ? 0 : 1);
}

const run = readJson(`${file}.json`), base = readJson(baselineFile(s)), ticket = worker; if (run?.ticket !== ticket || !base || readJson(noted)?.ticket !== ticket) stop("--worker is for this command itself");
const t0 = Date.parse(run.started), by = t0 + limit * 60000, own = readJson(noted).own;
// what it is at and what it has running, as it goes: all there is to go by if it is killed. A look that fails is no reason to stop
let now; const beat = () => { try { record(own); } catch {} writeJson(noted, { ...readJson(noted), stage: now, at: Date.now() }); };
const stage = (m) => { say(m); now = m; beat(); };
let ended = null;   // why this command ended the run, if it did
const at = { s, ws, ticket, branch: base.branch, clone: path.join(s.ws, "hands-off-copy"), sessions: [], stopped: null };
let out = "", server;
const start = (args, onOut) => { const c = spawn(process.execPath, args, { cwd: ws, env: { ...cleanEnv(), [MARK]: ticket, CLAUDE_PROJECT_DIR: ws, MENDIX_WORKSPACE: ws }, stdio: ["ignore", "pipe", "pipe"], windowsHide: true }); for (const o of [c.stdout, c.stderr]) o.setEncoding("utf8").on("data", onOut); return c; };

try {
  // the app as a project ready for hands-off has it: its own port, and the unit tests' remote control on. On its main, before the
  // ticket starts, so the ticket's branch holds the ticket's work and nothing of this.
  stage("opening the app"); say(`opened in ${await s.open()} s`); stage("setting the app up for its tests");
  const wrote = Date.now(); await wait(1); const set = await runSettings(s); await s.toDisk(wrote); s.close();
  s.git("add", "-A"); s.git("commit", "-q", "-m", "Ready for a hands-off test run (SPB-278)"); s.git("push", "-q", "origin", `HEAD:refs/heads/${base.branch}`);
  stage("checking and reading the app before the ticket");
  const ready = s.mxCheck(); if (ready.errors.length) throw new Error(`the app isn't clean before the run: ${ready.errors[0]}`);
  fs.rmSync(ws, { recursive: true, force: true }); makeWorkspace(ws, s, ticket, set);
  Object.assign(at, { start: s.git("rev-parse", "HEAD"), before: s.refs(s.remote), was: units(s.mx, s.mpr, path.join(ws, "before.json")) }); at.tests = testsIn(at.was, s.dir);

  let served = ""; server = start([path.join(AUTO, "serve.mjs"), ticket], (d) => { served += d; });
  for (let i = 0; !/on 127\.0\.0\.1/.test(served); i++) { if (i > 40 || server.exitCode !== null) throw new Error(`the review page server didn't start: ${served.slice(-400)}`); await wait(0.5); }

  if (Date.now() > by) throw new Error(`the time limit, ${limit} minutes, was gone before the ticket began`);
  stage("the hands-off run");
  const c = start([path.join(AUTO, "run.mjs"), ticket, "--branch", "--unproven", "--poll", "5"], (d) => { out += d; process.stdout.write(d); fs.appendFileSync(path.join(ws, "run.log"), d); });
  let left; c.on("exit", (code) => { left = code ?? -1; });
  let asked = false, looked = 0; const lastTests = path.join(ws, ".claude/state/unit-tests-last.json");
  process.once("SIGINT", () => { ended ??= "it was stopped by hand"; });
  while (left === undefined && !ended) {
    await wait(2);
    // each test run writes over the last one's record, so one that was meant to fail is noted while it is there
    const u = readJson(lastTests); if (u?.expectRed && u.ran && u.failures > 0) at.redRun = u;
    if (Date.now() - looked > 15000) { beat(); looked = Date.now(); }
    if (Date.now() > by) ended = `the time limit, ${limit} minutes, was reached in ${out.match(/phase \w: started/g)?.at(-1)?.replace(": started", "") ?? "the start"}`;
    if (!asked && /waiting for Josh to approve the plan/.test(out)) {
      asked = true; const plan = fs.readFileSync(path.join(ws, "work/plans", `${ticket}.md`), "utf8");
      // a plan for something else is no plan for this ticket: a person would see that
      if (!plan.includes(FLOW.split(".")[1])) ended = `the plan it wrote doesn't mention ${FLOW}, so it wasn't approved`;
      else try { say(`approve: ${await pressApprove(ws, ticket, s.entry.modelPort + 100)}`); run.approved = new Date().toISOString(); } catch (e) { ended = `the plan couldn't be approved: ${e.message}`; }
    }
  }
  const rec = readJson(path.join(ws, ".claude/state/autonomous/tickets", `${ticket}-run.json`)), parked = readJson(path.join(ws, ".claude/state/autonomous/tickets", `${ticket}-parked.json`));
  at.outcome = rec?.outcome ?? null;
  if (ended) at.stopped = ended;
  else if (left !== 0) at.stopped = parked ? `the session parked it at "${parked.step}": ${parked.why}` : /^stopped|^parked/.test(rec?.outcome ?? "") ? rec.outcome : `it ended with exit ${left}: ${out.trim().split("\n").filter((l) => /REFUSED|Error/.test(l)).at(-1) ?? out.trim().split("\n").at(-1)}`;
} catch (e) { at.stopped = `before the run was under way: ${e.message}`; }

// everything off before anything is looked at, so nothing can still be moving
stage("closing the app after the run"); let shut = null; try { await closeAll(own); } catch (e) { shut = e.message; }
try { server?.kill(); } catch {}
const logs = path.join(ws, ".claude/state/autonomous/kickoff"); at.sessions = sessionsOf(logs); at.red = shownRed(logs); run.sessions = at.sessions;
stage("judging the result");
if (at.start) run.checks = (await runPart(judge(at), { log: console.log })).checks;
const warned = [...(out.match(/^MOVED: .*/gm) ?? []), ...moved(logs), ...s.warnings]; if (warned.length) run.warnings = warned;
const bad = Object.values(run.checks ?? {}).find((x) => x.result !== "pass");
// a run that took another Studio Pro's port harmed something outside it, so it is no pass
run.stopped = at.stopped ?? (bad ? `${bad.what}: ${bad.result}. ${bad.said}` : !run.checks ? "nothing was checked" : warned.length ? `it warned: ${warned.join("; ")}` : null);
run.minutes = Math.round((Date.now() - t0) / 6000) / 10; run.finished = new Date().toISOString();
if (fs.existsSync(ws)) keep(); stage("putting the app back");
try { if (shut) throw new Error(shut); run.restored = s.restore(base); s.portBack(); fs.rmSync(baselineFile(s)); clear(); }
catch (e) { run.restored = `NOT PUT BACK: ${e.message}`; run.stopped ??= run.restored; console.error(run.restored); }
if (!run.stopped) run.result = "pass";   // not put back is a reason too: the other process tries once more, and adds what came of it
save(run, file);
process.exit(run.result === "pass" ? 0 : 1);
