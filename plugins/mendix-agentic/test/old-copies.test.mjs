// SPB-324: the copies a session's starts and put-back files leave (session-starts/, session-set-aside/) go after 90 days, and
// never one that may still be needed: a ticket that isn't finished, a start still open, a file with an uncommitted change. Nothing
// else in those folders is touched, and no link out of them followed.
// Run with: node --test plugins/mendix-agentic/test/old-copies.test.mjs
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { removeTemp } from "./temp-helpers.mjs";

const PLUGIN = path.join(import.meta.dirname, ".."), SCRIPTS = path.join(PLUGIN, "skills", "autonomous", "scripts"), at = (f) => import(pathToFileURL(path.join(SCRIPTS, f)).href);
const { KEEP_DAYS, removeOldCopies } = await at("old-copies.mjs"), { keepCopy } = await at("start-record.mjs");
const made = []; after(() => made.forEach(removeTemp));
const DAY = 86400000, ago = (days) => new Date(Date.now() - days * DAY), JS = (n) => `javascriptsource/tools/actions/${n}.js`;

function workspace() {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-old-copies-")), checkout = path.join(ws, "main"), state = path.join(ws, ".claude", "state", "autonomous"); made.push(ws);
  const put = (f, text, days = 0) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); fs.utimesSync(f, ago(days), ago(days)); return f; };
  const g = (...a) => execFileSync("git", ["-C", checkout, ...a], { stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" });
  put(path.join(checkout, "App.mpr"), ""); put(path.join(checkout, JS("A")), "a\n"); put(path.join(checkout, JS("B")), "b\n");
  put(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "Run", checkout: "main", mcpPort: 7799, studioProVersion: "11.99.9", autonomous: { app: "run", reviewPort: 8898, modelPort: 8799 } }));
  execFileSync("git", ["init", "-q", "-b", "main", checkout]); g("config", "user.email", "t@example.com"); g("config", "user.name", "T"); g("config", "core.autocrlf", "false"); g("add", "-A"); g("commit", "-qm", "x");
  const cfg = { checkout, currentTicketFile: path.join(state, "current-ticket") };
  return { ws, checkout, state, cfg, put, g, copy: (dir, f, days) => put(path.join(state, dir, f), `${f} ${days}`, days),
    ticket: (t, days, more = {}, touched = days) => put(path.join(state, "tickets", `${t}.json`), JSON.stringify({ ticket: t, startedAt: ago(days).toISOString(), ...more }), touched),
    clean: () => removeOldCopies(cfg).map((f) => path.relative(state, f).replaceAll("\\", "/")).sort() };
}

test("copies kept over 90 days ago go from both folders, second versions too; newer ones, and what isn't such a copy, stay", () => {
  assert.equal(KEEP_DAYS, 90);
  const w = workspace(), old = [w.copy("session-starts", JS("A"), 91), w.copy("session-starts", `${JS("A")}.2`, 91), w.copy("session-set-aside", "javasource/tools/actions/C.java", 400)];
  const stay = [w.copy("session-starts", JS("B"), 89), w.copy("session-set-aside", `${JS("A")}.2`, 1), w.copy("session-starts", "notes.txt", 400), w.copy("session-starts", "javascriptsource/tools/actions/A.js.mine", 400), w.copy("session-set-aside", "javascriptsource/tools/mine.js", 400), w.copy("tickets/T-1-starts", JS("A"), 400), w.copy("tickets/T-1-set-aside", JS("A"), 400)];
  assert.deepEqual(w.clean(), old.map((f) => path.relative(w.state, f).replaceAll("\\", "/")).sort());
  for (const f of old) assert.equal(fs.existsSync(f), false, f); for (const f of stay) assert.ok(fs.existsSync(f), f);
  assert.deepEqual(w.clean(), []);
});

