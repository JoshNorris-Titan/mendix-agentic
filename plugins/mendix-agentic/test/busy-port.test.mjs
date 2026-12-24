// SPB-260: from 11.13, by Mendix's 11.13.0 release note, a Studio Pro whose MCP port is taken picks another free port by itself, so the project's port can
// be answering for another app while the project's own app is open somewhere else. Two stand-in apps, each a real server
// on a real port with its own modules: "Other" holds the project's port, and "Demo", the project's app, moved. Nothing
// here starts or looks for a Studio Pro: who serves which port, and the names of the processes, are stand-in answers of
// netsh and tasklist. That a real Studio Pro does move, and what it shows then, only a live run can say.
// Run with: node --test plugins/mendix-agentic/test/busy-port.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { VERSIONS } from "../lib/studio-pro-versions.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OSP = path.join(ROOT, "skills", "open-studio-pro", "scripts"), CORE = path.join(OSP, "launch-core.ps1");
const load = (...f) => import(pathToFileURL(path.join(ROOT, ...f)).href);
const win = process.platform === "win32";
const DEMO = 41001, OTHER = 41002; // the two stand-in Studio Pros' process ids

// One app's connection: it answers as Studio Pro's does, with its own modules, and keeps what it was asked.
async function app(...modules) {
  const asked = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const m = JSON.parse(body || "{}"), name = m.params?.name;
      if (name) asked.push(name);
      const result = m.method === "initialize" ? { serverInfo: { name: "mendix-studio-pro", version: "1.0.0" } }
        : m.method === "tools/list" ? { tools: [{ name: "list_modules" }, { name: "ped_update_document" }] }
        : { content: [{ type: "text", text: JSON.stringify({ modules: modules.map((moduleName) => ({ moduleName })) }) }] };
      res.writeHead(200, { "content-type": "application/json", "mcp-session-id": "s1" });
      res.end(m.id === undefined ? "" : JSON.stringify({ jsonrpc: "2.0", id: m.id, result }));
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return { port: server.address().port, asked, close: () => { server.closeAllConnections(); server.close(); } };
}
const run = (args, opts = {}, input = "") => new Promise((resolve) => {
  const c = spawn(process.execPath, args, { windowsHide: true, ...opts });
  let out = ""; c.stdout.on("data", (d) => (out += d)); c.stderr.on("data", (d) => (out += d));
  c.on("close", (status) => resolve({ status, out })); c.stdin.end(input);
});
async function moved(settings = {}) {
  const other = await app("Billing"), demo = await app("Sales"); // Other took the port the project names
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-busy-port-")), checkout = path.join(ws, "app");
  fs.mkdirSync(path.join(ws, ".claude")); fs.mkdirSync(checkout);
  fs.writeFileSync(path.join(checkout, "Demo.mpr"), "");
  fs.writeFileSync(path.join(checkout, "Demo.mpr.lock"), JSON.stringify({ ProcessId: DEMO }));
  const project = { name: "Demo", checkout: "app", mpr: "Demo.mpr", studioProVersion: "11.13.0", mcpPort: other.port, ...settings };
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify(project));
  const connectTo = (port) => fs.writeFileSync(path.join(ws, ".mcp.json"), JSON.stringify({ mcpServers: { mendix: { type: "http", url: `http://localhost:${port}/mcp` } } }));
  connectTo(other.port);
  return { ws, checkout, project, other, demo, connectTo, done: () => { other.close(); demo.close(); fs.rmSync(ws, { recursive: true, force: true }); } };
}

test("a busy port: the launch is refused before a Studio Pro is started on it", { skip: !win }, async () => {
  const w = await moved();
  try {
    const { plan } = await load("skills", "open-studio-pro", "scripts", "launch.mjs");
    // only the port is really looked at
    const p = await plan(w.ws, { facts: { installed: true, savedBy: "11.13.0", freeRamGB: 8, knownMprs: [], actualBranch: "main" } });
    assert.equal(p.portHolder, process.pid, "the stand-in's own process holds it");
    assert.equal(p.refuse.length, 1, p.refuse.join("\n"));
    assert.match(p.refuse[0], new RegExp(`^port ${w.other.port} is already listening`));
  } finally { w.done(); }
});

test("the port taken only after that check: the other app answers there, and the launch still says WRONG", { skip: !win, timeout: 120000 }, async () => {
  const w = await moved();
  try {
    // the answer alone looks right: it is a Studio Pro with an app open
    const ping = await run([path.join(ROOT, "skills", "autonomous", "scripts", "mcp-ping.mjs"), String(w.other.port)]);
    assert.equal(ping.status, 0, ping.out); assert.match(ping.out, /"appOpen":true/);
    const table = JSON.stringify({ [OTHER]: [w.other.port], [DEMO]: [w.demo.port] });
    const served = (pid) => {
      const r = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", [`. '${CORE}'`, `function node { '${table}' }`, `Test-PortServedBy ${w.other.port} ${pid}`].join("\n")], { encoding: "utf8", timeout: 60000, windowsHide: true });
      assert.equal(r.status, 0, r.stderr); return r.stdout.trim();
    };
    assert.equal(served(DEMO), "False"); assert.equal(served(OTHER), "True");
  } finally { w.done(); }
  // both launchers ask that on a side-by-side version: so every version that moves must be one
  const moves = Object.keys(VERSIONS).filter((v) => Number(v.split(".")[1]) >= 13);
  assert.ok(moves.includes("11.13.0")); for (const v of moves) assert.equal(VERSIONS[v].sideBySide, true, v);
});

