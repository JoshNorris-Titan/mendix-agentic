// SPB-114: open-studio-pro/scripts/revive.mjs, the check that restarts a Studio Pro gone silent. Nothing here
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
  // the lock's pid reused by a Studio Pro on another app: not the holder, and it blocks the reopen
  let r = sortOut([sp(4242, "11.12.6", "C:/Apps/other/Other.mpr")], { pid: 4242, mpr, version: "11.12.6" });
  assert.equal(r.holder, null);
  assert.match(r.problems[0], /another Studio Pro 11\.12\.6 is open \(pid 4242\)/);
  // the real holder (slashes and case differ), beside an 11.12.2 one: fine
  r = sortOut([sp(4242, "11.12.6", String.raw`c:\apps\demo\main\demo.mpr`), sp(7, "11.12.2", "C:/x/X.mpr")], { pid: 4242, mpr, version: "11.12.6" });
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
  r = sortOut([sp(4242, "11.12.2", mpr)], { pid: 4242, mpr, version: "11.12.6" });
  assert.equal(r.holder, null);
  assert.equal(r.problems.length, 1);
  assert.match(r.problems[0], /open in another Studio Pro version \(pid 4242/);
});

test("the running Studio Pros are read from PowerShell's JSON (one, several, none, or a failure)", async () => {
  const { studioPros } = await load();
  const out = (stdout, status = 0) => () => ({ status, stdout });
  assert.deepEqual(studioPros(out(String.raw`{"pid":1,"exe":"C:\\a.exe","cmd":"x"}`)), [{ pid: 1, exe: "C:\\a.exe", cmd: "x", ws: 0 }]);
  assert.equal(studioPros(out('[{"pid":1,"exe":null,"cmd":null},{"pid":2,"exe":"e","cmd":"c"}]')).length, 2);
  assert.deepEqual(studioPros(out("")), []);
  assert.equal(studioPros(out("", 1)), null);
});
