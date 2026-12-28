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
import { connectionApp, KEEP_MS, KEEP_MAX_MS, SPARE_MS } from "../hooks/connection-app.mjs";
import { answer, liveWrites, loadSent, recordRefused, recordSent, unwatchedConnections } from "../hooks/lib.mjs";
import { unwatchedNote } from "../hooks/session-start.mjs";
import { MAX_MS, settleMpr } from "../lib/mpr-settle.mjs";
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
    assert.match((await read()).context, /port 7809/); assert.equal(o.asked, 4, "the port the session really uses"); assert.match((await read()).context, /port 7809/); assert.equal(o.asked, 5, "a note is no answer to keep"); fs.rmSync(path.join(w.ws, ".mcp.json"));
    // 25 s to read, as on studio-box-1 once: kept for 20 times that; never over 10 minutes
    const slow = asks(() => { t += 25000; return { [OURS]: [PORT] }; }, { now: () => t }); await connectionApp(w.ws, slow); t += 8 * 60000; await connectionApp(w.ws, slow); assert.equal(slow.asked, 1); t += KEEP_MAX_MS; await connectionApp(w.ws, slow); assert.equal(slow.asked, 2);
    t += KEEP_MAX_MS; const bad = asks({ [OTHER]: [PORT] }, { now: () => t }); for (let i = 0; i < 3; i++) assert.equal((await connectionApp(w.ws, bad)).decision, "deny"); assert.equal(bad.asked, 3);
    await connectionApp(w.ws, o); assert.equal(await connectionApp(w.ws, asks(null, { now: () => t })), null, "kept"); assert.equal((await connectionApp(w.ws, asks({ [OTHER]: [PORT] }, { now: () => t, alive: () => false }))).decision, "deny", "its Studio Pro ended: what was kept is worth nothing");
  } finally { w.done(); }
});

test("which app answers a read: what isn't known is never kept as proven: another app that takes the port next is refused, and each session and subagent gets the note itself", async () => {
  const w = workspace(); let t = 1e12; const now = () => t, bad = { [OTHER]: [PORT] };
  try {
    for (const [table, extra] of [[{}, {}], [null, {}], [bad, { name: () => null }]]) { // nobody on it; the table, then tasklist, not answering
      const r = await connectionApp(w.ws, asks(table, { now, ...extra })); assert.equal(r.decision, undefined); assert.equal((await connectionApp(w.ws, asks(bad, { now }))).decision, "deny");
      if (extra.name) { assert.match(r.context, new RegExp(`didn't say in time what program serves port ${PORT} \\(pid ${OTHER}\\)`)); assert.doesNotMatch(r.context, /no Studio Pro serves/); }
    }
    const from = async (who, table = {}) => (await connectionApp(w.ws, asks(table, { now, who })))?.context ?? null;
    assert.ok(await from("s1")); assert.equal(await from("s1"), null, "said to this one"); assert.ok(await from("s2")); assert.ok(await from("s1/agent")); assert.match(await from("s1", null), /in time/, "another reason"); t += KEEP_MS; assert.ok(await from("s2"), "a minute on");
    // slow to ask: Windows is left alone for a few seconds, and each session still gets the note; then it is asked again
    const slow = asks(() => { t += 15000; return null; }, { now }); for (const who of ["s3", "s4"]) assert.ok((await connectionApp(w.ws, { ...slow, who, table: slow.table })).context); assert.equal(slow.asked, 1);
    t += SPARE_MS; let ms = 0; const again = (got) => connectionApp(w.ws, asks(null, { now, table: (m) => { ms = m; return got; } })); assert.equal((await again(bad)).decision, "deny"); assert.equal(ms, 5000, "a slow table isn't waited for as long again");
    t += 2 * 60000; assert.equal((await again(bad)).decision, "deny"); assert.equal(ms, 15000, "two minutes on it is");
  } finally { w.done(); }
});

test("which app answers a read: an answer is for the port the session's own account uses, not for every account in the workspace", async () => {
  const w = workspace(), was = process.env.CLAUDE_CONFIG_DIR, table = { [OURS]: [PORT], [OTHER]: [7999] };
  const as = async (home, port) => { const h = path.join(w.ws, home); fs.mkdirSync(h, { recursive: true }); fs.writeFileSync(path.join(h, ".claude.json"), JSON.stringify(port ? { projects: { [w.ws]: { mcpServers: { mendix: { url: `http://localhost:${port}/mcp` } } } } } : {})); process.env.CLAUDE_CONFIG_DIR = h; return connectionApp(w.ws, asks(table)); };
  try { assert.equal(await as("one"), null); assert.match((await as("two", 7999)).reason, /Port 7999 is served by/); assert.equal(await as("one"), null); }
  finally { if (was === undefined) delete process.env.CLAUDE_CONFIG_DIR; else process.env.CLAUDE_CONFIG_DIR = was; w.done(); }
});

