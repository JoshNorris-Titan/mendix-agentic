// SPB-265: the one Mendix Portal connection (lib/portal.mjs), its guard (hooks/guard-portal.mjs) and portal-access.
// Everything talks to a stand-in on this machine. The list has no change on it yet, so the changes here are the test's own.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ACTIONS, SERVICES } from "../lib/portal-actions.mjs";
import * as P from "../lib/portal.mjs";
import { access, hide, main } from "../skills/portal-access/scripts/portal.mjs";
import { readSettings } from "../lib/settings.mjs";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const CLI = path.join(PLUGIN, "skills", "portal-access", "scripts", "portal.mjs");
const HOOK = path.join(PLUGIN, "hooks", "guard-portal.mjs");
const APP = "11111111-2222-3333-4444-555555555555", OTHER = "99999999-2222-3333-4444-555555555555";
const TOKEN = "stand-in-token-123";

let server, root, seen = [], scale = 1, reply = null, renamed = null;
const ACTS = {
  ...ACTIONS,
  "scale": { title: "Scale an environment", risk: "change", scope: "env", method: "PUT", url: "deploy1:/apps/{sub}/environments/{env}/scale", args: { to: { pattern: /^\d$/, required: true } },
    body: (v) => ({ Instances: Number(v.to) }), says: (v) => [`Instances: ${v.to}`],
    check: async (read, v) => { const j = await read("environments"); return { ok: j.scale === Number(v.to), line: `It now has ${j.scale}.` }; } },
  "wipe": { title: "Empty an environment", risk: "change", scope: "env", destroys: true, method: "POST", url: "deploy1:/apps/{sub}/environments/{env}/clean", says: () => ["All data is deleted"], check: async () => ({ ok: true, line: "Empty." }) },
  "role": { title: "Change a role", risk: "change", scope: "app", access: true, method: "PUT", url: "projects:/projects/{app}/members", says: () => ["Role"], check: async () => ({ ok: true, line: "Done." }) },
};
before(async () => {
  server = http.createServer((q, r) => {
    let b = ""; q.on("data", (c) => (b += c)); q.on("end", () => {
      seen.push({ method: q.method, url: q.url, auth: q.headers.authorization, body: b });
      const json = (x, s = 200) => { r.writeHead(s, { "content-type": "application/json" }); r.end(JSON.stringify(x)); };
      if (reply && reply(q, r, json)) return;
      if (q.url === `/cloud4/apps/${APP}`) return json({ name: "My App", subdomain: "myapp" });
      if (q.url === `/cloud4/apps/${APP}/environments`) return json({ scale, Environments: [{ id: "e1", name: renamed ?? "Acceptance", isProduction: false, state: "Running" }, { id: "e2", name: "Production", isProduction: true, state: "Running" }] });
      if (/\/scale$/.test(q.url)) { scale = JSON.parse(b).Instances; return json({}); }
      if (/\/settings$/.test(q.url)) return json({ Constants: [{ Name: "Mail.Key", Value: "hunter2" }] });
      if (/\/permissions$/.test(q.url)) return json({ permissions: [{ canAccessAPI: "true", canDeployApp: "true", canManageBackups: "false", canViewLogs: "true", canManagePrivileges: "false", canViewAlerts: "false", member: { userId: "Me@x.test" } }] });
      if (/\/certificates/.test(q.url)) return json({ e: "no" }, 403);
      if (/\/packages$/.test(q.url)) return json({ errorCode: "SANDBOX_NOT_ALLOWED" }, 403);
      if (/\/stories$/.test(q.url)) return json({}, 404);
      if (/\/webhooks$/.test(q.url)) return json({}, 503);
      json({ ok: 1 });
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  process.env.MENDIX_PORTAL_TEST = `http://127.0.0.1:${server.address().port}`;
  delete process.env.MENDIX_AUTONOMOUS_RUN;
  root = fs.mkdtempSync(path.join(os.tmpdir(), "portal-"));
});
after(() => { server.close(); fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }); });
beforeEach(() => { seen = []; scale = 1; reply = null; renamed = null; });

let n = 0;
function workspace({ remote = `https://pat@git.api.mendix.com/${APP}.git/`, cloud } = {}) {
  const ws = path.join(root, `w${n++}`), co = path.join(ws, "main");
  fs.mkdirSync(path.join(ws, ".claude"), { recursive: true }); fs.mkdirSync(co);
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "T", ...(cloud ? { cloud } : {}) }));
  execFileSync("git", ["init", "-q", co]);
  if (remote) execFileSync("git", ["-C", co, "remote", "add", "origin", remote]);
  execFileSync("git", ["-C", co, "config", "user.email", "me@x.test"]);
  return ws;
}
const conn = (ws, more = {}) => P.open({ workspace: ws, project: readSettings(ws), actions: ACTS, token: TOKEN, ...more });
const changes = () => seen.filter((x) => x.method !== "GET");
function hook(cmd, ws, { env = {}, event = {} } = {}) {
  return new Promise((done) => {
    const e = { ...process.env, CLAUDE_PROJECT_DIR: ws, CLAUDE_CODE_ENTRYPOINT: "cli", ...env };
    const p = spawn(process.execPath, [HOOK], { env: e }); let out = "";
    p.stdout.on("data", (c) => (out += c)); p.on("close", (status) => { const h = out ? JSON.parse(out).hookSpecificOutput : null; done({ status, decision: h?.permissionDecision ?? null, reason: h?.permissionDecisionReason ?? "" }); });
    p.stdin.end(JSON.stringify({ tool_name: "Bash", tool_input: { command: cmd }, cwd: ws, permission_mode: "acceptEdits", ...event }));
  });
}
const runCmd = (code) => `node "${CLI}" run ${code}`;
async function cli(args, ws, actions = ACTS) {
  const out = [], [l, e, dir, pat] = [console.log, console.error, process.env.CLAUDE_PROJECT_DIR, process.env.MENDIX_PAT];
  console.log = (s = "") => out.push(s); console.error = (s) => out.push(s); process.env.CLAUDE_PROJECT_DIR = ws; process.env.MENDIX_PAT = TOKEN;
  try { const code = await main(args, { actions }); return { code, out: out.join("\n") }; }
  finally { console.log = l; console.error = e; for (const [k, v] of [["CLAUDE_PROJECT_DIR", dir], ["MENDIX_PAT", pat]]) v === undefined ? delete process.env[k] : (process.env[k] = v); }
}

