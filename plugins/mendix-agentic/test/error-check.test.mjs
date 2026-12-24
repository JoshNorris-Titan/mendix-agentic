// SPB-293: just after Studio Pro opens. The first clean answer is asked again before it counts, in check-all.mjs and in
// the after-tool hook; a check number is only compared within one Studio Pro. A fake connection gives the answers the
// test queues; "Studio Pro" is this test's own process, named in the app's .mpr.lock.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FIRST_RUN_MS, SETTLE_MS, checkerRan, checkerReady, saveLastCheck, sameStudioPro, settleLeft, studioProNow } from "../lib/error-check.mjs";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const CHECK_ALL = path.join(PLUGIN, "skills/studio-pro-authoring/scripts/check-all.mjs"), HOOKS = path.join(PLUGIN, "hooks");
const N = "Main.ACT_Save", MF = "Microflows$Microflow";
const CLEAN = { "11.15.0": "No errors found.", "11.17.0": "No problems found" };
const broken = (version, id) => version === "11.17.0" ? `(problems (${N} ${MF} (error "Undefined variable 'X'." ("End event"))) :check ${id} :page (1 1 1))`
  : `Listing problems 1-1 (out of 1). Check ID: ${id}\n'${N}' (${MF}):\n- [error] Undefined variable 'X'.`;

// answers: what each error check gets in turn, the last one again and again. Times of the checks in `asked`.
// notYet: how many looks at whether the checker has run still find that it hasn't (two calls each, as Studio Pro gave them)
const WHOLE = { "11.15.0": ["Listing problems 1-1 (out of 1). Check ID: 2\n'Atlas_Core.Tablet_Menu' (Menus$MenuDocument): - [warning] No 'On click' action", "The error page window is stale: new checks are available. Fetch errors again without pagination."],
  "11.17.0": ['("(problems (Atlas_Core.Tablet_Menu Menus$MenuDocument (warning \\"No action\\" (\\"Menu item\\"))) :check 2 :page (1 1 1))")', '("error: check 1 is no longer the latest")'] };
async function studioPro(version) {
  const sp = { answers: [], asked: [], notYet: 0 };
  const server = http.createServer((req, res) => {
    let body = ""; req.on("data", (c) => (body += c)); req.on("end", () => {
      const msg = JSON.parse(body), send = (result) => { res.writeHead(200, { "content-type": "application/json" }); res.end(msg.id === undefined ? "" : JSON.stringify({ jsonrpc: "2.0", id: msg.id, result })); };
      if (msg.method !== "tools/call") return send({});
      const script = msg.params.arguments.script;
      if (script && !/check-errors/.test(script)) return send({ content: [{ type: "text", text: `(${JSON.stringify(`(read-result (${MF} ${N}))`)})` }] });
      const a1 = JSON.stringify(msg.params.arguments), severities = /severities/.test(a1);
      if (severities || /:page|pagination/.test(a1)) {
        const empty = sp.notYet > 0; if (empty && !severities) sp.notYet--;
        return send({ content: [{ type: "text", text: empty ? (version === "11.17.0" ? '("No problems found")' : CLEAN[version]) : WHOLE[version][severities ? 0 : 1] }] });
      }
      sp.asked.push(Date.now());
      const a = sp.answers.length > 1 ? sp.answers.shift() : sp.answers[0];
      send({ content: [{ type: "text", text: a }] });
    });
  });
  await new Promise((r) => server.listen(0, r));
  sp.port = server.address().port; sp.close = () => server.close();
  sp.queue = (...a) => { sp.answers = a; sp.asked = []; };
  return sp;
}
function workspace(version, port = 7790) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-first-")), state = path.join(ws, ".claude", "state");
  fs.mkdirSync(state, { recursive: true }); fs.mkdirSync(path.join(ws, "app")); fs.writeFileSync(path.join(ws, "app", "Demo.mpr"), "");
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "Demo", checkout: "app", mpr: "Demo.mpr", mcpPort: port, studioProVersion: version }));
  const lock = path.join(ws, "app", "Demo.mpr.lock"); let opens = 0;
  return { ws, state,
    // as Studio Pro does when it opens the app: the lock is written, naming it
    open() { fs.writeFileSync(lock, JSON.stringify({ SessionId: "x", ProcessId: process.pid })); const t = new Date(Date.now() - 1e6 + ++opens * 1000); fs.utimesSync(lock, t, t); },
    ledger: () => JSON.parse(fs.readFileSync(path.join(state, "ledger.json"), "utf8")),
    wrote() { return hook("before-write.mjs", { hook_event_name: "PreToolUse", tool_name: "mcp__mendix__ped_create_document", tool_input: { documents: [{ documentType: MF, moduleName: "Main", documentName: "ACT_Save" }] } }, ws); },
    done: () => fs.rmSync(ws, { recursive: true, force: true }) };
}
// not spawnSync: the hook asks the fake Studio Pro, which runs in this process
function hook(name, event, ws) {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [path.join(HOOKS, name)], { env: { ...process.env, CLAUDE_PROJECT_DIR: ws, CLAUDE_CONFIG_DIR: ws } });
    let out = "", err = ""; p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (err += d));
    p.on("close", (code) => (code === 0 ? resolve((out && JSON.parse(out).hookSpecificOutput?.additionalContext) || "") : reject(new Error(err))));
    p.stdin.end(JSON.stringify(event));
  });
}
const answered = (version, text, ws) => hook("after-tool.mjs", version === "11.17.0"
  ? { hook_event_name: "PostToolUse", tool_name: "mcp__mendix__lisp_run_script", tool_input: { script: `(check-errors :type ${MF} :document ${N})` }, tool_response: [{ type: "text", text }] }
  : { hook_event_name: "PostToolUse", tool_name: "mcp__mendix__ped_check_errors", tool_input: { filters: { documentNamePrefix: N } }, tool_response: [{ type: "text", text }] }, ws);
