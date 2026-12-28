// SPB-324: the copies a session's starts and put-back files leave (session-starts/, session-set-aside/) go after 90 days, and
// never one that may still be needed: a ticket in progress, a start still open, a file with an uncommitted change. Nothing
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

test("a ticket in progress keeps what was copied since it started, and what its record names", () => {
  const cases = {
    "the current one": [(w) => { w.ticket("T-1", 120); w.put(w.cfg.currentTicketFile, "T-1", 120); }, true],
    "the current one, parked": [(w) => { w.ticket("T-1", 120); w.put(w.cfg.currentTicketFile, "T-1", 120); w.put(path.join(w.state, "tickets/T-1-run.json"), '{"ticket":"T-1","outcome":"parked at QA"}', 100); }, true],
    "another one worked on lately": [(w) => { w.ticket("T-1", 120); w.put(path.join(w.state, "tickets/T-1-gates.json"), "{}", 5); }, true],
    "current, but its run is done": [(w) => { w.ticket("T-1", 120); w.put(w.cfg.currentTicketFile, "T-1", 120); w.put(path.join(w.state, "tickets/T-1-run.json"), '{"ticket":"T-1","outcome":"done: ticket/T-1 pushed"}', 100); }, false],
    "one left long ago": [(w) => w.ticket("T-1", 120), false],
    "started after the copy was made": [(w) => { w.ticket("T-1", 100); w.put(w.cfg.currentTicketFile, "T-1", 100); }, false],
  };
  for (const [name, [did, kept]] of Object.entries(cases)) { const w = workspace(), f = w.copy("session-set-aside", JS("A"), 110); did(w); w.clean(); assert.equal(fs.existsSync(f), kept, name); }
  const w = workspace(), named = w.copy("session-starts", JS("A"), 300), other = w.copy("session-starts", JS("B"), 300); w.ticket("T-1", 5);
  w.put(path.join(w.state, "tickets/T-1-starts.json"), JSON.stringify({ version: 1, open: null, files: { [JS("A")]: { from: "x", left: "y", lost: [], kept: named } } }));
  w.clean(); assert.deepEqual([fs.existsSync(named), fs.existsSync(other)], [true, false]);
});

test("a copy a start still open goes by stays, and so does one of a file with an uncommitted change; what can't be read keeps them all", () => {
  const w = workspace(), a = w.copy("session-starts", JS("A"), 300), b = w.copy("session-starts", JS("B"), 300), record = path.join(w.state, "session-starts.json");
  w.put(path.join(w.checkout, JS("B")), "changed\n"); w.put(record, JSON.stringify({ version: 1, files: {}, open: { files: {}, from: {}, kept: { [JS("A")]: a } } }));
  assert.deepEqual(w.clean(), []);
  w.put(record, JSON.stringify({ version: 1, files: {}, open: null })); assert.deepEqual(w.clean(), [`session-starts/${JS("A")}`]); w.g("checkout", "-q", "--", JS("B"));
  for (const f of [record, path.join(w.state, "tickets/T-1.json"), path.join(w.state, "tickets/T-1-starts.json")]) { w.ticket("T-1", 1); w.put(f, "{ half"); assert.throws(w.clean); assert.ok(fs.existsSync(b), f); fs.rmSync(f); }
  assert.deepEqual(w.clean(), [`session-starts/${JS("B")}`]);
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
  const kept = w.copy("session-set-aside", JS("A"), 300); w.put(path.join(w.state, "tickets/T-1.json"), "{ half"); run("before"); r = run("after"); assert.deepEqual([r.status, r.stdout, r.stderr], [0, "", ""]); assert.ok(fs.existsSync(kept));
  assert.equal(JSON.parse(fs.readFileSync(path.join(w.state, "session-starts.json"), "utf8")).open, null);
});

test("the docs say how long they are kept", () => {
  for (const f of ["skills/autonomous/reference/run.md", "skills/studio-pro-authoring/reference/tested-limits.md"]) assert.match(fs.readFileSync(path.join(PLUGIN, f), "utf8"), new RegExp(`session-set-aside/[^\\n]*\\n?[^\\n]*${KEEP_DAYS} days`), f);
});
