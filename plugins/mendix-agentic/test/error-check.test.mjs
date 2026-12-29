// SPB-293: after Studio Pro opens. A clean answer counts only once its checker is seen to keep up, or mx check of the
// saved app agrees and the check is clean when asked again (check-all.mjs, the after-tool hook); a check number is only
// compared within one Studio Pro. A fake connection answers; "Studio Pro" is this test's own process, named in the app's
// .mpr.lock; "mx" is node running the workspace's file `check`, which writes the errors in mx-errors.json.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { agentsOf, wholeAppHow, askedFor, changeLedger, loadLedger, loadSent, recordAsked, recordReturned, recordSent, recordWrites, saveLedger } from "../hooks/lib.mjs";
import { errorsIn, known, lastWrite, learn, mxErrors, onDisk, runNumber, studioProNow } from "../lib/error-check.mjs";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const CHECK_ALL = path.join(PLUGIN, "skills/studio-pro-authoring/scripts/check-all.mjs"), HOOKS = path.join(PLUGIN, "hooks");
const N = "Main.ACT_Save", MF = "Microflows$Microflow", SCRIPT = "11.17.0";
const CLEAN = (v) => v === SCRIPT ? "No problems found" : "No errors found.";
const broken = (v, id, n = N) => v === SCRIPT ? `(problems (${n} ${MF} (error "Undefined variable 'X'." ("End event"))) :check ${id} :page (1 1 1))` : `Listing problems 1-1 (out of 1). Check ID: ${id}\n'${n}' (${MF}):\n- [error] Undefined variable 'X'.`;
const warnings = (v, id) => v === SCRIPT ? `(problems (Atlas_Core.Tablet_Menu Menus$MenuDocument (warning "No action" ("Menu item"))) :check ${id} :page (1 1 1))` : `Listing problems 1-1 (out of 1). Check ID: ${id}\n'Atlas_Core.Tablet_Menu' (Menus$MenuDocument): - [warning] No action`;
const mxError = (doc = "Microflow 'ACT_Save'", module = "Main") => ({ code: "CE0109", message: "Undefined variable 'X'.", locations: [{ "module-name": module, "document-name": doc, "element-name": "End event" }] });

// sp.doc(args): the answer to a document's check; sp.every: to one of every severity, "" for a refused one
async function studioPro(version) {
  const sp = { doc: () => CLEAN(version), every: warnings(version, 2), asked: 0 };
  const server = http.createServer((req, res) => {
    let body = ""; req.on("data", (c) => (body += c)); req.on("end", () => {
      const msg = JSON.parse(body), send = (result) => { res.writeHead(200, { "content-type": "application/json" }); res.end(msg.id === undefined ? "" : JSON.stringify({ jsonrpc: "2.0", id: msg.id, result })); };
      if (msg.method !== "tools/call") return send({});
      const a = JSON.stringify(msg.params.arguments), say = (t) => send({ content: [{ type: "text", text: version === SCRIPT ? `(${JSON.stringify(t)})` : t }] });
      if (/severities/.test(a)) { if (!sp.every) { res.writeHead(500); return res.end("Internal Server Error"); } return say(sp.every); }
      if (version === SCRIPT && !/check-errors/.test(a)) return say(`(read-result (${MF} ${N}))`);
      sp.asked++; say(sp.doc(a));
    });
  });
  await new Promise((r) => server.listen(0, r)); sp.port = server.address().port; sp.close = () => server.close();
  return sp;
}
function workspace(version, port = 7790) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-first-")), state = path.join(ws, ".claude", "state"), mpr = path.join(ws, "app", "Demo.mpr"), lock = `${mpr}.lock`;
  fs.mkdirSync(state, { recursive: true }); fs.mkdirSync(path.join(ws, "app")); fs.writeFileSync(mpr, ""); fs.utimesSync(mpr, new Date(1e12), new Date(1e12));
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "Demo", checkout: "app", mpr: "Demo.mpr", mcpPort: port, studioProVersion: version }));
  fs.writeFileSync(path.join(ws, ".mcp.json"), JSON.stringify({ mcpServers: { mendix: { url: `http://localhost:${port}/mcp` } } }));
  fs.writeFileSync(path.join(ws, "check"), `const fs = require("fs"); fs.appendFileSync(${JSON.stringify(path.join(ws, "mx-runs"))}, "x"); fs.writeFileSync(process.argv[3], "\\uFEFF" + fs.readFileSync(${JSON.stringify(path.join(ws, "mx-errors.json"))}, "utf8")); const n = JSON.parse(fs.readFileSync(${JSON.stringify(path.join(ws, "mx-errors.json"))}, "utf8")).errors.length; console.log("The app contains: " + n + " errors."); process.exitCode = Number(process.env.MX_EXIT ?? (n ? 1 : 0));`);
  const w = { ws, state, mpr, env: { ...process.env, CLAUDE_PROJECT_DIR: ws, CLAUDE_CONFIG_DIR: ws, MENDIX_MX: process.execPath }, opens: 0,
    mx: (...errors) => fs.writeFileSync(path.join(ws, "mx-errors.json"), JSON.stringify({ errors })),
    runs: () => { try { return fs.readFileSync(path.join(ws, "mx-runs"), "utf8").length; } catch { return 0; } },
    // as Studio Pro does when it opens the app: the lock is written, naming it
    open() { fs.writeFileSync(lock, JSON.stringify({ SessionId: "x", ProcessId: process.pid })); const t = new Date(Date.now() - 60000 + ++w.opens * 1000); fs.utimesSync(lock, t, t); },
    openedAgo(ms) { const t = new Date(Date.now() - ms); fs.utimesSync(lock, t, t); },
    pending: () => Object.values(JSON.parse(fs.readFileSync(path.join(state, "ledger.json"), "utf8")).pending).map((p) => p.name),
    // a write a session makes, and Studio Pro saving it
    async wrote(...names) { w.fresh = 0; await hook("before-write.mjs", { hook_event_name: "PreToolUse", tool_name: "mcp__mendix__ped_create_document", tool_input: { documents: (names.length ? names : ["ACT_Save"]).map((documentName) => ({ documentType: MF, moduleName: "Main", documentName })) } }, w); const t = new Date(); fs.utimesSync(mpr, t, t); w.fresh = Date.now(); },
    done: () => fs.rmSync(ws, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }) };
  w.mx(); w.open(); return w;
}
// The hook that runs straight after a write does so on its own clock too: that starts at the write and moves on only
// by the pauses made. By the machine's, a busy one started node more than 3 s later, when nothing has to be asked again (SPB-311).
const CLOCK = `data:text/javascript,${encodeURIComponent("let t = +process.env.MX_TEST_NOW; const later = setTimeout; Date.now = () => t; globalThis.setTimeout = (f, ms, ...a) => later(() => { t += ms || 0; f(...a); }, ms);")}`;
// not spawnSync: these ask the fake Studio Pro, which runs in this process
const run = (args, w, input = "", at = 0) => new Promise((resolve) => { const p = spawn(process.execPath, at ? ["--import", CLOCK, ...args] : args, { cwd: w.ws, env: at ? { ...w.env, MX_TEST_NOW: String(at) } : w.env }); let out = "", err = ""; p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (err += d)); p.on("close", (code) => resolve({ code, out, err })); p.stdin.end(input); });
async function hook(name, event, w) { const at = w.fresh; w.fresh = 0; const r = await run([path.join(HOOKS, name)], w, JSON.stringify(event), at); assert.equal(r.code, 0, r.err); return (r.out && JSON.parse(r.out).hookSpecificOutput?.additionalContext) || ""; }
const answered = (v, text, w, name = N) => hook("after-tool.mjs", { hook_event_name: "PostToolUse", ...(v === SCRIPT ? { tool_name: "mcp__mendix__lisp_run_script", tool_input: { script: `(check-errors :type ${MF} :document ${name})` } }
  : { tool_name: "mcp__mendix__ped_check_errors", tool_input: v.startsWith("11.12") ? { documents: [{ documentType: MF, documentName: name }] } : { filters: { documentNamePrefix: name } } }), tool_response: [{ type: "text", text }] }, w);
