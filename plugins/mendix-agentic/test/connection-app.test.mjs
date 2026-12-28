// SPB-304: a session whose connection answers for another app is told before it relies on a read. SPB-309: a Studio Pro
// connection under another name is said at session start, and a late write and a slow after-write check are waited for no
// longer than they may be. Nothing here starts or looks for a Studio Pro: "ours" is this test's own process, and the
// listener table is a stand-in. With real Studio Pros: planning/reviews/spb-304-evidence.
// Run with: node --test plugins/mendix-agentic/test/connection-app.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { connectionApp, KEEP_MS, KEEP_MAX_MS } from "../hooks/connection-app.mjs";
import { unwatchedConnections } from "../hooks/lib.mjs";
import { unwatchedNote } from "../hooks/session-start.mjs";
import { settleMpr } from "../lib/mpr-settle.mjs";
import { portListener } from "../skills/open-studio-pro/scripts/launch.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), win = process.platform === "win32";
const OURS = process.pid, OTHER = 41002, PORT = 7801;
function workspace({ port = PORT, version = "11.13.0", open = true } = {}) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-conn-")), app = path.join(ws, "app"), mpr = path.join(app, "Demo.mpr"), lock = `${mpr}.lock`;
  fs.mkdirSync(path.join(ws, ".claude", "state"), { recursive: true }); fs.mkdirSync(app); fs.writeFileSync(mpr, "");
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "Demo", checkout: "app", mpr: "Demo.mpr", mcpPort: port, studioProVersion: version }));
  if (open) fs.writeFileSync(lock, JSON.stringify({ ProcessId: OURS }));
  return { ws, app, mpr, lock, done: () => fs.rmSync(ws, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) };
}
const asks = (table, extra = {}) => { const o = { asked: 0, table: () => (o.asked++, typeof table === "function" ? table() : table), name: () => "studiopro.exe", ...extra }; return o; };

