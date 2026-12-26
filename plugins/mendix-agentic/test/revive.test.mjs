// open-studio-pro/scripts/revive.mjs, the check that restarts a Studio Pro gone silent. Nothing here
// opens, closes or stops a Studio Pro: a fake MCP server stands in for one, and only dry runs reach the
// "would restart" branch.
// Run with: node --test plugins/mendix-agentic/test/revive.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const REVIVE = path.join(ROOT, "skills", "open-studio-pro", "scripts", "revive.mjs");
const load = () => import(pathToFileURL(REVIVE).href);

function workspace(port, { lock } = {}) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-revive-"));
  fs.mkdirSync(path.join(ws, "main"));
  fs.writeFileSync(path.join(ws, "main", "Demo.mpr"), "");
  if (lock) fs.writeFileSync(path.join(ws, "main", "Demo.mpr.lock"), lock);
  fs.mkdirSync(path.join(ws, ".claude"));
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "Demo", studioProVersion: "11.12.6", mcpPort: port }));
  return { ws, done: () => fs.rmSync(ws, { recursive: true, force: true }) };
}

// A fake Studio Pro MCP server: answers, or (hang) accepts and never answers.
function server({ hang = false } = {}) {
  const open = new Set();
  const srv = http.createServer((req, res) => {
    open.add(res);
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      if (hang) return;
      const msg = JSON.parse(body);
      if (msg.id === undefined) { res.writeHead(202).end(); return; }
      const result = msg.method === "initialize" ? { protocolVersion: "2025-06-18", capabilities: {}, serverInfo: { name: "mendix-studio-pro", version: "1.0.0" } }
        : msg.method === "tools/list" ? { tools: [{ name: "list_modules" }] }
        : { content: [{ type: "text", text: '{"modules":[{"moduleName":"Main"}]}' }] };
      res.writeHead(200, { "Content-Type": "application/json", "Mcp-Session-Id": "s1" }).end(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result }));
    });
  });
  return new Promise((resolve) => srv.listen(0, "127.0.0.1", () => resolve({
    port: srv.address().port,
    close: () => { for (const r of open) r.destroy(); srv.close(); },
  })));
}
const freePort = async () => { const s = await server(); const p = s.port; s.close(); return p; };

test("a Studio Pro that answers: 'answering', exit 0, nothing else happens", async () => {
  const { revive } = await load();
  const s = await server();
  const w = workspace(s.port);
  const said = [];
  try {
    assert.equal(await revive(w.ws, { say: (l) => said.push(l), pause: 0, procs: () => [], reopenCheck: async () => [] }), 0);
    assert.deepEqual(said, [`answering: port ${s.port}`]);
  } finally { s.close(); w.done(); }
});

const calm = { pause: 0, procs: () => [], reopenCheck: async () => [] };