async function checkAll(w, docs = [N]) { w.fresh = 0; const r = await run([CHECK_ALL, "--docs", docs.map((d) => `Microflow:${d}`).join(","), "--wait", "0"], w); let s; try { s = JSON.parse(r.out.trim().split("\n").pop()).results.map((x) => x.status).join(); } catch {} return { ...r, status: s }; }

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
test("which Studio Pro: the lock's process and time; unknown with no lock or a dead process; another port than the project's is its own", () => {
  const w = workspace("11.15.0"), project = { mprPath: w.mpr, mcpPort: 7790 };
  try {
    const a = studioProNow(project); assert.match(a, new RegExp(`^${process.pid}@\\d+$`)); assert.equal(studioProNow(project, 7790), a); assert.equal(studioProNow(project, 7791), "unknown:7791");
    w.open(); assert.notEqual(studioProNow(project), a, "opened again by the same process id");
    fs.writeFileSync(`${w.mpr}.lock`, JSON.stringify({ ProcessId: 999999996 })); assert.equal(studioProNow(project), "unknown"); assert.equal(studioProNow(null), "unknown");
  } finally { w.done(); }
});

test("what is known is kept by Studio Pro, the last five; unknown ones for ten minutes; a time in the future is none; a damaged file is nothing", () => {
  const w = workspace("11.15.0"), f = path.join(w.state, "last-check.json");
  try {
    learn(w.state, "1@1", { steady: true }); learn(w.state, "unknown:9", { steady: true }); learn(w.state, "1@1", { id: 4 });
    assert.equal(known(w.state, "1@1").steady, true); assert.equal(known(w.state, "1@1").id, 4); assert.equal(known(w.state, "unknown:9").steady, true); assert.deepEqual(known(w.state, "2@2"), {});
    assert.deepEqual(known(w.state, "unknown:9", Date.now() + 11 * 60000), {}); assert.deepEqual(known(w.state, "unknown:9", Date.now() - 60000), {});
    learn(w.state, "3@3", { id: 1, at: Date.now() + 36e5, mx: { from: Date.now() + 36e5, errors: [] } }); assert.equal(known(w.state, "3@3").at, 0); assert.equal(known(w.state, "3@3").mx, undefined);
    for (let i = 0; i < 6; i++) learn(w.state, `9@${i}`, {}); assert.equal(Object.keys(JSON.parse(fs.readFileSync(f, "utf8"))).length, 5);
    for (const t of ["", "null", "[]", "{\"1@1\":", "7", "{\"1@1\":5}"]) { fs.writeFileSync(f, t); assert.deepEqual(known(w.state, "1@1"), {}, t); learn(w.state, "1@1", { id: 1 }); assert.equal(known(w.state, "1@1").id, 1, t); }
  } finally { w.done(); }
});

test("the checker's number comes only from a list of problems: an error, a refusal or a clean answer gives none", async () => {
  const n = (kind, t) => runNumber(kind, async () => { if (t instanceof Error) throw t; return t; });
  assert.equal(await n("filters", warnings("11.15.0", 7)), 7); assert.equal(await n("script", JSON.stringify([warnings(SCRIPT, 7)])), 7);
  for (const t of [new Error("HTTP 500"), new Error("Session not found"), "ERROR: An error occurred while checking", "No errors found.", "", '(error "checking is taking longer than usual; continue and check again later")']) for (const k of ["filters", "script"]) assert.equal(await n(k, t), null, `${k} ${t}`);
  assert.equal(await n("documents", warnings("11.15.0", 7)), null);
});

test("mx check's errors by document: exact name and type, a module's own, everything in it, the whole app; one without a known place can't be told", () => {
  const e = mxErrors({ errors: [mxError(), mxError("Security"), mxError("Domain model"), mxError("Settings", "-"), mxError("Page 'ACT_Save_Popup'")] });
  const count = (name, type, everything) => { const f = errorsIn(e, [{ name, type }], everything); return [f.here.length, f.unplaced.length, f.elsewhere.length].join(); };
  assert.equal(count("main.act_save", MF), "1,0,4"); assert.equal(count("Main.ACT_Save", "Pages$Page"), "0,0,5", "another type's"); assert.equal(count("Main.ACT_Save", null, true), "1,0,4", "never by the start of a name");
  assert.equal(count("Main", "DomainModels$DomainModel", true), "1,0,4"); assert.equal(count("Main", "Projects$Module"), "2,0,3"); assert.equal(count("Main", null, true), "4,0,1"); assert.equal(count("Mai", null, true), "0,0,5"); assert.equal(count("(whole app)"), "5,0,0");
  assert.match(e[0].text, /^\[CE0109\] Undefined variable 'X'\. \(Main, Microflow 'ACT_Save', End event\)$/);
  const odd = [{ code: "CE1", message: "no place" }, { code: "CE1", message: "m", locations: [] }, { code: "CE1", message: "m", locations: [{ moduleName: "Main", documentName: "Microflow 'ACT_Save'" }] }, mxError("Microflow ACT_Save"), mxError("Microflow 'ACT_Save' (nested)")];
  for (const o of odd) { const f = errorsIn(mxErrors({ errors: [o] }), [{ name: N, type: MF }]); assert.equal(f.unplaced.length, 1, JSON.stringify(o)); }
  assert.equal(errorsIn(mxErrors({ errors: [mxError("Microflow ACT_Save", "Other")] }), [{ name: N, type: MF }]).elsewhere.length, 1, "in another module it isn't this one's, whatever its form");
});