test("which app answers a read: its own says nothing, another is refused with where this app answers, and what can't be told is a note", async () => {
  const w = workspace();
  try {
    const says = async (table, extra) => { fs.rmSync(path.join(w.ws, ".claude", "state", "connection-app.json"), { force: true }); return connectionApp(w.ws, asks(table, extra)); };
    assert.equal(await says({ [OURS]: [PORT], [OTHER]: [7802] }), null);
    // 11.12: the second Studio Pro serves nothing. 11.13 and later: it can have moved to a port of its own
    const none = await says({ [OTHER]: [PORT] }), moved = await says({ [OTHER]: [PORT], [OURS]: [50123] });
    for (const r of [none, moved]) { assert.equal(r.decision, "deny"); assert.match(r.reason, new RegExp(`^BLOCKED: this connection is another app, not Demo\\. Port ${PORT} is served by Studio Pro pid ${OTHER}`)); assert.match(r.reason, /Nothing was read or changed.*read it again/); }
    assert.match(none.reason, new RegExp(`Demo is open in pid ${OURS}, which serves no connection`)); assert.match(moved.reason, new RegExp(`Demo is open in pid ${OURS}, which answers on port 50123 instead`));
    // both on it: which of them answers isn't known
    assert.match((await says({ [OTHER]: [PORT], [OURS]: [PORT] })).reason, /is on that port too, so either can answer/);
    for (const t of [null, {}, { [OURS]: [50123] }]) { const r = await says(t); assert.equal(r.decision, undefined); assert.match(r.context, /isn't proven: /); }
    assert.match((await says({ [OTHER]: [PORT] }, { name: () => "node.exe" })).context, new RegExp(`no Studio Pro serves port ${PORT}`));
    // this app closed, or its Studio Pro ended and left the lock
    assert.match((await says({ [OTHER]: [PORT] }, { alive: () => false })).reason, /Demo isn't open in Studio Pro/); fs.rmSync(w.lock); assert.match((await says({ [OTHER]: [PORT] })).reason, /Demo isn't open in Studio Pro/);
  } finally { w.done(); }
});

test("which app answers a read: asked once a minute for one Studio Pro and port, less often where the table is slow, and at once when either changes; another app is asked every time", async () => {
  const w = workspace(); let t = 1e12;
  try {
    const o = asks({ [OURS]: [PORT] }, { now: () => t }), read = () => connectionApp(w.ws, o);
    for (let i = 0; i < 5; i++) assert.equal(await read(), null); assert.equal(o.asked, 1);
    t += KEEP_MS + 1; await read(); assert.equal(o.asked, 2); t -= 5000; await read(); assert.equal(o.asked, 3, "the clock was put back");
    fs.writeFileSync(path.join(w.ws, ".mcp.json"), JSON.stringify({ mcpServers: { mendix: { url: "http://localhost:7809/mcp" } } }));
    assert.match((await read()).context, /port 7809/); assert.equal(o.asked, 4, "the port the session really uses"); assert.equal(await read(), null, "a note is said once"); fs.rmSync(path.join(w.ws, ".mcp.json"));
    // 25 s to read, as on studio-box-1 once: kept for 20 times that; never over 10 minutes
    const slow = asks(() => { t += 25000; return { [OURS]: [PORT] }; }, { now: () => t }); await connectionApp(w.ws, slow); t += 8 * 60000; await connectionApp(w.ws, slow); assert.equal(slow.asked, 1); t += KEEP_MAX_MS; await connectionApp(w.ws, slow); assert.equal(slow.asked, 2);
    t += KEEP_MAX_MS; const bad = asks({ [OTHER]: [PORT] }, { now: () => t }); for (let i = 0; i < 3; i++) assert.equal((await connectionApp(w.ws, bad)).decision, "deny"); assert.equal(bad.asked, 3);
    await connectionApp(w.ws, o); assert.equal(await connectionApp(w.ws, asks(null, { now: () => t })), null, "kept"); assert.equal((await connectionApp(w.ws, asks({ [OTHER]: [PORT] }, { now: () => t, alive: () => false }))).decision, "deny", "its Studio Pro ended: what was kept is worth nothing");
  } finally { w.done(); }
});

test("the hook runs on every connection call, reads included, and is quiet outside a suite workspace", () => {
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, "hooks", "hooks.json"), "utf8")).hooks.PreToolUse, g = cfg.find((x) => x.hooks.some((h) => /connection-app\.mjs/.test(h.command)));
  for (const t of ["list_modules", "ped_read_document", "pg_read_page", "lisp_run_script", "read_file", "ped_update_document"]) assert.ok(new RegExp(g.matcher).test(`mcp__mendix__${t}`), t);
  assert.equal(g.hooks[0].timeout, 30);
  const run = (cwd, tool = "mcp__mendix__list_modules") => { const r = spawnSync(process.execPath, [path.join(ROOT, "hooks", "connection-app.mjs")], { cwd, env: { ...process.env, CLAUDE_PROJECT_DIR: cwd, CLAUDE_CONFIG_DIR: cwd }, encoding: "utf8", input: JSON.stringify({ tool_name: tool, tool_use_id: "r1", tool_input: {} }) }); assert.equal(r.status, 0, r.stderr); return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput : null; };
  const none = fs.mkdtempSync(path.join(os.tmpdir(), "mx-conn-none-")), w = workspace({ port: 1023 });
  try {
    assert.equal(run(none), null); assert.equal(fs.existsSync(path.join(none, ".claude")), false); assert.equal(run(w.ws, "Read"), null);
    if (win) { const h = run(w.ws); assert.equal(h.permissionDecision, undefined); assert.match(h.additionalContext, /isn't proven/); assert.equal(run(w.ws), null); }
  } finally { fs.rmSync(none, { recursive: true, force: true }); w.done(); }
});

test("the launcher's port check sees a listener that is on IPv6 only", { skip: !win }, async (t) => {
  const s = net.createServer(); await new Promise((r) => { s.once("error", r); s.listen({ port: 0, host: "::1", ipv6Only: true }, r); });
  if (!s.address()) return t.skip("no IPv6 on this machine");
  try { assert.equal(portListener(s.address().port), process.pid); } finally { s.close(); }
});

test("session start: a Studio Pro connection under another name is named, from each place one can be set; others aren't", async () => {
  const w = workspace(), home = path.join(w.ws, "home"); fs.mkdirSync(home);
  const http_ = (port, p = "mcp") => ({ type: "http", url: `http://localhost:${port}/${p}` }), project = { mcpPort: PORT };
  const set = (mcp, user = {}) => { fs.writeFileSync(path.join(w.ws, ".mcp.json"), JSON.stringify({ mcpServers: mcp })); fs.writeFileSync(path.join(home, ".claude.json"), JSON.stringify(user)); };
  const names = async (ask = async () => null) => (await unwatchedConnections(w.ws, project, { home, ask })).map((s) => s.name).join();
  try {
    set({ mendix: http_(PORT) }); assert.equal(await names(), ""); assert.equal(await unwatchedNote(w.ws, project, { home, ask: async () => null }), null);
    set({ mendix: http_(PORT), "mendix-studio-pro": http_(7999), app: http_(PORT), docs: { url: "https://docs.mendix.com/mcp" }, other: http_(7000), "mendix-runtime": http_(8080, "api") }); assert.equal(await names(), "mendix-studio-pro,app");
    assert.equal(await names(async (p) => (p === 7000 ? "mendix-studio-pro" : null)), "mendix-studio-pro,app,other", "it says itself that it is Studio Pro");
    const note = await unwatchedNote(w.ws, project, { home, ask: async () => null }); assert.match(note, /"mendix-studio-pro" \(port 7999, in \.mcp\.json\).*watches only the connection named "mendix".*mcp__mendix-studio-pro__\*/);
    set({}, { mcpServers: { "Studio Pro": http_(7999) }, projects: { [w.ws]: { mcpServers: { sp: { command: "npx", args: ["mcp-remote", `http://127.0.0.1:${PORT}/mcp`] } } } } }); assert.equal(await names(), "sp,Studio Pro");
    set({ "mendix-studio-pro": http_(7999) }, { projects: { [w.ws]: { disabledMcpServers: ["mendix-studio-pro"] } } }); assert.equal(await names(), "", "switched off for this project");
    set({ "mendix-studio-pro": http_(PORT) });
    const r = spawnSync(process.execPath, [path.join(ROOT, "hooks", "session-start.mjs")], { cwd: w.ws, env: { ...process.env, CLAUDE_PROJECT_DIR: w.ws, CLAUDE_CONFIG_DIR: home }, encoding: "utf8", input: JSON.stringify({ hook_event_name: "SessionStart" }) });
    assert.match(r.stdout, /WARNING: "mendix-studio-pro" \(port 7801, in \.mcp\.json\) also connects this session/);
  } finally { w.done(); }
});

test("settling: a write sent a moment ago that isn't on disk yet is waited for; with none under way, or on a version that doesn't save by itself, it takes no longer", { timeout: 60000 }, async () => {
  const w = workspace({ version: "11.16.0" }), unit = path.join(w.app, "mprcontents", "ab", "cd", "x.mxunit"), ledger = path.join(w.ws, ".claude", "state", "ledger.json");
  const old = (f) => fs.utimesSync(f, new Date(Date.now() - 60000), new Date(Date.now() - 60000)), wrote = (ago, extra = {}) => fs.writeFileSync(ledger, JSON.stringify({ writes: [{ at: Date.now() - ago, name: "Main.ACT", ...extra }] }));
  const took = async (o) => { const t0 = Date.now(); await settleMpr(w.mpr, { stillMs: 1500, ...o }); return Date.now() - t0; };
  try {
    fs.mkdirSync(path.dirname(unit), { recursive: true }); fs.writeFileSync(unit, "1"); old(unit); old(w.mpr);
    const plain = await took(); assert.ok(plain < 3500, `${plain}`);
    // it lands in a unit file only, 4 s on: past the 1.5 s that would have been still
    wrote(0); setTimeout(() => fs.writeFileSync(unit, "2"), 4000); const late = await took(); assert.equal(fs.readFileSync(unit, "utf8"), "2"); assert.ok(late >= 5400 && late < 9000, `${late}`);
    // landed already; sent long ago; never sent; and one that changes nothing on disk ends at its limit
    assert.ok(await took() < 3500, "it is on disk"); old(unit); wrote(30000); assert.ok(await took() < 3500, "long ago"); wrote(0, { failed: true }); assert.ok(await took() < 3500, "refused");
    wrote(0); const nothing = await took({ lateMs: 4000 }); assert.ok(nothing >= 3900 && nothing < 6500, `${nothing}`);
    wrote(0); assert.ok(await took({ maxMs: 2000 }) < 3500, "maxMs still ends it");
    const f = path.join(w.ws, ".claude", "mendix-project.json"); fs.writeFileSync(f, fs.readFileSync(f, "utf8").replace("11.16.0", "11.12.2")); wrote(0); assert.ok(await took() < 3500, "it waits for a save, not for time");
    await assert.rejects(settleMpr(path.join(w.app, "None.mpr")), /ENOENT/);
  } finally { w.done(); }
});

test("after a write: a Studio Pro that takes the call and never answers can't hold the hook past its time (each of these four checks could wait 13 s), however many checks the script had", { timeout: 60000 }, async () => {
  const held = [], server = http.createServer((req) => { held.push(req); }); await new Promise((r) => server.listen(0, r));
  const w = workspace({ version: "11.17.0", port: server.address().port }), state = path.join(w.ws, ".claude", "state"), MF = "Microflows$Microflow";
  try {
    const now = Date.now(), names = ["Main.A", "Main.B", "Main.C", "Main.D"], entry = (n) => ({ name: n, type: MF, firstAt: now, lastAt: now, toolUseIds: [] });
    fs.writeFileSync(path.join(state, "ledger.json"), JSON.stringify({ pending: Object.fromEntries(names.map((n) => [n.toLowerCase(), entry(n)])), parked: {}, writes: names.map((name) => ({ at: now, name })) }));
    fs.writeFileSync(path.join(state, "last-check.json"), JSON.stringify({ [`${OURS}@${Math.round(fs.statSync(w.lock).mtimeMs)}`]: { steady: true, seenAt: now } }));
    const event = { hook_event_name: "PostToolUse", tool_name: "mcp__mendix__lisp_run_script", tool_input: { script: names.map((n) => `(check-errors :type ${MF} :document ${n})`).join("\n") }, tool_response: [{ type: "text", text: `(${names.map(() => '"No problems found"').join(" ")})` }] };
    const t0 = Date.now(), out = await new Promise((resolve) => { const p = spawn(process.execPath, [path.join(ROOT, "hooks", "after-tool.mjs")], { cwd: w.ws, env: { ...process.env, CLAUDE_PROJECT_DIR: w.ws, CLAUDE_CONFIG_DIR: w.ws, MENDIX_AFTER_TOOL_TEST_MS: "7000", NODE_TEST_CONTEXT: "child-v8" } }); let s = ""; p.stdout.on("data", (d) => (s += d)); p.on("close", () => resolve(s)); p.stdin.end(JSON.stringify(event)); });
    const ms = Date.now() - t0; assert.ok(ms < 20000, `${ms} ms`); assert.ok(held.length >= 1, "it did ask"); assert.match(out, /clears nothing/);
    assert.equal(Object.keys(JSON.parse(fs.readFileSync(path.join(state, "ledger.json"), "utf8")).pending).length, 4);
  } finally { server.closeAllConnections(); server.close(); w.done(); }
});