test("a ticket that isn't finished keeps what was copied since it started, however old, and what its record names", () => {
  const run = (w, o, ended = 100, more = {}) => w.put(path.join(w.state, "tickets/T-1-run.json"), JSON.stringify({ ticket: "T-1", outcome: o, endedAt: ago(ended).toISOString(), ...more }), ended), gates = (w, merge) => w.put(path.join(w.state, "tickets/T-1-gates.json"), JSON.stringify({ merge }), 95), current = (w, days) => w.put(w.cfg.currentTicketFile, "T-1", days);
  const commit = (w, sha) => w.put(path.join(w.state, "tickets/T-1-commit.json"), JSON.stringify({ sha }), 100), head = (w) => w.g("rev-parse", "HEAD").trim(), onRemote = (w) => w.g("update-ref", "refs/remotes/origin/ticket/T-1", "HEAD");
  const parked = (w) => w.put(path.join(w.state, "tickets/T-1-parked.json"), JSON.stringify({ ticket: "T-1", parkedAt: ago(100).toISOString() }), 100);
  const cases = {
    "the current one": [(w) => { w.ticket("T-1", 120); current(w, 120); }, true],
    "current, its start not on record": [(w) => current(w, 120), true],
    "its run parked long ago, another one current": [(w) => { w.ticket("T-1", 120); run(w, "parked in phase B"); w.put(w.cfg.currentTicketFile, "T-2", 1); }, true],
    "parked without a run": [(w) => { w.ticket("T-1", 120); parked(w); }, true],
    "one left long ago": [(w) => w.ticket("T-1", 120), true],
    "its run is done": [(w) => { w.ticket("T-1", 120); current(w, 120); run(w, "done: ticket/T-1 pushed"); }, false],
    "started again after a run that was done": [(w) => { w.ticket("T-1", 115); run(w, "done: ticket/T-1 pushed", 118); }, true],
    "no run, its commit on the remote": [(w) => { w.ticket("T-1", 120); commit(w, head(w)); onRemote(w); }, false],
    "no run, its commit not pushed": [(w) => { w.ticket("T-1", 120); commit(w, head(w)); }, true],
    "its commit pushed, then parked": [(w) => { w.ticket("T-1", 120); commit(w, head(w)); onRemote(w); parked(w); }, true],
    "its run is done, then parked by park.mjs": [(w) => { w.ticket("T-1", 120); run(w, "done: x", 105); parked(w); }, true],
    "parked, then its run was picked up and is done": [(w) => { w.ticket("T-1", 120); run(w, "done: x", 95); parked(w); }, false],
    "its run is done, its merge parked": [(w) => { w.ticket("T-1", 120); run(w, "done: x"); gates(w, "parked: merge conflict"); }, true],
    "its run is done, and merged": [(w) => { w.ticket("T-1", 120); run(w, "done: x"); gates(w, "merged 0123456789"); }, false],
    "its commit pushed, its merge parked": [(w) => { w.ticket("T-1", 120); commit(w, head(w)); onRemote(w); gates(w, "parked: x"); }, true],
    "its run was done and is picked up again": [(w) => { w.ticket("T-1", 120); run(w, "done: x", 100, { phases: [{ start: ago(119).toISOString() }, { start: ago(1).toISOString() }] }); }, true],
    "its phases ended before it was done": [(w) => { w.ticket("T-1", 120); run(w, "done: x", 100, { phases: [{ start: ago(119).toISOString() }], waits: [{ start: ago(110).toISOString() }] }); }, false],
    "its file and its name differ in case": [(w) => { w.ticket("T-1", 120, { ticket: "t-1" }); w.put(w.cfg.currentTicketFile, "T-2", 1); }, true],
    "started in the future, by a clock that was ahead": [(w) => w.ticket("T-1", -400), true],
    "started after the copy was made": [(w) => { w.ticket("T-1", 100); current(w, 100); }, false],
  };
  for (const [name, [did, kept]] of Object.entries(cases)) { const w = workspace(), f = w.copy("session-set-aside", JS("A"), 110); did(w); w.clean(); assert.equal(fs.existsSync(f), kept, name); }
  const w = workspace(), named = w.copy("session-starts", JS("A"), 300), other = w.copy("session-starts", JS("B"), 300); w.ticket("T-1", 5);
  w.put(path.join(w.state, "tickets/T-1-starts.json"), JSON.stringify({ version: 1, open: null, files: { [JS("A")]: { from: "x", left: "y", lost: [], kept: named } } }));
  w.clean(); assert.deepEqual([fs.existsSync(named), fs.existsSync(other)], [true, false]);
  // started over: the earlier try's record, moved aside, still names it
  fs.renameSync(path.join(w.state, "tickets/T-1-starts.json"), path.join(w.state, "tickets/T-1-starts.json.earlier-1")); w.clean(); assert.ok(fs.existsSync(named));
});

