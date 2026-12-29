// SPB-300: lib/commit-check.mjs, the whole-app question before a commit over Studio Pro's connection. The answers are the ones
// 11.15.0 and 11.17 gave (planning/reviews/spb-300-evidence).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { appErrors as asked, named, parseList } from "../lib/commit-check.mjs";

// the stand-in is no Studio Pro; whose it is has its own tests
const appErrors = (o) => asked({ owner: () => ({ is: "own", pid: 1 }), ...o });
const WRONG = "Listing problems 1-1 (out of 1). Check ID: 1\n'MyFirstModule.SUB_Number_Double' (Microflows$Microflow):\n- [error] Undefined variable 'NoSuchVariable'. (at locations: End event)";
const PRIVATE = "Listing problems 1-1 (out of 1). Check ID: 2\nProject-level 'Settings$ProjectSettings':\n- [error] The active configuration contains private constant values that require a value to be entered: 'UnitTesting.RemoteApiPassword' (at locations: Configuration 'Default')";

test("parseList: both forms; a private constant without a value isn't an error of the app's; more pages count", () => {
  assert.deepEqual(parseList("filters", "No errors found."), { clean: true });
  assert.deepEqual(parseList("script", '("No problems found")'), { clean: true });
  const w = parseList("filters", WRONG); assert.equal(w.count, 1); assert.match(w.errors[0], /^Undefined variable 'NoSuchVariable'/);
  assert.deepEqual(parseList("filters", PRIVATE), { clean: true, constants: 1 });
  const more = parseList("filters", PRIVATE.replace("(out of 1)", "(out of 40)")); assert.equal(more.count, 39); assert.equal(more.errors.length, 0);
  const s = parseList("script", '(problems (M.A Microflows$Microflow (error "Bad \\"x\\"" (End))) :check 4 :page (1 1 3))'); assert.deepEqual([s.errors, s.count], [['Bad "x"'], 3]);
  // as 11.18.0 sends it: a list of strings, its quotes escaped
  assert.deepEqual(parseList("script", '("(problems (M.A Microflows$Microflow (error \\"Undefined variable \'X\'.\\" ((id 916c) \\"End event\\"))) :check 1 :page (1 1 1))")').errors, ["Undefined variable 'X'."]);
  assert.equal(parseList("filters", "Checking is taking longer than usual").busy, true);
  for (const t of ["", "ERROR: not allowed", "(error: no such command)"]) assert.ok(parseList("script", t).why, t);
  assert.match(named(s), /^3 errors: Bad "x"; and 2 more$/);
});

async function at(t, answer, state, version = "11.15.0", more = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "commit-check-")), asked = [];
  const srv = http.createServer((q, r) => { let b = ""; q.on("data", (d) => (b += d)).on("end", () => { const m = JSON.parse(b); if (m.id === undefined) return r.writeHead(202).end();
    if (m.method === "tools/call") asked.push(m.params); r.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id: m.id, result: { content: [{ type: "text", text: typeof answer === "function" ? answer(asked.length) : answer }] } })); }); });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok)); t.after(() => { srv.close(); srv.closeAllConnections(); fs.rmSync(root, { recursive: true, force: true }); });
  if (state) { fs.mkdirSync(path.join(root, ".claude/state"), { recursive: true }); fs.writeFileSync(path.join(root, ".claude/state/last-check.json"), JSON.stringify({ unknown: { seenAt: Date.now(), ...state } })); }
  const project = { studioProVersion: version, mcpPort: srv.address().port, mprPath: path.join(root, "App.mpr") };
  return { asked, r: await appErrors({ root, project, every: 10, ...more }) };
}
test("appErrors: errors only mx check sees, in the saved app, refuse too", async (t) => {
  const go = async (counts) => { const { r } = await at(t, "No errors found.", null, "11.15.0", { counts }); return [r.state, r.count, r.saved]; };
  assert.deepEqual(await go(async () => ({ errors: ["CE0117 in M.A", "CE0001"] })), ["errors", 2, true]); assert.deepEqual(await go(async () => ({ ok: true })), ["clean", 0, undefined]);
  let n = 0; assert.deepEqual(await go(async () => (n++ ? { errors: ["late"] } : { again: true })), ["errors", 1, true]); assert.deepEqual((await go(async () => ({ why: "x" })))[0], "unknown");
});
test("appErrors: errors twice are errors, one that went is not; clean counts only when it can be believed", async (t) => {
  const bad = await at(t, WRONG); assert.equal(bad.r.state, "errors"); assert.deepEqual(bad.asked[0], { name: "ped_check_errors", arguments: { filters: { severities: ["error"] } } }); assert.equal(bad.asked.length, 2);
  assert.equal((await at(t, (n) => (n === 1 ? WRONG : "No errors found."), { steady: true })).r.state, "clean");
  const constant = await at(t, '(problems (nil Settings$ProjectSettings (error "private constant values that require a value" (x))) :check 1 :page (1 1 1))', { steady: true }, "11.18.0"); assert.deepEqual([constant.r.state, constant.r.constants], ["clean", 1]);
  // right after opening Studio Pro says none whatever is wrong: no proof, no commit
  const early = await at(t, "No errors found."); assert.equal(early.r.state, "unknown"); assert.doesNotMatch(early.r.why, /park/);
  assert.equal((await at(t, "something else")).r.state, "unknown"); assert.equal((await at(t, "x", null, "11.12.6")).r.state, "unknown"); assert.equal((await at(t, "x", null, "11.99.0")).r.state, "unknown");
  assert.equal((await appErrors({ root: os.tmpdir(), project: { studioProVersion: "11.15.0", mcpPort: 9 }, every: 1 })).state, "unknown");
});