test("which app answers a read: a refusal on a port drops what was proven for it, for every account; and a proof is for the Studio Pro the lock names and the settings as they were", async () => {
  const w = workspace(), was = process.env.CLAUDE_CONFIG_DIR, f = path.join(w.ws, ".claude", "mendix-project.json"), good = { [OURS]: [PORT] }, bad = { [OTHER]: [PORT] };
  const as = (home, table, extra = {}) => { const h = path.join(w.ws, home); fs.mkdirSync(h, { recursive: true }); fs.writeFileSync(path.join(h, ".claude.json"), JSON.stringify({ mcpServers: { mendix: { url: `http://localhost:${PORT}/mcp` } } })); process.env.CLAUDE_CONFIG_DIR = h; return connectionApp(w.ws, asks(table, { alive: () => true, ...extra })); };
  try {
    assert.equal(await as("one", good), null); assert.equal((await as("two", bad)).decision, "deny"); assert.equal((await as("one", bad))?.decision, "deny", "the other account's proof went too");
    assert.equal(await as("one", good), null); assert.equal(await as("one", bad), null, "kept"); fs.writeFileSync(w.lock, JSON.stringify({ ProcessId: 41003 })); assert.equal((await as("one", bad))?.decision, "deny", "another Studio Pro has the app now"); fs.writeFileSync(w.lock, JSON.stringify({ ProcessId: OURS }));
    assert.equal(await as("one", good), null); fs.writeFileSync(f, `${fs.readFileSync(f, "utf8")}\n`); assert.equal((await as("one", bad))?.decision, "deny", "the project's settings changed");
  } finally { if (was === undefined) delete process.env.CLAUDE_CONFIG_DIR; else process.env.CLAUDE_CONFIG_DIR = was; w.done(); }
});

test("which app answers a read: a session in a second checkout inside the workspace is compared with that one's own Studio Pro", async () => {
  const w = workspace(), two = path.join(w.ws, "demo2"), good = { [OURS]: [PORT], [OTHER]: [7802] }, o = (t) => asks(t, { alive: () => true });
  try {
    fs.mkdirSync(path.join(two, "theme"), { recursive: true }); fs.mkdirSync(path.join(two, ".git")); fs.writeFileSync(path.join(two, "D.mpr"), ""); fs.writeFileSync(path.join(two, "D.mpr.lock"), JSON.stringify({ ProcessId: OTHER })); fs.writeFileSync(path.join(two, ".mcp.json"), JSON.stringify({ mcpServers: { mendix: { url: "http://localhost:7802/mcp" } } }));
    for (const d of [two, path.join(two, "theme")]) { assert.equal(await connectionApp(d, o(good)), null); assert.equal(await connectionApp(w.ws, o(good)), null); }
    fs.rmSync(path.join(w.ws, ".claude", "state", "connection-app.json")); const r = await connectionApp(two, o({ [OURS]: [7802, PORT] })); assert.equal(r?.decision, "deny"); assert.match(r.reason, /not the app in .*demo2\. Port 7802/);
  } finally { w.done(); }
});

test("which app answers a read: a lock file being written is read again, one that can't be read is a note, and none at all is a refusal that says so", async () => {
  const w = workspace(), good = asks({ [OURS]: [PORT] });
  // on a busy machine a virus scan can hold a file just written for a moment
  const retry = (f) => { for (let i = 0; ; i++) try { return f(); } catch (e) { if (i === 20 || !/EPERM|EBUSY|EACCES/.test(e.code)) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20); } }, put = (t) => retry(() => fs.writeFileSync(w.lock, t));
  try {
    put(""); setTimeout(() => put(JSON.stringify({ ProcessId: OURS })), 150); assert.equal(await connectionApp(w.ws, good), null);
    put('{"Proc'); const r = await connectionApp(w.ws, good); assert.equal(r.decision, undefined); assert.match(r.context, /Demo\.mpr\.lock\) can't be read/);
    retry(() => fs.rmSync(w.lock)); for (let i = 0; i < 40 && fs.existsSync(w.lock); i++) await new Promise((r) => setTimeout(r, 50)); assert.match((await connectionApp(w.ws, good)).reason, /which nothing shows to have .* open; Demo isn't open in Studio Pro, or its lock file was taken away/);
  } finally { w.done(); }
});