test("a copy a start still open goes by stays, and so does one of a file with an uncommitted change; what can't be read keeps them all", () => {
  const w = workspace(), a = w.copy("session-starts", JS("A"), 300), b = w.copy("session-starts", JS("B"), 300), record = path.join(w.state, "session-starts.json");
  w.put(path.join(w.checkout, JS("B")), "changed\n"); w.put(record, JSON.stringify({ version: 1, files: {}, open: { files: {}, from: {}, kept: { [JS("A")]: a } } }));
  assert.deepEqual(w.clean(), []);
  w.put(record, JSON.stringify({ version: 1, files: {}, open: null })); assert.deepEqual(w.clean(), [`session-starts/${JS("A")}`]); w.g("checkout", "-q", "--", JS("B"));
  for (const f of [record, path.join(w.state, "tickets/T-1.json"), path.join(w.state, "tickets/T-1-starts.json")]) { w.ticket("T-1", 1); w.put(f, "{ half"); assert.throws(w.clean, (e) => e.message.includes(f)); assert.ok(fs.existsSync(b), f); fs.rmSync(f); }
  for (const text of ["{}", "null", "[]", ""]) { const f = w.put(path.join(w.state, "tickets/T-1.json"), text); assert.throws(w.clean, (e) => e.message.includes(f), text); assert.ok(fs.existsSync(b)); }
  w.ticket("T-1", 1); const g = w.put(path.join(w.state, "tickets/T-1-gates.json"), "{ half"); assert.throws(w.clean, (e) => e.message.includes(g)); fs.rmSync(path.join(w.state, "tickets/T-1.json"));   // with no ticket, its other files say nothing
  assert.deepEqual(w.clean(), [`session-starts/${JS("B")}`]);
});

test("old entries of the session's record go with their copies, and damaged records; none for a file changed now, none while a start is open", () => {
  const w = workspace(), record = path.join(w.state, "session-starts.json"), e = (more) => ({ from: "x", left: "y", lost: [], ...more }), read = () => JSON.parse(fs.readFileSync(record, "utf8")), iso = (d) => ago(d).toISOString();
  const a = w.copy("session-starts", JS("A"), 300), b = w.copy("session-starts", JS("B"), 300), bad = w.put(`${record}.damaged-${ago(100).getTime()}`, "{", 100), newer = w.put(`${record}.damaged-${ago(10).getTime()}`, "{", 100);
  w.put(path.join(w.checkout, JS("B")), "changed\n");
  const rec = { version: 1, open: null, files: { [JS("A")]: e({ kept: a }), [JS("B")]: e({ kept: b, at: iso(300) }), [JS("C")]: e({}), [JS("D")]: e({ at: iso(89) }), [JS("E")]: e({ at: iso(5), kept: path.join(w.state, "gone.js") }) }, cut: { [JS("F")]: { from: null, left: "z", lost: [], at: iso(100) } } };
  const open = { at: iso(100), files: {}, from: {}, kept: {} }; w.put(record, JSON.stringify({ ...rec, open }));
  // while a start is open the record stays as it is, and so do the copies it names
  w.clean(); assert.deepEqual(read(), { ...rec, open }); assert.ok(fs.existsSync(a) && fs.existsSync(b)); assert.equal(fs.existsSync(bad), false); assert.ok(fs.existsSync(newer));
  w.put(record, JSON.stringify(rec)); assert.deepEqual(w.clean(), [`${JS("A")} in the record`, `${JS("F")} in the record`, `session-starts/${JS("A")}`].map((x) => (x.endsWith("record") ? path.relative(w.state, x).replaceAll("\\", "/") : x)).sort());
  const now = read(); assert.deepEqual([Object.keys(now.files), now.cut], [[JS("B"), JS("C"), JS("D"), JS("E")], {}]); assert.equal(now.files[JS("B")].kept, b); assert.ok(fs.existsSync(b));
  assert.ok(Date.now() - Date.parse(now.files[JS("C")].at) < 60000, "one with no date and no copy counts from now"); assert.equal(now.files[JS("E")].kept, undefined, "none names a copy that is gone");
  // committed or put back, it goes too; a ticket that isn't finished keeps its own
  w.g("checkout", "-q", "--", JS("B")); w.ticket("T-1", 350); assert.deepEqual(w.clean(), []); assert.ok(read().files[JS("B")]); fs.rmSync(path.join(w.state, "tickets/T-1.json")); w.clean(); assert.equal(read().files[JS("B")], undefined); assert.equal(fs.existsSync(b), false);
});

