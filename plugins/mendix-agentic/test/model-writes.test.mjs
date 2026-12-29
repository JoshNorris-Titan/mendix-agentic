// lib/model-writes.mjs: what the suite's scripts changed through the model service is noted, and before a commit over the connection
// Studio Pro is cleared of its question about those documents, instead of the commit waiting 30 s behind it (SPB-328).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { clearBeforeCommit, clearModelWrites, clearNote, clearRefusal, CLEAR_LIMIT, modelWrites, noteModelWrite, SCRIPT_MS, writesFile } from "../lib/model-writes.mjs";
import { GUARD, guardEnds, saveFirst } from "../lib/direct-vc.mjs";

const SCRIPTS = path.join(import.meta.dirname, "..", "skills", "autonomous", "scripts"), skip = process.platform !== "win32" && "Windows only";
const FLOW = { $Type: "Microflows$Microflow", $QualifiedName: "M.A", $ModuleName: "M", name: "A" };
function app(t) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "model-writes-")), was = process.env.LOCALAPPDATA, mpr = path.join(d, "App.mpr");
  process.env.LOCALAPPDATA = path.join(d, "lad"); t.after(() => { process.env.LOCALAPPDATA = was; fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });
  fs.writeFileSync(mpr, ""); const lock = (pid) => fs.writeFileSync(`${mpr}.lock`, JSON.stringify({ ProcessId: pid })); lock(41);
  return { d, mpr, lock };
}

test("a change is noted with its document's name, and counts only while the same Studio Pro has the app open", { skip }, (t) => {
  const a = app(t); assert.deepEqual(modelWrites(a.mpr), []);
  noteModelWrite(a.mpr, FLOW); noteModelWrite(a.mpr, { $Type: "DomainModels$DomainModel", $ModuleName: "M" }); noteModelWrite(a.mpr, null);
  assert.deepEqual(modelWrites(a.mpr.toUpperCase().replace("APP.MPR", "App.mpr")).map(({ type, module, qname }) => [type, module, qname]), [["Microflow", "M", "M.A"], ["DomainModel", "M", null], ["", null, null]]);
  a.lock(42); assert.deepEqual(modelWrites(a.mpr), [], "opened again");
  noteModelWrite(a.mpr, FLOW); assert.equal(modelWrites(a.mpr).length, 1); assert.equal(fs.readFileSync(writesFile(a.mpr), "utf8").trim().split("\n").length, 1, "the old ones are gone");
  fs.rmSync(`${a.mpr}.lock`); assert.deepEqual(modelWrites(a.mpr), [], "closed"); noteModelWrite(a.mpr, FLOW);
});

test("before a commit: nothing noted runs nothing; saved, theirs, a window left open and not known are told apart, and only cleared ones are forgotten", { skip }, (t) => {
  const a = app(t); let ran = 0; const go = (status, stdout, during = () => {}) => clearBeforeCommit(a.mpr, { ask: (m, f) => { ran++; assert.equal(m, a.mpr); assert.equal(f, writesFile(a.mpr)); during(); return { status, stdout, stderr: "" }; } });
  assert.equal(go(0, "x"), null); assert.equal(ran, 0, "no change noted, so Studio Pro isn't looked at");
  noteModelWrite(a.mpr, FLOW);
  assert.deepEqual(go(3, "Studio Pro has unsaved changes in Page 'M.B'"), { state: "theirs", said: "Studio Pro has unsaved changes in Page 'M.B'" });
  assert.equal(go(2, "not confirmed: x. LOOK AT STUDIO PRO: Commit is open").state, "open"); assert.equal(go(null, "").state, "open");
  assert.equal(go(1, "NOT SAVED: LOCKED: x").state, "unknown"); assert.equal(modelWrites(a.mpr).length, 1, "kept for the next try");
  // one more made while Studio Pro was saving stays
  const wait = () => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20); noteModelWrite(a.mpr, { ...FLOW, $QualifiedName: "M.Late" }); };
  assert.deepEqual(go(0, "saved: M.A", wait), { state: "clear", said: "M.A" }); assert.deepEqual(modelWrites(a.mpr).map((w) => w.qname), ["M.Late"]);
  assert.equal(go(0, "nothing to save: no document the suite's scripts changed is open in a tab").state, "clear"); assert.equal(modelWrites(a.mpr).length, 1, "not asked, so still noted");
  assert.deepEqual(go(0, "nothing to save: x"), { state: "clear", said: "" }); assert.equal(go(0, "x"), null);
  noteModelWrite(a.mpr, FLOW); clearModelWrites(a.mpr, Date.now() - 1000); assert.equal(modelWrites(a.mpr).length, 1); clearModelWrites(a.mpr); assert.equal(fs.existsSync(writesFile(a.mpr)), false);
  noteModelWrite(a.mpr, FLOW); assert.equal(go(4, "too slow").state, "busy"); assert.equal(go(0, "SAVING: M.A\r\nsaved: M.A").said, "M.A");
  noteModelWrite(a.mpr, FLOW); const cut = go(null, "SAVING: Microflow 'M.A'\r\n"); assert.equal(cut.state, "open"); assert.match(cut.said, /Commit window may still be open.*Save and continue was pressed for Microflow 'M\.A', so that was probably saved.*tell him$/);
  clearModelWrites(a.mpr);
});

