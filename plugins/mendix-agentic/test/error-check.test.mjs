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
  fs.writeFileSync(path.join(ws, "check"), `const fs = require("fs"); fs.appendFileSync(${JSON.stringify(path.join(ws, "mx-runs"))}, "x"); fs.writeFileSync(process.argv[3], "\\uFEFF" + fs.readFileSync(${JSON.stringify(path.join(ws, "mx-errors.json"))}, "utf8"));`);
  const w = { ws, state, mpr, env: { ...process.env, CLAUDE_PROJECT_DIR: ws, CLAUDE_CONFIG_DIR: ws, MENDIX_MX: process.execPath }, opens: 0,
    mx: (...errors) => fs.writeFileSync(path.join(ws, "mx-errors.json"), JSON.stringify({ errors })),
    runs: () => { try { return fs.readFileSync(path.join(ws, "mx-runs"), "utf8").length; } catch { return 0; } },
    // as Studio Pro does when it opens the app: the lock is written, naming it
    open() { fs.writeFileSync(lock, JSON.stringify({ SessionId: "x", ProcessId: process.pid })); const t = new Date(Date.now() - 1e6 + ++w.opens * 1000); fs.utimesSync(lock, t, t); },
    pending: () => Object.values(JSON.parse(fs.readFileSync(path.join(state, "ledger.json"), "utf8")).pending).map((p) => p.name),
    // a write a session makes, and Studio Pro saving it
    async wrote(...names) { await hook("before-write.mjs", { hook_event_name: "PreToolUse", tool_name: "mcp__mendix__ped_create_document", tool_input: { documents: (names.length ? names : ["ACT_Save"]).map((documentName) => ({ documentType: MF, moduleName: "Main", documentName })) } }, w); const t = new Date(); fs.utimesSync(mpr, t, t); },
    done: () => fs.rmSync(ws, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }) };
  w.mx(); w.open(); return w;
}
// not spawnSync: these ask the fake Studio Pro, which runs in this process
const run = (args, w, input = "") => new Promise((resolve) => { const p = spawn(process.execPath, args, { cwd: w.ws, env: w.env }); let out = "", err = ""; p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (err += d)); p.on("close", (code) => resolve({ code, out, err })); p.stdin.end(input); });
async function hook(name, event, w) { const r = await run([path.join(HOOKS, name)], w, JSON.stringify(event)); assert.equal(r.code, 0, r.err); return (r.out && JSON.parse(r.out).hookSpecificOutput?.additionalContext) || ""; }
const answered = (v, text, w, name = N) => hook("after-tool.mjs", { hook_event_name: "PostToolUse", ...(v === SCRIPT ? { tool_name: "mcp__mendix__lisp_run_script", tool_input: { script: `(check-errors :type ${MF} :document ${name})` } }
  : { tool_name: "mcp__mendix__ped_check_errors", tool_input: v.startsWith("11.12") ? { documents: [{ documentType: MF, documentName: name }] } : { filters: { documentNamePrefix: name } } }), tool_response: [{ type: "text", text }] }, w);
async function checkAll(w, docs = [N]) { const r = await run([CHECK_ALL, "--docs", docs.map((d) => `Microflow:${d}`).join(","), "--wait", "0"], w); let s; try { s = JSON.parse(r.out.trim().split("\n").pop()).results.map((x) => x.status).join(); } catch {} return { ...r, status: s }; }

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

test("mx check's errors by document: a name, a module's own, a prefix, the whole app", () => {
  const e = mxErrors({ errors: [mxError(), mxError("Security"), mxError("Settings", "-"), { code: "CE1", message: "no place" }] }), count = (names, wide) => errorsIn(e, names, wide).length;
  assert.equal(count(["main.act_save"]), 1); assert.equal(count(["Main.ACT"]), 0); assert.equal(count(["Main.ACT"], true), 1); assert.equal(count(["Main"]), 1); assert.equal(count(["Main"], true), 2);
  assert.equal(count(["Main.Other", "Mai"]), 0); assert.equal(count(["(whole app)"]), 4); assert.equal(count(["Main.(new Microflows$Microflow)"]), 4);
  assert.match(e[0].text, /^\[CE0109\] Undefined variable 'X'\. \(Main, Microflow 'ACT_Save', End event\)$/);
});

