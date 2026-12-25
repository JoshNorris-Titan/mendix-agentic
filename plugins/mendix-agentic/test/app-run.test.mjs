// app-run.mjs against a Studio Pro whose connection has no execute_handler (11.12.x): one line naming
// run-app.ps1 and exit 2, never a stack trace. A fake MCP server on localhost stands in for Studio Pro.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "studio-pro-authoring", "scripts", "app-run.mjs");

// tools: the tool names tools/list reports. A tools/call to one not in `callable` answers as 11.12.6 does.
function fakeStudioPro(tools, callable = tools) {
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const msg = JSON.parse(body || "{}");
      res.writeHead(200, { "content-type": "application/json", "mcp-session-id": "s1" });
      if (msg.id === undefined) return res.end("");
      if (msg.method === "initialize") return res.end(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { protocolVersion: "2025-06-18", capabilities: {}, serverInfo: { name: "fake" } } }));
      if (msg.method === "tools/list") return res.end(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { tools: tools.map((name) => ({ name, inputSchema: { type: "object" } })) } }));
      const name = msg.params && msg.params.name;
      if (!callable.includes(name)) return res.end(JSON.stringify({ jsonrpc: "2.0", id: msg.id, error: { code: -32602, message: `Tool ${name} not found` } }));
      res.end(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { content: [{ type: "text", text: "{}" }] } }));
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

const HANDS_OFF = { name: "Demo", allowRunApp: true, autonomous: { app: "demo" } };

function run(port, settings, ...args) { return runScript(SCRIPT, port, settings, ...args); }
function runScript(script, port, settings, ...args) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-apprun-"));
  fs.mkdirSync(path.join(ws, ".claude"));
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify(settings));
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [script, "--mcp-port", String(port), ...args], { cwd: ws, env: { ...process.env, CLAUDE_PROJECT_DIR: ws } });
    let out = "";
    p.stdout.on("data", (c) => (out += c));
    p.stderr.on("data", (c) => (out += c));
    p.on("close", (status) => { fs.rmSync(ws, { recursive: true, force: true }); resolve({ status, out }); });
  });
}