test("however many documents: an open window is seen, every one is named, and nothing goes on after a press that isn't known to have saved, or an Error", (t) => {
  const a = app(t), docs = Array.from({ length: 60 }, (_, i) => `Microflow 'SalesModule.ACT_SalesOrder_Process_${i}_Cancel'`).join(", "), go = (status, stdout, stderr = "") => { noteModelWrite(a.mpr, FLOW); return clearBeforeCommit(a.mpr, { ask: () => ({ status, stdout, stderr }) }); };
  const open = go(2, `SAVING: ${docs}\r\nnot confirmed: saved: x, which named ${docs}. LOOK AT STUDIO PRO: Studio Pro's Commit window is still open`); assert.equal(open.state, "open"); assert.ok(clearRefusal(a.mpr, open).includes(docs));
  assert.ok(clearNote(go(0, `SAVING: ${docs}\r\nsaved: x, which named ${docs}\r\n`)).includes(docs)); assert.ok(clearRefusal(a.mpr, go(3, `Studio Pro has unsaved changes in ${docs}, which`)).includes(docs)); const cut = go(null, `SAVING: ${docs}\r\n`); assert.equal(cut.state, "open"); assert.ok(cut.said.includes(docs));
  const err = go(5, "SAVING: M.A\r\nsaved: x. Studio Pro's commit then showed Error: 'It failed'"); assert.equal(err.state, "failed"); assert.match(clearRefusal(a.mpr, err), /showed Error: 'It failed'.*put right/); assert.equal(modelWrites(a.mpr).length > 0, true, "still noted");
  const same = go(2, "SAVING: M.A\r\nnot confirmed: the app's .mpr didn't change"); assert.equal(same.state, "failed"); assert.match(clearRefusal(a.mpr, same), /didn't change.*commit again/);
  assert.equal(go(2, "not confirmed: Studio Pro's Commit couldn't be opened in time").state, "unknown", "nothing was pressed"); assert.equal(go(1, "", "LOCKED: x\r\nAt C:\\a\\b.ps1:1 char:1").said, "LOCKED: x");
  fs.appendFileSync(writesFile(a.mpr), "null\n3\n\"x\"\ngarbage\n"); assert.ok(modelWrites(a.mpr).every((w) => w.qname === "M.A")); clearModelWrites(a.mpr);
});

test("Claude's own commit: what was saved is said, work that isn't the suite's is a no that names it and saves nothing", () => {
  const r = { ok: true, notes: ["n"], branch: "main" }, go = (c, o = {}) => saveFirst(r, { project: { mprPath: "C:/a/App.mpr" }, clear: () => c, noted: () => [1], ...o });
  assert.equal(go(null, { noted: () => [], clear: () => assert.fail("nothing noted") }).took, 0);
  const saved = go({ state: "clear", said: "Microflow 'M.A'" }); assert.equal(saved.ok, true); assert.ok(saved.took > 0); assert.match(saved.notes.join("; "), /^n; saved first, any edit of Josh's in it too, so tell him: Microflow 'M\.A'$/);
  assert.deepEqual(go({ state: "clear", said: "" }).notes, ["n"]);
  const no = go({ state: "theirs", said: "Studio Pro has unsaved changes in Page 'M.B'" }); assert.equal(no.ok, false); assert.match(no.reason, /Page 'M\.B'.*nothing was saved: name it to him and ask\. Only once he says/);
  const file = /-File "([^"]+)" -Mpr "C:\/a\/App\.mpr" -ForCommit/.exec(no.reason)[1]; assert.ok(path.isAbsolute(file) && fs.existsSync(file), file);
  assert.equal(go({ state: "open", said: "x" }).ok, false); assert.match(go({ state: "busy", said: "slow" }).reason, /slow.*less busy/); const odd = go({ state: "unknown", said: "LOCKED" }); assert.equal(odd.ok, true); assert.match(odd.notes[1], /LOCKED.*may wait/);
  // no room left for it: not begun
  const late = go(null, { started: Date.now() - GUARD.saveBy - 1000, clear: () => assert.fail("begun") }); assert.equal(late.ok, false); assert.match(late.reason, /call vc_commit again/);
});

