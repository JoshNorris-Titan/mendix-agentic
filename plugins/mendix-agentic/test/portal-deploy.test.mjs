// SPB-266: building and deploying (lib/portal-deploy.mjs) against a stand-in for Mendix on this machine.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import * as P from "../lib/portal.mjs";
import { older } from "../lib/portal-deploy.mjs";
import { readSettings } from "../lib/settings.mjs";
import { main } from "../skills/portal-access/scripts/portal.mjs";

const APP = "11111111-2222-3333-4444-555555555555", TOKEN = "stand-in-token-123";
const id = (n) => `${String(n).repeat(8)}-0000-4000-8000-000000000000`;
const OLD = id(1), NOW = id(2), NEXT = id(3), BUILT = id(4), DONE = id(6), BAD = id(5);
const C1 = "a".repeat(40), C2 = "b".repeat(40), C3 = "abc".padEnd(40, "0");
let server, root, m, seen = [], hook = null;

// Mendix, as far as these changes see it
function mendix() {
  const pk = (PackageId, Version, day, MendixVersion = "11.12.6", Status = "Succeeded") => ({ PackageId, Version, MendixVersion, Status, Creator: "Jo", CreationDate: Date.parse(day) });
  const env = (n, name, prod, p) => ({ id: `e${n}`, name, isProduction: prod, state: "running", pkg: p, set: p, url: `https://${name}.test` });
  return { license: "licensed", packages: [pk(OLD, "1.2.9.aaaa", "2026-12-01", "11.12.0"), pk(NOW, "1.2.10.bbbb", "2026-12-10"), pk(NEXT, "1.2.11.cccc", "2026-12-20"), pk(BAD, "1.2.8.dddd", "2026-12-19", "11.12.6", "Failed")],
    envs: [env(1, "Acceptance", false, NEXT), env(2, "Production", true, NOW), env(3, "Development", false, NOW)], builds: {}, snaps: {}, log: "", waiting: false };
}
// a free app runs the new build only a while after Mendix calls it finished
function free(b) { if (m.license === "free" && b.looks === 2 && !m.neverDeploys && !m.buildEnds) { m.packages.push({ PackageId: DONE, Version: `${b.Version}.${b.Revision.slice(0, 8)}`, MendixVersion: "11.12.6", CreationDate: Date.now() }); setTimeout(() => { m.envs[0].pkg = DONE; }, 20); } }
function answer(q, body, json, r) {
  const u = new URL(q.url, "http://x"), p = u.pathname, M = q.method;
  let g;
  if (p === `/cloud4/apps/${APP}`) return json({ name: "My App", subdomain: "myapp", licenseType: m.license });
  if (p === `/cloud4/apps/${APP}/environments`) return json({ Environments: m.envs.map((e) => { const k = m.packages.find((x) => x.PackageId === e.pkg); return { id: e.id, name: e.name, isProduction: e.isProduction, state: e.state, url: e.url, package: k && { id: k.PackageId, modelVersion: k.Version, runtimeVersion: k.MendixVersion, createdOn: new Date(k.CreationDate).toISOString() } }; }) });
  if (p === `/repository/repositories/${APP}/branches/main`) return json({ name: "main", latestCommit: { id: C1, message: "Newest\n\nmore", author: { name: "Jo" }, date: "2026-12-22T10:00:00Z" } });
  if (p === `/repository/repositories/${APP}/branches/main/commits`) return u.searchParams.get("cursor") ? json({ items: [{ id: C3, message: "third", author: { name: "Jo" }, date: "2026-12-20T10:00:00Z" }], cursors: {} })
    : json({ items: [C1, C2].map((c) => ({ id: c, message: c === C1 ? "Newest\n\nmore" : "m", author: { name: "Jo" }, date: "2026-12-22T10:00:00Z" })), cursors: { next: "n1" } });
  if (/^\/repository\//.test(p)) return json({ errorCode: "RS400" }, 400);
  if (p === "/deploy1/apps/myapp/packages" && M === "GET") return m.license === "free" ? json({ errorCode: "SANDBOX_NOT_ALLOWED" }, 403) : json(m.packages);
  if (p === "/deploy1/apps/myapp/packages") { m.builds[BUILT] = { looks: 0, ...body }; return json({ PackageId: BUILT }); }
  if ((g = p.match(/^\/deploy1\/apps\/myapp\/packages\/(.+)$/))) { const b = m.builds[g[1]]; return json({ PackageId: b.looks >= 2 ? DONE : "", Version: `${b.Version}.${b.Revision.slice(0, 8)}`, Status: free(b) ?? ["Queued", "Building", m.buildEnds ?? "Succeeded"][Math.min(b.looks++, 2)] }); }
  if ((g = p.match(/^\/deploy2\/apps\/[^/]+\/environments\/(e\d)\/snapshots(?:\/(.+))?$/))) {
    if (M === "POST") { m.snaps.s1 = 0; return json({ snapshot_id: "s1", state: "queued" }); }
    return json({ snapshot_id: g[2], state: ["queued", "running", m.backupEnds ?? "completed"][Math.min(m.snaps[g[2]]++, 2)], status_message: m.backupEnds ? "disk full" : null });
  }
  if ((g = p.match(/^\/deploy1\/apps\/myapp\/environments\/([^/]+)(?:\/(.+))?$/))) {
    const e = m.envs.find((x) => x.name === g[1]), v = m.packages.find((x) => x.PackageId === e.pkg);
    if (!g[2]) return json({ Status: e.state === "running" ? "Running" : "Stopped", ModelVersion: v?.Version });
    if (g[2] === "settings") return json({ Constants: [{ Name: "Mod.Url", Value: "secret-a", DeployedValue: m.waiting ? "secret-b" : "secret-a" }], ScheduledEvents: [] });
    if (g[2] === "transport") { e.set = body.PackageId; return json({}); }
    if (g[2] === "stop") { e.state = "stopped"; return json({}); }
    if (g[2] === "start") { e.pkg = e.set; e.job = 0; if (!m.startFails) e.state = "running"; return json({ JobId: "j1" }); }
    if (g[2] === "start/j1") return m.startFails && e.job++ > 0 ? json({ errorCode: m.startFails, errorMessage: "Cannot start app. Startup action failed." }, 500) : json({ Status: m.startFails ? "Starting" : "Started" });
    if (/^logs\//.test(g[2])) return json({ DownloadUrl: `${process.env.MENDIX_PORTAL_TEST}/s3/log?sig=1` });
  }
  if (p === "/s3/log") { r.writeHead(206); return r.end(m.log); }
  json({}, 404);
}
before(async () => {
  server = http.createServer((q, r) => { let b = ""; q.on("data", (c) => (b += c)); q.on("end", () => {
    seen.push({ method: q.method, url: q.url, auth: q.headers.authorization, body: b });
    const json = (x, s = 200) => { r.writeHead(s, { "content-type": "application/json" }); r.end(JSON.stringify(x)); };
    if (hook?.(q, json, r)) return;
    answer(q, b ? JSON.parse(b) : null, json, r);
  }); });
  server.keepAliveTimeout = 120000;   // a slow machine: the server doesn't hang up between two requests
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  process.env.MENDIX_PORTAL_TEST = `http://127.0.0.1:${server.address().port}`;
  delete process.env.MENDIX_AUTONOMOUS_RUN;
  root = fs.mkdtempSync(path.join(os.tmpdir(), "portal-deploy-"));
  process.env.LOCALAPPDATA = path.join(root, "local");   // planning a change notes its words there: never this user's own
});
after(() => { server.close(); server.closeAllConnections(); fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }); });
beforeEach(() => { m = mendix(); seen = []; hook = null; });