for (const v of ["11.15.0", SCRIPT]) {
  test(`check-all ${v}: while Studio Pro has only just opened, mx check decides; once its number has moved on by two, Studio Pro does`, async () => {
    const sp = await studioPro(v), w = workspace(v, sp.port);
    try {
      // its checker has run (check 2), before the change; whatever it answers, the error is on disk. A refused look at the number changes nothing
      await w.wrote(); w.mx(mxError()); let r = await checkAll(w); assert.equal(r.status, "ERRORS", r.out); assert.match(r.out, /mx check of the saved app\)[\s\S]*Undefined variable 'X'/); assert.equal(w.runs(), 1);
      sp.every = ""; r = await checkAll(w); assert.equal(r.status, "ERRORS", "still, and mx check isn't run again"); assert.equal(w.runs(), 1); sp.every = warnings(v, 2);
      w.open(); w.mx(mxError("Microflow 'SUB_Else'")); sp.asked = 0; r = await checkAll(w); assert.equal(r.status, "CLEAN", r.out); assert.equal(sp.asked, 2, "asked again"); assert.match(r.out, /asked again/);
      r = await checkAll(w); assert.equal(r.status, "CLEAN"); assert.equal(sp.asked, 3, "nothing changed: asked once"); assert.equal(w.runs(), 2);
      // a change, and the number as it was: mx check again. The number moved: Studio Pro keeps up, asked again once
      await w.wrote(); w.mx(mxError()); r = await checkAll(w); assert.equal(r.status, "ERRORS", r.out); assert.equal(w.runs(), 3);
      // one on can still be a change's from before; two on can't
      await w.wrote(); sp.every = warnings(v, 3); r = await checkAll(w); assert.equal(r.status, "ERRORS", r.out); assert.equal(w.runs(), 4);
      await w.wrote(); sp.every = warnings(v, 4); sp.asked = 0; r = await checkAll(w); assert.equal(r.status, "CLEAN", r.out); assert.equal(sp.asked, 2); assert.equal(w.runs(), 4);
      await w.wrote(); sp.asked = 0; assert.equal((await checkAll(w)).status, "CLEAN"); assert.equal(sp.asked, 1, "from then on asked once"); assert.equal(w.runs(), 4);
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

  test(`numbers ${v}: two broken documents aren't stale, a repeat after a change is, by check-all or the hook; another Studio Pro's never counts`, async () => {
    const sp = await studioPro(v), w = workspace(v, sp.port); let id = 1; sp.doc = () => broken(v, id);
    const later = () => new Promise((r) => setTimeout(r, 20));
    try {
      let r = await checkAll(w, [N, "Main.ACT_Two"]); assert.equal(r.status, "ERRORS,ERRORS", r.out); assert.equal((await checkAll(w)).status, "ERRORS", "again, nothing changed");
      await later(); await w.wrote(); assert.equal((await checkAll(w)).status, "STALE"); assert.match(await answered(v, broken(v, 1), w), /probably stale/, "check-all's number, seen by the hook");
      id = 2; assert.doesNotMatch(await answered(v, broken(v, 2), w), /stale/); assert.equal((await checkAll(w)).status, "ERRORS"); await later(); await w.wrote(); assert.equal((await checkAll(w)).status, "STALE", "the hook's number, seen by check-all");
      for (let i = 0; i < 2; i++) { w.open(); await w.wrote(); assert.equal((await checkAll(w)).status, "ERRORS", "opened again"); }
      w.open(); assert.doesNotMatch(await answered(v, broken(v, 2), w), /stale/);
    } finally { sp.close(); w.done(); }
  });

  test(`after-tool ${v}: a clean answer just after an open clears nothing until mx check agrees, then the next one does; an error it finds is told`, async () => {
    const sp = await studioPro(v), w = workspace(v, sp.port);
    try {
      assert.equal(await answered(v, CLEAN(v), w), "", "nothing waits for a check: nothing said or run"); assert.equal(w.runs(), 0);
      await w.wrote("ACT_Save", "ACT_Two"); w.mx(mxError());
      assert.match(await answered(v, CLEAN(v), w), /mx check\) finds errors in the saved app.*Main\.ACT_Save: \[CE0109\]/); assert.deepEqual(w.pending(), [N, "Main.ACT_Two"]);
      assert.equal((await answered(v, CLEAN(v), w, "Main.ACT_Two")), `Still unchecked${v === SCRIPT ? "" : " after this error check"}: ${N}.`, "another document's error holds nothing back"); assert.equal(w.runs(), 1);
      await w.wrote(); w.mx(); assert.match(await answered(v, CLEAN(v), w), /this one clears nothing.*run the same error check again/); assert.deepEqual(w.pending(), [N]);
      assert.equal(await answered(v, CLEAN(v), w), ""); assert.deepEqual(w.pending(), []); assert.equal(w.runs(), 2);
      await w.wrote(); sp.every = warnings(v, 4); assert.match(await answered(v, CLEAN(v), w), /run the same error check again/); assert.equal(await answered(v, CLEAN(v), w), ""); assert.equal(w.runs(), 2, "the number moved");
      await w.wrote(); assert.equal(await answered(v, CLEAN(v), w), "", "keeps up: asked once"); assert.deepEqual(w.pending(), []);
    } finally { sp.close(); w.done(); }
  });
}

test("11.12.6: no numbers, so every change in the first 5 minutes gets an mx check, later ones only when none has", async () => {
  const v = "11.12.6", sp = await studioPro(v), w = workspace(v, sp.port), opened = (ago) => { const t = new Date(Date.now() - ago); fs.utimesSync(`${w.mpr}.lock`, t, t); };
  try {
    opened(60000); await w.wrote(); w.mx(mxError()); assert.equal((await checkAll(w)).status, "ERRORS"); assert.match(await answered(v, CLEAN(v), w), /mx check\) finds errors/);
    await w.wrote(); w.mx(); assert.match(await answered(v, CLEAN(v), w), /run the same error check again/); assert.equal(await answered(v, CLEAN(v), w), ""); assert.deepEqual(w.pending(), []); assert.equal(w.runs(), 2);
    opened(6 * 60000); await w.wrote(); w.mx(mxError()); assert.equal((await checkAll(w)).status, "ERRORS", "opened long ago, never compared yet"); assert.equal(w.runs(), 3);
    await w.wrote(); assert.equal((await checkAll(w)).status, "CLEAN"); assert.equal(w.runs(), 3);
  } finally { sp.close(); w.done(); }
});
test("11.12.2: a write can wait for a save, so it says to save first; never cleared by asking again", async () => {
  const v = "11.12.2", sp = await studioPro(v), w = workspace(v, sp.port);
  try {
    const t = new Date(Date.now() - 60000); fs.utimesSync(`${w.mpr}.lock`, t, t); // opened a minute ago
    await w.wrote(); for (let n = 0; n < 2; n++) { assert.match(await answered(v, CLEAN(v), w), /Save first \(skills\/autonomous\/scripts\/save-app\.ps1/); assert.deepEqual(w.pending(), [N]); }
    let r = await checkAll(w); assert.equal(r.status, "UNKNOWN"); assert.match(r.out, /NOT CHECKED YET.*Save first/); assert.equal(w.runs(), 0);
    fs.writeFileSync(path.join(w.state, "save-attempt.json"), JSON.stringify({ saved: true, at: Date.now() })); w.mx(mxError()); assert.equal((await checkAll(w)).status, "ERRORS"); assert.equal(w.runs(), 1);
    // it had saved the next write by itself: Save All is greyed out, after the write; before it, that says nothing
    const greyed = (at) => fs.writeFileSync(path.join(w.state, "save-attempt.json"), "\uFEFF" + JSON.stringify({ saved: false, nothingToSave: true, at }));
    greyed(Date.now()); await new Promise((r) => setTimeout(r, 20)); await w.wrote(); w.mx(); assert.equal((await checkAll(w)).status, "UNKNOWN");
    greyed(Date.now()); r = await checkAll(w); assert.equal(r.status, "CLEAN", r.out);
  } finally { sp.close(); w.done(); }
});
test("a connection on another port than the project's, or no lock: nothing is cleared, and why is said", async () => {
  const v = "11.15.0", w = workspace(v);
  try {
    await w.wrote(); fs.writeFileSync(path.join(w.ws, ".mcp.json"), JSON.stringify({ mcpServers: { mendix: { url: "http://localhost:7999/mcp" } } }));
    assert.match(await answered(v, CLEAN(v), w), /port 7999, not this project's 7790/); assert.deepEqual(w.pending(), [N]);
    fs.rmSync(path.join(w.ws, ".mcp.json")); fs.rmSync(`${w.mpr}.lock`); assert.match(await answered(v, CLEAN(v), w), /no running Studio Pro is named in .*Demo\.mpr\.lock/); assert.deepEqual(w.pending(), [N]); assert.equal(w.runs(), 0);
  } finally { w.done(); }
});