// Windows' answers, in the hook's own process: STUB_PID serves the port, as a Studio Pro; STUB_THROW: loading the reader fails
const STUB = `const cp=require("node:child_process"),{syncBuiltinESMExports}=require("node:module"),real=cp.execFileSync;
cp.execFileSync=(c,a,o)=>c==="netsh"?"Request queue name: x\\n    Processes:\\n        ID: "+process.env.STUB_PID+", image: C:\\\\x\\\\studiopro.exe\\n    Registered URLs:\\n        HTTP://LOCALHOST:${PORT}/MCP/\\n":c==="tasklist"?'"studiopro.exe","'+a[1].split(" ").pop()+'","x"\\r\\n':real(c,a,o);syncBuiltinESMExports();`;
test("the hook as Claude Code runs it: another app is refused and logged, in a folder inside the workspace too; the session is told once; its own failure is a note", { skip: !win }, () => {
  const w = workspace(), sub = path.join(w.app, "theme"), stub = path.join(w.ws, "stub.cjs"), state = path.join(w.ws, ".claude", "state"); fs.mkdirSync(sub); fs.writeFileSync(stub, STUB);
  const run = (pid, { cwd = w.ws, session = "s1", tool = "list_modules", id = "r1", input = {} } = {}) => { const r = spawnSync(process.execPath, ["--require", stub, path.join(ROOT, "hooks", "connection-app.mjs")], { cwd, env: { ...process.env, STUB_PID: String(pid), CLAUDE_PROJECT_DIR: cwd, CLAUDE_CONFIG_DIR: w.ws }, encoding: "utf8", input: JSON.stringify({ hook_event_name: "PreToolUse", session_id: session, tool_name: `mcp__mendix__${tool}`, tool_use_id: id, tool_input: input }) }); assert.equal(r.status, 0, r.stderr); return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput : null; };
  const refused = () => { try { return fs.readFileSync(path.join(state, "refused.log"), "utf8"); } catch { return ""; } };
  try {
    for (const cwd of [w.ws, sub]) { const r = run(OTHER, { cwd }); assert.equal(r.permissionDecision, "deny"); assert.match(r.permissionDecisionReason, new RegExp(`Port ${PORT} is served by Studio Pro pid ${OTHER}`)); } assert.equal(fs.existsSync(path.join(sub, ".claude")), false);
    assert.equal(refused(), "", "a read isn't in the ledger"); run(OTHER, { tool: "ped_update_document", id: "w1", input: { documentName: "Main.A" } }); assert.equal(refused(), "w1\n"); assert.match(fs.readFileSync(path.join(state, "failures.json"), "utf8"), /this connection is another app/);
    assert.equal(run(OURS), null); fs.writeFileSync(w.lock, "{"); fs.rmSync(path.join(state, "connection-app.json"));
    assert.match(run(OURS).additionalContext, /can't be read/); assert.equal(run(OURS), null, "told already"); assert.match(run(OURS, { session: "s2" }).additionalContext, /can't be read/);
    fs.writeFileSync(stub, `${STUB}process.uptime=()=>{throw new Error("broken here")};`); assert.match(run(OURS).additionalContext, /check of which app this connection answers for failed \(broken here\)/);
  } finally { w.done(); }
});

test("refused calls: the log stays bounded, and the newest are kept", () => {
  const w = workspace(), f = path.join(w.ws, ".claude", "state", "refused.log"), id = (i) => `toolu_${String(i).padStart(30, "0")}`;
  try {
    fs.writeFileSync(f, Array.from({ length: 7000 }, (_, i) => `${id(i)}\n`).join("")); recordRefused(w.ws, "last"); const l = fs.readFileSync(f, "utf8").trim().split("\n"); assert.equal(l.length, 2001); assert.equal(l.at(-1), "last"); assert.equal(l.at(-2), id(6999));
    assert.deepEqual(liveWrites(w.ws, { writes: [{ toolUseId: "last" }, { toolUseId: "sent" }] }).map((x) => x.toolUseId), ["sent"]);
  } finally { w.done(); }
});

