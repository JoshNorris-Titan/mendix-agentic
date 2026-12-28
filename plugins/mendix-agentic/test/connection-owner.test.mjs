// SPB-300: lib/connection-owner.mjs, whose Studio Pro answers on the port, asked before a script commits or pushes over it
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { standInOwner } from "./fixtures/stand-in-owner.mjs";
import { fileURLToPath } from "node:url";
import { BY_HAND, whoServes } from "../lib/connection-owner.mjs";
import { versionControlCall } from "../lib/mcp-rpc.mjs";
import { open } from "../lib/vc-connection.mjs";
const PLUGIN = fileURLToPath(new URL("..", import.meta.url));

test("whoServes: its own only when the lock file's Studio Pro, and no other, serves the port; another is named; the rest isn't known", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "owner-")), mpr = path.join(dir, "App.mpr"); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const NAMES = { 10: "studiopro.exe", 20: "studiopro.exe", 30: "node.exe" }, ask = (ports, o = {}) => whoServes(7800, mpr, { table: () => ports, listener: () => null, name: (p) => NAMES[p] ?? null, alive: (p) => p !== 99, title: () => "Other app", ...o });
  assert.match(ask({ 20: [7800] }).why, /App\.mpr\.lock names no running Studio Pro/, "no lock file: not known, the window says so");
  const lock = (pid) => fs.writeFileSync(`${mpr}.lock`, JSON.stringify({ ProcessId: pid })); lock(99); assert.equal(ask({ 20: [7800] }).is, "unknown", "one that ended");
  lock(10); assert.deepEqual(ask({ 10: [7800], 20: [7801] }), { is: "own", pid: 10 });
  const other = ask({ 10: [7801], 20: [7800] }); assert.equal(other.is, "other"); assert.match(other.text, /port 7800 is served by another Studio Pro \(pid 20, "Other app"\), not by the one that has App\.mpr open \(pid 10\)\. Close both/);
  assert.match(ask({ 10: [7800], 20: [7800] }).text, /which is on that port too/, "either can answer");
  assert.equal(ask(null).is, "unknown", "Windows didn't say in time"); assert.equal(ask({}).is, "unknown"); assert.equal(ask({ 30: [7800] }).is, "unknown", "no Studio Pro"); assert.equal(ask({ 40: [7800] }).is, "unknown", "a name that can't be read");
  assert.equal(ask({}, { listener: () => 10 }).is, "own", "one that listens by itself"); assert.equal(whoServes(7800, null).is, "unknown"); assert.equal(whoServes(null, mpr).is, "unknown");
});

test("open: another app's or an unproven one is never sent anything, whenever the port changes hands", async (t) => {
  const http = await import("node:http"), sent = [], srv = http.createServer((q, r) => { let b = ""; q.on("data", (d) => (b += d)).on("end", () => { const m = JSON.parse(b), n = m.params?.name; if (m.id === undefined) return r.writeHead(202).end();
    if (n === "execute_handler" || n === "read_file") sent.push(m.params.arguments.name ?? n);
    const text = n === "query_handlers" ? JSON.stringify({ handlers: [{ name: "vc_commit" }, { name: "vc_push" }] }) : m.params?.arguments?.name === "vc_commit" ? "Committed successfully." : n === "read_file" ? "{}" : "Push succeeded.";
    r.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id: m.id, result: m.method === "initialize" ? { serverInfo: { version: "11.17.0" } } : m.method === "tools/list" ? { tools: [{ name: "execute_handler" }, { name: "query_handlers" }] } : { content: [{ type: "text", text }] } })); }); });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok)); t.after(() => { srv.close(); srv.closeAllConnections(); });
  const at = async (...who) => { const warned = [], order = [], c = await open(srv.address().port, { mpr: "C:/a/App.mpr", signIn: () => (order.push("look"), { state: "absent", windows: [] }), decline: () => ({ go() {}, end: async () => (order.push("end"), 0) }), warn: (m) => warned.push(m), owner: () => { order.push("who"); const is = who.length > 1 ? who.shift() : who[0]; return { is, text: "port 1 is served by another Studio Pro (pid 9)", why: "x" }; } }); return { c, warned, order }; };
  const other = await at("other"); assert.match(other.c.otherApp, /another Studio Pro \(pid 9\)/); for (const r of [await other.c.commit("m"), await other.c.push()]) assert.deepEqual([r.ok, r.otherApp], [false, true]); assert.equal(await other.c.changes(), null);
  const none = await at("unknown"); assert.equal(none.c, null); assert.match(none.warned[0], /connection isn't used: it isn't proven to be this app's/); assert.deepEqual(sent, []);
  const swapped = await at("own", "other"); const r = await swapped.c.commit("m"); assert.equal(r.otherApp, true); assert.match(r.text, /The commit wasn't sent$/); assert.deepEqual(swapped.order, ["who", "look", "who", "end"], "asked after the look, and the Sign In helper is ended"); assert.deepEqual(sent, []);
  const later = await at("own", "own", "unknown"); assert.equal((await later.c.commit("m")).ok, true); const p = await later.c.push(); assert.equal(p.unproven, true); assert.equal(p.ok, false); assert.deepEqual(sent, ["vc_commit"]);
});