test("nothing on the port and the app not open: a dry run says it would open it, exit 1", async () => {
  const { revive } = await load();
  const port = await freePort();
  const w = workspace(port);
  const said = [];
  try {
    assert.equal(await revive(w.ws, { ...calm, dryRun: true, say: (l) => said.push(l) }), 1);
    assert.match(said[0], new RegExp(`^not answering: port ${port}, 3 tries`));
    assert.match(said[1], /dry run: Demo\.mpr isn't open in Studio Pro; would open it with open-studio-pro\.ps1/);
  } finally { w.done(); }
});

test("a server that accepts and never answers counts as not answering, and the holder is named (dry run)", { timeout: 300000 }, async () => {
  const { revive } = await load();
  const s = await server({ hang: true });
  const w = workspace(s.port, { lock: JSON.stringify({ ProcessId: 4242 }) });
  const mpr = path.join(w.ws, "main", "Demo.mpr");
  const said = [];
  try {
    const procs = () => [{ pid: 4242, exe: "C:/Program Files/Mendix/11.12.6/modeler/studiopro.exe", cmd: `"studiopro.exe" "${mpr}"` }];
    assert.equal(await revive(w.ws, { ...calm, procs, dryRun: true, say: (l) => said.push(l) }), 1);
    assert.match(said[0], /^not answering: .*timeout/);
    assert.match(said[1], /dry run: would close studiopro pid 4242/);
  } finally { s.close(); w.done(); }
});

test("a launch check that would stop the reopen: nothing is closed, exit 1", async () => {
  const { revive } = await load();
  const w = workspace(await freePort());
  const said = [];
  try {
    const r = await revive(w.ws, { ...calm, reopenCheck: async () => ["the model was saved by Studio Pro 11.15.0"], say: (l) => said.push(l) });
    assert.equal(r, 1);
    assert.ok(said.some((l) => /REFUSE {2}the model was saved/.test(l)));
    assert.match(said.at(-1), /not restarting: .*nothing was closed/);
  } finally { w.done(); }
});

test("no settings: exit 2", async () => {
  const { revive } = await load();
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-revive-"));
  const said = [];
  try { assert.equal(await revive(ws, { say: (l) => said.push(l) }), 2); }
  finally { fs.rmSync(ws, { recursive: true, force: true }); }
});

test("the lock's pid is read (a BOM too)", async () => {
  const { lockPid } = await load();
  const w = workspace(1, { lock: "﻿" + JSON.stringify({ ProcessId: 4242 }) });
  try {
    assert.equal(lockPid(path.join(w.ws, "main", "Demo.mpr")), 4242);
    assert.equal(lockPid(path.join(w.ws, "main", "Nope.mpr")), null);
  } finally { w.done(); }
});

test("only a studiopro whose command line names this .mpr is the holder; other Studio Pros of the version refuse", async () => {
  const { sortOut } = await load();
  const mpr = "C:/Apps/demo/main/Demo.mpr";
  const sp = (pid, ver, file) => ({ pid, exe: `C:/Program Files/Mendix/${ver}/modeler/studiopro.exe`, cmd: `"studiopro.exe" "${file}"` });
  // the lock's pid reused by a Studio Pro on another app: not the holder, and it blocks the reopen (on a version that
  // isn't side by side, launch.mjs SIDE_BY_SIDE_VERSIONS; 11.12.99 here, one with no row, since every version with one is)
  let r = sortOut([sp(4242, "11.12.99", "C:/Apps/other/Other.mpr")], { pid: 4242, mpr, version: "11.12.99" });
  assert.equal(r.holder, null);
  assert.match(r.problems[0], /another Studio Pro 11\.12\.99 is open \(pid 4242\)/);
  // the real holder (slashes and case differ), beside an 11.12.99 one: fine
  r = sortOut([sp(4242, "11.12.6", String.raw`c:\apps\demo\main\demo.mpr`), sp(7, "11.12.99", "C:/x/X.mpr")], { pid: 4242, mpr, version: "11.12.6" });
  assert.equal(r.holder.pid, 4242);
  assert.deepEqual(r.problems, []);
  // one whose version can't be read
  r = sortOut([{ pid: 9, exe: null, cmd: "" }], { pid: 4242, mpr, version: "11.12.6" });
  assert.match(r.problems[0], /version can't be read/);
  // Josh's own launch from the Start menu (no .mpr on the command line), then opened or created the app: the holder
  r = sortOut([{ pid: 4242, exe: "C:/Program Files/Mendix/11.12.6/modeler/studiopro.exe", cmd: '"C:/Program Files/Mendix/11.12.6/modeler/studiopro.exe"' }], { pid: 4242, mpr, version: "11.12.6" });
  assert.equal(r.holder.pid, 4242);
  assert.deepEqual(r.problems, []);
  // the app open in another version: not closed, refused once
  r = sortOut([sp(4242, "11.12.99", mpr)], { pid: 4242, mpr, version: "11.12.6" });
  assert.equal(r.holder, null);
  assert.equal(r.problems.length, 1);
  assert.match(r.problems[0], /open in another Studio Pro version \(pid 4242/);
});

test("the running Studio Pros are read from PowerShell's JSON (one, several, none, or a failure)", async () => {
  const { studioPros } = await load();
  const out = (stdout, status = 0) => () => ({ status, stdout });
  assert.deepEqual(studioPros(out(String.raw`{"pid":1,"exe":"C:\\a.exe","cmd":"x","started":"134423831116577810"}`)), [{ pid: 1, exe: "C:\\a.exe", cmd: "x", ws: 0, started: "134423831116577810" }]);
  assert.equal(studioPros(out('{"pid":1,"started":""}'))[0].started, null, "not known");
  assert.equal(studioPros(out('[{"pid":1,"exe":null,"cmd":null},{"pid":2,"exe":"e","cmd":"c"}]')).length, 2);
  assert.deepEqual(studioPros(out("")), []);
  assert.equal(studioPros(out("", 1)), null);
});

// --model-service (SPB-097): the starter's setup also needs the model service, which a Studio Pro Josh opened himself
// doesn't serve. A fake model service and a throwaway LOCALAPPDATA token stand in; only dry runs reach the reopen.
function withModelSettings(w, modelPort) {
  const f = path.join(w.ws, ".claude", "mendix-project.json");
  fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, "utf8")), autonomous: { app: "demo", modelPort } }));
}
function fakeModelService(token) {
  const srv = http.createServer((req, res) => {
    if (req.headers.authorization !== `Bearer ${token}`) { res.writeHead(401).end("{}"); return; }
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify([{ $ID: "m1", name: "Main" }]));
  });
  return new Promise((resolve) => srv.listen(0, "127.0.0.1", () => resolve({ port: srv.address().port, close: () => srv.close() })));
}
const tokenDir = () => {
  const lad = fs.mkdtempSync(path.join(os.tmpdir(), "mx-revive-lad-"));
  fs.mkdirSync(path.join(lad, "mendix-agentic"));
  return { lad, put: (text) => fs.writeFileSync(path.join(lad, "mendix-agentic", "demo.model-token"), text), done: () => fs.rmSync(lad, { recursive: true, force: true }) };
};