test("which app answers a read: every step comes off one limit, under the hook's 30 s, and what there was no time for is a note", async () => {
  const w = workspace(); let t = 1e12; const now = () => t;
  try {
    const run = async (table, name, by) => { fs.rmSync(path.join(w.ws, ".claude", "state", "connection-app.json"), { force: true }); const t0 = t, r = await connectionApp(w.ws, asks(() => { t += table; return { [OTHER]: [PORT] }; }, { now, name: () => { t += name; return "studiopro.exe"; }, ...(by ? { by: t + by } : {}) })); return [r, t - t0]; };
    const [refused, took] = await run(14900, 7900); assert.equal(refused.decision, "deny"); assert.ok(took < 25000, `${took}`);
    const [note, short] = await run(14900, 7900, 16000); assert.equal(note.decision, undefined); assert.match(note.context, /in time/); assert.ok(short < 16000, `${short}`);
    const [none, zero] = await run(14900, 7900, 2000); assert.match(none.context, /in time/); assert.equal(zero, 0, "nothing is asked that there is no time for");
  } finally { w.done(); }
});

test("which app answers a read: a session in a folder inside the workspace is checked too; one through a junction, or with its checkout in a git worktree, isn't refused", async () => {
  const w = workspace(), sub = path.join(w.app, "theme"), link = `${w.ws}-link`, git = (...a) => { const r = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "core.autocrlf=false", ...a], { cwd: w.app, encoding: "utf8" }); assert.equal(r.status, 0, r.stderr); };
  const good = { [OURS]: [PORT], [OTHER]: [7999] }, bad = { [OTHER]: [PORT] }, was = process.env.CLAUDE_CONFIG_DIR, f = path.join(w.ws, ".claude", "mendix-project.json"), set = (o) => fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, "utf8")), ...o }));
  try {
    fs.mkdirSync(sub); assert.equal((await connectionApp(sub, asks(bad)))?.decision, "deny"); assert.equal(await connectionApp(sub, asks(good)), null); assert.equal(fs.existsSync(path.join(sub, ".claude")), false);
    // the account's entry names the folder itself, the session came through the junction: its port is that entry's
    fs.symlinkSync(w.ws, link, "junction"); set({ mcpPort: 7999 }); process.env.CLAUDE_CONFIG_DIR = w.ws; fs.writeFileSync(path.join(w.ws, ".claude.json"), JSON.stringify({ projects: { [fs.realpathSync.native(w.ws)]: { mcpServers: { mendix: { url: `http://localhost:${PORT}/mcp` } } } } }));
    assert.equal(await connectionApp(link, asks(good)), null); assert.equal((await connectionApp(link, asks(bad, { alive: () => false }))).decision, "deny");
    // the checkout is a git worktree, or a junction to it
    git("init", "-q"); git("add", "Demo.mpr"); git("commit", "-qm", "a"); git("worktree", "add", "-q", path.join(w.ws, "ticket"), "-b", "ticket"); fs.writeFileSync(path.join(w.ws, "ticket", "Demo.mpr.lock"), JSON.stringify({ ProcessId: OURS })); fs.rmSync(w.lock);
    set({ checkout: "ticket" }); assert.equal(await connectionApp(w.ws, asks(good)), null); fs.symlinkSync(path.join(w.ws, "ticket"), path.join(w.ws, "by-link"), "junction"); set({ checkout: "by-link" }); assert.equal(await connectionApp(w.ws, asks(good)), null);
    // a worktree of the workspace has the settings but not the app: there is nothing to compare with
    set({ checkout: "not-here" }); const r = await connectionApp(w.ws, asks(good)); assert.equal(r.decision, undefined); assert.match(r.context, /own checkout isn't at .*not-here/);
  } finally { if (was === undefined) delete process.env.CLAUDE_CONFIG_DIR; else process.env.CLAUDE_CONFIG_DIR = was; fs.rmSync(link, { force: true, recursive: false }); w.done(); }
});