let n = 0;
function workspace() {
  const ws = path.join(root, `w${n++}`), co = path.join(ws, "main");
  fs.mkdirSync(path.join(ws, ".claude"), { recursive: true }); fs.mkdirSync(co);
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), "{}");
  execFileSync("git", ["init", "-q", co]); execFileSync("git", ["-C", co, "remote", "add", "origin", `https://git.api.mendix.com/${APP}.git`]);
  return ws;
}
const conn = (ws) => P.open({ workspace: ws, project: readSettings(ws), token: TOKEN, pauseMs: 2, minuteMs: 30 });
const sent = () => seen.filter((x) => x.method !== "GET").map((x) => x.url.split("/").at(-1));
async function go(action, args, env, before = () => {}) {
  const already = sent(), ws = workspace(), c = conn(ws), { code, plan } = await c.plan(action, args, env);
  assert.deepEqual(sent(), already, "planning only looks");
  await before();
  const r = await c.run(code, P.giveKey(ws, code));
  return { ws, plan, ...r.seen, log: fs.readFileSync(path.join(P.portalDir(ws), "changes.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l)) };
}
const env = (name) => m.envs.find((e) => e.name === name);

test("Production: asked for, a finished backup first, then copy, stop, start and a look", async () => {
  const r = await go("deploy", { package: "1.2.11.cccc" }, "Production");
  assert.match(r.plan.why, /changes Production/);
  for (const w of [/Deploy 1\.2\.11\.cccc/, /Running now: 1\.2\.10\.bbbb/, /Also running this build: Acceptance/, /A backup is made first/, /offline while it stops and starts/]) assert.ok(r.plan.says.some((s) => w.test(s)), w);
  assert.equal(r.ok, true, r.line);
  assert.deepEqual(sent(), ["snapshots", "transport", "stop", "start"]);
  assert.equal(JSON.parse(seen.find((x) => /transport$/.test(x.url)).body).PackageId, NEXT);
  assert.equal(JSON.parse(seen.find((x) => /start$/.test(x.url)).body).AutoSyncDb, true);
  assert.ok(seen.findIndex((x) => x.url.endsWith("/transport")) > seen.findLastIndex((x) => /snapshots\/s1$/.test(x.url)));
  assert.match(r.line, /Production is running 1\.2\.11\.cccc.*before it was 1\.2\.10\.bbbb/);
  assert.deepEqual(r.log.filter((l) => l.step && l.result === "done").map((l) => l.step), ["Back up", "Copy the build", "Stop the app", "Start the app", "Check"]);
});

test("no finished backup, no deploy", async () => {
  m.backupEnds = "failed";
  const r = await go("deploy", { package: NEXT }, "Production");
  assert.equal(r.ok, false); assert.match(r.line, /backup failed: disk full[\s\S]*Nothing was deployed/);
  assert.deepEqual(sent(), ["snapshots"]);
  m = mendix(); seen = []; hook = (q, json) => q.method === "POST" && /snapshots$/.test(q.url) && (json({ errorCode: "NO_ACCESS" }, 403), true);
  assert.match((await go("deploy", { package: NEXT }, "Production")).line, /403[\s\S]*Nothing was deployed/);
  assert.deepEqual(sent(), ["snapshots"]);
  // somebody else deployed while it ran
  m = mendix(); seen = []; hook = (q) => { if (/snapshots\/s1$/.test(q.url)) env("Production").pkg = OLD; };
  assert.match((await go("deploy", { package: NEXT }, "Production")).line, /changed while the backup ran[\s\S]*Nothing was deployed/);
  assert.deepEqual(sent(), ["snapshots"]);
});

test("another environment: no box and no backup; a stopped one is only started", async () => {
  const r = await go("deploy", { package: NEXT }, "Development");
  assert.equal(r.plan.why, null); assert.equal(r.ok, true, r.line); assert.deepEqual(sent(), ["transport", "stop", "start"]);
  m = mendix(); seen = []; env("Development").state = "stopped"; m.waiting = true;
  const s = await go("deploy", { package: NOW }, "Development");
  assert.equal(s.ok, true, s.line); assert.deepEqual(sent(), ["transport", "start"]);
  assert.ok(s.plan.says.some((x) => /the same build; the app isn't running, and this starts it/.test(x)));
  assert.ok(s.plan.says.some((x) => /waiting settings take effect: Mod\.Url/.test(x)));
  assert.ok(!JSON.stringify(s.plan).includes("secret-"));
});

test("a deploy goes by the environment itself when the list is behind: a stopped app gets no stop, a running one does", async () => {
  for (const name of ["Development", "Production"]) for (const real of ["stopped", "running"]) {
    m = mendix(); seen = []; const e = env(name); let started = false; e.state = real;
    // the list says the other one until the app was started
    hook = (q, json, r) => { if (/\/start$/.test(q.url)) started = true; if (started || !/environments\?|environments$/.test(q.url) || q.method !== "GET") return false; e.state = real === "stopped" ? "running" : "stopped"; answer(q, null, json, r); e.state = real; return true; };
    const r = await go("deploy", { package: "1.2.11.cccc" }, name); assert.equal(r.ok, true, r.line);
    assert.deepEqual(sent().filter((x) => x !== "snapshots"), real === "stopped" ? ["transport", "start"] : ["transport", "stop", "start"], `${name} ${real}`);
    assert.ok(r.plan.says.some((s) => (real === "stopped" ? /^There now: 1\.2\.10.*this starts it/ : /^Running now: 1\.2\.10/).test(s)));
  }
});

const lagging = (e, state, pkg, until = () => false) => { hook = (q, json, r) => { if (until() || q.method !== "GET" || !/environments\?|environments$/.test(q.url)) return false; const was = [e.state, e.pkg]; e.state = state; if (pkg !== undefined) e.pkg = pkg; answer(q, null, json, r); [e.state, e.pkg] = was; return true; }; };
test("a deploy that fails says how the environment itself is, and the list when that says something else", async () => {
  lagging(env("Development"), "running"); m.startFails = "START_FAILED";
  let r = await go("deploy", { package: NEXT }, "Development"); assert.match(r.line, /Development is stopped now\. The list of environments says "running"/);
  m = mendix(); seen = []; hook = null; m.startFails = "START_FAILED";
  r = await go("deploy", { package: NEXT }, "Development"); assert.match(r.line, /Development is stopped now\./); assert.doesNotMatch(r.line, /The list of environments/);
  m = mendix(); seen = []; m.backupEnds = "failed"; env("Production").state = "stopped"; lagging(env("Production"), "running");
  r = await go("deploy", { package: NEXT }, "Production"); assert.match(r.line, /Nothing was deployed.*Production is stopped now\. The list of environments says "running"/);
  m = mendix(); seen = []; m.startFails = "START_FAILED"; hook = (q, json) => sent().includes("start") && /environments\/Development$/.test(q.url) && (json({}, 502), true);
  r = await go("deploy", { package: NEXT }, "Development"); assert.match(r.line, /The list of environments says Development is stopped now; the environment itself gave no answer/);
});

test("what the environment itself says decides; only an empty one, or one without a build that gives no answer, goes by the list", async () => {
  const plan = async () => (await conn(workspace()).plan("deploy", { package: NEXT }, "Development")).plan, answers = (x, s = 200) => { hook = (q, json) => /environments\/Development$/.test(q.url) && !sent().includes("start") && (json(x, s), true); };
  for (const Status of ["Starting", "Stopping"]) for (const state of ["running", "stopped", "notdeployed"]) { env("Development").state = state; answers({ Status }); await assert.rejects(plan(), new RegExp(`Development is "${Status}" now`), `${Status} ${state}`); }
  for (const state of ["running", "stopped"]) { env("Development").state = state; answers({ Status: "Empty" }); assert.equal((await plan()).facts.state, state); answers({}, 403); await assert.rejects(plan(), undefined, "a refused look isn't an answer"); }
  Object.assign(env("Development"), { state: "notdeployed", pkg: null }); answers({ errorCode: "ENVIRONMENT_NOT_FOUND" }, 404);
  const r = await go("deploy", { package: NEXT }, "Development"); assert.equal(r.ok, true, r.line); assert.deepEqual(sent(), ["transport", "start"]);
});

test("a list without a build: the version the environment gives is the one that is there", async () => {
  for (const state of ["running", "stopped"]) {
    m = mendix(); seen = []; const e = env("Development"); e.state = state; lagging(e, "notdeployed", null, () => sent().includes("start"));
    const r = await go("deploy", { package: NEXT }, "Development"); assert.equal(r.ok, true, r.line);
    assert.ok(r.plan.says.some((s) => s.startsWith(`${state === "running" ? "Running now" : "There now"}: 1.2.10.bbbb (Mendix 11.12.6)`)), r.plan.says.join("|"));
    assert.deepEqual(sent(), state === "running" ? ["transport", "stop", "start"] : ["transport", "start"]); assert.match(r.line, new RegExp(`build before it was 1\\.2\\.10\\.bbbb \\(package ${NOW}`));
  }
});

test("an environment that was given Production's data: a deploy asks and says why, running or stopped", async () => {
  const ws = workspace(), note = (real) => { fs.mkdirSync(P.portalDir(ws), { recursive: true }); fs.appendFileSync(path.join(P.portalDir(ws), "changes.jsonl"), `${JSON.stringify({ at: `2026-12-2${real ? 2 : 3}T10:00:00Z`, data: { env: "e3", real } })}\n`); };
  const plan = async (name) => (await conn(ws).plan("deploy", { package: "1.2.11.cccc" }, name)).plan;
  note(true);
  for (const state of ["running", "stopped"]) { env("Development").state = state; const p = await plan("Development"); assert.match(p.why ?? "", /scheduled jobs on real people's data/, state); assert.ok(p.says.some((s) => /REAL PEOPLE'S DATA from Production on 2026-12-22.*This starts them/.test(s)), state); }
  assert.equal((await plan("Acceptance")).why, null, "another environment doesn't ask"); assert.match((await plan("Production")).why, /changes Production/);
  fs.appendFileSync(path.join(P.portalDir(ws), "changes.jsonl"), `${JSON.stringify({ at: "2026-12-22T10:00:00Z", data: { env: "e2", real: true } })}\n`); assert.ok(!(await plan("Production")).says.some((s) => /REAL PEOPLE/.test(s)), "Production always has them");
  note(false); assert.equal((await plan("Development")).why, null, "nor once other data replaced it");
});

test("a failed start: why, the log lines, how to go back, and that data stays changed", async () => {
  m.startFails = "STARTUP_ACTION_FAILED";
  const at = (d) => new Date(Date.now() + d).toISOString().replace("Z", "000");
  m.log = `${at(-3600000)} [APP/PROC/WEB/0]   ERROR - Core: from before\n${at(500)} [APP/PROC/WEB/0]   INFO - Core: fine\n${at(1000)} [APP/PROC/WEB/0]   ERROR - Core: After startup failed Password=hunter2\njava.lang.Boom: no\n`;
  const r = await go("deploy", { package: NEXT }, "Development");
  assert.equal(r.ok, false);
  for (const w of [/STARTUP_ACTION_FAILED/, /Development is stopped now/, /After startup failed Password=\(hidden\)/, /java\.lang\.Boom: no/, new RegExp(`plan deploy --env "Development" --package ${NOW}`), /doesn't undo changes to the data/]) assert.match(r.line, w);
  assert.doesNotMatch(r.line, /from before|hunter2/);
  assert.equal(seen.find((x) => x.url.startsWith("/s3/")).auth, undefined);
  // and back
  m.startFails = null; seen = [];
  const b = await go("deploy", { package: NOW }, "Development");
  assert.equal(b.ok, true, b.line); assert.deepEqual(sent(), ["transport", "start"]);
});

test("an older build says what going back doesn't do, also about an older Mendix version", async () => {
  const { plan } = await conn(workspace()).plan("deploy", { package: OLD }, "Production");
  assert.ok(plan.says.some((s) => /older build back\. It doesn't undo changes to the data/.test(s)));
  assert.ok(plan.says.some((s) => /older Mendix version \(11\.12\.0\)/.test(s)));
  assert.deepEqual([older("11.9.0", "11.12.0"), older("11.12.0", "11.12.0"), older("12.0.0", "11.12.0")], [true, false, false]);
});

test("cut off or refused halfway: what finished, how the environment is now, and nothing sent twice", async () => {
  const cut = (re) => (q) => q.method === "POST" && re.test(q.url) && (q.socket.destroy(), true);
  for (const [re, word, last] of [[/transport$/, /may or may not have been copied/, "transport"], [/stop$/, /may not have stopped/, "stop"], [/start$/, /answer from Mendix was lost[\s\S]*was copied and the app was stopped, and starting it was tried[\s\S]*Development is stopped now/, "start"]]) {
    m = mendix(); seen = []; hook = cut(re);
    const r = await go("deploy", { package: NEXT }, "Development");
    assert.equal(r.ok, false); assert.match(r.line, word); assert.match(r.line, /To put the previous build back/);
    assert.equal(sent().at(-1), last); assert.equal(sent().filter((x) => x === last).length, 1);
  }
  m = mendix(); seen = []; hook = (q, json) => /transport$/.test(q.url) && (json({ errorCode: "TRANSPORT_NOT_ALLOWED" }, 403), true);
  assert.match((await go("deploy", { package: NEXT }, "Development")).line, /TRANSPORT_NOT_ALLOWED[\s\S]*wasn't copied and the app wasn't stopped/);
  assert.deepEqual(sent(), ["transport"]);
});

test("a look that fails is tried again; a build Mendix still unpacks is copied a moment later", async () => {
  let looks = 0, copies = 0;
  hook = (q, json) => (/start\/j1$/.test(q.url) && looks++ < 2 ? (json({}, 502), true) : /transport$/.test(q.url) && copies++ < 2 ? (json({}, 503), true) : false);
  const r = await go("deploy", { package: NEXT }, "Development");
  assert.equal(r.ok, true, r.line); assert.equal(copies, 3); assert.equal(sent().filter((x) => x === "start").length, 1);
});

test("what can't be deployed is refused while planning, before anything is sent", async () => {
  const c = conn(workspace()), no = (a, e, w) => assert.rejects(c.plan("deploy", a, e), (x) => x instanceof P.Refused && w.test(x.message));
  await no({ package: id(9) }, "Development", /has no package/);
  await no({ package: BAD }, "Development", /isn't ready: Mendix calls it "Failed"/);
  await no({}, "Development", /needs package/);
  await no({ package: "../x" }, "Development", /not a value/);
  await no({ package: NEXT }, undefined, /needs --env/);
  env("Development").state = "starting";
  await assert.rejects(conn(workspace()).plan("deploy", { package: NEXT }, "Development"), /is "starting" now/);
  for (const x of ["stop", "start", "transport", "backup-start"]) { await assert.rejects(c.plan(x, {}, "Development"), P.Refused); await assert.rejects(c.read(x, {}, "Development"), P.Refused); }
  assert.deepEqual(sent(), []);
});

test("a build: from a commit that is on Mendix's server, under the next version", async () => {
  const r = await go("build", {});
  assert.equal(r.plan.why, null); assert.match(r.plan.says[0], /version 1\.2\.12 from commit aaaaaaaa on main: "Newest"/); assert.ok(r.plan.says.includes("Nothing is deployed by this"));
  assert.equal(r.ok, true, r.line); assert.match(r.line, new RegExp(`Built 1\\.2\\.12\\.aaaaaaaa \\(package ${DONE}\\).*isn't on any environment`));
  assert.deepEqual(JSON.parse(seen.find((x) => x.method === "POST").body), { Branch: "main", Revision: C1, Version: "1.2.12", Description: "Built from commit aaaaaaaa" });
  seen = [];
  assert.equal((await go("build", { commit: "abc0000", version: "2.0.0" })).plan.args.commit, C3);   // on the second page
  const c = conn(workspace());
  await assert.rejects(c.plan("build", { commit: "fffffff" }), (e) => e instanceof P.Refused && /isn't on branch "main" on Mendix's server.*push it first/.test(e.message));
  await assert.rejects(c.plan("build", { branch: "nope" }), /no branch "nope"/);
  await assert.rejects(c.plan("build", { version: "1.2" }), P.Refused);
});

test("a failed, refused or cut-off build is said as it is", async () => {
  m.buildEnds = "Failed";
  assert.match((await go("build", {})).line, /couldn't build it/);
  for (const [f, w] of [[(q, json) => json({ errorCode: "INVALID_VERSION" }, 400), /INVALID_VERSION[\s\S]*Nothing was built/], [(q) => q.socket.destroy(), /may or may not have started/]]) {
    m = mendix(); seen = []; hook = (q, json) => q.method === "POST" && (f(q, json), true);
    const r = await go("build", {}); assert.equal(r.ok, false); assert.match(r.line, w); assert.equal(sent().length, 1);
  }
});

test("a free app: building is deploying, and deploy says so", async () => {
  m.license = "free"; m.envs = [{ ...m.envs[2], name: "Sandbox" }];
  await assert.rejects(conn(workspace()).plan("deploy", { package: NEXT }, "Sandbox"), /free app.*Use build/);
  const r = await go("build", { commit: C2 });
  assert.equal(r.plan.where, "My App, Sandbox"); assert.ok(r.plan.says.some((s) => /replaces what is running.*doesn't undo changes to the data/.test(s)));
  assert.equal(r.ok, true, r.line); assert.match(r.line, /Built 1\.2\.11\.bbbbbbbb.*Sandbox runs it now/);
  m.envs[0].isProduction = true;
  assert.match((await conn(workspace()).plan("build", {})).plan.why, /changes Production/);
});

test("last: how far the newest change got, also when it was cut off", async () => {
  const cli = async (ws) => { const out = [], l = console.log, d = process.env.CLAUDE_PROJECT_DIR; console.log = (s = "") => out.push(s); process.env.CLAUDE_PROJECT_DIR = ws; try { return [await main(["last"]), out.join("\n")]; } finally { console.log = l; d === undefined ? delete process.env.CLAUDE_PROJECT_DIR : (process.env.CLAUDE_PROJECT_DIR = d); } };
  const r = await go("deploy", { package: NEXT }, "Development"), f = path.join(P.portalDir(r.ws), "changes.jsonl");
  assert.match((await cli(r.ws))[1], /Deploy 1\.2\.11[\s\S]*Stop the app: done[\s\S]*Development is running/);
  fs.writeFileSync(f, fs.readFileSync(f, "utf8").split("\n").slice(0, 5).join("\n") + "\n");
  assert.match((await cli(r.ws))[1], /cut off\. Look at the environment/);
  assert.deepEqual(await cli(workspace()), [0, "No change has been made from this project yet."]);
});

test("a free app's failed build says how the app is now", async () => {
  m.license = "free"; m.envs = [{ ...m.envs[2], name: "Sandbox" }]; m.buildEnds = "Failed";
  assert.match((await go("build", {})).line, /couldn't build it[\s\S]*Sandbox is running on 1\.2\.10\.bbbb now/);
  // a free app going to sleep between the plan and the run changes nothing about it
  m = mendix(); seen = []; m.license = "free"; m.envs = [{ ...m.envs[2], name: "Sandbox" }];
  assert.equal((await go("build", {}, undefined, () => { m.envs[0].state = "stopped"; setTimeout(() => { m.envs[0].state = "running"; }, 40); })).ok, true);
});

test("nothing sent to the Portal names the tooling, and the plan shows the words that are", async () => {
  const b = await go("build", {}), d = await go("deploy", { package: NEXT }, "Production");
  assert.doesNotMatch(seen.map((x) => x.body).join(), /claude|agent|\bAI\b/i);
  assert.ok(b.plan.says.some((s) => s.includes('"Built from commit aaaaaaaa"'))); assert.ok(d.plan.says.some((s) => s.includes('"Before a deploy"')));
});

test("a log that can't be read isn't a log without errors, and what it shows isn't kept", async () => {
  for (const f of [(q, json) => /\/logs\//.test(q.url) && (json({}, 403), true), (q, json) => q.url.startsWith("/s3/") && (json({}, 500), true)]) {
    m = mendix(); seen = []; m.startFails = "START_FAILED"; hook = f;
    const r = await go("deploy", { package: NEXT }, "Development");
    assert.match(r.line, /log couldn't be read/); assert.doesNotMatch(r.line, /shows no error lines/);
  }
  hook = null; m = mendix(); m.startFails = "START_FAILED"; m.log = `${new Date(Date.now() + 500).toISOString().replace("Z", "000")} [APP]   ERROR - Core: boom\n`;
  const r = await go("deploy", { package: NEXT }, "Development");
  assert.match(r.line, /boom/); assert.doesNotMatch(JSON.stringify(r.log), /boom/); assert.match(r.log.at(-1).line, /To put the previous build back/);
  const at = "2026-12-22T10:00:00.000000";
  const lines = P.errorLines(["password: hunter2", '{"password":"hunter2","a":1}', "Authorization: Bearer hunter2", "sent Bearer hunter2", 'apikey = "hunter2 x"'].map((x) => `${at} [APP]   ERROR - Core: ${x}`).join("\n"));
  assert.equal(lines.length, 5); assert.doesNotMatch(lines.join(), /hunter2/);
});

test("a passing error during the start isn't a failed start", async () => {
  let looks = 0;
  hook = (q, json) => /start\/j1$/.test(q.url) && looks++ < 1 && (json({ errorCode: "SERVICE_UNAVAILABLE" }, 503), true);
  assert.equal((await go("deploy", { package: NEXT }, "Development")).ok, true);
});

test("an environment with no build yet; two failed deploys in a row go back to the build that ran", async () => {
  env("Development").state = "notdeployed"; env("Development").pkg = null;
  const r = await go("deploy", { package: NEXT }, "Development");
  assert.equal(r.ok, true, r.line); assert.deepEqual(sent(), ["transport", "start"]); assert.ok(r.plan.says.some((s) => /There now: no build/.test(s)));
  m = mendix(); m.startFails = "START_FAILED";
  const ws = workspace(), dep = async (p) => { const c = conn(ws), { code, plan } = await c.plan("deploy", { package: p }, "Development"); return { plan, ...(await c.run(code, P.giveKey(ws, code))).seen }; };
  assert.match((await dep(NEXT)).line, new RegExp(`--package ${NOW}`));
  const two = await dep(OLD);
  assert.ok(two.plan.says.some((s) => /1\.2\.11\.cccc wasn't seen to start here; the last build that ran was 1\.2\.10\.bbbb/.test(s)));
  assert.match(two.line, new RegExp(`--package ${NOW}`)); assert.doesNotMatch(two.line, /app was stopped/);
  m.startFails = null;
  const back = await dep(NOW); assert.equal(back.ok, true, back.line);
});

test("a stop or start whose answer is lost, but that worked: it looks, goes on, and sends nothing twice", async () => {
  hook = (q, json) => { const g = q.method === "POST" && q.url.match(/\/(stop|start)$/); if (!g) return false; const e = env("Development"); setTimeout(() => { if (g[1] === "stop") e.state = "stopped"; else { e.pkg = e.set; e.state = "running"; } }, 15); json({}, 502); return true; };
  const r = await go("deploy", { package: NEXT }, "Development");
  assert.equal(r.ok, true, r.line); assert.deepEqual(sent(), ["transport", "stop", "start"]);
  m = mendix(); seen = []; hook = (q, json) => q.method === "POST" && /stop$/.test(q.url) && (json({ errorCode: "STOP_FAILED" }, 500), true);
  assert.match((await go("deploy", { package: NEXT }, "Development")).line, /STOP_FAILED[\s\S]*Development is running now/); assert.deepEqual(sent(), ["transport", "stop"]);
});

test("the plan is true about where else the build runs", async () => {
  env("Acceptance").state = "stopped";
  const { plan } = await conn(workspace()).plan("deploy", { package: NEXT }, "Production");
  assert.ok(plan.says.includes("No other environment is running this build")); assert.ok(plan.says.includes("Has this build but ISN'T running: Acceptance"));
});

test("the build to go back to is the one that ran", async () => {
  const ws = workspace(), plan = async (p, w = ws) => (await conn(w).plan("deploy", { package: p }, "Development")).plan;
  const run = async (p) => { const c = conn(ws), { code } = await c.plan("deploy", { package: p }, "Development"); return (await c.run(code, P.giveKey(ws, code))).seen; };
  m.startFails = "START_FAILED"; assert.equal((await run(NEXT)).ok, false);
  // it came up after all: it is the one that runs now
  env("Development").state = "running";
  assert.equal((await plan(OLD)).facts.good.id, NEXT);
  // cut off during the start: the note made before it tells
  env("Development").state = "stopped";
  const f = path.join(P.portalDir(ws), "changes.jsonl"), all = fs.readFileSync(f, "utf8").split("\n");
  fs.writeFileSync(f, all.slice(0, all.findIndex((l) => /"Start the app"/.test(l)) + 1).join("\n") + "\n");
  assert.equal((await plan(OLD)).facts.good.id, NOW);
  // copied, not restarted: the old one still runs
  m = mendix(); hook = (q, json) => /environments\/Development$/.test(q.url) && (json({ Status: "Running", ModelVersion: "1.2.10.bbbb" }), true); env("Development").pkg = NEXT;
  const p = await plan(OLD, workspace()); assert.equal(p.facts.good.id, NOW); assert.ok(p.says.some((s) => /was copied there but isn't running yet; what runs is 1\.2\.10/.test(s)));
  // no longer kept by Mendix
  hook = null; m = mendix(); m.packages = m.packages.filter((x) => x.PackageId !== NOW); hook = (q, json, r) => /environments\?expand/.test(q.url) && (json({ Environments: [{ id: "e3", name: "Development", isProduction: false, state: env("Development").state, package: { id: NOW, modelVersion: "1.2.10.bbbb", runtimeVersion: "11.12.6", createdOn: "2026-12-10" } }] }), true);
  m.startFails = "START_FAILED";
  assert.ok((await plan(NEXT)).says.some((s) => /no longer keeps 1\.2\.10\.bbbb/.test(s)));
  const r = await run(NEXT); assert.match(r.line, /can't be put back/); assert.doesNotMatch(r.line, /plan deploy --env/);
});

test("the log: not the goodbye of a normal stop, the late lines too, and both days of a start over midnight", async () => {
  const at = (d) => new Date(Date.now() + d).toISOString().replace("Z", "000"), bye = `${at(1000)} [APP]   CRITICAL - RuntimeWatchdog: terminating container, goodbye\n`;
  let gets = 0; m.startFails = "START_FAILED"; m.log = bye;
  hook = (q) => { if (q.url.startsWith("/s3/") && ++gets === 2) m.log = `${bye}${at(1000)} [APP]   ERROR - Core: first\n`; if (gets === 3) m.log += `${at(1000)} [APP]   ERROR - Core: real reason\n`; };
  const r = await go("deploy", { package: NEXT }, "Development");
  assert.match(r.line, /first[\s\S]*real reason/); assert.doesNotMatch(r.line, /goodbye/);
  hook = null; m = mendix(); seen = []; m.startFails = "START_FAILED";
  const real = Date.now, off = Date.parse("2026-12-22T23:59:50.000Z") - real(); let jump = 0;
  hook = (q) => { if (/start\/j1$/.test(q.url)) jump = 60000; };
  const ws = workspace(), c = conn(ws);
  try { Date.now = () => real() + off + jump; const { code } = await c.plan("deploy", { package: NEXT }, "Development"); await c.run(code, P.giveKey(ws, code)); } finally { Date.now = real; }
  assert.deepEqual([...new Set(seen.filter((x) => /logs\//.test(x.url)).map((x) => x.url.slice(-10)))], ["2026-12-22", "2026-12-23"]);
});

test("Mendix's own words are cleaned of secrets too; custom settings, long versions", async () => {
  m.startFails = "START_FAILED"; hook = (q, json) => /start\/j1$/.test(q.url) && (json({ errorCode: "START_FAILED", errorMessage: "jdbc password=hunter2" }, 500), true);
  const r = await go("deploy", { package: NEXT }, "Development");
  assert.match(r.line, /START_FAILED/); assert.doesNotMatch(r.line + JSON.stringify(r.log), /hunter2/);
  const at = "2026-12-22T10:00:00.000000";
  for (const x of ["accessKey: hunter2", "secretAccessKey: hunter2", "private key: hunter2", "password is hunter2", "X-Api-Key hunter2", String.raw`{"password":"a\"hunter2","b":1}`]) assert.doesNotMatch(P.errorLines(`${at} [APP]   ERROR - Core: ${x}`).join(), /hunter2/, x);
  m = mendix(); hook = (q, json) => /settings$/.test(q.url) && (json({ Constants: [], ScheduledEvents: [], CustomSettings: [{ Name: "x.y", Value: "v" }] }), true);
  assert.ok((await conn(workspace()).plan("deploy", { package: NEXT }, "Development")).plan.says.some((s) => /Custom runtime settings.*x\.y/.test(s)));
  hook = null; m.packages[2].Version = "20261222.1.1.x"; assert.equal((await go("build", {})).plan.args.version, "20261222.1.2");
});

test("a log look that fails takes nothing away from what was read", async () => {
  const at = () => new Date(Date.now() + 1000).toISOString().replace("Z", "000");
  for (const bad of [1, 2]) {   // the first look fails, or the one after the lines were found
    m = mendix(); m.startFails = "START_FAILED"; let gets = 0;
    hook = (q, json) => { if (!q.url.startsWith("/s3/")) return false; m.log = `${at()} [APP]   ERROR - Core: real reason\n`; return ++gets === bad && (json({}, 503), true); };
    const r = await go("deploy", { package: NEXT }, "Development");
    assert.match(r.line, /real reason/); assert.doesNotMatch(r.line, /couldn't be read/);
  }
  // the end of the file has moved past the lines by the second look
  m = mendix(); m.startFails = "START_FAILED"; let looks = 0;
  hook = (q) => { if (q.url.startsWith("/s3/")) m.log = looks++ ? "" : `${at()} [APP]   ERROR - Core: real reason\n`; };
  assert.match((await go("deploy", { package: NEXT }, "Development")).line, /real reason/);
  // Mendix says no: asked once
  m = mendix(); m.startFails = "START_FAILED"; let asked = 0;
  hook = (q, json) => /\/logs\//.test(q.url) && (asked++, json({}, 403), true);
  assert.match((await go("deploy", { package: NEXT }, "Development")).line, /couldn't be read/); assert.equal(asked, 1);
  // over midnight, with no file for the new day yet
  m = mendix(); m.startFails = "START_FAILED";
  const real = Date.now, off = Date.parse("2026-12-22T23:59:50.000Z") - real(); let jump = 0;
  hook = (q, json) => { if (/start\/j1$/.test(q.url)) jump = 60000; return /logs\/2026-12-23$/.test(q.url) && (json({}, 404), true); };
  m.log = "2026-12-22T23:59:58.000000 [APP]   ERROR - Core: real reason\n";
  const ws = workspace(), c = conn(ws); let r;
  try { Date.now = () => real() + off + jump; const { code } = await c.plan("deploy", { package: NEXT }, "Development"); r = (await c.run(code, P.giveKey(ws, code))).seen; } finally { Date.now = real; }
  assert.match(r.line, /real reason/);
});

test("a refused copy of another build doesn't hide that the build there never started", async () => {
  const ws = workspace(), run = async (p) => { const c = conn(ws), { code, plan } = await c.plan("deploy", { package: p }, "Development"); return { plan, ...(await c.run(code, P.giveKey(ws, code))).seen }; };
  m.startFails = "START_FAILED"; assert.equal((await run(NEXT)).ok, false);
  hook = (q, json) => /transport$/.test(q.url) && (json({ errorCode: "NO_ACCESS" }, 403), true);
  assert.match((await run(OLD)).line, /wasn't copied/);
  const { plan } = await conn(ws).plan("deploy", { package: OLD }, "Development");
  assert.equal(plan.facts.good.id, NOW); assert.ok(plan.says.some((s) => /1\.2\.11\.cccc wasn't seen to start here/.test(s)));
  // a later deploy that worked makes the old failure history: the build there now was put there by someone else
  hook = null; m.startFails = null; assert.equal((await run(NOW)).ok, true);
  Object.assign(env("Development"), { pkg: NEXT, state: "stopped" });
  assert.equal((await conn(ws).plan("deploy", { package: OLD }, "Development")).plan.facts.good.id, NEXT);
});

test("copied but not restarted: the plan and the way back are about the build that runs", async () => {
  const says = async (p) => (await conn(workspace()).plan("deploy", { package: p }, "Development")).plan;
  hook = (q, json) => /environments\/Development$/.test(q.url) && (json({ Status: "Running", ModelVersion: "1.2.10.bbbb" }), true); env("Development").pkg = NEXT;
  let p = await says(NEXT);
  assert.ok(p.says.includes("Running now: 1.2.10.bbbb (Mendix 11.12.6)")); assert.ok(p.says.some((s) => /1\.2\.11\.cccc was copied there but isn't running yet; what runs is 1\.2\.10\.bbbb/.test(s)));
  // older than the copied build, but not than the one that runs
  assert.ok(!(await says(NOW)).says.some((s) => /puts an older build back/.test(s)));
  // the one that runs isn't kept any more, or its name fits two builds
  const kept = m.packages; m.packages = kept.filter((x) => x.PackageId !== NOW); p = await says(NEXT);
  assert.ok(p.says.some((s) => /^Running now: 1\.2\.10\.bbbb \(Mendix unknown\)$/.test(s))); assert.ok(p.says.some((s) => /can't be put back: Mendix no longer keeps 1\.2\.10\.bbbb/.test(s)));
  p = await says(OLD); assert.ok(p.says.some((s) => /puts an older build back/.test(s))); assert.ok(p.says.some((s) => /older Mendix version \(11\.12\.0\)/.test(s)));
  m.packages = [...kept, { ...kept[1], PackageId: id(7), Status: "Failed" }]; assert.equal((await says(NEXT)).facts.good.id, NOW);
  m.packages = [...kept, { ...kept[1], PackageId: id(7) }]; p = await says(NEXT);
  assert.ok(p.says.some((s) => /more than one build is called 1\.2\.10\.bbbb/.test(s)));
});

test("a password with a comma or a brace in it is hidden whole", () => {
  for (const x of ["jdbc password=hun,ter2 x", "password=hun}ter2", "password: hun,ter2", "password=hun;ter2", "password=hun&ter2"]) assert.doesNotMatch(P.errorLines(`2026-12-22T10:00:00.000000 [APP]   ERROR - Core: ${x}`).join(), /ter2/, x);
});