test("--model-service: MCP and the model service both answer: 'answering', exit 0, nothing closed", async () => {
  const { revive, modelPing } = await load();
  const s = await server();
  const svc = await fakeModelService("t0k");
  const t = tokenDir();
  const w = workspace(s.port);
  const said = [];
  try {
    withModelSettings(w, svc.port);
    t.put(`${svc.port} t0k`);
    const pingModel = (app, port) => modelPing(app, port, { localAppData: t.lad });
    assert.equal(await revive(w.ws, { ...calm, modelService: true, pingModel, procs: () => { throw new Error("nothing is looked up"); }, say: (l) => said.push(l) }), 0);
    assert.deepEqual(said, [`answering: port ${s.port}; model service answering on ${svc.port}`]);
  } finally { s.close(); svc.close(); t.done(); w.done(); }
});

test("--model-service: MCP answers but the model service doesn't: the holder is named for a reopen (dry run), exit 1", async () => {
  const { revive, modelPing } = await load();
  const s = await server();
  const t = tokenDir();
  const w = workspace(s.port, { lock: JSON.stringify({ ProcessId: 4242 }) });
  const procs = () => [{ pid: 4242, exe: "C:/Program Files/Mendix/11.12.6/modeler/studiopro.exe", cmd: '"C:/Program Files/Mendix/11.12.6/modeler/studiopro.exe"' }];
  try {
    const port = await freePort();
    withModelSettings(w, port);
    const pingModel = (app, p) => modelPing(app, p, { localAppData: t.lad });
    const proven = async () => ({ status: "proven", lines: ["ok    open", "ok    served"], lockPid: 4242, portPid: 4242 });
    const calm2 = { ...calm, prove: proven };
    // no token at all: Josh's own launch wrote none
    let said = [];
    assert.equal(await revive(w.ws, { ...calm2, procs, dryRun: true, modelService: true, pingModel, say: (l) => said.push(l) }), 1);
    assert.match(said[0], new RegExp(`^answering: port ${s.port}, but not the model service \\(no model service token for demo at .*\\); Studio Pro was opened without it`));
    assert.match(said[1], /dry run: would close studiopro pid 4242 .*open-studio-pro\.ps1/);
    // a token from an earlier launch on another port: the same
    t.put(`${port + 1} old`);
    said = [];
    assert.equal(await revive(w.ws, { ...calm2, procs, dryRun: true, modelService: true, pingModel, say: (l) => said.push(l) }), 1);
    assert.match(said[0], new RegExp(`the model-service token is for port ${port + 1}, the settings say ${port}`));
    // the right port, nothing listening: the same
    t.put(`${port} t0k`);
    said = [];
    assert.equal(await revive(w.ws, { ...calm2, procs, dryRun: true, modelService: true, pingModel, say: (l) => said.push(l) }), 1);
    assert.match(said[0], new RegExp(`the model service on ${port} didn't answer`));
    // a launch check that would stop the reopen: nothing is closed
    said = [];
    assert.equal(await revive(w.ws, { ...calm2, procs, modelService: true, pingModel, reopenCheck: async () => ["the model was saved by Studio Pro 11.15.0"], say: (l) => said.push(l) }), 1);
    assert.match(said.at(-1), /not restarting: .*nothing was closed/);
    // without --model-service, the same Studio Pro is fine as it is
    said = [];
    assert.equal(await revive(w.ws, { ...calm, procs, pingModel, say: (l) => said.push(l) }), 0);
    assert.deepEqual(said, [`answering: port ${s.port}`]);
  } finally { s.close(); t.done(); w.done(); }
});

