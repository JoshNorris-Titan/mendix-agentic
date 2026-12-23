// SPB-269: the team, permissions, making and deleting a project (lib/portal-project.mjs) against a stand-in for Mendix on this machine.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as P from "../lib/portal.mjs";
import { holdsYes } from "../lib/portal-yes.mjs";
import { main } from "../skills/portal-access/scripts/portal.mjs";
import { readSettings } from "../lib/settings.mjs";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), CLI = path.join(PLUGIN, "skills", "portal-access", "scripts", "portal.mjs");
const APP = "11111111-2222-3333-4444-555555555555", TOKEN = "stand-in-token-123", SESSION = "0a0a0a0a-1111-2222-3333-444444444444";
const id = (n) => `${String(n).repeat(8)}-0000-4000-8000-000000000000`;
const JOSH = id(1), ANN = id(2), BOB = id(3), EVE = id(4), MASTER = id(5), DEV = id(6), COMPANY = id(7), NEW = id(8), JOB = id(9);
let server, root, m, seen = [], hook = null;

function mendix() {
  const role = (roleId, roleName, isAdministrator, more = {}) => ({ roleId, roleName, isAdministrator, hasRepositoryAccess: true, hasCloudAccess: true, hasStoryAccess: true, hasInvitationRights: isAdministrator,
    environmentPermissions: [{ environmentType: "non_production", accessType: "access", hasTransportRights: true }, { environmentType: "production", accessType: "no_access" }], ...more });
  const row = (userId, on) => ({ member: { userId }, canDeployApp: "true", canManageBackups: "false", canViewAlerts: "true", canAccessAPI: "true", canViewLogs: "true", canManagePrivileges: String(on) });
  return { me: JOSH, admin: false, license: "licensed", name: "My App", contact: ["josh@x.test", "Josh N", JOSH], roles: [role(MASTER, "Scrum Master", true), role(DEV, "Developer", false)],
    members: [[JOSH, "Josh N", MASTER], [ANN, "Ann B", MASTER], [BOB, "Bob C", DEV]].map(([userId, fullName, roleId]) => ({ userId, fullName, roleId, source: "collaborator" })),
    people: { [EVE]: "Eve D" }, outsider: false, rows: { e1: [row("josh@x.test", true), row("ann@x.test", false)], e2: [row("josh@x.test", true), row("ann@x.test", false)] },
    projects: [{ projectId: APP, name: "My App", createdBy: { fullName: "Josh N" } }], looks: 0, made: null, companyList: true };
}
const roleName = (r) => m.roles.find((x) => x.roleId === r)?.roleName;
function answer(q, body, json, r) {
  const u = new URL(q.url, "http://x"), p = u.pathname, M = q.method, from = Number(u.searchParams.get("offset") ?? 0), empty = (s = 204, h = {}) => { r.writeHead(s, h); r.end(); };
  let g;
  if (p === `/projects/projects/${APP}`) {
    if (M === "DELETE") { m.gone = true; return empty(202); }
    if (m.gone && ++m.looks > 1) return json({}, 404);
    return json({ projectId: APP, name: m.name, account: { accountId: COMPANY, accountName: "Acme" }, technicalContact: { userId: m.contact[2], fullName: m.contact[1] },
      members: m.members.map((x) => ({ userId: x.userId, fullName: x.fullName, isActive: true, account: { accountName: "Acme" }, role: { roleId: x.roleId, roleName: roleName(x.roleId) }, assignmentSource: x.source })) });
  }
  if (p === `/projects/accounts/${COMPANY}/roles`) return json({ items: m.roles.slice(from, from + 1) });
  if (p === `/projects/projects/${APP}/members` && M === "POST") { if (m.outsider) return empty(202); m.members.push({ userId: body.memberId, fullName: m.people[body.memberId], roleId: body.roleId, source: "collaborator" }); return empty(201); }
  if ((g = p.match(/^\/projects\/projects\/[^/]+\/members\/(.+)$/))) { const x = m.members.find((y) => y.userId === g[1]); if (M === "DELETE") m.members = m.members.filter((y) => y !== x); else x.roleId = body.attributes[0].value; return empty(); }
  if ((g = p.match(/^\/projects\/users\/(.+)\/projects$/))) { if (g[1] !== m.me && !m.admin) return json({}, 401); return json({ page: { totalElements: 2 }, items: [{ projectId: NEW }, { projectId: APP }].slice(from, from + 1) }); }
  if (p === "/projects/projects" && M === "GET") return m.companyList ? empty(308, { location: `/v2/accounts/${COMPANY}/projects` }) : json({}, 401);
  if (p === `/projects/accounts/${COMPANY}/projects`) return json({ items: m.projects.slice(from, from + 100) });
  if (p === "/projects/projects" && M === "POST") { m.made = body; m.projects.unshift({ projectId: NEW, name: body.name, createdBy: { fullName: "Josh N" } }); return json({ jobId: JOB }, 202); }
  if (p === `/projects/projects/jobs/${JOB}`) return json(m.jobFails ? { status: "failed", errorMessage: "template gone" } : m.looks++ ? { status: "completed", projectId: NEW } : { status: "running" });
  if (p === `/projects/projects/${NEW}`) return json({ projectId: NEW, name: m.made.name });
  if (p === "/deploy1/apps" && M === "POST") { m.free = body.ProjectId; return json({ AppId: "newapp", ProjectId: NEW, Url: "https://newapp.mendixcloud.com" }); }
  if (p === `/cloud4/apps/${NEW}`) return m.free ? json({ subdomain: "newapp", licenseType: "free" }) : json({}, 404);
  if (p === "/cloud4/apps") return json({ apps: m.projects.slice(from).map((x) => ({ id: x.projectId, name: x.name })) });
  if (p === `/cloud4/apps/${APP}`) {
    if (M === "PATCH") { m.contact = [body.technicalContact.userId, "Ann B", ANN]; return empty(200); }
    return m.license ? json({ name: m.name, subdomain: "myapp", licenseType: m.license, technicalContact: { userId: m.contact[0], name: m.contact[1] } }) : json({}, 404);
  }
  if (p === `/cloud4/apps/${APP}/environments`) return json({ environments: [{ id: "e1", name: "Acceptance", isProduction: false, state: "running" }, { id: "e2", name: "Production", isProduction: true, state: "running" }] });
  if ((g = p.match(/\/environments\/(e\d)\/permissions$/))) {
    if (M === "PATCH") { for (const x of body.permissions) Object.assign(m.rows[g[1]].find((y) => y.member.userId === x.member.userId), Object.fromEntries(Object.entries(x).filter(([k]) => k !== "member").map(([k, v]) => [k, String(v)]))); if (m.wipesOthers) m.rows[g[1]] = m.rows[g[1]].slice(-1); return json({}); }
    return json({ technicalContact: m.contact[0], permissions: m.rows[g[1]].slice(from, from + 1) });
  }
  json({}, 404);
}
before(async () => {
  server = http.createServer((q, r) => { let b = ""; q.on("data", (c) => (b += c)); q.on("end", () => {
    seen.push({ method: q.method, url: q.url, body: b });
    const json = (x, s = 200) => { r.writeHead(s, { "content-type": "application/json" }); r.end(JSON.stringify(x)); };
    if (hook?.(q, json, b)) return;
    answer(q, b ? JSON.parse(b) : null, json, r);
  }); });
  server.keepAliveTimeout = 120000;   // a slow machine: the server doesn't hang up between two requests
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  process.env.MENDIX_PORTAL_TEST = `http://127.0.0.1:${server.address().port}`;
  delete process.env.MENDIX_AUTONOMOUS_RUN;
  root = fs.mkdtempSync(path.join(os.tmpdir(), "portal-project-"));
});
after(() => { server.close(); server.closeAllConnections(); fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }); });
beforeEach(() => { m = mendix(); seen = []; hook = null; });

