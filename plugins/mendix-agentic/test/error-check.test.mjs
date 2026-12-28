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
import { errorsIn, known, learn, mxErrors, runNumber, studioProNow } from "../lib/error-check.mjs";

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