test("the hook runs on every connection call, reads included, and is quiet outside a suite workspace", () => {
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, "hooks", "hooks.json"), "utf8")).hooks.PreToolUse, g = cfg.find((x) => x.hooks.some((h) => /connection-app\.mjs/.test(h.command)));
  for (const t of ["list_modules", "ped_read_document", "pg_read_page", "lisp_run_script", "read_file", "ped_update_document"]) assert.ok(new RegExp(g.matcher).test(`mcp__mendix__${t}`), t);
  assert.equal(g.hooks[0].timeout, 30);
  const run = (cwd, tool = "mcp__mendix__list_modules") => { const r = spawnSync(process.execPath, [path.join(ROOT, "hooks", "connection-app.mjs")], { cwd, env: { ...process.env, CLAUDE_PROJECT_DIR: cwd, CLAUDE_CONFIG_DIR: cwd }, encoding: "utf8", input: JSON.stringify({ tool_name: tool, tool_use_id: "r1", tool_input: {} }) }); assert.equal(r.status, 0, r.stderr); return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput : null; };
  const none = fs.mkdtempSync(path.join(os.tmpdir(), "mx-conn-none-")), w = workspace({ port: 1023 });
  try {
    assert.equal(run(none), null); assert.equal(fs.existsSync(path.join(none, ".claude")), false); assert.equal(run(w.ws, "Read"), null);
    if (win) { const h = run(w.ws); assert.equal(h.permissionDecision, undefined); assert.match(h.additionalContext, /isn't proven/); assert.match(run(w.ws).additionalContext, /isn't proven/, "no session named: said every time"); }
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
    const note = await unwatchedNote(w.ws, project, { home, ask: async () => null }); assert.match(note, /"app" \(port 7801, in \.mcp\.json\) also connects this session.*"mendix-studio-pro" \(port 7999, in \.mcp\.json\) is named like/); assert.match(note, /"mendix-studio-pro" \(port 7999, in \.mcp\.json\).*watches only the connection named "mendix".*mcp__mendix-studio-pro__\*/);
    set({}, { mcpServers: { "Studio Pro": http_(7999) }, projects: { [w.ws]: { mcpServers: { sp: { command: "npx", args: ["mcp-remote", `http://127.0.0.1:${PORT}/mcp`] } } } } }); assert.equal(await names(), "sp,Studio Pro");
    set({ "mendix-studio-pro": http_(7999) }, { projects: { [w.ws]: { disabledMcpServers: ["mendix-studio-pro"] } } }); assert.equal(await names(), "", "switched off for this project");
    set({ "mendix-studio-pro": http_(7999) }, { projects: { [w.ws]: { disabledMcpjsonServers: ["mendix-studio-pro"] } } }); assert.equal(await names(), "", "switched off in the other list");
    // a name is no proof: nobody there, or it says it is something else
    set({ "mendix-docs": http_(9123) }); const maybe = await unwatchedNote(w.ws, project, { home, ask: async () => null }); assert.match(maybe, /"mendix-docs".* is named like a Studio Pro connection, and what answers there isn't known/); assert.doesNotMatch(maybe, /connects this session|remove/); assert.equal(await names(async () => "docs search"), "");
    assert.match(await unwatchedNote(w.ws, project, { home, ask: async () => "Studio Pro" }), /also connects this session to Studio Pro.*mcp remove "mendix-docs"/);
    const link = `${w.ws}-link`; fs.symlinkSync(w.ws, link, "junction"); set({}, { projects: { [fs.realpathSync.native(w.ws)]: { mcpServers: { sp: http_(PORT) } } } }); try { assert.equal((await unwatchedConnections(link, project, { home, ask: async () => null })).map((x) => x.name).join(), "sp", "a session through a junction"); } finally { fs.unlinkSync(link); }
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

test("settling: with several writes under way each is waited for, whichever lands first, counted from when its call went out", { timeout: 90000 }, async () => {
  const w = workspace({ version: "11.16.0" }), units = path.join(w.app, "mprcontents"), state = path.join(w.ws, ".claude", "state"), old = new Date(Date.now() - 60000), unit = (n) => path.join(units, `${n}.mxunit`);
  const land = (n, ago = 0) => { fs.writeFileSync(unit(n), "1"); fs.utimesSync(unit(n), new Date(Date.now() - ago), new Date(Date.now() - ago)); };
  const clear = () => { for (const f of fs.readdirSync(units)) fs.utimesSync(path.join(units, f), old, old); fs.rmSync(path.join(state, "sent.log"), { force: true }); };
  // [ago logged, ago sent, ago returned]
  const writes = (...l) => { fs.writeFileSync(path.join(state, "ledger.json"), JSON.stringify({ writes: l.map(([at], i) => ({ at: Date.now() - at, name: `M.${i}`, toolUseId: `t${i}` })) })); fs.writeFileSync(path.join(state, "sent.log"), l.flatMap(([, ...s], i) => s.map((a) => `t${i}\t${Date.now() - a}\n`)).join("")); };
  const took = async (lateMs) => { const t0 = Date.now(); await settleMpr(w.mpr, { stillMs: 1000, lateMs, callMs: 0 }); return Date.now() - t0; };
  try {
    fs.mkdirSync(units); fs.utimesSync(w.mpr, old, old);
    // the first lands at once, after the second went out; the second 5 s later
    writes([3000, 3000], [500, 500]); land("a"); setTimeout(() => land("b"), 5000); const both = await took(8000); assert.ok(fs.existsSync(unit("b")), "the second one is on disk"); assert.ok(both < 11000, `${both}`);
    clear(); writes([9000, 9000, 8900], [4000, 4000, 3900]); land("a", 7000); land("b", 2000); assert.ok(await took(20000) < 3500, "each landed before the next went out");
    // logged 30 s ago and held by the checks before it went out
    clear(); writes([30000, 500]); setTimeout(() => land("c"), 4000); await took(8000); assert.ok(fs.existsSync(unit("c")), "held");
    clear(); writes([9000, 8500, 500]); setTimeout(() => land("d"), 4000); await took(8000); assert.ok(fs.existsSync(unit("d")), "slow to return");
    clear(); writes([30000, 29000, 28000]); assert.ok(await took(8000) < 3500, "long ago");
  } finally { w.done(); }
});

test("settling: a call that hasn't returned is still out, for up to the connection's limit; the wait has a cap, and says when it stops there", { timeout: 90000 }, async () => {
  const w = workspace({ version: "11.16.0" }), units = path.join(w.app, "mprcontents"), state = path.join(w.ws, ".claude", "state"), old = new Date(Date.now() - 60000), f = path.join(units, "a.mxunit"), said = [];
  const write = (at, sent) => { fs.writeFileSync(f, "1"); fs.utimesSync(f, old, old); fs.writeFileSync(path.join(state, "ledger.json"), JSON.stringify({ writes: [{ at: Date.now() - at, name: "M.A", toolUseId: "a" }] })); fs.writeFileSync(path.join(state, "sent.log"), sent == null ? "" : `a\t${Date.now() - sent}\n`); };
  const settle = (o = {}) => settleMpr(w.mpr, { stillMs: 1000, lateMs: 3000, callMs: 6000, say: (m) => said.push(m), ...o });
  try {
    assert.ok(MAX_MS >= 58000 && MAX_MS <= 60000, "room for a call sent now, and no longer than the other callers give it"); fs.mkdirSync(units); fs.utimesSync(w.mpr, old, old);
    write(4000, 4000); setTimeout(() => fs.writeFileSync(f, "22"), 3500); assert.equal(await settle(), null); assert.equal(fs.readFileSync(f, "utf8"), "22", "sent longer ago than a returned one is waited for"); assert.deepEqual(said, []);
    // held by the checks before it, and never let go: only the cap ends that
    write(0, null); const t0 = Date.now(), r = await settle({ maxMs: 3000 }); assert.ok(Date.now() - t0 < 6000); assert.match(r, /stopped waiting for Demo\.mpr after \d s: a write sent over the Studio Pro connection may not be on disk yet/); assert.deepEqual(said, [r]);
  } finally { w.done(); }
});

test("a write's call is noted as gone out once the checks before it let it go, and as back when it returned; a refused one isn't", () => {
  const w = workspace({ port: 1023 }), log = path.join(w.ws, ".claude", "state", "sent.log");
  const run = (hook, id, name) => spawnSync(process.execPath, [path.join(ROOT, "hooks", hook)], { cwd: w.ws, env: { ...process.env, CLAUDE_PROJECT_DIR: w.ws, CLAUDE_CONFIG_DIR: w.ws }, encoding: "utf8", input: JSON.stringify({ hook_event_name: name, tool_name: "mcp__mendix__ped_update_document", tool_use_id: id, tool_input: { documentName: "Main.A", documentType: "Microflows$Microflow" }, tool_response: "ok" }) });
  try {
    recordSent(w.ws, "t1", 1000); run("after-tool.mjs", "t1", "PostToolUse"); run("after-tool.mjs", "t0", "PostToolUse"); const s = loadSent(w.ws); assert.equal(s.get("t1").sent, 1000); assert.ok(s.get("t1").returned > 1000); assert.equal(s.has("t0"), false);
    const r = run("pre-write.mjs", "t2", "PreToolUse"), denied = /"permissionDecision":"deny"/.test(r.stdout); assert.equal(loadSent(w.ws).has("t2"), !denied, r.stdout); assert.ok(fs.existsSync(log));
  } finally { w.done(); }
});

// The after-write hook has 6 s here instead of 25. Each case waits on something that lasts 10 s or more, and is timed from what
// the server saw, so a slow start of node doesn't count
test("after a write: nothing holds the hook past its time, and what it had no time to ask clears nothing", { timeout: 90000 }, async (t) => {
  const MF = "Microflows$Microflow", names = ["Main.A", "Main.B", "Main.C", "Main.D"];
  const run = async ({ steady = true, answers = () => false, limit = 6000, running = null }) => {
    const calls = [], server = http.createServer((req, res) => { let b = ""; req.on("data", (d) => (b += d)); req.on("end", () => { const m = JSON.parse(b); calls.push({ method: m.method, at: Date.now() }); if (answers(m.method)) res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id: m.id, result: { serverInfo: { name: "Studio Pro" } } })); }); });
    await new Promise((r) => server.listen(0, r)); const w = workspace({ version: "11.17.0", port: server.address().port }), state = path.join(w.ws, ".claude", "state"), last = path.join(state, "last-check.json");
    try {
      const now = Date.now(), key = `${OURS}@${Math.round(fs.statSync(w.lock).mtimeMs)}`, know = (x) => fs.writeFileSync(last, JSON.stringify({ [key]: { seenAt: Date.now(), ...x } }));
      fs.writeFileSync(path.join(state, "ledger.json"), JSON.stringify({ pending: Object.fromEntries(names.map((n) => [n.toLowerCase(), { name: n, type: MF, firstAt: now, lastAt: now, toolUseIds: [] }])), parked: {}, writes: names.map((name) => ({ at: now, name })) })); know({ steady, ...(running ? { running: { pid: OURS, at: now } } : {}) });
      const event = { hook_event_name: "PostToolUse", tool_name: "mcp__mendix__lisp_run_script", tool_input: { script: names.map((n) => `(check-errors :type ${MF} :document ${n})`).join("\n") }, tool_response: [{ type: "text", text: `(${names.map(() => '"No problems found"').join(" ")})` }] };
      const t0 = Date.now(), out = await new Promise((resolve) => { const p = spawn(process.execPath, [path.join(ROOT, "hooks", "after-tool.mjs")], { cwd: w.ws, env: { ...process.env, CLAUDE_PROJECT_DIR: w.ws, CLAUDE_CONFIG_DIR: w.ws, MENDIX_AFTER_TOOL_TEST_MS: String(limit), NODE_TEST_CONTEXT: "child-v8" } }); let s = ""; p.stdout.on("data", (d) => (s += d)); p.on("close", () => resolve(s)); p.stdin.end(JSON.stringify(event)); });
      const end = Date.now(); if (running) { know({ steady: true }); await new Promise((r) => setTimeout(r, 1500)); } // lets the check it started in the background end
      assert.match(out, /clears nothing/); assert.equal(Object.keys(JSON.parse(fs.readFileSync(path.join(state, "ledger.json"), "utf8")).pending).length, 4);
      return { ms: end - t0, since: calls.length ? end - calls.at(-1).at : null, calls: calls.map((c) => c.method) };
    } finally { server.closeAllConnections(); server.close(); w.done(); }
  };
  await t.test("Studio Pro takes the call and never answers", async () => { const r = await run({}); assert.deepEqual(r.calls, ["initialize"]); assert.ok(r.since < 6500, `${r.since}`); });
  await t.test("it answers, and never says what it finds", async () => { const r = await run({ answers: (m) => m !== "tools/call" }); assert.equal(r.calls.at(-1), "tools/call"); assert.ok(r.since < 6500, `${r.since}`); });
  await t.test("no time to ask again", async () => { const r = await run({ limit: 3500, answers: (m) => m !== "tools/call" }); assert.deepEqual(r.calls, [], "3 s after the write is too near the limit"); });
  await t.test("another check of this Studio Pro is still running", async () => { const r = await run({ steady: false, running: true }); assert.ok(r.ms < 15000, `${r.ms}`); });
});