for (const v of ["11.15.0", SCRIPT]) {
  test(`check-all ${v}: while Studio Pro has only just opened, mx check decides; once its number has moved on by two, Studio Pro does`, async () => {
    const sp = await studioPro(v), w = workspace(v, sp.port);
    try {
      // its checker has run (check 2), before the change; whatever it answers, the error is on disk. A refused look at the number changes nothing
      await w.wrote(); w.mx(mxError()); let r = await checkAll(w); assert.equal(r.status, "ERRORS", r.out); assert.match(r.out, /mx check of the saved app:[\s\S]*Undefined variable 'X'/); assert.equal(w.runs(), 1);
      sp.every = ""; r = await checkAll(w); assert.equal(r.status, "ERRORS", "still, and mx check isn't run again"); assert.equal(w.runs(), 1); sp.every = warnings(v, 2);
      w.open(); w.mx(mxError("Microflow 'SUB_Else'")); sp.asked = 0; r = await checkAll(w); assert.equal(r.status, "CLEAN", r.out); assert.equal(sp.asked, 2, "asked again"); assert.match(r.out, /asked again/); assert.match(r.out, /ELSEWHERE .*1 error\(s\) in other documents.*SUB_Else/);
      r = await checkAll(w); assert.equal(r.status, "CLEAN"); assert.equal(sp.asked, 3, "nothing changed: asked once"); assert.equal(w.runs(), 2);
      // a change, and the number as it was: mx check again. The number moved: Studio Pro keeps up, asked again once
      await w.wrote(); w.mx(mxError()); r = await checkAll(w); assert.equal(r.status, "ERRORS", r.out); assert.equal(w.runs(), 3);
      // that starts the count over: two on from the next one. One on can still be a change's from before
      w.mx(); for (const [n, runs] of [[3, 4], [4, 5], [5, 5]]) { await w.wrote(); sp.every = warnings(v, n); sp.asked = 0; r = await checkAll(w); assert.equal(r.status, "CLEAN", r.out); assert.ok(sp.asked >= 2); assert.equal(w.runs(), runs, `number ${n}`); }
      await w.wrote(); await wait(3100); sp.asked = 0; assert.equal((await checkAll(w)).status, "CLEAN"); assert.equal(sp.asked, 1, "from then on asked once"); assert.equal(w.runs(), 5);
      // right after a change Studio Pro can still answer for the model before it
      const at = Date.now(); await w.wrote(); sp.doc = () => Date.now() - at > 1800 ? broken(v, 5) : CLEAN(v); r = await checkAll(w); assert.equal(r.status, "ERRORS", r.out); assert.equal(w.runs(), 5);
    } finally { sp.close(); w.done(); }
  });

  test(`check-all ${v}: an app with no problem at all, and a number that can't be read, still come to an end; no mx is said`, async () => {
    const sp = await studioPro(v), w = workspace(v, sp.port);
    try {
      for (const every of [CLEAN(v), ""]) { sp.every = every; await w.wrote(); const r = await checkAll(w); assert.equal(r.status, "CLEAN", r.out); }
      assert.equal(w.runs(), 2); await w.wrote(); w.env.MENDIX_MX = path.join(w.ws, "nothing.exe");
      const r = await checkAll(w); assert.equal(r.status, "UNKNOWN"); assert.equal(r.code, 3); assert.match(r.out, /NOT CHECKED YET: .*MENDIX_MX is set to/);
    } finally { sp.close(); w.done(); }
  });

  test(`numbers ${v}: two broken documents aren't stale; a repeat after a write is, once, its errors shown, by check-all or the hook; not for a refused write or a late save; another Studio Pro's never counts`, async () => {
    const sp = await studioPro(v), w = workspace(v, sp.port); let id = 1; sp.doc = () => broken(v, id);
    try {
      let r = await checkAll(w, [N, "Main.ACT_Two"]); assert.equal(r.status, "ERRORS,ERRORS", r.out); assert.equal((await checkAll(w)).status, "ERRORS", "again, nothing changed");
      const t = new Date(); fs.utimesSync(w.mpr, t, t); assert.equal((await checkAll(w)).status, "ERRORS", "the disk alone changed: an earlier write, saved late");
      await wait(20); await w.wrote(); r = await checkAll(w, [N, "Main.ACT_Two"]); assert.equal(r.status, "STALE,STALE"); assert.match(r.out, /possibly old:\s+- \[error\] Undefined variable 'X'/); assert.equal((await checkAll(w)).status, "ERRORS", "once for a write: it can have changed nothing");
      await wait(20); await w.wrote(); assert.match(await answered(v, broken(v, 1), w), /repeated check ID 1 .*may be old/, "check-all's number, seen by the hook"); assert.doesNotMatch(await answered(v, broken(v, 1), w), /old/);
      id = 2; assert.doesNotMatch(await answered(v, broken(v, 2), w), /old/); await wait(20); await w.wrote(); assert.equal((await checkAll(w)).status, "STALE", "the hook's number, seen by check-all");
      const f = path.join(w.state, "ledger.json"), l = JSON.parse(fs.readFileSync(f, "utf8")); fs.appendFileSync(path.join(w.state, "refused.log"), "no-1\n");
      fs.writeFileSync(f, JSON.stringify({ ...l, writes: [...l.writes, { at: Date.now(), name: N, toolUseId: "no-1" }, { at: Date.now(), name: N, failed: true }] })); assert.equal((await checkAll(w)).status, "ERRORS", "refused by a hook, or by Studio Pro");
      for (let i = 0; i < 2; i++) { w.open(); await w.wrote(); assert.equal((await checkAll(w)).status, "ERRORS", "opened again"); }
      w.open(); assert.doesNotMatch(await answered(v, broken(v, 2), w), /old/);
    } finally { sp.close(); w.done(); }
  });

  test(`after-tool ${v}: a clean answer just after an open clears nothing until mx check agrees, then the next one does; an error it finds is told`, async () => {
    const sp = await studioPro(v), w = workspace(v, sp.port);
    try {
      assert.equal(await answered(v, CLEAN(v), w), "", "nothing waits for a check: nothing said or run"); assert.equal(w.runs(), 0);
      await w.wrote("ACT_Save", "ACT_Two"); w.mx(mxError());
      assert.match(await answered(v, CLEAN(v), w), /mx check\) finds errors in the saved app.*Main\.ACT_Save: \[CE0109\]/); assert.deepEqual(w.pending(), [N, "Main.ACT_Two"]);
      assert.equal((await answered(v, CLEAN(v), w, "Main.ACT_Two")), `Still unchecked${v === SCRIPT ? "" : " after this error check"}: ${N}.`, "another document's error holds nothing back"); assert.equal(w.runs(), 1);
      await w.wrote(); w.mx(); assert.match(await answered(v, CLEAN(v), w), /so it clears nothing.*run the same error check again/); assert.deepEqual(w.pending(), [N]);
      assert.equal(await answered(v, CLEAN(v), w), ""); assert.deepEqual(w.pending(), []); assert.equal(w.runs(), 2);
      await w.wrote(); sp.every = warnings(v, 4); assert.match(await answered(v, CLEAN(v), w), /run the same error check again/); assert.equal(await answered(v, CLEAN(v), w), ""); assert.equal(w.runs(), 2, "the number moved");
      // keeps up: the hook asks again itself, late enough, and once is enough
      await w.wrote(); sp.asked = 0; assert.equal(await answered(v, CLEAN(v), w), ""); assert.deepEqual(w.pending(), []); assert.equal(sp.asked, 1); assert.equal(w.runs(), 2);
      await w.wrote(); sp.doc = () => broken(v, 6); const t0 = Date.now(); assert.match(await answered(v, CLEAN(v), w), /^Asked again 3 s later.*Undefined variable 'X'/s); assert.ok(Date.now() - t0 >= 2500, "it says it waited, and did"); assert.deepEqual(w.pending(), [N]);
      await w.wrote(); sp.close(); assert.match(await answered(v, CLEAN(v), w), /run the same error check again/, "it couldn't be asked again"); assert.deepEqual(w.pending(), [N]);
    } finally { sp.close(); w.done(); }
  });
}