const checkAll = (ws, ...args) => new Promise((resolve) => {
  const p = spawn(process.execPath, [CHECK_ALL, "--docs", `Microflow:${N}`, "--wait", "0", ...args], { cwd: ws, env: { ...process.env, CLAUDE_PROJECT_DIR: ws } });
  let out = ""; p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (out += d));
  p.on("close", (code) => { let status; try { status = JSON.parse(out.trim().split("\n").pop()).results[0].status; } catch {} resolve({ code, out, status }); });
});

test("has the checker run: its own answers of 2026-12-24, a timeout, 11.12, and an answer it doesn't know", async () => {
  const say = (all, one) => async (_, a) => { const t = /severities/.test(JSON.stringify(a)) ? all : one; if (t instanceof Error) throw t; return t; };
  const none = CLEAN["11.15.0"], busy = '(error "checking is taking longer than usual; continue and check again later")';
  for (const [kind, all, one, want] of [
    ["filters", none, none, "no"], ["filters", WHOLE["11.15.0"][0], none, "yes"], ["filters", none, WHOLE["11.15.0"][1], "yes"], ["filters", WHOLE["11.15.0"][0].replace("ID: 2", "ID: 1"), "", "first"], ["script", WHOLE["11.17.0"][0].replace(":check 2", ":check 1"), "", "first"],
    ["script", CLEAN["11.17.0"], CLEAN["11.17.0"], "no"], ["script", WHOLE["11.17.0"][0], "", "yes"], ["script", CLEAN["11.17.0"], WHOLE["11.17.0"][1], "yes"],
    ["script", busy, "", "no"], ["script", CLEAN["11.17.0"], busy, "no"], ["filters", new Error("The operation was aborted due to timeout"), "", "no"],
    ["filters", "Invalid arguments: severities", "", "unknown"], ["filters", none, "Invalid arguments: pagination", "unknown"], ["documents", none, none, "unknown"]])
    assert.equal(await checkerRan(kind, say(all, one)), want, `${kind}: ${all} / ${one}`);
  // its first run is the last one: not ready until the number moves, or a minute has gone by
  const w = workspace("11.15.0"), first = say(WHOLE["11.15.0"][0].replace("ID: 2", "ID: 1"), "");
  try {
    assert.equal(await checkerReady(w.state, "1@1", "filters", first), "no"); assert.equal(await checkerReady(w.state, "1@1", "filters", first), "no");
    assert.equal(await checkerReady(w.state, "1@1", "filters", say(WHOLE["11.15.0"][0], "")), "yes");
    saveLastCheck(w.state, "1@1", { ranAt: Date.now() - FIRST_RUN_MS }); assert.equal(await checkerReady(w.state, "1@1", "filters", first), "yes");
    assert.equal(await checkerReady(w.state, "2@2", "filters", first), "no", "another Studio Pro starts over");
  } finally { w.done(); }
});

test("which Studio Pro: the lock's process and time; unknown with no lock, a dead process or another port, and then believed for ten minutes only", () => {
  const w = workspace("11.15.0"), project = { mprPath: path.join(w.ws, "app", "Demo.mpr"), mcpPort: 7790 };
  try {
    assert.equal(studioProNow(project), "unknown");
    w.open(); const a = studioProNow(project); assert.match(a, new RegExp(`^${process.pid}@\\d+$`));
    assert.equal(studioProNow(project, 7790), a);
    assert.equal(studioProNow(project, 7791), "unknown:7791");
    w.open(); assert.notEqual(studioProNow(project), a, "opened again by the same process id");
    fs.writeFileSync(`${project.mprPath}.lock`, JSON.stringify({ ProcessId: 999999996 })); assert.equal(studioProNow(project), "unknown");
    assert.equal(studioProNow(null), "unknown");
    assert.ok(sameStudioPro({ studioPro: a, seenAt: 0 }, a)); assert.ok(!sameStudioPro({ studioPro: a }, "1@2")); assert.ok(!sameStudioPro(null, a));
    assert.ok(sameStudioPro({ studioPro: "unknown", seenAt: Date.now() }, "unknown")); assert.ok(!sameStudioPro({ studioPro: "unknown", seenAt: Date.now() - 11 * 60000 }, "unknown"));
    assert.equal(settleLeft(1000, 1000), SETTLE_MS); assert.equal(settleLeft(1000, 1000 + SETTLE_MS), 0); assert.equal(settleLeft(1e12, 1000), SETTLE_MS, "a clock put back");
  } finally { w.done(); }
});