test("the raw callers refuse a commit or push: they know a port, not an app", () => {
  assert.equal(versionControlCall("ped_check_errors", {}), ""); assert.equal(versionControlCall("execute_handler", { name: "find_text_usages" }), "");
  for (const f of ["skills/autonomous/scripts/mcp-call.mjs", "skills/studio-pro-authoring/scripts/mcp-call.mjs"]) for (const name of ["vc_commit", " VC_push"]) {
    const r = spawnSync("node", [path.join(PLUGIN, f), "9", "execute_handler", JSON.stringify({ name })], { encoding: "utf8" }); assert.notEqual(r.status, 0); assert.match(r.stdout + r.stderr, /REFUSED: a commit or push goes through vc\.mjs/, f);
  }
});

test("whoServes: out of its time is not known, and another app's words say what is left besides closing it", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "owner-")), mpr = path.join(dir, "App.mpr"); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); fs.writeFileSync(`${mpr}.lock`, JSON.stringify({ ProcessId: 10 }));
  const o = { alive: () => true, name: () => "studiopro.exe", title: () => "" }; assert.equal(whoServes(7800, mpr, { ...o, ms: 0, table: () => assert.fail("asked") }).is, "unknown");
  assert.equal(whoServes(7800, mpr, { ...o, ms: 50, table: () => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 80); return { 10: [7800] }; } }).is, "unknown"); assert.match(BY_HAND, /this app's own Studio Pro/);
});

test("app-run.mjs on another app's port: refused, nothing run or asked", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "app-run-")), copy = path.join(root, "suite"), ws = path.join(root, "ws"), asked = []; t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  for (const d of ["lib", "hooks", "skills", ".claude-plugin"]) fs.cpSync(path.join(PLUGIN, d), path.join(copy, d), { recursive: true }); standInOwner(path.join(copy, "lib"));
  const srv = (await import("node:http")).createServer((q, r) => { let b = ""; q.on("data", (d) => (b += d)).on("end", () => { const m = JSON.parse(b); asked.push(m.params?.name ?? m.method); if (m.id === undefined) return r.writeHead(202).end(); r.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id: m.id, result: m.method === "tools/list" ? { tools: [{ name: "execute_handler" }] } : { content: [{ type: "text", text: "{}" }] } })); }); });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok)); t.after(() => { srv.close(); srv.closeAllConnections(); });
  fs.mkdirSync(path.join(ws, ".claude"), { recursive: true }); fs.mkdirSync(path.join(ws, "main")); fs.writeFileSync(path.join(ws, "main/App.mpr"), ""); fs.writeFileSync(path.join(ws, "owners"), "other");
  fs.writeFileSync(path.join(ws, ".claude/mendix-project.json"), JSON.stringify({ name: "D", checkout: "main", mpr: "App.mpr", mcpPort: srv.address().port, allowRunApp: true }));
  for (const args of [[], ["--restart"], ["--status"]]) {
    const c = spawn(process.execPath, [path.join(copy, "skills/studio-pro-authoring/scripts/app-run.mjs"), ...args], { cwd: ws, env: { ...process.env, CLAUDE_PROJECT_DIR: ws, MX_TEST_OWNERS: path.join(ws, "owners") } }); let out = ""; c.stdout.on("data", (d) => (out += d)); c.stderr.on("data", (d) => (out += d));
    const code = await new Promise((ok) => c.on("close", ok)); assert.equal(code, 2, out); assert.match(out, /^ANOTHER APP: port 1 is served by another Studio Pro \(pid 9\)\. Nothing was run or stopped\./);
  }
  assert.deepEqual([...new Set(asked)], ["initialize", "notifications/initialized"]);
});

test("app-run.mjs stops at another app's Studio Pro before it asks it for anything but its tools", () => {
  const s = fs.readFileSync(path.join(PLUGIN, "skills/studio-pro-authoring/scripts/app-run.mjs"), "utf8"); const at = s.indexOf('if (served.is === "other") stop(2, `ANOTHER APP:'); assert.ok(at > 0 && at < s.indexOf('await tool("query_handlers"') && at < s.indexOf('app("'));
});