for (const v of ["11.12.6", "11.15.0"]) test(`${v}, no check numbers to go by: compared for every change until a comparison 5 minutes or more after the open agrees; one that catches it out starts that over`, async () => {
  const sp = await studioPro(v), w = workspace(v, sp.port); sp.every = CLEAN(v);
  try {
    await w.wrote(); w.mx(mxError()); assert.equal((await checkAll(w)).status, "ERRORS"); assert.match(await answered(v, CLEAN(v), w), /mx check\) finds errors/);
    await w.wrote(); w.mx(); assert.match(await answered(v, CLEAN(v), w), /run the same error check again/); assert.equal(await answered(v, CLEAN(v), w), ""); assert.deepEqual(w.pending(), []); assert.equal(w.runs(), 2);
    await w.wrote(); assert.equal((await checkAll(w)).status, "CLEAN"); assert.equal(w.runs(), 3, "in the first 5 minutes one that agrees isn't enough");
    // 6 minutes on: caught out, still broken after the next change, and only then one that agrees
    w.openedAgo(6 * 60000); await w.wrote(); w.mx(mxError()); assert.equal((await checkAll(w)).status, "ERRORS");
    await w.wrote(); let r = await checkAll(w); assert.equal(r.status, "ERRORS", r.out); assert.equal(w.runs(), 5); assert.match(await answered(v, CLEAN(v), w), /mx check\) finds errors/); assert.deepEqual(w.pending(), [N]);
    await w.wrote(); w.mx(); assert.equal((await checkAll(w)).status, "CLEAN"); assert.equal(w.runs(), 6); await w.wrote(); assert.equal((await checkAll(w)).status, "CLEAN"); assert.equal(w.runs(), 6, "keeps up");
  } finally { sp.close(); w.done(); }
});
test("a document with an error in the last mx check is compared again, though another one's agreed", async () => {
  const v = "11.12.6", sp = await studioPro(v), w = workspace(v, sp.port); w.openedAgo(6 * 60000);
  try {
    await w.wrote("ACT_Save", "ACT_Two"); w.mx(mxError()); let r = await checkAll(w, ["Main.ACT_Two"]); assert.equal(r.status, "CLEAN", r.out); assert.match(r.out, /ELSEWHERE/);
    await w.wrote(); assert.equal((await checkAll(w)).status, "ERRORS"); assert.equal(w.runs(), 2);
  } finally { sp.close(); w.done(); }
});
test("what an mx check is worth: not after a unit file was deleted or the .mpr moved, not with a failing exit and no errors, not when an error has no place; more than five errors are counted", async () => {
  const v = "11.15.0", sp = await studioPro(v), w = workspace(v, sp.port), unit = path.join(path.dirname(w.mpr), "mprcontents", "0a", "1.mxunit");
  try {
    fs.mkdirSync(path.dirname(unit), { recursive: true }); for (const f of [unit, `${unit}2`]) { fs.writeFileSync(f, "x"); fs.utimesSync(f, new Date(1e12), new Date(1e12)); }
    await w.wrote(); assert.equal((await checkAll(w)).status, "CLEAN"); fs.rmSync(unit); w.mx(mxError()); assert.equal((await checkAll(w)).status, "ERRORS", "deleted"); assert.equal(w.runs(), 2);
    w.mx(); const t = new Date(); fs.utimesSync(w.mpr, t, t); assert.equal((await checkAll(w)).status, "CLEAN", ".mpr"); assert.equal(w.runs(), 3);
    w.env.MX_EXIT = "3"; await w.wrote(); let r = await checkAll(w); assert.equal(r.status, "UNKNOWN"); assert.match(r.out, /exit 3.*park the document/); delete w.env.MX_EXIT;
    w.mx({ code: "CE1", message: "no place" }); await w.wrote(); r = await checkAll(w); assert.equal(r.status, "UNKNOWN"); assert.match(r.out, /without a place.*\[CE1\] no place/); assert.match(await answered(v, CLEAN(v), w), /without a place/); assert.deepEqual(w.pending(), [N]);
    w.mx(...[1, 2, 3, 4, 5, 6, 7].map((i) => ({ ...mxError(), message: `Problem ${i}` }))); await w.wrote(); r = await checkAll(w); assert.match(r.out, /Problem 5[\s\S]*and 2 more/); assert.match(await answered(v, CLEAN(v), w), /Problem 5[^;]*; and 2 more/);
    // a file time ahead of the clock holds nothing up
    w.mx(); const ahead = new Date(Date.now() + 36e5); fs.utimesSync(`${unit}2`, ahead, ahead); await w.wrote(); assert.equal((await checkAll(w)).status, "CLEAN");
  } finally { sp.close(); w.done(); }
});
test("11.12.2: a write can wait for a save, so it says to save first; never cleared by asking again", async () => {
  const v = "11.12.2", sp = await studioPro(v), w = workspace(v, sp.port);
  try {
    await w.wrote(); for (let n = 0; n < 2; n++) { assert.match(await answered(v, CLEAN(v), w), /Save first \(skills\/autonomous\/scripts\/save-app\.ps1/); assert.deepEqual(w.pending(), [N]); }
    let r = await checkAll(w); assert.equal(r.status, "UNKNOWN"); assert.match(r.out, /NOT CHECKED YET.*Save first/); assert.equal(w.runs(), 0);
    fs.writeFileSync(path.join(w.state, "save-attempt.json"), JSON.stringify({ saved: true, at: Date.now() })); w.mx(mxError()); assert.equal((await checkAll(w)).status, "ERRORS"); assert.equal(w.runs(), 1);
    // it had saved the next write by itself: Save All is greyed out, after the write; before it, that says nothing
    const greyed = (at) => fs.writeFileSync(path.join(w.state, "save-attempt.json"), "\uFEFF" + JSON.stringify({ saved: false, nothingToSave: true, at }));
    greyed(Date.now()); await new Promise((r) => setTimeout(r, 20)); await w.wrote(); w.mx(); assert.equal((await checkAll(w)).status, "UNKNOWN");
    greyed(Date.now()); r = await checkAll(w); assert.equal(r.status, "CLEAN", r.out);
  } finally { sp.close(); w.done(); }
});
test("a version with no row of its own: a greyed-out Save All after the last write will do there too", async () => {
  const sp = await studioPro("11.12.6"), w = workspace("11.12.99", sp.port);
  try {
    await w.wrote(); let r = await checkAll(w); assert.match(r.out, /Save first/); fs.writeFileSync(path.join(w.state, "save-attempt.json"), JSON.stringify({ saved: false, nothingToSave: true, at: Date.now() }));
    r = await checkAll(w); assert.equal(r.status, "CLEAN", r.out); assert.equal(w.runs(), 1);
  } finally { sp.close(); w.done(); }
});
test("the ledger written by many hooks at once: none fails", async () => {
  const w = workspace("11.15.0"), lib = new URL("../hooks/lib.mjs", import.meta.url).href;
  try {
    const all = await Promise.all([1, 2, 3, 4].map(() => run(["--input-type=module", "-e", `const { loadLedger, saveLedger } = await import(${JSON.stringify(lib)}); for (let i = 0; i < 100; i++) { const l = loadLedger(${JSON.stringify(w.ws)}); if (i && !l.pending.kept) throw new Error("read as empty"); l.pending.kept = 1; saveLedger(${JSON.stringify(w.ws)}, l); }`], w)));
    for (const r of all) assert.equal(r.code, 0, r.err); assert.deepEqual(fs.readdirSync(w.state).filter((f) => /tmp/.test(f)), []);
  } finally { w.done(); }
});
// SPB-329
const LIB = JSON.stringify(new URL("../hooks/lib.mjs", import.meta.url).href), onDiskNow = (w) => JSON.parse(fs.readFileSync(path.join(w.state, "ledger.json"), "utf8"));
const lateFiles = (w) => fs.readdirSync(w.state).filter((f) => /^ledger-late-/.test(f));
test("the ledger written by many hooks at once: every entry is kept, and what one of them clears stays cleared (SPB-329)", { timeout: 120000 }, async () => {
  const w = workspace("11.15.0"), WRITERS = 8, EACH = 20, go = path.join(w.ws, "go");
  try {
    recordWrites(w.ws, { tool_use_id: "old" }, Array.from({ length: 20 }, (_, i) => ({ name: `Old.D${i}`, type: MF })));
    const start = `const fs = await import("node:fs"); while (!fs.existsSync(${JSON.stringify(go)})) await new Promise((r) => setTimeout(r, 5)); const L = await import(${LIB}), ws = ${JSON.stringify(w.ws)};`;
    const all = Array.from({ length: WRITERS }, (_, n) => run(["--input-type=module", "-e", `${start} for (let i = 0; i < ${EACH}; i++) L.recordWrites(ws, { tool_use_id: "w${n}-" + i }, [{ name: "New.D${n}_" + i, type: "" }]);`], w));
    // as the after-tool hook does: reads it, takes its time, clears what it judged, saves
    all.push(run(["--input-type=module", "-e", `${start} for (let i = 0; i < 20; i++) { let l; do { l = L.loadLedger(ws); await new Promise((r) => setTimeout(r, 20)); delete l.pending["old.d" + i]; } while (!L.saveLedger(ws, l)); }`], w));
    // and whole hooks
    fs.writeFileSync(go, ""); all.push(...["A", "B", "C", "D"].map((d) => run([path.join(HOOKS, "before-write.mjs")], w, JSON.stringify({ tool_name: "mcp__mendix__ped_update_document", tool_use_id: d, tool_input: { documentName: `Hook.${d}`, documentType: MF } }))));
    for (const r of await Promise.all(all)) assert.equal(r.code, 0, r.err);
    const want = [...Array.from({ length: WRITERS * EACH }, (_, i) => `new.d${Math.floor(i / EACH)}_${i % EACH}`), "hook.a", "hook.b", "hook.c", "hook.d"].sort();
    assert.deepEqual(Object.keys(loadLedger(w.ws).pending).sort(), want);
    changeLedger(w.ws, () => {}); assert.deepEqual(Object.keys(onDiskNow(w).pending).sort(), want); assert.equal(onDiskNow(w).writes.length, want.length + 20);
    assert.deepEqual(fs.readdirSync(w.state).filter((f) => /tmp|lock|late|old/.test(f)), []);
  } finally { w.done(); }
});
test("a hook that saves what it read earlier: what others wrote meanwhile stays, and a document one of them wrote again isn't cleared (SPB-329)", () => {
  const w = workspace("11.15.0"), wrote = (id, name, at) => recordWrites(w.ws, { tool_use_id: id }, [{ name, type: MF }], at);
  try {
    wrote("1", "Main.A", 1000); wrote("2", "Main.B", 1000); const mine = loadLedger(w.ws);
    wrote("3", "Main.B", 2000); wrote("4", "Main.C", 2000); mine.pending = {}; mine.lastBlock = { main: "x" }; mine.writes.find((x) => x.toolUseId === "1").failed = true;
    assert.equal(saveLedger(w.ws, mine), true); const l = onDiskNow(w);
    assert.deepEqual(Object.keys(l.pending).sort(), ["main.b", "main.c"]); assert.deepEqual(l.pending["main.b"].toolUseIds, ["2", "3"]); assert.deepEqual(l.lastBlock, { main: "x" });
    assert.deepEqual(l.writes.map((x) => [x.toolUseId, !!x.failed]), [["1", true], ["2", false], ["3", false], ["4", false]]); assert.deepEqual(mine.pending, l.pending, "the hook says what is really left");
    // a call's own writes taken out of the log, as after a refused create
    const again = loadLedger(w.ws); wrote("5", "Main.D", 3000); again.writes = again.writes.filter((x) => x.toolUseId !== "4"); saveLedger(w.ws, again); assert.deepEqual(onDiskNow(w).writes.map((x) => x.toolUseId), ["1", "2", "3", "5"]);
  } finally { w.done(); }
});
test("a write made while another program holds the ledger, or its lock, is recorded all the same, and in time (SPB-329)", { skip: process.platform !== "win32", timeout: 120000 }, async (t) => {
  const w = workspace("11.15.0"), f = path.join(w.state, "ledger.json"), write = (id, name, hook = "before-write.mjs") => run([path.join(HOOKS, hook)], w, JSON.stringify({ hook_event_name: "PreToolUse", tool_name: "mcp__mendix__ped_update_document", tool_use_id: id, tool_input: { documentName: name, documentType: MF } }));
  try {
    await write("1", "Main.A"); const was = fs.readFileSync(f, "utf8");
    const h = spawn("powershell.exe", ["-NoProfile", "-Command", `$f = [IO.File]::Open('${f}', 'Open', 'ReadWrite', 'None'); 'held'; Start-Sleep 300`], { stdio: ["ignore", "pipe", "inherit"], windowsHide: true }), over = new Promise((r) => h.on("exit", r)); t.after(() => h.kill());
    await new Promise((r) => h.stdout.once("data", r));
    let t0 = Date.now(); assert.doesNotMatch((await write("2", "Main.B")).err, /ledger not updated/); assert.ok(Date.now() - t0 < 15000, `${Date.now() - t0}`); assert.equal(lateFiles(w).length, 1);
    h.kill(); await over; assert.equal(fs.readFileSync(f, "utf8"), was);
    assert.match(JSON.parse((await run([path.join(HOOKS, "error-gate.mjs")], w, JSON.stringify({ hook_event_name: "Stop" }))).out).reason, /Main\.A, Main\.B/); assert.deepEqual(w.pending(), ["Main.A", "Main.B"]); assert.deepEqual(lateFiles(w), []);
    // a lock held by a running process that never lets go: no hook waits past its limit (30 s; the pre-write one's is 90)
    const lock = `${f}.lock`, hold = () => fs.writeFileSync(lock, `${process.pid} 1 x`);
    hold(); t0 = Date.now(); await write("3", "Main.C"); assert.ok(Date.now() - t0 < 15000); assert.equal(lateFiles(w).length, 1);
    hold(); t0 = Date.now(); const again = JSON.parse((await run([path.join(HOOKS, "error-gate.mjs")], w, JSON.stringify({ hook_event_name: "Stop", stop_hook_active: true }))).out); assert.ok(Date.now() - t0 < 15000); assert.match(again.systemMessage, /Main\.C/, "said, and not held up without end"); assert.equal(again.decision, undefined);
    hold(); t0 = Date.now(); learn(w.state, studioProNow({ mprPath: w.mpr }), { steady: true }); assert.match(await answered("11.15.0", "No errors found.", w, "Main.C"), /can't be told/); assert.ok(Date.now() - t0 < 25000);
    fs.rmSync(lock); assert.deepEqual(Object.keys(loadLedger(w.ws).pending).sort(), ["main.a", "main.b", "main.c"]);
    // cut off between saving it and removing the file: nothing comes back that was cleared
    const late = lateFiles(w)[0], kept = fs.readFileSync(path.join(w.state, late), "utf8"); changeLedger(w.ws, (l) => { l.pending = {}; }); fs.writeFileSync(path.join(w.state, late), kept); assert.deepEqual(loadLedger(w.ws).pending, {});
    // one that is damaged: the whole app owes a check, once
    fs.writeFileSync(path.join(w.state, late), "{ half"); changeLedger(w.ws, () => {}); assert.deepEqual(w.pending(), ["(whole app)"]); assert.deepEqual(lateFiles(w), []);
  } finally { w.done(); }
});
const late = (w, at, id, agentId, name = N) => fs.writeFileSync(path.join(w.state, `ledger-late-${at}-1-0.json`), JSON.stringify({ at, id, agentId, docs: [{ name, type: MF }] }));
test("a write kept beside the list is seen by all that reads it, and never goes over a newer one; each subagent that wrote a document owes its check (SPB-329)", async () => {
  const w = workspace("11.12.4"), now = Date.now(), stop = async (agent_id) => (await run([path.join(HOOKS, "error-gate.mjs")], w, JSON.stringify({ hook_event_name: "SubagentStop", agent_id }))).out;
  const { savedState, unsavedWrites } = await import("../skills/studio-pro-authoring/scripts/mx-check.mjs");
  try {
    late(w, now - 9000, "old", "b1"); assert.deepEqual(unsavedWrites(w.ws), [N]); assert.equal(savedState("11.12.4", unsavedWrites(w.ws)).ok, false);
    const r = await run([CHECK_ALL, "--docs", N, "--wait", "0"], w); assert.doesNotMatch(r.out, /NO TYPE/, "check-all finds its type there");
    recordWrites(w.ws, { tool_use_id: "new", agent_id: "b2" }, [{ name: N, type: MF }], now); late(w, now - 8000, "old2", "b3");
    const p = loadLedger(w.ws).pending["main.act_save"]; assert.deepEqual([p.agentId, p.lastAt, p.firstAt, [...p.agents].sort()], ["b2", now, now - 9000, ["b1", "b2", "b3"]]);
    for (const a of ["b1", "b2", "b3"]) assert.match(await stop(a), /"decision":"block"/, a); assert.equal(await stop("b4"), "");
  } finally { w.done(); }
});
test("a list that can't be saved after a check is said, not after a script that only writes; a damaged one is cleared by one clean check of the whole app (SPB-329)", async () => {
  const w = workspace(SCRIPT), f = path.join(w.state, "ledger.json"), lock = `${f}.lock`, script = (s) => hook("after-tool.mjs", { hook_event_name: "PostToolUse", tool_name: "mcp__mendix__lisp_run_script", tool_use_id: "s", tool_input: { script: s }, tool_response: [{ type: "text", text: s.startsWith("(check") ? CLEAN(SCRIPT) : "success" }] }, w);
  try {
    learn(w.state, studioProNow({ mprPath: w.mpr }), { steady: true }); recordWrites(w.ws, {}, [{ name: N, type: MF }], Date.now() - 60000);
    fs.writeFileSync(lock, `${process.pid} 1 x`); assert.match(await script("(check-errors)"), /Nothing was cleared: .*couldn't be read or changed just now/); assert.deepEqual(Object.keys(loadLedger(w.ws).pending), ["main.act_save"]);
    fs.writeFileSync(lock, `${process.pid} 1 x`); assert.doesNotMatch(await script(`(update ${MF} ${N} (set (id "a") :documentation "x"))`), /Nothing was cleared|error check again/);
    fs.rmSync(lock); fs.writeFileSync(f, "{ half"); const old = new Date(Date.now() - 60000); fs.utimesSync(f, old, old);
    assert.equal(loadLedger(w.ws).pending["(whole app)"].lastAt, Math.round(fs.statSync(f).mtimeMs)); await script("(check-errors)"); assert.deepEqual(w.pending(), []);
  } finally { w.done(); }
});
test("two subagents that owe the same document are each held up once for it, then warned (SPB-329)", async () => {
  const w = workspace("11.15.0"), stop = async (agent_id, again) => { const o = JSON.parse((await run([path.join(HOOKS, "error-gate.mjs")], w, JSON.stringify({ hook_event_name: agent_id ? "SubagentStop" : "Stop", agent_id, stop_hook_active: again }))).out); return o.decision ?? (/^Warning/.test(o.systemMessage) ? "warned" : "?"); };
  try {
    for (const a of ["A", "B"]) recordWrites(w.ws, { tool_use_id: a, agent_id: a }, [{ name: N, type: MF }]);
    const said = []; for (const again of [false, true]) for (const a of ["A", "B", undefined]) said.push(await stop(a, again)); assert.deepEqual(said, ["block", "block", "block", "warned", "warned", "warned"]);
    recordWrites(w.ws, { tool_use_id: "c", agent_id: "A" }, [{ name: "Main.New", type: MF }]); assert.equal(await stop("A", true), "block", "a new set"); assert.equal(await stop("B", true), "warned");
    // both stopping at the same moment, and one that clears it
    const a = loadLedger(w.ws), b = loadLedger(w.ws); a.lastBlock = { ...a.lastBlock, A: "x" }; b.lastBlock = { ...b.lastBlock, B: "y" }; saveLedger(w.ws, a); saveLedger(w.ws, b); assert.deepEqual([onDiskNow(w).lastBlock.A, onDiskNow(w).lastBlock.B], ["x", "y"]);
    a.lastBlock = null; saveLedger(w.ws, a); assert.equal(onDiskNow(w).lastBlock, null);
  } finally { w.done(); }
});
test("a hook that names a document other subagents wrote meanwhile keeps all of them as owing it (SPB-329)", () => {
  const w = workspace(SCRIPT);
  try {
    recordWrites(w.ws, { tool_use_id: "a", agent_id: "A" }, [{ name: "Main.(new M)", type: MF, unnamed: true }]); const mine = loadLedger(w.ws), [k, p] = Object.entries(mine.pending)[0];
    for (const a of ["B", "C"]) recordWrites(w.ws, { tool_use_id: a, agent_id: a }, [{ name: "Main.X", type: MF }]); delete mine.pending[k]; mine.pending["main.x"] = { ...p, name: "Main.X" }; saveLedger(w.ws, mine);
    assert.deepEqual(Object.keys(onDiskNow(w).pending), ["main.x"]); assert.deepEqual(agentsOf(onDiskNow(w).pending["main.x"]).sort(), ["A", "B", "C"]);
  } finally { w.done(); }
});
test("a damaged file beside the list owes one clean check of the whole app, not two; where there is no such check, what to do is said (SPB-329)", async () => {
  let w = workspace(SCRIPT); const half = () => { const f = path.join(w.state, "ledger-late-1-1-0.json"); fs.writeFileSync(f, "{ half"); const old = new Date(Date.now() - 60000); fs.utimesSync(f, old, old); };
  try {
    learn(w.state, studioProNow({ mprPath: w.mpr }), { steady: true }); half();
    await hook("after-tool.mjs", { hook_event_name: "PostToolUse", tool_name: "mcp__mendix__lisp_run_script", tool_input: { script: "(check-errors)" }, tool_response: [{ type: "text", text: CLEAN(SCRIPT) }] }, w); assert.deepEqual(Object.keys(loadLedger(w.ws).pending), []);
  } finally { w.done(); }
  w = workspace("11.12.6");
  try {
    half(); const gate = async () => JSON.parse((await run([path.join(HOOKS, "error-gate.mjs")], w, JSON.stringify({ hook_event_name: "Stop" }))).out).reason, how = await gate();
    assert.match(how, /For \(whole app\): the error check on 11\.12\.6 takes documents by name and has no check of the whole app.*mx-check\.mjs.*park\.mjs" "\(whole app\)" --reason/); assert.doesNotMatch(how, /"documentName":"\(whole app\)"/);
    recordWrites(w.ws, {}, [{ name: N, type: MF }]); assert.match(await gate(), /"documentName":"Main\.ACT_Save"/); assert.equal(wholeAppHow("11.15.0"), null);
  } finally { w.done(); }
});
test("the after hook's waits for the list end with its time (SPB-329)", async () => {
  const w = workspace("11.15.0"), waits = path.join(w.ws, "waits"), count = `data:text/javascript,${encodeURIComponent(`import fs from "node:fs"; const was = Atomics.wait; Atomics.wait = (...a) => { fs.appendFileSync(${JSON.stringify(waits)}, "x"); return was(...a); };`)}`;
  const check = async (ms) => { fs.writeFileSync(waits, ""); fs.writeFileSync(path.join(w.state, "ledger.json.lock"), `${process.pid} 1 x`); w.env.NODE_TEST_CONTEXT = "child"; w.env.MENDIX_AFTER_TOOL_TEST_MS = String(ms); await run(["--import", count, path.join(HOOKS, "after-tool.mjs")], w, JSON.stringify({ hook_event_name: "PostToolUse", tool_name: "mcp__mendix__ped_check_errors", tool_input: { filters: {} }, tool_response: [{ type: "text", text: "No errors found." }] })); return fs.readFileSync(waits, "utf8").length; };
  try { assert.ok(await check(20000) > 5); assert.equal(await check(-4000), 0); } finally { w.done(); }
});
test("the after hook ends in its time when one of its steps is slow, says so and clears nothing (SPB-329)", async () => {
  const w = workspace(SCRIPT), ended = path.join(w.ws, "ended"), transcript = path.join(w.ws, "s1.jsonl"), units = path.join(w.ws, "app", "mprcontents"), subs = path.join(w.ws, "s1", "subagents");
  // each read of a file whose name matches takes so long by the hook's own clock, which is all it goes by
  const slow = (re, ms) => `data:text/javascript,${encodeURIComponent(`import fs from "node:fs"; let more = 0; const now = Date.now, from = now(); Date.now = () => now() + more; for (const k of ["readFileSync", "statSync", "openSync"]) { const was = fs[k]; fs[k] = (f, ...a) => { if (${re}.test(String(f))) more += ${ms}; return was(f, ...a); }; } process.on("exit", () => fs.writeFileSync(${JSON.stringify(ended)}, String(Date.now() - from)));`)}`;
  const docs = Array.from({ length: 150 }, (_, i) => `Main.D${i}`);
  const check = async (re, ms) => {
    for (const n of ["sent.log", "asked.log", "ledger.json"]) fs.rmSync(path.join(w.state, n), { force: true });
    docs.forEach((name, i) => { recordWrites(w.ws, { tool_use_id: "h", agent_id: `g${i % 20}` }, [{ name, type: MF }], Date.now() - 120000); }); if (/agent/.test(re)) recordSent(w.ws, "h", Date.now() - 30000);
    recordAsked(w.ws, "chk", Date.now() - 5000); Object.assign(w.env, { NODE_TEST_CONTEXT: "child", MENDIX_AFTER_TOOL_TEST_MS: "2000" });
    const r = await run(["--import", slow(re, ms), path.join(HOOKS, "after-tool.mjs")], w, JSON.stringify({ hook_event_name: "PostToolUse", tool_use_id: "chk", transcript_path: transcript, tool_name: "mcp__mendix__lisp_run_script", tool_input: { script: "(check-errors) (check-errors) (check-errors)" }, tool_response: [{ type: "text", text: '("No problems found" "No problems found" "No problems found")' }] }));
    const took = Number(fs.readFileSync(ended, "utf8")); assert.ok(took < 9000, `${re}: ${took} ms, for an end at 2 s and 4 s more`); assert.equal(w.pending().length, 150, String(re)); return JSON.parse(r.out).hookSpecificOutput.additionalContext;
  };
  try {
    // what is known of Studio Pro's checker, the same for each document: ~900 reads of it took 6 s
    assert.match(await check("/last-check\\.json$/", 50), /clears nothing.*Still unchecked/);
    // the app's files, where the last mx check has to be from after the last of them
    fs.mkdirSync(units); for (let i = 0; i < 300; i++) fs.writeFileSync(path.join(units, `${i}.mxunit`), ""); const mark = onDisk({ mprPath: w.mpr }, 0).mark;
    learn(w.state, studioProNow({ mprPath: w.mpr }), { mx: { from: Date.now(), files: mark, errors: [] } });
    assert.match(await check("/mxunit$/", 50), /clears nothing.*Still unchecked/);
    // the session's records, one for each subagent
    fs.rmSync(units, { recursive: true, force: true }); learn(w.state, studioProNow({ mprPath: w.mpr }), { steady: true }); fs.mkdirSync(subs, { recursive: true }); fs.writeFileSync(transcript, ""); for (let i = 0; i < 20; i++) fs.writeFileSync(path.join(subs, `agent-g${i}.jsonl`), "");
    assert.match(await check("/agent-g\\d+\\.jsonl$/", 1000), /on its way.*Still unchecked/);
  } finally { w.done(); }
});
// SPB-323
test("a clean answer clears a write only when its check was asked for after the write went out and came back; one that wasn't held is judged as before", async () => {
  for (const v of ["11.15.0", SCRIPT]) {
    const w = workspace(v), lastBlock = () => onDiskNow(w).lastBlock;
    // the write: recorded, let go and returned so long ago (null: not yet, or not known); the check: asked for so long ago (null: not noted)
    const judged = async (at, out, back, asked) => {
      for (const n of ["sent.log", "asked.log", "ledger.json"]) fs.rmSync(path.join(w.state, n), { force: true });
      const now = Date.now(); recordWrites(w.ws, { tool_use_id: "h" }, [{ name: N, type: MF }], now - at); changeLedger(w.ws, (l) => { l.lastBlock = "main:x"; });
      if (out != null) recordSent(w.ws, "h", now - out); if (back != null) recordReturned(w.ws, "h", now - back); if (asked != null) recordAsked(w.ws, "chk", now - asked);
      const said = await hook("after-tool.mjs", { hook_event_name: "PostToolUse", tool_use_id: "chk", ...(v === SCRIPT ? { tool_name: "mcp__mendix__lisp_run_script", tool_input: { script: `(check-errors :document ${N})` } } : { tool_name: "mcp__mendix__ped_check_errors", tool_input: { filters: { documentNamePrefix: N } } }), tool_response: [{ type: "text", text: CLEAN(v) }] }, w);
      return { said, kept: w.pending().length === 1 };
    };
    const kept = async (why, ...times) => { const r = await judged(...times); assert.ok(r.kept, `${v}: ${why}`); assert.match(r.said, /was still held by the checks before it, or on its way, when this check was asked for/); assert.equal(lastBlock(), "main:x", "not taken for a new round"); };
    const cleared = async (why, ...times) => { const r = await judged(...times); assert.ok(!r.kept, `${v}: ${why}: ${r.said}`); assert.equal(lastBlock(), null); };
    try {
      learn(w.state, studioProNow({ mprPath: w.mpr }), { steady: true });
      await kept("still held", 40000, null, null, 5000);
      await kept("let go while the check ran", 30000, 6000, 5000, 12000);
      await kept("back only after the check was asked for", 20000, 15000, 5000, 10000);
      await kept("on its way", 20000, 15000, null, 5000);
      await kept("when the check was asked for isn't known", 20000, 15000, 12000, null);
      await cleared("held, and back before the check", 40000, 12000, 11000, 5000);
      await cleared("not held", 11000, 11000, 10000, 5000);
      await cleared("its return was never noted", 60000, 58000, null, 5000);
      await cleared("its times are no longer kept", 100000, null, null, 5000);
      await cleared("back longer ago than a check can take", 50000, 45000, 40000, null);
      // the last write is from when it was sent: an mx check from before then covers nothing
      await judged(60000, 1000, null, null); assert.ok(Date.now() - lastWrite(w.state) < 15000); await judged(60000, null, null, null); assert.ok(Date.now() - lastWrite(w.state) >= 60000);
    } finally { w.done(); }
  }
});
// a write h let go so long ago, and a clean check asked for so long ago; between: what happened to the write
const checkAfter = async (w, v, { out = 15000, asked = 5000, id = "h", chk = "chk", between = () => {}, transcript_path } = {}) => {
  for (const n of ["sent.log", "asked.log", "ledger.json", "refused.log"]) fs.rmSync(path.join(w.state, n), { force: true });
  const now = Date.now(); recordWrites(w.ws, { tool_use_id: id, agent_id: "ag1" }, [{ name: N, type: MF }], now - out); recordSent(w.ws, id, now - out); await between(now);
  recordAsked(w.ws, chk, now - asked);
  await hook("after-tool.mjs", { hook_event_name: "PostToolUse", tool_use_id: chk, transcript_path, ...(v === SCRIPT ? { tool_name: "mcp__mendix__lisp_run_script", tool_input: { script: `(check-errors :document ${N})` } } : { tool_name: "mcp__mendix__ped_check_errors", tool_input: { filters: { documentNamePrefix: N } } }), tool_response: [{ type: "text", text: CLEAN(v) }] }, w);
  return loadLedger(w.ws).pending["main.act_save"] ? "kept" : "cleared";
};
test("a write that timed out can still land: a clean check clears it only when asked for 20 s after that (SPB-323)", async () => {
  for (const v of ["11.15.0", SCRIPT]) {
    const w = workspace(v), back = (late, ago) => (now) => recordReturned(w.ws, "h", now - ago, late);
    try {
      learn(w.state, studioProNow({ mprPath: w.mpr }), { steady: true });
      assert.equal(await checkAfter(w, v, { between: back(true, 10000) }), "kept"); assert.equal(await checkAfter(w, v, { between: back(false, 10000) }), "cleared");
      assert.equal(await checkAfter(w, v, { out: 40000, between: back(true, 30000) }), "cleared");
      // the hook itself tells a time-out from another failure
      for (const [error, late] of [["MCP error -32001: Request timed out", true], ["Unknown property 'timeout'", false]]) {
        recordSent(w.ws, error, Date.now()); await hook("after-tool.mjs", { hook_event_name: "PostToolUseFailure", tool_use_id: error, tool_name: "mcp__mendix__ped_update_document", tool_input: {}, error }, w);
        assert.equal(loadSent(w.ws).get(error).late, late, error);
      }
    } finally { w.done(); }
  }
});
test("a write that a hook refused, was declined or failed as a handler doesn't hold the next clean check up for a minute (SPB-323)", async () => {
  const v = "11.15.0", w = workspace(v), handler = { tool_use_id: "h", tool_name: "mcp__mendix__execute_handler", tool_input: { name: "generate_entity" } };
  const write = { hook_event_name: "PreToolUse", tool_use_id: "h", tool_name: "mcp__mendix__ped_update_document", tool_input: { documentName: N, documentType: MF } };
  const refused = async (name, ev, env = {}) => { const e = w.env; w.env = { ...e, ...env }; try { await run([path.join(HOOKS, name)], w, JSON.stringify(ev)); } finally { w.env = e; } return fs.existsSync(path.join(w.state, "refused.log")); };
  try {
    learn(w.state, studioProNow({ mprPath: w.mpr }), { steady: true });
    // two hooks that refuse without the write hook's knowledge
    let was = false; const script = { ...write, tool_name: "mcp__mendix__lisp_run_script", tool_input: { script: `(update ${MF} ${N} (set (id "a") :documentation "x"))` }, agent_type: "model-reviewer" };
    await checkAfter(w, v, { between: async () => { was = await refused("guard-reviewers.mjs", script); } }); assert.ok(was, "guard-reviewers.mjs");
    const settings = path.join(w.ws, ".claude", "mendix-project.json"), before = fs.readFileSync(settings, "utf8"); fs.writeFileSync(settings, JSON.stringify({ ...JSON.parse(before), autonomous: {} }));
    fs.rmSync(path.join(w.state, "refused.log"), { force: true }); assert.ok(await refused("require-approval.mjs", write, { MENDIX_AUTONOMOUS_RUN: "1" }), "require-approval.mjs");
    fs.rmSync(path.join(w.state, "refused.log")); assert.ok(!(await refused("require-approval.mjs", { ...write, tool_name: "Write", tool_input: { file_path: "work/plans/a.md", content: "x" } }, { MENDIX_AUTONOMOUS_RUN: "1" })), "not a model write"); fs.writeFileSync(settings, before);
    // a handler that failed: hooks.json runs the after hook, which notes that it came back
    const after = JSON.parse(fs.readFileSync(path.join(HOOKS, "hooks.json"), "utf8")).hooks.PostToolUseFailure.filter((g) => new RegExp(g.matcher).test(handler.tool_name) && g.hooks.some((x) => x.command.includes("after-tool.mjs"))); assert.equal(after.length, 1);
    recordSent(w.ws, "h", Date.now() - 1000); await hook("after-tool.mjs", { ...handler, hook_event_name: "PostToolUseFailure", error: "failed" }, w); assert.ok(loadSent(w.ws).get("h").returned);
    // what only Claude Code's own record of the session tells: the main session's, and a subagent's
    const transcript = path.join(w.ws, "s1.jsonl"), sub = path.join(w.ws, "s1", "subagents", "agent-ag1.jsonl"); fs.mkdirSync(path.dirname(sub), { recursive: true });
    const says = (file, content, ago, is_error = true) => (now) => { for (const x of [transcript, sub]) fs.writeFileSync(x, ""); fs.writeFileSync(file, `{ half\n${JSON.stringify({ type: "user", timestamp: new Date(now - ago).toISOString(), message: { role: "user", content: [{ type: "tool_result", tool_use_id: "h", is_error, content }] } })}\n`); };
    const DECLINED = "The user doesn't want to proceed with this tool use. The tool use was rejected.", HOOK = "PreToolUse:mcp__mendix__ped_update_document hook error: BLOCKED: no", at = (o) => checkAfter(w, v, { transcript_path: transcript, out: 40000, ...o });
    for (const file of [transcript, sub]) {
      assert.equal(await at({ between: says(file, HOOK, 6000) }), "cleared", "refused by another hook");
      assert.equal(await at({ between: says(file, [{ type: "text", text: "Permission for this action was denied by the Claude Code auto mode classifier." }], 6000) }), "cleared");
      assert.equal(await at({ between: says(file, DECLINED, 30000) }), "cleared", "declined 25 s before the check");
      assert.equal(await at({ between: says(file, DECLINED, 15000) }), "kept", "declined or stopped: it may have been running");
      assert.equal(await at({ between: says(file, HOOK, 15000, false) }), "kept", "an answer that only quotes a refusal");
    }
    assert.equal(await at({ between: () => { for (const x of [transcript, sub]) fs.writeFileSync(x, ""); } }), "kept", "nothing known");
  } finally { w.done(); }
});
test("a script that writes and then checks clears its own write (SPB-323)", async () => {
  const w = workspace(SCRIPT);
  try { learn(w.state, studioProNow({ mprPath: w.mpr }), { steady: true }); assert.equal(await checkAfter(w, SCRIPT, { chk: "h", out: 9000, asked: 10000 }), "cleared"); } finally { w.done(); }
});
test("a look at the saved app is kept from its end, not its start (SPB-323)", () => {
  const w = workspace("11.15.0"), was = fs.statSync; let looks = 0, t = Date.now(); const clock = Date.now;
  try { Date.now = () => t; fs.statSync = (...a) => { looks++; t += 2000; return was(...a); }; onDisk({ mprPath: w.mpr }); const n = looks; onDisk({ mprPath: w.mpr }); assert.equal(looks, n); }
  finally { fs.statSync = was; Date.now = clock; w.done(); }
});
test("the hook before a check notes when it is asked for, and the one after it goes by that; a read is not noted (SPB-323)", async () => {
  const w = workspace("11.15.0"), before = (id, tool, tool_input) => run([path.join(HOOKS, "connection-app.mjs")], w, JSON.stringify({ hook_event_name: "PreToolUse", session_id: "s", tool_name: `mcp__mendix__${tool}`, tool_use_id: id, tool_input }));
  try {
    learn(w.state, studioProNow({ mprPath: w.mpr }), { steady: true }); recordWrites(w.ws, { tool_use_id: "h" }, [{ name: N, type: MF }], Date.now() - 30000);
    const r = await before("c", "ped_check_errors", { filters: {} }); assert.doesNotMatch(r.out, /"deny"/); assert.ok(askedFor(w.ws, "c") > 0, r.err);
    await before("s", "lisp_run_script", { script: "(check-errors)" }); await before("r", "lisp_run_script", { script: "(find-document)" }); assert.ok(askedFor(w.ws, "s")); assert.equal(askedFor(w.ws, "r"), null);
    recordSent(w.ws, "h"); await wait(3500); // let go once the check was asked for, and longer ago than the margin when it is answered
    const check = (id) => hook("after-tool.mjs", { hook_event_name: "PostToolUse", tool_name: "mcp__mendix__ped_check_errors", tool_use_id: id, tool_input: { filters: {} }, tool_response: [{ type: "text", text: "No errors found." }] }, w);
    await check("c"); assert.deepEqual(w.pending(), [N]);
    recordReturned(w.ws, "h"); await wait(20); await before("d", "ped_check_errors", { filters: {} }); await check("d"); assert.deepEqual(w.pending(), []);
  } finally { w.done(); }
});
test("a ledger another program holds isn't taken for an empty one: nothing is cleared or written over, and it is said; a damaged one is kept aside, the whole app owing its check (SPB-311)", { skip: process.platform !== "win32" }, async (t) => {
  const v = "11.15.0", w = workspace(v), f = path.join(w.state, "ledger.json");
  try {
    await w.wrote(); w.fresh = 0; const was = fs.readFileSync(f, "utf8"), gate = async (again) => JSON.parse((await run([path.join(HOOKS, "error-gate.mjs")], w, JSON.stringify({ hook_event_name: "Stop", stop_hook_active: again }))).out);
    const h = spawn("powershell.exe", ["-NoProfile", "-Command", `$f = [IO.File]::Open('${f}', 'Open', 'ReadWrite', 'None'); 'held'; Start-Sleep 300`], { stdio: ["ignore", "pipe", "inherit"], windowsHide: true }), over = new Promise((r) => h.on("exit", r)); t.after(() => h.kill());
    await new Promise((r) => h.stdout.once("data", r));
    assert.match(await answered(v, CLEAN(v), w), /Still unchecked after this error check: \(can't be told/);
    const b = await gate(false); assert.equal(b.decision, "block"); assert.match(b.reason, /can't be told: .*ledger\.json is held by another program/); assert.match((await gate(true)).systemMessage, /^Warning: Which model documents/);
    const p = await run([path.join(PLUGIN, "skills/studio-pro-authoring/scripts/park.mjs"), N, "--reason", "x"], w); assert.equal(p.code, 2); assert.match(p.out, /CAN'T READ/);
    // held while the hook reads it and free when it saves: what the hook read as empty must not go over it
    const lib = new URL("../hooks/lib.mjs", import.meta.url).href, go = path.join(w.ws, "go"), late = run(["--input-type=module", "-e", `const { loadLedger, saveLedger } = await import(${JSON.stringify(lib)}); const fs = await import("node:fs"); const l = loadLedger(${JSON.stringify(w.ws)}); fs.writeFileSync(${JSON.stringify(`${go}1`)}, "x"); while (!fs.existsSync(${JSON.stringify(`${go}2`)})) await new Promise((r) => setTimeout(r, 50)); console.log(saveLedger(${JSON.stringify(w.ws)}, l));`], w);
    while (!fs.existsSync(`${go}1`)) await wait(50); h.kill(); await over; fs.writeFileSync(`${go}2`, "x"); assert.equal((await late).out.trim(), "false");
    assert.equal(fs.readFileSync(f, "utf8"), was);
    fs.writeFileSync(f, "{ half"); assert.match((await gate(false)).reason, /\(whole app\)/); assert.deepEqual(w.pending(), ["(whole app)"]);
    assert.equal(fs.readFileSync(path.join(w.state, fs.readdirSync(w.state).find((x) => /ledger\.json\.damaged-/.test(x))), "utf8"), "{ half");
  } finally { w.done(); }
});
test("a connection on another port than the project's, or no lock: nothing is cleared, and why is said", async () => {
  const v = "11.15.0", w = workspace(v);
  try {
    await w.wrote(); fs.writeFileSync(path.join(w.ws, ".mcp.json"), JSON.stringify({ mcpServers: { mendix: { url: "http://localhost:7999/mcp" } } }));
    assert.match(await answered(v, CLEAN(v), w), /port 7999, not this project's 7790/); assert.deepEqual(w.pending(), [N]);
    fs.rmSync(path.join(w.ws, ".mcp.json")); fs.rmSync(`${w.mpr}.lock`); assert.match(await answered(v, CLEAN(v), w), /no running Studio Pro is named in .*Demo\.mpr\.lock/); assert.deepEqual(w.pending(), [N]); assert.equal(w.runs(), 0);
  } finally { w.done(); }
});