for (const version of ["11.15.0", "11.17.0"]) {
  const wrap = (t) => version === "11.17.0" ? `(${JSON.stringify(t)})` : t;
  test(`check-all ${version}: the first clean answer after an open is asked again; the next run isn't slowed`, async () => {
    const sp = await studioPro(version), w = workspace(version, sp.port);
    try {
      w.open(); sp.queue(wrap(CLEAN[version]), wrap(broken(version, 1))); sp.notYet = 2;
      let r = await checkAll(w.ws); assert.equal(r.status, "ERRORS", r.out); assert.equal(sp.asked.length, 2); assert.equal(sp.notYet, 0, "waited for the checker");
      assert.ok(sp.asked[1] - sp.asked[0] >= SETTLE_MS, "asked again too soon");
      sp.queue(wrap(CLEAN[version])); r = await checkAll(w.ws); assert.equal(r.status, "CLEAN", r.out); assert.equal(sp.asked.length, 1, "asked once from then on");
      w.open(); sp.queue(wrap(CLEAN[version])); r = await checkAll(w.ws); assert.equal(r.status, "CLEAN", r.out); assert.equal(sp.asked.length, 2, "opened again: twice again"); assert.match(r.out, /asked again/);
      // the hook takes check-all's word for it
      await w.wrote(); await answered(version, CLEAN[version], w.ws); assert.deepEqual(w.ledger().pending, {});
    } finally { sp.close(); w.done(); }
  });

  test(`check-all ${version}: a number from an earlier Studio Pro isn't stale, one repeated within a Studio Pro is`, async () => {
    const sp = await studioPro(version), w = workspace(version, sp.port);
    try {
      sp.queue(wrap(broken(version, 1)));
      for (let i = 0; i < 3; i++) { w.open(); await w.wrote(); const r = await checkAll(w.ws); assert.equal(r.status, "ERRORS", `open ${i + 1}: ${r.out}`); }
      await w.wrote(); const r = await checkAll(w.ws); assert.equal(r.status, "STALE", r.out);
      sp.queue(wrap(broken(version, 2))); assert.equal((await checkAll(w.ws)).status, "ERRORS");
      // the number the hooks saw counts too, from this Studio Pro only
      fs.rmSync(path.join(w.state, "last-check.json"), { force: true }); w.open(); await answered(version, broken(version, 4), w.ws); await w.wrote(); sp.queue(wrap(broken(version, 4)));
      assert.equal((await checkAll(w.ws)).status, "STALE");
      fs.rmSync(path.join(w.state, "last-check.json"), { force: true }); w.open(); assert.equal((await checkAll(w.ws)).status, "ERRORS");
    } finally { sp.close(); w.done(); }
  });

  test(`after-tool ${version}: the first clean answer after an open clears nothing, the next does; numbers are compared within one Studio Pro`, async () => {
    const sp = await studioPro(version), w = workspace(version, sp.port); fs.writeFileSync(path.join(w.ws, ".mcp.json"), JSON.stringify({ mcpServers: { mendix: { url: `http://localhost:${sp.port}/mcp` } } }));
    try {
      // nothing waiting for a check: nothing said, nothing waited for
      w.open(); sp.notYet = 99; assert.equal(await answered(version, CLEAN[version], w.ws), "");
      await w.wrote();
      sp.notYet = 99; assert.match(await answered(version, CLEAN[version], w.ws), /isn't seen to have looked at the last change yet.*Run the same error check again/); assert.deepEqual(Object.keys(w.ledger().pending), ["main.act_save"]);
      sp.notYet = 1; const t0 = Date.now(); assert.match(await answered(version, CLEAN[version], w.ws), /first clean answer since Studio Pro opened.*Run the same error check again.*Still unchecked.*Main\.ACT_Save/);
      assert.ok(Date.now() - t0 >= SETTLE_MS - 50, "the hook spends the wait"); assert.deepEqual(Object.keys(w.ledger().pending), ["main.act_save"]);
      assert.equal(await answered(version, CLEAN[version], w.ws), ""); assert.deepEqual(w.ledger().pending, {});
      await w.wrote(); assert.equal(await answered(version, CLEAN[version], w.ws), "", "not asked twice again"); assert.deepEqual(w.ledger().pending, {});
      await answered(version, broken(version, 1), w.ws); await w.wrote(); assert.match(await answered(version, broken(version, 1), w.ws), /probably stale/);
      w.open(); await w.wrote(); assert.doesNotMatch(await answered(version, broken(version, 1), w.ws), /stale/, "an earlier Studio Pro's number");
      assert.match(await answered(version, CLEAN[version], w.ws), /first clean answer/); assert.deepEqual(Object.keys(w.ledger().pending), ["main.act_save"]);
    } finally { sp.close(); w.done(); }
  });
}