test("the guard's two ends move by what the save took, and stay inside the hook's limit at the worst", () => {
  const limit = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "..", "hooks", "hooks.json"), "utf8")).hooks.PreToolUse.flatMap((x) => x.hooks).find((x) => x.command.includes("guard-handlers.mjs")).timeout * 1000;
  assert.deepEqual(guardEnds(1000, 0), { checks: 1000 + GUARD.checks, all: 1000 + GUARD.all }); assert.deepEqual(guardEnds(0, 15_000), { checks: GUARD.checks + 15_000, all: GUARD.all + 15_000 });
  const worst = guardEnds(0, GUARD.save); assert.ok(worst.checks >= GUARD.saveBy + GUARD.save + GUARD.errorsLeast, "the errors get their least"); assert.ok(worst.all + 13_000 <= limit, `${worst.all} of ${limit}`);
  assert.ok(CLEAR_LIMIT >= SCRIPT_MS + 15_000, "PowerShell's own slow start, then the script's own end");
});

test("vc.mjs: the save comes before the look for errors, both times; a refusal for a person's work never tells to save it first", () => {
  const src = fs.readFileSync(path.join(import.meta.dirname, "..", "skills", "version-control", "scripts", "vc.mjs"), "utf8"); assert.equal(src.match(/&& clearFirst\([^)]*\) && await noErrors\(/g).length, 2); assert.equal(src.match(/await noErrors\(/g).length, 2);
  const words = clearRefusal("C:/a/App.mpr", { state: "theirs", said: "x" }); assert.doesNotMatch(words, /UNSAVED:|Save the app first/); assert.match(src, /if \(no\) refuse\(`\$\{no\}\. Nothing was \$\{what\}`\)/);
});

test("model.mjs notes each document it changes, by the name the lists give it, also when the change fails half way", { skip }, async (t) => {
  const a = app(t), ws = path.join(a.d, "ws"), lad = process.env.LOCALAPPDATA, w = (f, x) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, x); };
  let fail = false; const ms = http.createServer((req, res) => {
    const u = new URL(req.url, "http://x"); req.resume();
    if (u.pathname === "/model/units") return res.end(JSON.stringify([{ $ID: "m1", ...FLOW }]));
    if (req.method === "PUT" && fail) { res.writeHead(500); return res.end("no"); }
    res.end(JSON.stringify(req.method === "GET" ? { $ID: "m1", $Type: FLOW.$Type, name: "A" } : {}));
  });
  await new Promise((r) => ms.listen(0, "127.0.0.1", r)); t.after(() => ms.close());
  w(path.join(ws, "main", "App.mpr"), ""); w(path.join(ws, "main", "App.mpr.lock"), '{"ProcessId":41}');
  w(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "x", mcpPort: 7799, studioProVersion: "11.17.0", autonomous: { app: "notes", reviewPort: 8898 } }));
  w(path.join(ws, "work", "project-manager", "T-9.json"), JSON.stringify({ round: 1, screenChanges: false, approval: { answer: "approved", round: 1, at: "2026-11-19" } })); w(path.join(ws, "work", "plans", "T-9.md"), "# plan\n");
  w(path.join(lad, "mendix-agentic", "notes.model-token"), `${ms.address().port} tok`); w(path.join(a.d, "ops.json"), "[]");
  const env = { ...process.env, MENDIX_WORKSPACE: ws, MENDIX_TICKET: "T-9" }; delete env.MENDIX_AUTONOMOUS_RUN;
  const run = (...args) => new Promise((ok) => { const c = spawn(process.execPath, [path.join(SCRIPTS, "model.mjs"), ...args], { cwd: ws, env }); let out = ""; for (const s of [c.stdout, c.stderr]) s.on("data", (d) => (out += d)); c.on("close", (status) => ok({ status, out })); });
  const mpr = path.join(ws, "main", "App.mpr"), names = () => modelWrites(mpr).map((x) => [x.type, x.qname]);
  assert.equal((await run("get", "m1")).status, 0); assert.deepEqual(names(), [], "a read isn't a change");
  const ok = await run("ops", "m1", path.join(a.d, "ops.json")); assert.equal(ok.status, 0, ok.out); assert.deepEqual(names(), [["Microflow", "M.A"]]);
  fail = true; assert.equal((await run("ops", "m1", path.join(a.d, "ops.json"))).status, 1); assert.deepEqual(names(), [["Microflow", "M.A"], ["Microflow", "M.A"]], "named all the same");
});