test("a link out of the folder isn't followed: a module's folder, the folder itself", { skip: process.platform !== "win32" }, () => {
  const w = workspace(), theirs = path.join(w.ws, "theirs"), f = w.put(path.join(theirs, "actions/A.js"), "x", 300), g = w.put(path.join(theirs, JS("A")), "x", 300);
  fs.mkdirSync(path.join(w.state, "session-starts/javascriptsource"), { recursive: true }); fs.symlinkSync(theirs, path.join(w.state, "session-starts/javascriptsource/tools"), "junction"); fs.symlinkSync(theirs, path.join(w.state, "session-set-aside"), "junction");
  assert.deepEqual(w.clean(), []); assert.ok(fs.existsSync(f) && fs.existsSync(g));
});

test("a copy kept again as it is counts from then", () => {
  const w = workspace(), from = path.join(w.checkout, JS("A")), to = path.join(w.state, "session-starts", JS("A")); keepCopy(from, to); fs.utimesSync(to, ago(300), ago(300));
  assert.equal(keepCopy(from, to), to); assert.deepEqual(w.clean(), []); assert.ok(fs.existsSync(to));
});

test("start-record.mjs does it after a start in a session, and a start is on record as before when that can't be done", () => {
  const w = workspace(), old = w.copy("session-set-aside", JS("A"), 300), run = (step) => spawnSync(process.execPath, ["--no-warnings", path.join(SCRIPTS, "start-record.mjs"), step], { encoding: "utf8", env: { ...process.env, MENDIX_WORKSPACE: w.ws, MENDIX_AUTONOMOUS_RUN: "" } });
  let r = run("before"); assert.equal(r.status, 0, r.stderr); assert.ok(fs.existsSync(old)); r = run("after"); assert.deepEqual([r.status, r.stdout, r.stderr], [0, "", ""]); assert.equal(fs.existsSync(old), false);
  const kept = w.copy("session-set-aside", JS("A"), 300); w.put(path.join(w.state, "tickets/T-1.json"), "{ half"); run("before"); r = run("after"); assert.deepEqual([r.status, r.stdout], [0, ""]); assert.ok(fs.existsSync(kept));
  assert.match(r.stderr, /^note: the old copies [^\n]* stay, for [^\n]*T-1\.json can't be read [^\n]*\n$/); assert.doesNotMatch(r.stderr, /remove it/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(w.state, "session-starts.json"), "utf8")).open, null);
});

test("a record another start is writing meanwhile is left to that start, without a word", () => {
  const w = workspace(), record = path.join(w.state, "session-starts.json"), copy = w.copy("session-starts", JS("A"), 300), theirs = JSON.stringify({ version: 1, files: {}, open: { files: {}, from: {}, kept: {} } });
  w.put(record, JSON.stringify({ version: 1, open: null, files: { [JS("A")]: { from: "x", left: "y", lost: [], kept: copy } } }));
  // the folder is listed between the read of the record and its write: the other start comes then
  const real = fs.readdirSync; let once = false; fs.readdirSync = (d, ...a) => { if (!once && path.resolve(String(d)) === path.resolve(w.state)) { once = true; fs.writeFileSync(record, theirs); } return real(d, ...a); };
  try { assert.deepEqual(w.clean(), []); } finally { fs.readdirSync = real; }
  assert.ok(once); assert.equal(fs.readFileSync(record, "utf8"), theirs); assert.ok(fs.existsSync(copy));
});

test("run-app.ps1 passes that note on, once, and still counts the start as recorded", { skip: process.platform !== "win32" }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mx-old-note-")); made.push(dir); const fn = fs.readFileSync(path.join(SCRIPTS, "run-app.ps1"), "utf8").match(/^function Write-StartRecord[\s\S]*?^}/m)[0];
  fs.writeFileSync(path.join(dir, "start-record.mjs"), 'if (process.argv[2] === "after") console.error("note: they stay");'); fs.writeFileSync(path.join(dir, "t.ps1"), `${fn}\n"$(Write-StartRecord 'before')"; "$(Write-StartRecord 'after')"\n`);
  const r = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(dir, "t.ps1")], { encoding: "utf8", windowsHide: true, env: { ...process.env, MENDIX_AUTONOMOUS_RUN: "" } });
  assert.deepEqual(r.stdout.trim().split(/\r?\n/), ["True", "note: they stay", "True"], r.stderr);
});

test("the docs say how long they are kept", () => {
  for (const f of ["skills/autonomous/reference/run.md", "skills/studio-pro-authoring/reference/tested-limits.md"]) assert.match(fs.readFileSync(path.join(PLUGIN, f), "utf8"), new RegExp(`session-set-aside/[^\\n]*\\n?[^\\n]*${KEEP_DAYS} days`), f);
});