test("on a connection with no execute_handler (11.12.x) it says in one line what runs the app instead, exit 2", async () => {
  const s = await fakeStudioPro(["ped_read_document", "ped_check_errors", "ped_create_module"]);
  const one = async (settings, ...args) => {
    const r = await run(s.address().port, settings, ...args);
    assert.equal(r.status, 2, r.out);
    const lines = r.out.trim().split(/\r?\n/);
    assert.equal(lines.length, 1, r.out);
    assert.doesNotMatch(r.out, /\n\s+at /);
    assert.match(lines[0], /^NO HANDLER: .*no execute_handler/);
    return lines[0];
  };
  try {
    // A workspace with the hands-off mode's settings and allowRunApp: run-app.ps1, by a path that exists.
    for (const args of [[], ["--restart"]]) {
      const l = await one(HANDS_OFF, ...args);
      assert.match(l, /run-app\.ps1" -Action start/);
      assert.ok(fs.existsSync(l.match(/"([^"]+run-app\.ps1)"/)[1]), "the path it names exists");
    }
    // --status is read-only: it never suggests starting the app.
    assert.doesNotMatch(await one(HANDS_OFF, "--status"), /run-app|-Action/);
    // allowRunApp not true: refused, Josh runs it.
    const refused = await one({ name: "Demo", autonomous: { app: "demo" } });
    assert.match(refused, /REFUSED.*allowRunApp.*F5/);
    assert.doesNotMatch(refused, /run-app/);
    // No autonomous block: run-app.ps1 would fail on its config, so Josh runs it.
    const plain = await one({ name: "Demo", allowRunApp: true });
    assert.match(plain, /ask Josh to run the app \(F5\)/);
    assert.doesNotMatch(plain, /-Action start/);
  } finally { s.close(); }
});

test("an unexpected failure is one line and exit 2, not a stack trace", async () => {
  // tools/list says execute_handler exists, but every call to it fails as 11.12.6's did.
  const s = await fakeStudioPro(["execute_handler"], []);
  try {
    for (const args of [["--status"], []]) {
      const r = await run(s.address().port, HANDS_OFF, ...args);
      assert.equal(r.status, 2, r.out);
      const lines = r.out.trim().split(/\r?\n/);
      assert.equal(lines.length, 1, r.out);
      // tools/list names execute_handler, so it can't be NO HANDLER: one FAILED line, the schema warning folded in.
      assert.match(lines[0], /^FAILED: execute_handler: .*Tool execute_handler not found.*\(before that: could not read the mendix_app handler's schema/);
    }
  } finally { s.close(); }
});

test("a run call that times out is not a failure: the build is watched until the app answers (SPB-192)", async () => {
  let asked = 0, sent = 0;
  const server = http.createServer((req, res) => {
    if (req.method === "GET") { res.writeHead(200); return res.end("ok"); }
    let body = ""; req.on("data", (c) => (body += c));
    req.on("end", () => {
      const m = JSON.parse(body || "{}"), port = server.address().port;
      res.writeHead(200, { "content-type": "application/json", "mcp-session-id": "s1" });
      if (m.id === undefined) return res.end("");
      const text = (o) => res.end(JSON.stringify({ jsonrpc: "2.0", id: m.id, result: { content: [{ type: "text", text: JSON.stringify(o) }] } }));
      if (m.method === "initialize") return res.end(JSON.stringify({ jsonrpc: "2.0", id: m.id, result: {} }));
      if (m.method === "tools/list") return res.end(JSON.stringify({ jsonrpc: "2.0", id: m.id, result: { tools: [{ name: "execute_handler" }, { name: "query_handlers" }] } }));
      if (m.params.name === "query_handlers") return text({ handlers: [{ inputSchema: { properties: { action: { enum: ["run", "stop", "status"] }, timeoutSeconds: {} } } }] });
      if (m.params.arguments.payload.action === "run") { asked++; sent = Date.now(); return res.end(JSON.stringify({ jsonrpc: "2.0", id: m.id, error: { code: -32000, message: "Request timed out" } })); }
      text({ running: !!sent && Date.now() - sent > 7000, launching: !!sent && Date.now() - sent > 4000, appUrl: `http://127.0.0.1:${port}/` });
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  try {
    const r = await run(server.address().port, { name: "Demo", allowRunApp: true });
    assert.equal(r.status, 0, r.out); assert.equal(asked, 1); assert.match(r.out, /isn't a failure/); assert.match(r.out, /URL=http/);
  } finally { server.close(); }
});

test("Studio Pro asking about unsaved documents instead of building: answered, the run goes on; a question it can't answer ends it at once", { skip: process.platform !== "win32" }, async () => {
  // the suite's own files, but for the script that looks in Studio Pro: what it says is this test's
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), "mx-suite-")), plugin = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
  for (const d of ["lib", "hooks", "skills/studio-pro-authoring/scripts", "skills/autonomous/scripts"]) fs.cpSync(path.join(plugin, d), path.join(copy, d), { recursive: true });
  const look = path.join(copy, "skills/autonomous/scripts/run-question.ps1"), script = path.join(copy, "skills/studio-pro-authoring/scripts/app-run.mjs");
  let runs = 0, up = false;
  const server = http.createServer((req, res) => {
    if (req.method === "GET") { res.writeHead(200); return res.end("ok"); }
    let body = ""; req.on("data", (c) => (body += c));
    req.on("end", () => {
      const m = JSON.parse(body || "{}");
      res.writeHead(200, { "content-type": "application/json", "mcp-session-id": "s1" });
      if (m.id === undefined) return res.end("");
      const text = (o) => res.end(JSON.stringify({ jsonrpc: "2.0", id: m.id, result: { content: [{ type: "text", text: JSON.stringify(o) }] } }));
      if (m.method === "initialize") return res.end(JSON.stringify({ jsonrpc: "2.0", id: m.id, result: {} }));
      if (m.method === "tools/list") return res.end(JSON.stringify({ jsonrpc: "2.0", id: m.id, result: { tools: [{ name: "execute_handler" }, { name: "query_handlers" }] } }));
      if (m.params.name === "query_handlers") return text({ handlers: [{ inputSchema: { properties: { action: { enum: ["run", "stop", "status"] } } } }] });
      if (m.params.arguments.payload.action === "run") { runs++; return res.end(JSON.stringify({ jsonrpc: "2.0", id: m.id, error: { code: -32000, message: "Request timed out" } })); }
      text({ running: up && runs > 0, launching: false, appUrl: `http://127.0.0.1:${server.address().port}/` });
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port, settings = { name: "Demo", allowRunApp: true, checkout: "app", mpr: "My App.mpr", mcpPort: port };
  try {
    // before the run: with -Look, what "first" says; after it: what "then" says
    const says = (first, then) => fs.writeFileSync(look, "param([string]$Mpr, [switch]$Look, [switch]$Utf8)\nif ($Utf8) { [Console]::OutputEncoding = New-Object Text.UTF8Encoding $false }\nif ($Look) { " + first + " } else { " + then + " }\nexit 0\n", "utf8");
    const go = async (...a) => { runs = 0; return runScript(script, port, settings, ...a); };
    says("", "\"ASKED: about $(Split-Path -Leaf $Mpr)\"");
    const r = await go();
    assert.equal(r.status, 1, r.out); assert.equal(runs, 1, "not sent again behind the question"); assert.match(r.out, /^ASKED: about My App\.mpr$/m); assert.doesNotMatch(r.out, /RETRY|NOT STARTED/);
    says("'ASKED: already'", "'SAVED: never'"); up = true;
    const first = await go();
    assert.equal(first.status, 1, first.out); assert.equal(runs, 0, "a question open before the run: nothing is sent"); assert.match(first.out, /^ASKED: already$/m);
    says("", "\"SAVED: Caf$([char]0xE9)\"");
    const s = await go();
    assert.equal(s.status, 0, s.out); assert.equal(runs, 1, "the run it held goes on; no second one"); assert.match(s.out, /^SAVED: Café$/m);
    // the look before couldn't be made: the one after presses nothing either
    says("'the input lock is held'; exit 1", "'SAVED: pressed blind'");
    const n = await go();
    assert.equal(n.status, 0, n.out); assert.match(n.out, /note: the input lock is held/); assert.doesNotMatch(n.out, /pressed blind/);
    // the look while it waits, with its 180 s shortened: the first look after the call finds nothing, the next one does
    const real = fs.readFileSync(script, "utf8"), quick = real.replace("180000 : 60000", "4000 : 4000"); assert.notEqual(quick, real); fs.writeFileSync(script, quick);
    const mark = path.join(copy, "looked").replace(/\\/g, "/"); up = false;
    says("", "if (Test-Path '" + mark + "') { 'ASKED: later' } else { New-Item '" + mark + "' | Out-Null }");
    const later = await go();
    assert.equal(later.status, 1, later.out); assert.equal(runs, 1, later.out); assert.match(later.out, /^ASKED: later$/m); up = true;
    runs = 0; says("'ASKED: another app'", "'ASKED: another app'");
    const other = await runScript(script, port, { ...settings, mcpPort: port + 1 });
    assert.equal(other.status, 0, "a port that isn't this project's: its Studio Pro isn't looked at"); assert.doesNotMatch(other.out, /ASKED/);
  } finally { server.close(); fs.rmSync(copy, { recursive: true, force: true }); }
});