test("--model-service with no model-service settings: exit 2 and what writes them, nothing pinged", async () => {
  const { revive } = await load();
  const w = workspace(1);
  const said = [];
  try {
    assert.equal(await revive(w.ws, { ...calm, modelService: true, pingModel: () => { throw new Error("not pinged"); }, say: (l) => said.push(l) }), 2);
    assert.match(said[0], /no model-service settings .*autonomous\.app and autonomous\.modelPort; the suite's autonomous\/scripts\/setup\.mjs writes them/);
  } finally { w.done(); }
});

test("modelPing: a wrong token is not an answer", async () => {
  const { modelPing } = await load();
  const svc = await fakeModelService("right");
  const t = tokenDir();
  try {
    t.put(`${svc.port} wrong`);
    const r = await modelPing("demo", svc.port, { localAppData: t.lad });
    assert.equal(r.ok, false);
    assert.match(r.line, /answered 401/);
  } finally { svc.close(); t.done(); }
});

// review round 2: the model service is asked as patiently as MCP, and only a Studio Pro proven to be this app's is closed
test("--model-service: a slow model service that answers on its third try is not closed", async () => {
  const { revive } = await load();
  const s = await server();
  const w = workspace(s.port, { lock: JSON.stringify({ ProcessId: 4242 }) });
  const said = [];
  let tries = 0;
  try {
    withModelSettings(w, 8799);
    const pingModel = async () => (++tries < 3 ? { ok: false, line: "the model service on 8799 didn't answer (TimeoutError)" } : { ok: true, line: "model service answering on 8799" });
    const r = await revive(w.ws, { ...calm, modelService: true, pingModel, procs: () => { throw new Error("nothing is looked up"); }, prove: () => { throw new Error("nothing is proven"); }, say: (l) => said.push(l) });
    assert.equal(r, 0);
    assert.equal(tries, 3);
    assert.deepEqual(said, [`answering: port ${s.port}; model service answering on 8799`]);
  } finally { s.close(); w.done(); }
});

test("pingModelPatiently: up to 3 tries, the pause between them, the last answer", async () => {
  const { pingModelPatiently } = await load();
  const svc = { app: "demo", modelPort: 1 };
  let n = 0;
  const t0 = Date.now();
  let r = await pingModelPatiently(async () => ({ ok: false, line: `no ${++n}` }), svc, 50);
  assert.deepEqual([r.ok, r.line, n], [false, "no 3", 3]);
  assert.ok(Date.now() - t0 >= 95, "two pauses between three tries");
  n = 0;
  r = await pingModelPatiently(async () => ({ ok: ++n === 2, line: String(n) }), svc, 0);
  assert.deepEqual([r.ok, n], [true, 2]);
});

test("--model-service: an answering Studio Pro not proven to be this app's is never closed (stale lock, another process on the port)", async () => {
  const { revive } = await load();
  const s = await server();
  const w = workspace(s.port, { lock: JSON.stringify({ ProcessId: 4242 }) });
  const procs = () => [{ pid: 4242, exe: "C:/Program Files/Mendix/11.12.6/modeler/studiopro.exe", cmd: '"C:/Program Files/Mendix/11.12.6/modeler/studiopro.exe"' }];
  const pingModel = async () => ({ ok: false, line: "no token" });
  try {
    withModelSettings(w, 8799);
    const cases = [
      [{ status: "unknown", lines: ["--    the .mpr lock names pid 4242, which is not running (a stale lock)"], lockPid: 4242, portPid: null }, /a stale lock/],
      [{ status: "wrong", lines: ["ok    open in 4242", `WRONG port ${s.port} is served by Studio Pro pid 777, which does not have this checkout open`], lockPid: 4242, portPid: 777 }, /served by Studio Pro pid 777/],
      [{ status: "proven", lines: ["ok    a", "ok    b"], lockPid: 5555, portPid: 5555 }, /the proven Studio Pro is pid 5555, not the holder pid 4242/],
    ];
    for (const [proof, re] of cases) {
      const said = [];
      const r = await revive(w.ws, { ...calm, procs, dryRun: true, modelService: true, pingModel, prove: async () => proof, say: (l) => said.push(l) });
      assert.equal(r, 1);
      const refuse = said.find((l) => /REFUSE/.test(l));
      assert.match(refuse, /isn't proven to be this app's/);
      assert.match(refuse, re);
      assert.match(said.at(-1), /not restarting: .*nothing was closed/);
      assert.ok(!said.some((l) => /would close/.test(l)));
    }
  } finally { s.close(); w.done(); }
});

test("the worst case the docs quote is the one revive.mjs adds up", async () => {
  const { reviveWorstCaseS } = await load();
  const plain = Math.round(reviveWorstCaseS() / 60), model = Math.round(reviveWorstCaseS({ modelService: true }) / 60);
  const doc = (...p) => fs.readFileSync(path.join(ROOT, "..", ...p), "utf8");
  assert.match(fs.readFileSync(REVIVE, "utf8"), new RegExp(`about ${plain} minutes,\\n// ${model} with --model-service`));
  // a hands-off run's close (REOPEN_STEPS_S.close) comes before the reopen's limit: the header says what it adds
  const handsOff = Math.round(reviveWorstCaseS({ handsOff: true }) / 60);
  assert.match(fs.readFileSync(REVIVE, "utf8"), new RegExp(`for a session Josh drives \\(the starter's path\\); a hands-off run's own close comes first and adds ${handsOff - plain} \\(about ${handsOff};`));
  const both = Math.round(reviveWorstCaseS({ handsOff: true, modelService: true }) / 30) / 2; assert.match(fs.readFileSync(REVIVE, "utf8"), new RegExp(`about ${both} with\\n// --model-service`));
  assert.match(doc("mendix-agentic", "skills", "open-studio-pro", "SKILL.md"), new RegExp(`a hands-off run's own close adds ${handsOff - plain}, about ${both} with both`));
  assert.match(doc("mendix-agentic", "skills", "open-studio-pro", "SKILL.md"), new RegExp(`about ${plain} minutes \\(${model} with \`--model-service\``));
  assert.match(doc("mendix-starter", "skills", "scaffold-model-structure", "SKILL.md"), new RegExp(`up to about ${plain} minutes with every wait at its limit`));
  assert.match(doc("mendix-starter", "skills", "scaffold-workspace", "SKILL.md"), new RegExp(`at worst about ${model};`));
});

// review round 3: --no-force (the starter's final pass) never force-stops a Studio Pro Josh may have unsaved work in.
// The target is a windowless node process this test starts, never a Studio Pro; the lock is a test mutex.
test("--no-force: the close step asks only; a target still open is left running and handed to Josh", { skip: process.platform !== "win32", timeout: 120000 }, async () => {
  const { closeStudioPro, closeScript } = await load();
  const { spawn } = await import("node:child_process");
  const crypto = await import("node:crypto");
  const s = closeScript(4242, { polite: true });
  assert.ok(s.indexOf("NOT-CLOSED") > s.indexOf("Close-AnsweringSave $p") && s.indexOf("NOT-CLOSED") < s.indexOf("taskkill"), "it gives up before any force-stop");
  const target = spawn(process.execPath, ["-e", "setTimeout(() => {}, 120000)"], { windowsHide: true, stdio: "ignore" });
  try {
    const said = [];
    const ok = await closeStudioPro(target.pid, (m) => said.push(m), { lockName: `Global\\agentic-input-test-${crypto.randomUUID().replace(/-/g, "")}`, waitSeconds: 2, polite: true });
    assert.equal(ok, false);
    assert.match(said.join("\n"), /didn't close when asked \(a save prompt.*nothing was force-stopped or reopened\. Hand it to Josh/);
    let alive = true;
    try { process.kill(target.pid, 0); } catch { alive = false; }
    assert.equal(alive, true, "the target was not force-stopped");
  } finally { target.kill(); }
});

test("--no-force: the locked reopen's close gives up before any force-stop, and a dry run says it only asks", async () => {
  const { revive } = await load();
  const { lockedLaunchScript, lockedLaunch } = await import(pathToFileURL(path.join(ROOT, "skills", "open-studio-pro", "scripts", "locked-launch.mjs")).href);
  const polite = lockedLaunchScript({ withClose: true, polite: true });
  assert.ok(polite.indexOf("'NOT-CLOSED'; exit 5") > 0 && polite.indexOf("'NOT-CLOSED'; exit 5") < polite.indexOf("taskkill"));
  assert.ok(!lockedLaunchScript({ withClose: true }).includes("NOT-CLOSED"), "without it, unchanged");
  const enc = lockedLaunch("x.ps1", "C:/ws", { closePid: 7, polite: true }).args.at(-1);
  assert.match(Buffer.from(enc, "base64").toString("utf16le"), /NOT-CLOSED/);
  const s = await server();
  const w = workspace(s.port, { lock: JSON.stringify({ ProcessId: 4242 }) });
  const procs = () => [{ pid: 4242, exe: "C:/Program Files/Mendix/11.12.6/modeler/studiopro.exe", cmd: '"C:/Program Files/Mendix/11.12.6/modeler/studiopro.exe"' }];
  try {
    withModelSettings(w, 8799);
    const said = [];
    const r = await revive(w.ws, { ...calm, procs, dryRun: true, modelService: true, polite: true, pingModel: async () => ({ ok: false, line: "no token" }),
      prove: async () => ({ status: "proven", lines: [], lockPid: 4242, portPid: 4242 }), say: (l) => said.push(l) });
    assert.equal(r, 1);
    assert.match(said.at(-1), /would close studiopro pid 4242 \(asking only, never force-stopping it\)/);
  } finally { s.close(); w.done(); }
});