let n = 0;
function workspace({ settings = {}, remote = `https://git.api.mendix.com/${APP}.git`, email = "josh@x.test" } = {}) {
  const ws = path.join(root, `w${n++}`), co = path.join(ws, "main");
  fs.mkdirSync(path.join(ws, ".claude"), { recursive: true }); fs.mkdirSync(co);
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify(settings));
  execFileSync("git", ["init", "-q", co]); execFileSync("git", ["-C", co, "remote", "add", "origin", remote]); execFileSync("git", ["-C", co, "config", "user.email", email]);
  return ws;
}
const folder = () => { const d = path.join(root, `f${n++}`); fs.mkdirSync(d); return d; };
const conn = (ws, more = {}) => P.open({ workspace: ws, project: readSettings(ws), token: TOKEN, pauseMs: 2, minuteMs: 30, ...more });
const making = (ws) => conn(ws, { creating: true });
const sent = () => seen.filter((x) => x.method !== "GET").map((x) => `${x.method} ${x.url.split("?")[0]}`);
const plan = async (action, args, name, ws = workspace()) => (await conn(ws, action === "create" ? { creating: true } : {}).plan(action, args, name)).plan;
const says = (p, re) => p.says.some((s) => re.test(s));
async function go(action, args, name, ws = workspace()) {
  const c = conn(ws, action === "create" ? { creating: true } : {}), { code, plan } = await c.plan(action, args, name);
  assert.deepEqual(sent(), [], "planning only looks");
  const r = await c.run(code, P.giveKey(ws, code));
  return { ws, plan, ...r.seen, log: P.journal(ws) };
}
const lose = (method, url) => { hook = (q) => { if (q.method === method && url.test(q.url)) { q.socket.destroy(); return true; } }; };
async function cli(args, dir) {
  const out = [], [l, e, cwd, pat, set] = [console.log, console.error, process.cwd(), process.env.MENDIX_PAT, process.env.CLAUDE_PROJECT_DIR];
  console.log = (s = "") => out.push(s); console.error = (s) => out.push(s); process.chdir(dir); process.env.MENDIX_PAT = TOKEN; delete process.env.CLAUDE_PROJECT_DIR;
  try { return { code: await main(args, { pauseMs: 2 }), out: out.join("\n") }; }
  finally { console.log = l; console.error = e; process.chdir(cwd); for (const [k, v] of [["MENDIX_PAT", pat], ["CLAUDE_PROJECT_DIR", set]]) v === undefined ? delete process.env[k] : (process.env[k] = v); }
}
const hookRun = (file, event, env = {}) => { const o = execFileSync(process.execPath, [path.join(PLUGIN, "hooks", file)], { env: { ...process.env, CLAUDE_CODE_ENTRYPOINT: "cli", LOCALAPPDATA: path.join(root, "local"), ...env }, input: JSON.stringify({ session_id: SESSION, ...event }), encoding: "utf8" }); return o ? JSON.parse(o) : null; };
const guard = (code, ws, dir = ws, cd = "") => hookRun("guard-portal.mjs", { hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: `${cd}node "${CLI}" run ${code}` }, cwd: ws }, { CLAUDE_PROJECT_DIR: dir });
const type = (prompt) => hookRun("portal-yes.mjs", { hook_event_name: "UserPromptSubmit", prompt })?.hookSpecificOutput.additionalContext ?? null;