test("the list: reads are GET only, every service is Mendix's own over https, and every change can be read back", () => {
  for (const [id, a] of Object.entries(ACTIONS)) {
    assert.ok(["read", "change"].includes(a.risk) && ["app", "env", "company"].includes(a.scope) && a.title, id);
    assert.ok(SERVICES[a.url.split(":")[0]], id);
    if (a.risk === "read") assert.equal(a.method, "GET", id); else assert.ok(a.method !== "GET" && a.check && a.says, id);
    if (a.scope !== "company") assert.match(a.url + (a.query ? a.query({ app: "{app}" }).projectId ?? "" : ""), /\{(app|sub)\}/, id);
  }
  for (const u of Object.values(SERVICES)) assert.match(u, /^https:\/\/[a-z0-9.-]+\.mendix\.com\//);
  assert.equal(Object.values(ACTIONS).some((a) => a.risk === "change"), false, "3.1.0 only looks");
});

test("the app is the one the checkout belongs to; settings that disagree, or no app at all, stop everything", async () => {
  assert.deepEqual(conn(workspace()).app, { id: APP, mayChange: true, from: "the checkout's repository address" });
  assert.throws(() => conn(workspace({ cloud: { appId: OTHER } })), (e) => e.code === "APP-MISMATCH");
  assert.throws(() => conn(workspace({ remote: null })), (e) => e.code === "NO-APP");
  for (const remote of [`https://evil.test/git.api.mendix.com/${APP}.git`, `https://git.api.mendix.com.evil.test/${APP}.git`]) assert.throws(() => conn(workspace({ remote })), (e) => e.code === "NO-APP");
  assert.equal(seen.length, 0);
  // a proof copy: its settings name the real app, its repository is a folder here
  const copy = conn(workspace({ remote: path.join(root, "copy-remote.git"), cloud: { appId: APP } }));
  assert.equal(copy.app.mayChange, false);
  assert.equal((await copy.read("cloud-app")).name, "My App");
  await assert.rejects(copy.plan("scale", { to: "2" }, "Acceptance"), (e) => e.code === "NOT-LINKED");
});

test("nothing off the list, no other app, no odd value: refused before anything is sent", async () => {
  const ws = workspace(), c = conn(ws);
  for (const id of ["delete-app", "toString", "__proto__", "constructor", undefined]) await assert.rejects(c.read(id), (e) => e.code === "NOT-LISTED");
  await assert.rejects(c.read("team", { app: OTHER }), P.Refused);
  await assert.rejects(c.read("logs", { day: "../../x" }, "Acceptance"), P.Refused);
  await assert.rejects(c.read("settings"), /needs --env/);
  await assert.rejects(c.read("team", {}, "Acceptance"), /isn't about one environment/);
  await assert.rejects(c.read("scale", { to: "2" }, "Acceptance"), /has to be planned/);
  const r = await cli(["read", "team", "--app", OTHER], ws);
  assert.equal(r.code, 2); assert.match(r.out, /REFUSED: this project's app is/);
  assert.equal(seen.length, 0);
  await assert.rejects(c.read("settings", {}, "Nowhere"), /no environment called "Nowhere"/);
  assert.throws(() => P.request(ACTS.settings, { sub: "..", env: "x" }), P.Refused);
  assert.match(P.request(ACTS.settings, { sub: "a/b", env: "x y" }).url, /apps\/a%2Fb\/environments\/x%20y\/settings$/);
});

test("the token goes only where it belongs, not along a redirect, and never into a message", async () => {
  const c = conn(workspace());
  reply = (q, r) => { r.writeHead(302, { location: `${process.env.MENDIX_PORTAL_TEST}/elsewhere` }); r.end(`see ${TOKEN}`); return true; };
  await assert.rejects(c.read("team"), (e) => e.status === 302 && !e.message.includes(TOKEN) && /<token>/.test(e.message));
  assert.equal(seen.length, 1);
  process.env.MENDIX_PORTAL_TEST += ".evil.test";
  try { assert.throws(() => P.services(), /only name this machine/); } finally { process.env.MENDIX_PORTAL_TEST = process.env.MENDIX_PORTAL_TEST.replace(".evil.test", ""); }
});

test("who is asked: Production, lost data, people's access and the whole company; anything not known to be another environment counts as Production", () => {
  const acc = { name: "Acceptance", isProduction: false }, prod = { name: "P", isProduction: true };
  assert.equal(P.needsYes(ACTS.scale, acc), null);
  assert.match(P.needsYes(ACTS.scale, prod), /changes Production/);
  assert.match(P.needsYes(ACTS.scale, { name: "X" }), /changes Production/);
  assert.match(P.needsYes(ACTS.scale, { name: "Production", isProduction: false }), /changes Production/);
  assert.match(P.needsYes(ACTS.wipe, acc), /destroys data/);
  assert.match(P.needsYes(ACTS.role, null), /what people may do/);
  assert.match(P.needsYes({ risk: "change", scope: "company" }, null), /whole company/);
  assert.equal(P.needsYes(ACTS.settings, prod), null);
});

test("a change: planned, shown in the box, made once, read back and noted", async () => {
  const ws = workspace(), c = conn(ws);
  const { code, plan } = await c.plan("scale", { to: "3" }, "production");
  assert.equal(changes().length, 0);
  assert.equal(plan.where, "My App, Production");
  await assert.rejects(c.run(code), (e) => e.code === "NO-PASS");
  const h = await hook(runCmd(code), ws);
  assert.equal(h.decision, "ask");
  for (const w of ["Scale an environment", "My App, Production", "Instances: 3", "changes Production"]) assert.ok(h.reason.includes(w), w);
  const { seen: s } = await c.run(code);
  assert.deepEqual(s, { ok: true, line: "It now has 3." });
  assert.deepEqual(changes().map((x) => [x.method, x.url, x.body]), [["PUT", "/deploy1/apps/myapp/environments/Production/scale", '{"Instances":3}']]);
  // used: neither the guard nor the connection takes it again
  assert.equal((await hook(runCmd(code), ws)).decision, "deny");
  P.givePass(ws, code);
  await assert.rejects(c.run(code), (e) => e.code === "NO-PLAN");
  assert.equal(changes().length, 1);
  const log = fs.readFileSync(path.join(P.portalDir(ws), "changes.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  assert.deepEqual(log.map((l) => l.result), ["sending", "done"]);
  assert.ok(!JSON.stringify(log).includes(TOKEN));
});

test("a changed, old, edited or swapped plan is refused and nothing is sent", async () => {
  const ws = workspace(), c = conn(ws);
  // how things are has moved since it was shown
  const a = await c.plan("scale", { to: "2" }, "Acceptance");
  P.givePass(ws, a.code);
  reply = (q, r, json) => q.url.endsWith("/environments") && (json({ Environments: [{ id: "e9", name: "Acceptance", isProduction: true }] }), true);
  await assert.rejects(conn(ws).run(a.code), (e) => e.code === "CHANGED");
  reply = null;
  // edited on disk
  const b = await c.plan("scale", { to: "2" }, "Acceptance");
  fs.writeFileSync(P.planFile(ws, b.code), JSON.stringify({ ...b.plan, args: { to: "9" } }));
  assert.equal((await hook(runCmd(b.code), ws)).decision, "deny");
  P.givePass(ws, b.code);
  await assert.rejects(c.run(b.code), (e) => e.code === "CHANGED");
  // over two hours old
  const old = await conn(ws, { now: () => Date.now() - P.PLAN_TTL_MS - 1000 }).plan("scale", { to: "2" }, "Acceptance");
  P.givePass(ws, old.code);
  await assert.rejects(c.run(old.code), (e) => e.code === "TOO-OLD");
  // the go-ahead was for another one, and is gone afterwards
  const x = await c.plan("scale", { to: "2" }, "Acceptance"), y = await c.plan("wipe", {}, "Production");
  P.givePass(ws, x.code);
  await assert.rejects(c.run(y.code), (e) => e.code === "NO-PASS");
  await assert.rejects(c.run(x.code), (e) => e.code === "NO-PASS");
  assert.equal(changes().length, 0);
});

test("the guard: no box for an ordinary change in Josh's session, one everywhere it can't tell; declined leaves nothing", async () => {
  const ws = workspace(), c = conn(ws);
  const { code } = await c.plan("scale", { to: "2" }, "Acceptance");
  assert.equal((await hook(runCmd(code), ws, { env: { CLAUDE_CODE_ENTRYPOINT: "sdk-cli" } })).decision, "ask");
  assert.equal((await hook(runCmd(code), ws, { env: { CLAUDE_CODE_ENTRYPOINT: "" } })).decision, "ask");
  assert.equal((await hook(runCmd(code), ws, { event: { permission_mode: "dontAsk" } })).decision, "ask");
  assert.equal((await hook("git status", ws)).decision, null);           // he said no; the next command clears it
  await assert.rejects(c.run(code), (e) => e.code === "NO-PASS");
  assert.equal((await hook(`cd "${ws}" && ${runCmd(code)}`, ws)).decision, null);
  assert.equal((await hook("git status", ws, { event: { agent_id: "a1" } })).decision, null);  // a subagent's doesn't
  assert.equal((await c.run(code)).seen.ok, true);
});

test("the guard refuses a hands-off run, a subagent, another project, and anything beside the one command", async () => {
  const ws = workspace(), c = conn(ws), { code } = await c.plan("scale", { to: "2" }, "Production");
  const denied = async (cmd, o, w = ws) => { const h = await hook(cmd, w, o); assert.equal(h.decision, "deny", cmd); return h.reason; };
  assert.match(await denied(runCmd(code), { env: { MENDIX_AUTONOMOUS_RUN: "T-1" } }), /hands-off/);
  assert.match(await denied(runCmd(code), { event: { agent_id: "a1", agent_type: "claude" } }), /subagent/);
  assert.match(await denied(`cd "${ws}" && ${runCmd(code)}`, {}, workspace()), /another project/);
  for (const cmd of [`${runCmd(code)} && echo x`, `echo x; ${runCmd(code)}`, `${runCmd(code)} | tee x`, `node "${CLI}" run $(cat x)`, `node "$P/portal.mjs" run ${code}`, `node "${CLI}" run`, `node "${CLI}" run ${code} --to 9`, `X=1 ${runCmd(code)}`]) await denied(cmd);
  await assert.rejects(c.run(code), (e) => e.code === "NO-PASS");
  for (const cmd of [`grep -n run "${CLI}"`, `node "${CLI}" access`, `node "${CLI}" plan scale --to 2`]) assert.equal((await hook(cmd, ws)).decision, null, cmd);
  await assert.rejects(conn(ws, { env: { MENDIX_AUTONOMOUS_RUN: "T-1" } }).plan("scale", { to: "2" }, "Acceptance"), (e) => e.code === "HANDS-OFF");
  await assert.rejects(conn(ws, { env: { MENDIX_AUTONOMOUS_RUN: "T-1" } }).run(code), (e) => e.code === "HANDS-OFF");
  assert.equal(changes().length, 0);
});

test("Mendix refusing, failing or not confirming is said as it is", async () => {
  const ws = workspace(), c = conn(ws);
  const go = async (f) => { const { code } = await c.plan("scale", { to: "4" }, "Acceptance"); P.givePass(ws, code); reply = f; try { return await c.run(code); } finally { reply = null; } };
  const put = (f) => (q, r, json) => q.method === "PUT" && (f(q, r, json), true);
  await assert.rejects(go(put((q, r, json) => json({ m: "no" }, 403))), /403.*Nothing was changed/);
  await assert.rejects(go(put((q, r, json) => json({}, 500))), /may or may not have happened/);
  await assert.rejects(go(put((q) => q.socket.destroy())), /no answer from Mendix.*may or may not/);
  assert.equal((await go(put((q, r, json) => json({})))).seen.ok, false);   // accepted, but nothing moved
});

test("access: what works, what is refused, what isn't there, what can't be told, and Josh's own rights", async () => {
  const ws = workspace(), r = await access(conn(ws), { actions: ACTS, email: "me@x.test" });
  const of = (id) => r.rows.filter((x) => x.id === id).map((x) => x.kind);
  assert.deepEqual([of("team"), of("packages"), of("certificates"), of("stories"), of("webhooks"), of("settings")], [["works"], ["refused"], ["refused"], ["missing"], ["unknown"], ["works", "works"]]);
  assert.equal(r.rights[1].mine.deploy, true); assert.equal(r.rights[1].mine["manage backups"], false);
  assert.equal((await access(conn(ws), { actions: ACTS, email: "else@x.test" })).rights[0].mine, null);
  assert.ok(seen.every((x) => x.method === "GET"));
  const { code, out } = await cli(["access"], ws, ACTIONS);
  assert.equal(code, 0);
  for (const w of [/Mendix refuses:\n.*Deployment packages: Mendix doesn't allow it for a free app/, /Whether the token may make changes/, /none yet\. It only looks/, /not: manage backups/]) assert.match(out, w);
  assert.ok(!out.includes(TOKEN));
});

test("read hides values that may be secret", async () => {
  const { out } = await cli(["read", "settings", "--env", "Acceptance"], workspace());
  assert.match(out, /Mail\.Key/); assert.match(out, /\(hidden\)/); assert.doesNotMatch(out, /hunter2/);
  assert.deepEqual(hide({ a: [{ ApiKey: "x", Password: "", Name: "n" }] }), { a: [{ ApiKey: "(hidden)", Password: "", Name: "n" }] });
});

test("plan and run from the command line", async () => {
  const ws = workspace(), p = await cli(["plan", "scale", "--env", "Acceptance", "--to", "2"], ws);
  assert.equal(p.code, 0, p.out); assert.match(p.out, /nothing changed yet/); assert.match(p.out, /without a question once Josh has asked/);
  const code = p.out.match(/run ([0-9a-f]{12})$/)[1];
  assert.equal((await cli(["run", code], ws)).code, 2);
  const q = await cli(["plan", "scale", "--env", "Acceptance", "--to", "2"], ws), code2 = q.out.match(/run ([0-9a-f]{12})$/)[1];
  assert.equal((await hook(runCmd(code2), ws)).decision, null);
  assert.match((await cli(["run", code2], ws)).out, /^DONE: Scale an environment/);
});