// The launchers' own lines, run: from the port's answer to their end, with the launch before that and its tidying up left out.
for (const [name, file] of [["Josh's launcher", path.join(OSP, "open-studio-pro.ps1")], ["the hands-off launcher", path.join(ROOT, "skills", "autonomous", "scripts", "open-app.ps1")]])
  test(`${name} stops on a port that is another app's, or can't be told, and goes on only on its own`, { skip: !win, timeout: 120000 }, () => {
    const lines = fs.readFileSync(file, "utf8").split(/\r?\n/), from = lines.findIndex((l) => /^\s*if \(\$p\.sideBySide\) \{\s*$/.test(l)), to = lines.findIndex((l, i) => i > from && /^\} finally \{/.test(l));
    assert.ok(from > 0 && to > from, "the lines after the port answered are found");
    const go = (served, sideBySide = "$true") => {
      const script = ["$ErrorActionPreference = 'Stop'", `$p = [pscustomobject]@{ sideBySide = ${sideBySide}; port = 7801; version = '11.13.0' }`, "$a = [pscustomobject]@{ port = 7801 }; $cfg = [pscustomobject]@{ version = '11.13.0' }", "$name = $App = 'Demo'; $owner = [pscustomobject]@{ Id = 41001 }; $others = @{}",
        `function Test-PortServedBy([int]$Port, [int]$ProcessId) { "ASKED $Port $ProcessId" | Out-Host; ${served} }`, "function Get-VersionMcpPorts { @{} }", "function Compare-VersionMcpPorts { }", ...lines.slice(from, to), "'WENT ON'"].join("\n");
      const r = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")], { encoding: "utf8", timeout: 60000, windowsHide: true });
      return { status: r.status, out: `${r.stdout}${r.stderr}` };
    };
    const other = go("$false"), unread = go("$null"), own = go("$true"), alone = go("$false", "$false");
    for (const [r, why] of [[other, /isn't served by/], [unread, /listener table/]]) { assert.notEqual(r.status, 0, r.out); assert.match(r.out, /ASKED 7801 41001/); assert.match(r.out.replace(/_x000D__x000A_|\s+/g, " "), why); assert.doesNotMatch(r.out, /WENT ON/); }
    assert.equal(own.status, 0, own.out); assert.match(own.out, /ASKED 7801 41001[\s\S]*WENT ON/);
    assert.equal(alone.status, 0, alone.out); assert.doesNotMatch(alone.out, /ASKED/);
  });

test("which app: the port served by the other Studio Pro is WRONG, the one the app moved to is its own", { skip: !win }, async () => {
  const w = await moved();
  try {
    const { proveApp, portOwner, processName } = await load("skills", "studio-pro-authoring", "scripts", "lib", "app-identity.mjs");
    const queue = (pid, port) => `Request queue name: Request queue is unnamed.\n    Processes:\n        ID: ${pid}, image: C:\\Program Files\\Mendix\\11.13.0\\modeler\\studiopro.exe\n    URL groups:\n            Registered URLs:\n                HTTP://LOCALHOST:${port}/MCP/\n\n`;
    const windows = (cmd, args) => cmd === "netsh" ? queue(OTHER, w.other.port) + queue(DEMO, w.demo.port) : cmd === "tasklist" ? `"studiopro.exe","${args[1].match(/\d+/)[0]}","Console","1","900,000 K"\n` : "";
    const ask = (mcpPort) => proveApp({ ...w.project, mcpPort, checkoutDir: w.checkout }, { owner: (port) => portOwner(port, windows), name: (pid) => processName(pid, windows) });
    const wrong = await ask(w.other.port);
    assert.equal(wrong.status, "wrong"); assert.match(wrong.lines.join("\n"), new RegExp(`WRONG port ${w.other.port} is served by Studio Pro pid ${OTHER}.*open in pid ${DEMO}.*another app`));
    assert.equal((await ask(w.demo.port)).status, "proven");
  } finally { w.done(); }
});

test("a session's write is refused, and neither app is sent it: on the busy port, and on the one the app moved to", { timeout: 200000 }, async () => {
  const w = await moved({ identity: { modules: ["Sales"] } });
  try {
    const write = async () => {
      const event = { hook_event_name: "PreToolUse", session_id: "busy", tool_name: "mcp__mendix__ped_update_document", tool_input: { documentType: "Microflows$Microflow", documentName: "Sales.ACT_Save", operations: [] }, cwd: w.ws };
      const r = await run([path.join(ROOT, "hooks", "model-preflight.mjs")], { cwd: w.ws, env: { ...process.env, CLAUDE_PROJECT_DIR: w.ws, CLAUDE_CONFIG_DIR: path.join(w.ws, "config") } }, JSON.stringify(event));
      assert.equal(r.status, 0, r.out); return JSON.parse(r.out).hookSpecificOutput;
    };
    let out = await write();
    assert.equal(out.permissionDecision, "deny"); assert.match(out.permissionDecisionReason, /This connection is not Demo:[\s\S]*WRONG the connection's app has no module Sales/);
    // pointing the session at the port Studio Pro moved to isn't enough: the project's own port has to say the same
    w.connectTo(w.demo.port); out = await write();
    assert.equal(out.permissionDecision, "deny"); assert.match(out.permissionDecisionReason, new RegExp(`connection to port ${w.demo.port}, but .*mcpPort ${w.other.port}`));
    assert.deepEqual([...new Set([...w.other.asked, ...w.demo.asked])], ["list_modules"]);
  } finally { w.done(); }
});
