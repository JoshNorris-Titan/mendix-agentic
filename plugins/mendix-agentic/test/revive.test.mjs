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
    assert.equal(await revive(w.ws, { say: (l) => said.push(l), pause: 0 }), 0);
    assert.deepEqual(said, [`answering: port ${s.port}`]);
  } finally { s.close(); w.done(); }
});

test("nothing on the port and the app not open: a dry run says it would open it, exit 1", async () => {
  const { revive } = await load();
  const port = await freePort();
  const w = workspace(port);
  const said = [];
  try {
    assert.equal(await revive(w.ws, { dryRun: true, say: (l) => said.push(l), pause: 0 }), 1);
    assert.match(said[0], new RegExp(`^not answering: port ${port}`));
    assert.match(said[1], /dry run: Demo\.mpr isn't open in Studio Pro; would open it/);
  } finally { w.done(); }
});

test("a server that accepts and never answers counts as not answering (dry run)", { timeout: 120000 }, async () => {
  const { revive } = await load();
  const s = await server({ hang: true });
  const w = workspace(s.port);
  const said = [];
  try {
    assert.equal(await revive(w.ws, { dryRun: true, say: (l) => said.push(l), pause: 0 }), 1);
    assert.match(said[0], /^not answering: .*timeout/);
  } finally { s.close(); w.done(); }
});

test("no settings: exit 2", async () => {
  const { revive } = await load();
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-revive-"));
  const said = [];
  try { assert.equal(await revive(ws, { say: (l) => said.push(l) }), 2); }
  finally { fs.rmSync(ws, { recursive: true, force: true }); }
});

test("the lock file's pid is read (a BOM too), and only a running studiopro.exe counts as the holder", async () => {
  const { lockPid, isStudioPro } = await load();
  const w = workspace(1, { lock: "﻿" + JSON.stringify({ ProcessId: 4242 }) });
  try {
    assert.equal(lockPid(path.join(w.ws, "main", "Demo.mpr")), 4242);
    assert.equal(lockPid(path.join(w.ws, "main", "Nope.mpr")), null);
  } finally { w.done(); }
  assert.equal(isStudioPro(4242, () => '"studiopro.exe","4242","Console","1","900,000 K"\r\n'), true);
  assert.equal(isStudioPro(4242, () => '"node.exe","4242","Console","1","90,000 K"\r\n'), false);
  assert.equal(isStudioPro(4242, () => "INFO: No tasks are running which match the specified criteria.\r\n"), false);
  assert.equal(isStudioPro(null), false);
});