test("the list: roles, who Josh is, and what each may do per environment, over every page", async () => {
  const { code, out } = await cli(["people"], workspace());
  assert.equal(code, 0, out); assert.deepEqual(sent(), []);
  for (const w of [/The team of My App \(Acme\): 3/, /Josh N \(you\), Scrum Master/, /Bob C, Developer: number 3{8}/, /Technical contact: Josh N/, /Developer: May change the app.*On test environments: deploy\. On Production: nothing/, /Scrum Master: FULL RIGHTS/,
    /Production \(Production\):/, /josh@x\.test \(you\) \(technical contact\): deploy, see alerts, use a token, read logs and change permissions/, /ann@x\.test: deploy, see alerts, use a token and read logs/]) assert.match(out, w);
  m.license = null; hook = (q, json) => /environments/.test(q.url) && (json({}, 404), true);
  assert.match((await cli(["people"], workspace())).out, /Mendix showed no environments/);
});

test("every change to someone's access waits for Josh's typed yes, and names the person, the old and the new rights", async () => {
  for (const [a, g, e, who] of [["member-add", { person: EVE, name: "Eve D", role: "developer" }, , /Eve D \(number 4/], ["member-remove", { person: "Bob C" }, , /Bob C \(number 3/], ["member-role", { person: BOB, role: "Scrum Master" }, , /Bob C .*from Developer to Scrum Master/],
    ["rights", { person: "ann@x.test", deploy: "no" }, "Acceptance", /ann@x\.test/], ["technical-contact", { person: "ann@x.test" }, , /ann@x\.test/]]) {
    const p = await plan(a, g, e);
    assert.match(p.why, /changes what people may do/, a); for (const w of [who, /may do now/, /may do then/]) assert.ok(says(p, w), `${a} ${w}`);
  }
  assert.deepEqual(sent(), []);
});

test("add: on the team at once, or an invitation; the wrong person is said", async () => {
  let r = await go("member-add", { person: EVE, name: "Eve D", role: "Developer" });
  assert.ok(says(r.plan, /isn't from Acme, Mendix sends them an INVITATION/)); assert.equal(r.ok, true, r.line); assert.match(r.line, /Eve D \(number 4{8}.*\) is on the team, as Developer/);
  assert.deepEqual(JSON.parse(seen.find((x) => x.method === "POST").body), { memberId: EVE, roleId: DEV });
  m = mendix(); seen = []; m.outsider = true;
  r = await go("member-add", { person: EVE, name: "Eve D", role: "Developer" }); assert.equal(r.ok, true, r.line); assert.match(r.line, /sent Eve D an invitation.*aren't on the team until/);
  assert.ok(says(await plan("member-add", { person: EVE, name: "Eve D", role: "Developer" }, undefined, r.ws), /An invitation went to them from here/));
  m = mendix(); seen = []; m.people[EVE] = "Mallory";
  r = await go("member-add", { person: EVE, name: "Eve D", role: "Developer" }); assert.equal(r.ok, false); assert.match(r.line, /NAMES DIFFER: that number is Mallory/);
  m = mendix(); seen = []; lose("POST", /members$/);
  r = await go("member-add", { person: EVE, name: "Eve D", role: "Developer" }); assert.equal(r.ok, false); assert.match(r.line, /isn't known whether the change was made, and nothing was sent twice/); assert.equal(sent().length, 1);
  hook = null; await assert.rejects(plan("member-add", { person: BOB, name: "Bob C", role: "Developer" }), /on the team already, as Developer/);
  await assert.rejects(plan("member-add", { person: EVE, name: "Eve D", role: "Boss" }), /no role "Boss"\. There are: Scrum Master, Developer/);
  await assert.rejects(plan("member-add", { person: "eve@x.test", name: "Eve D", role: "Developer" }), /person is not a value/);
});

test("remove and change a role; Josh himself and the last one with full rights are said plainly", async () => {
  let r = await go("member-remove", { person: "bob c" }); assert.equal(r.ok, true, r.line); assert.deepEqual(sent(), [`DELETE /projects/projects/${APP}/members/${BOB}`]); assert.ok(!says(r.plan, /YOU|LAST|can't tell/));
  assert.ok(says(await plan("member-remove", { person: "Josh N" }), /THIS IS YOU, Josh/));
  m.members[1].roleId = DEV; seen = [];
  let p = await plan("member-role", { person: "Josh N", role: "Developer" }); assert.ok(says(p, /THIS IS YOU/)); assert.ok(says(p, /Josh N is the LAST person with full rights/));
  p = await plan("member-remove", { person: "Josh N" }); assert.ok(says(p, /LAST person/)); assert.ok(says(p, /says it refuses that/)); assert.ok(says(p, /technical contact/));
  m = mendix(); seen = []; r = await go("member-role", { person: ANN, role: DEV }); assert.equal(r.ok, true, r.line); assert.match(r.line, /Ann B is Developer now; it was Scrum Master/);
  assert.deepEqual(JSON.parse(seen.find((x) => x.method === "PATCH").body), { attributes: [{ key: "roleId", value: DEV }] });
  // who he is can't be told: that is said, not guessed
  m = mendix(); m.me = "nobody"; assert.ok(says(await plan("member-remove", { person: "Ann B" }), /can't tell which member you are\. If Ann B is you/));
  // his own removal: he can't see the project afterwards
  m = mendix(); seen = []; hook = (q, json) => q.method === "GET" && seen.some((x) => x.method === "DELETE") && (json({}, 404), true); assert.equal((await go("member-remove", { person: JOSH })).ok, true);
  hook = null; m = mendix(); m.members[2].source = "team"; await assert.rejects(plan("member-remove", { person: "Bob C" }), /through a Mendix team/);
  m = mendix(); m.members = m.members.slice(0, 1); await assert.rejects(plan("member-remove", { person: "Josh N" }), /only person on this project/);
  m = mendix(); m.members.push({ ...m.members[2], userId: EVE }); await assert.rejects(plan("member-remove", { person: "Bob C" }), /more than one person/);
});

test("what Josh may not do is refused while planning, and it says who can", async () => {
  m.me = BOB; m.contact = ["ann@x.test", "Ann B", ANN]; m.rows.e1[0].canManagePrivileges = "false";
  const ws = workspace();
  await assert.rejects(plan("member-add", { person: EVE, name: "Eve D", role: "Developer" }, undefined, ws), /may not invite people\. Who can: Josh N, Ann B and a Mendix Admin/);
  await assert.rejects(plan("member-role", { person: ANN, role: "Developer" }, undefined, ws), /may not change someone's role\. Who can: Josh N, Ann B and a Mendix Admin/);
  await assert.rejects(plan("technical-contact", { person: "josh@x.test" }, undefined, ws), /can't change the technical contact\. Who can: Ann B \(ann@x\.test, who holds it now\) and a Mendix Admin/);
  await assert.rejects(plan("rights", { person: "ann@x.test", deploy: "no" }, "Acceptance", ws), /may not change permissions on Acceptance\. Who can: ann@x\.test and a Mendix Admin/);
  await assert.rejects(plan("rights", { person: "josh@x.test", manage: "no" }, "Production", ws), /who may change permissions on Production\. Who can: ann@x\.test and a Mendix Admin/);
  m.admin = true; for (const [a, g, e] of [["member-role", { person: ANN, role: "Developer" }], ["technical-contact", { person: "josh@x.test" }], ["rights", { person: "ann@x.test", deploy: "no" }, "Acceptance"]]) assert.ok(await plan(a, g, e, ws), a);
  // it can't be told: he is asked, and Mendix's no names who can
  m.admin = false; m.me = "nobody"; assert.ok(says(await plan("technical-contact", { person: "josh@x.test" }, undefined, ws), /can't tell whether you may do this\. Who can: Ann B/));
  hook = (q, json) => q.method === "PATCH" && (json({}, 403), true); seen = [];
  assert.match((await go("technical-contact", { person: "josh@x.test" }, undefined, ws)).line, /Nothing was changed\. Who can do this: Ann B/);
});

test("permissions on an environment: all six are sent, one person's only, and the others are checked", async () => {
  let r = await go("rights", { person: "Ann@x.test", deploy: "no", backups: "yes" }, "production");
  assert.equal(r.ok, true, r.line); assert.match(r.line, /ann@x\.test may now do this on Production: handle backups, see alerts, use a token and read logs\. It was: deploy/); assert.match(r.plan.why, /changes Production, and it changes what people may do/);
  assert.deepEqual(JSON.parse(seen.find((x) => x.method === "PATCH").body), { permissions: [{ member: { userId: "ann@x.test" }, canDeployApp: false, canManageBackups: true, canViewAlerts: true, canAccessAPI: true, canViewLogs: true, canManagePrivileges: false }] });
  m = mendix(); seen = []; m.wipesOthers = true; r = await go("rights", { person: "ann@x.test", deploy: "no" }, "Acceptance"); assert.equal(r.ok, false); assert.match(r.line, /OTHERS CHANGED TOO\. They had: josh@x\.test: deploy/);
  m = mendix(); await assert.rejects(plan("rights", { person: "ann@x.test" }, "Acceptance"), /name what changes/); await assert.rejects(plan("rights", { person: "ann@x.test", deploy: "yes" }, "Acceptance"), /already/);
  await assert.rejects(plan("rights", { person: "eve@x.test", deploy: "yes" }, "Acceptance"), /no permissions for eve@x\.test/);
  delete m.rows.e1[1].canViewLogs; await assert.rejects(plan("rights", { person: "ann@x.test", deploy: "no" }, "Acceptance"), /didn't say whether ann@x\.test has: logs/);
  assert.ok(says(await plan("rights", { person: "josh@x.test", api: "no" }, "Acceptance"), /THIS IS YOU/));
});

test("the technical contact: handed over once, and not on a free app", async () => {
  const r = await go("technical-contact", { person: "ann@x.test" });
  assert.ok(says(r.plan, /THAT IS YOU, Josh/)); assert.equal(r.ok, true, r.line); assert.match(r.line, /ann@x\.test is the technical contact now; it was Josh N/); assert.deepEqual(sent(), [`PATCH /cloud4/apps/${APP}`]);
  m = mendix(); await assert.rejects(plan("technical-contact", { person: "eve@x.test" }), /takes only a team member/); m.license = "free"; await assert.rejects(plan("technical-contact", { person: "ann@x.test" }), /free app/);
});

test("make a project from a plain folder: no yes needed, one request, the free environment too", async () => {
  const dir = folder(), p = await cli(["plan", "create", "--name", "New App", "--description", "Dispatch work", "--free", "yes"], dir);
  assert.equal(p.code, 0, p.out); assert.match(p.out, /without a question once Josh has asked/); assert.match(p.out, /No existing project is touched/); assert.deepEqual(sent(), []);
  const code = p.out.match(/run ([0-9a-f]{12})$/)[1];
  // also from a session that is in another project: it touches no app
  const from = workspace(), key = guard(code, from, from, `cd "${dir}" && `).hookSpecificOutput.updatedInput.command.match(/[0-9a-f]{32}$/)[0];
  const r = await cli(["run", code, key], dir); assert.equal(r.code, 0, r.out);
  assert.match(r.out, /New App is project 8{8}.*git\.api\.mendix\.com\/8{8}[\s\S]*newapp\.mendixcloud\.com, empty until the first build/);
  assert.deepEqual(m.made, { name: "New App", summary: "Dispatch work" }); assert.equal(m.free, NEW); assert.deepEqual(sent(), ["POST /projects/projects", "POST /deploy1/apps"]);
  assert.ok(!seen.some((x) => x.url.includes(APP)), "the existing app isn't even looked at");
  assert.match((await cli(["last"], dir)).out, /done\nNew App is project/);
  seen = []; const q = await go("create", { name: "Other" }, undefined, workspace()); assert.equal(q.ok, true, q.line);
});

test("where a project may be made, and what that connection can't do", async () => {
  const has = folder(); fs.mkdirSync(path.join(has, "main")); fs.writeFileSync(path.join(has, "main", "A.mpr"), "");
  assert.throws(() => making(has), /already a Mendix app in/); fs.mkdirSync(path.join(has, "main", "theme")); assert.throws(() => making(path.join(has, "main", "theme")), /already a Mendix app in/);
  assert.throws(() => making(os.homedir()), /from its own folder/);
  const c = making(folder()); for (const a of ["project-delete", "deploy", "member-remove"]) await assert.rejects(c.plan(a, {}), P.Refused, a); await assert.rejects(c.read("project"), /new project only/);
  await assert.rejects(conn(workspace()).plan("create", { name: "X" }), /doesn't go through this project's app/);
  assert.match((await cli(["plan", "member-remove", "--person", "Bob C"], folder())).out, /isn't a suite project/);
  const dir = folder(), { code } = await c.plan("create", { name: "X" }); assert.match(guard(code, dir).hookSpecificOutput.permissionDecisionReason, /isn't run in a suite project/);
  process.env.MENDIX_AUTONOMOUS_RUN = "1"; try { await assert.rejects(making(folder()).plan("create", { name: "X" }), /hands-off/); } finally { delete process.env.MENDIX_AUTONOMOUS_RUN; }
  assert.deepEqual(sent(), []);
});

test("making a project is never asked for twice; when the answer is lost it is looked for", async () => {
  // made, but the answer was lost: found by its name
  hook = (q, json, b) => { if (q.method === "POST" && !m.made) { answer(q, JSON.parse(b), () => {}, null); q.socket.destroy(); return true; } };
  let r = await go("create", { name: "New App" }, undefined, folder()); assert.equal(r.ok, true, r.line); assert.match(r.line, /is project 8{8}/); assert.equal(sent().length, 1);
  // not found: unknown, and a second try waits
  m = mendix(); seen = []; lose("POST", /projects$/);
  const dir = folder(); r = await go("create", { name: "New App" }, undefined, dir); assert.equal(r.ok, false); assert.match(r.line, /isn't known whether New App was made, and it wasn't asked for twice/); assert.equal(sent().length, 1);
  hook = null; seen = []; await assert.rejects(plan("create", { name: "new app" }, undefined, dir), /never seen to end.*isn't tried again within an hour/);
  const log = path.join(P.portalDir(dir), "changes.jsonl"); fs.writeFileSync(log, fs.readFileSync(log, "utf8").replace(/("state":"sent","at":")[^"]+/g, "$12026-01-01T00:00:00Z")); assert.ok(says(await plan("create", { name: "New App" }, undefined, dir), /LOOK IN THE PORTAL FIRST/));
  // cut off while Mendix was busy: the next plan asks how that went
  fs.appendFileSync(log, `${JSON.stringify({ create: { name: "New App", state: "sent", job: JOB, at: "2026-01-01T00:00:00Z" } })}\n`); await assert.rejects(plan("create", { name: "New App" }, undefined, dir), /still making/); await assert.rejects(plan("create", { name: "New App" }, undefined, dir), /did make New App: it is project 8/);
  assert.deepEqual(sent(), []);
});

test("making a project: refused, failed, a taken name, a list that can't be seen, no environment", async () => {
  await assert.rejects(plan("create", { name: "my app" }, undefined, folder()), /already a project called my app \(1{8}.*made by Josh N/);
  for (const name of ["-x", "a/b", "x\ny", ""]) await assert.rejects(plan("create", { name }, undefined, folder()), P.Refused);
  await assert.rejects(plan("create", { name: "Claude App" }, undefined, workspace({ settings: { outward: { forbid: ["Claude"] } } })), /doesn't allow in the Portal/);
  hook = (q, json) => q.method === "POST" && (json({}, 400), true); assert.match((await go("create", { name: "A" }, undefined, folder())).line, /400.*Nothing was made/); hook = null;
  seen = []; m.jobFails = true; assert.match((await go("create", { name: "B" }, undefined, folder())).line, /couldn't make the project: template gone/);
  m = mendix(); seen = []; m.companyList = false; let r = await go("create", { name: "C" }, undefined, folder()); assert.ok(says(r.plan, /couldn't see the whole list/)); assert.equal(r.ok, true, r.line);
  m = mendix(); seen = []; hook = (q, json) => q.method === "POST" && /deploy1/.test(q.url) && (json({ errorCode: "INVALID_PROJECTID" }, 400), true);
  r = await go("create", { name: "D", free: "yes" }, undefined, folder()); assert.equal(r.ok, false); assert.match(r.line, /D is project 8{8}.*has NO environment/);
  hook = (q, json) => q.method === "GET" && /projects-?|cloud4/.test(q.url) && (json({}, 503), true); await assert.rejects(plan("create", { name: "E" }, undefined, folder()), /503/);
});

test("delete: only with the project's exact name typed, by Josh, after it was shown, once", async () => {
  m.license = "free"; m.name = "My App 2"; const ws = workspace(), c = conn(ws), { code, plan: p } = await c.plan("project-delete"), six = code.slice(0, 6), word = `delete My App 2 ${six}`;
  assert.match(six, /\d/); assert.match(six, /[a-f]/); assert.match(p.why, /destroys data/); for (const w of [/DELETE the whole project My App 2/, /code repository goes too/, /CAN'T BE UNDONE/, /licensed node can't be deleted this way/]) assert.ok(says(p, w), w);
  const waits = (why) => { const h = guard(code, ws).hookSpecificOutput; assert.deepEqual([h.permissionDecision, h.updatedInput], ["deny", undefined], why); return h; };
  assert.match(type(word), /counts for nothing/); waits("before it was shown");
  assert.match(waits("shown").permissionDecisionReason, new RegExp(`type exactly \`${word}\``));
  for (const t of [`yes ${six}`, `yes ${code}`, `delete My App ${six}`, `delete my app 2 ${six}`, `delete  ${six}`, `delete ${six}`]) { const said = type(t); assert.ok(!/covers that change/.test(said ?? ""), t); waits(t); }
  assert.match(type(`yes ${six}`), /Ask Josh to type exactly `delete My App 2/);
  for (const t of [`${word} please`, `please ${word}`, `${word}\nand more`]) { assert.match(type(t), /not as the whole message/, t); waits(t); }
  assert.match(type(word), /covers that change/); type("no, stop"); waits("taken back");
  type(word); const key = guard(code, ws).hookSpecificOutput.updatedInput.command.match(/[0-9a-f]{32}$/)[0]; waits("one yes, one pass");
  const r = await c.run(code, key); assert.equal(r.seen.ok, true, r.seen.line); assert.match(r.seen.line, /My App 2 is gone, and its repository/); assert.deepEqual(sent(), [`DELETE /projects/projects/${APP}`]);
  // an ordinary change doesn't take a deletion's words
  m = mendix(); const o = await c.plan("member-remove", { person: "Bob C" }); guard(o.code, ws); type(`delete My App ${o.code.slice(0, 6)}`); assert.equal(guard(o.code, ws).hookSpecificOutput.permissionDecision, "deny");
});

test("the words of a deletion can't be sent by Claude, and ordinary text isn't taken for them", () => {
  for (const x of ["delete My App a1b2c3", 'claude -p "delete My App a1b2c3"', "echo DELETE x-1 (old) a1b2c3d4e5f6 | claude -p", "first\ndelete My App a1b2c3\nlast"]) assert.ok(holdsYes({ x }), x);
  for (const x of ["delete the old facade", "curl -X DELETE http://x --max-time 120000", "git push origin --delete x a1b2c3", "delete that\na1b2c3", "delete it, see 484217b5"]) assert.ok(!holdsYes({ x }), x);
  const h = hookRun("guard-portal.mjs", { hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: 'claude -p "delete My App a1b2c3" --resume x' }, cwd: root }); assert.match(h.hookSpecificOutput.permissionDecisionReason, /words of a yes/);
  assert.match(JSON.stringify(hookRun("portal-yes.mjs", { hook_event_name: "PreToolUse", tool_name: "SendMessage", tool_input: { message: "delete My App a1b2c3" } })), /"deny"/);
});

test("delete: refused for a licensed app and a proof copy; Mendix's no and a lost answer are said", async () => {
  await assert.rejects(plan("project-delete", {}), /licensed node/); assert.deepEqual(sent(), []);
  await assert.rejects(plan("project-delete", {}, undefined, workspace({ settings: { cloud: { appId: APP } }, remote: path.join(root, "copy.git") })), (e) => e.code === "NOT-LINKED");
  m.license = null; assert.ok(says(await plan("project-delete", {}), /no app in the cloud/));
  m.license = "free"; hook = (q, json) => q.method === "DELETE" && (json({}, 409), true); assert.match((await go("project-delete", {})).line, /nothing was deleted\. It does that for an app on a licensed node/);
  seen = []; lose("DELETE", /./); const r = await go("project-delete", {}); assert.equal(r.ok, false); assert.match(r.line, /isn't known whether it was deleted, and it wasn't sent twice/); assert.equal(sent().length, 1);
});
