// SPB-269: the team, permissions, making and deleting a project (lib/portal-project.mjs) against a stand-in for Mendix on this machine.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as P from "../lib/portal.mjs";
import { ACTIONS } from "../lib/portal-actions.mjs";
import { holdsYes, planned, said, shown, takeYes, words } from "../lib/portal-yes.mjs";
import { sent as sentMessage } from "./typed-helpers.mjs";
import { main } from "../skills/portal-access/scripts/portal.mjs";
import { readSettings } from "../lib/settings.mjs";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), CLI = path.join(PLUGIN, "skills", "portal-access", "scripts", "portal.mjs");
const APP = "11111111-2222-3333-4444-555555555555", TOKEN = "stand-in-token-123", SESSION = "0a0a0a0a-1111-2222-3333-444444444444";
const id = (n) => `${String(n).repeat(8)}-0000-4000-8000-000000000000`;
const JOSH = id(1), ANN = id(2), BOB = id(3), EVE = id(4), MASTER = id(5), DEV = id(6), COMPANY = id(7), NEW = id(8), JOB = id(9), OTHER = "aaaaaaaa-0000-4000-8000-000000000000";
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
      members: m.members.map((x) => ({ userId: x.userId, fullName: x.fullName, isActive: x.active !== false, account: { accountName: "Acme" }, role: { roleId: x.roleId, roleName: roleName(x.roleId) }, assignmentSource: x.source })) });
  }
  if (p === `/projects/accounts/${COMPANY}/roles`) return json({ items: m.roles.slice(from, from + 1) });
  if (p === `/projects/projects/${APP}/members` && M === "POST") { if (m.outsider) return empty(202); m.members.push({ userId: body.memberId, fullName: m.people[body.memberId], roleId: body.roleId, source: "collaborator" }); return empty(201); }
  if ((g = p.match(/^\/projects\/projects\/[^/]+\/members\/(.+)$/))) { const x = m.members.find((y) => y.userId === g[1]); if (M === "DELETE") m.members = m.members.filter((y) => y !== x); else x.roleId = body.attributes[0].value; return empty(); }
  if ((g = p.match(/^\/projects\/users\/(.+)\/projects$/))) { if (g[1] !== m.me && !m.admin) return json({}, 401); return json({ page: { totalElements: 2 }, items: [{ projectId: NEW }, { projectId: APP }].slice(from, from + 1) }); }
  if (p === "/projects/projects" && M === "GET") return m.companyList ? empty(308, { location: `/v2/accounts/${COMPANY}/projects` }) : json({}, 401);
  if (p === `/projects/accounts/${COMPANY}/projects`) return json({ items: m.projects.slice(from, from + 100) });
  if (p === "/projects/projects" && M === "POST") { m.made = body; m.projects.unshift({ projectId: NEW, name: body.name, createdBy: { fullName: "Josh N" } }); return json({ jobId: JOB }, 202); }
  if (p === `/projects/projects/jobs/${JOB}`) return json(m.jobFails ? { status: "failed", errorMessage: "template gone" } : m.looks++ ? { status: "completed", projectId: NEW } : { status: "running" });
  if (p === `/projects/projects/${NEW}`) return json({ projectId: NEW, name: m.renamed ?? m.made?.name ?? "New App", members: [{ userId: JOSH }] });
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
  process.env.LOCALAPPDATA = path.join(root, "local");   // where the notes of a yes are kept: never this user's own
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
const typed = () => sentMessage(path.join(root, "session.jsonl"));
const type = (prompt) => hookRun("portal-yes.mjs", { hook_event_name: "UserPromptSubmit", prompt, ...typed() })?.hookSpecificOutput.additionalContext ?? null;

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

test("permissions on an environment: what is set is sent, one person's only, and the others are checked", async () => {
  let r = await go("rights", { person: "Ann@x.test", deploy: "no", backups: "yes" }, "production");
  assert.equal(r.ok, true, r.line); assert.match(r.line, /ann@x\.test may now do this on Production: handle backups, see alerts, use a token and read logs\. It was: deploy/); assert.match(r.plan.why, /changes Production, and it changes what people may do/);
  assert.deepEqual(JSON.parse(seen.find((x) => x.method === "PATCH").body), { permissions: [{ member: { userId: "ann@x.test" }, canDeployApp: false, canManageBackups: true, canViewAlerts: true, canAccessAPI: true, canViewLogs: true }] });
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
  const text = /from a suite workspace, or from the new app's own empty folder/;
  const up = folder(); fs.mkdirSync(path.join(up, "Titan Time", "main"), { recursive: true }); fs.writeFileSync(path.join(up, "Titan Time", "main", "T.mpr"), "");
  const some = folder(); fs.writeFileSync(path.join(some, "notes.txt"), ""); const mine = folder(); fs.mkdirSync(path.join(mine, ".claude", "agents"), { recursive: true });
  for (const d of [up, path.join(up, "Titan Time"), path.join(up, "Titan Time", "main"), some, mine, path.join(some, "nowhere"), os.homedir()]) assert.throws(() => making(d), text, d);
  assert.match(fs.readFileSync(path.join(PLUGIN, "skills", "portal-access", "SKILL.md"), "utf8"), text);
  const c = making(folder()); for (const a of ["project-delete", "deploy", "member-remove"]) await assert.rejects(c.plan(a, {}), P.Refused, a); await assert.rejects(c.read("project"), /new project only/);
  await assert.rejects(conn(workspace()).plan("create", { name: "X" }), /doesn't go through this project's app/);
  assert.match((await cli(["plan", "member-remove", "--person", "Bob C"], folder())).out, /isn't a suite project/);
  const dir = folder(), { code } = await c.plan("create", { name: "X" }); assert.match(guard(code, dir).hookSpecificOutput.permissionDecisionReason, /no planned change with that code.*isn't a suite project/);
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
  const c = conn(workspace());
  m.license = "free"; m.name = "My App 2";
  return c.plan("project-delete").then(async ({ code }) => {
    const six = code.slice(0, 6), w = `delete My App 2 ${six}`;
    for (const x of [w, `claude -p "${w}"`, `echo DELETE my app 2 ${code} | claude -p`, `first\n${w}\nlast`, `\f${w}`, `delete\fMy App 2\u00a0${six}`, `"delete My App 2 "${six}`, `delete My\\ App\\ 2 ${six}`, `echo -e "delete\\tMy App 2\\t${six}"`]) assert.ok(holdsYes({ x }), JSON.stringify(x));
    assert.ok(holdsYes({ a: [{ b: w }] })); assert.ok(holdsYes({ x: "\fyes a1b2c3" })); assert.ok(holdsYes({ x: "yes\u200b\va1b2c3" }));
    for (const x of ['git commit -m "Delete the old page, fixes 3f2a1b"', "git log --grep delete --stat a1b2c3d4e5f6", "kubectl delete pod web 1a2b3c", "echo delete image 4f5e6d7c8b9a", "sed -i 's/delete button color 1a2b3c/x/' a.css", `kubectl delete pod web ${six}`, `node portal.mjs run ${code}`, "delete My App 2 a1b2c3"].filter((x) => x !== `delete My App 2 a1b2c3` || six !== "a1b2c3")) {
      assert.ok(!holdsYes({ x }), x); if (!/portal\.mjs/.test(x)) assert.equal(hookRun("guard-portal.mjs", { hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: x }, cwd: root }), null, x); }
    // from the moment of planning: it wasn't shown yet
    assert.match(hookRun("guard-portal.mjs", { hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: `claude -p "${w}" --resume x` }, cwd: root }).hookSpecificOutput.permissionDecisionReason, /words of a yes/);
    for (const [tool_name, tool_input] of [["SendMessage", { message: w }], ["ScheduleWakeup", { prompt: `\f${w}` }]]) assert.match(JSON.stringify(hookRun("portal-yes.mjs", { hook_event_name: "PreToolUse", tool_name, tool_input })), /"deny"/);
  });
});

test("what Josh sends and what Claude may send are read the same way: nothing counts as a yes that isn't watched for", () => {
  const S = "bbbbbbbb-1111-2222-3333-444444444444", code = "a1b2c3d4e5f6", name = "My App 2";
  planned(code, name);
  for (const n of ["", name]) for (const gap of [" ", "\t", "\f", "\v", "\n", "\u00a0", "\u200b", "\u0000", "\ufeff", "\u0085", "\u2028", "\u001b", "\u3000"]) for (const at of [0, 1, 2]) {
    const w = words(code, n).split(" "), text = at === 0 ? gap + w.join(" ") : at === 1 ? w[0] + gap + w.slice(1).join(" ") : w.slice(0, -1).join(" ") + gap + w.at(-1) + gap;
    shown(S, code, n); assert.equal(said(S, text, typed())?.code, code, JSON.stringify(text)); assert.ok(holdsYes({ x: text }), JSON.stringify(text)); assert.ok(takeYes(S, code, n));
  }
});

test("a yes is taken only for the name it was given with", () => {
  const S = "cccccccc-1111-2222-3333-444444444444", code = "a1b2c3d4e5f7";
  shown(S, code, "My App"); assert.equal(said(S, `delete My App ${code}`, typed()).code, code);
  assert.equal(takeYes(S, code, "Other"), false); assert.equal(takeYes(S, code), false); assert.equal(takeYes(S, code, "My App"), true);
  shown(S, code); said(S, `yes ${code}`, typed()); assert.equal(takeYes(S, code, "My App"), false); assert.equal(takeYes(S, code), true);
});

test("a deletion's code always has a letter and a digit in its first six", async () => {
  m.license = "free"; const ws = workspace(), t0 = Date.now(), { plan: p } = await conn(ws, { now: () => t0 }).plan("project-delete");
  for (const odd of [/^\d{6}/, /^[a-f]{6}/]) {
    let at = t0; while (!odd.test(P.codeOf({ ...p, at }))) at--;   // a moment whose own code would be one of those
    const r = await conn(ws, { now: () => at }).plan("project-delete"); assert.match(r.code.slice(0, 6), /\d/); assert.match(r.code.slice(0, 6), /[a-f]/); assert.ok(r.plan.at < at);
  }
});

test("a project made from here isn't made again, also when no list can be read, until Mendix says it is gone", async () => {
  const dir = folder(); m.companyList = false; hook = (q, json) => q.url.startsWith("/cloud4/apps?") && (json({ apps: [] }), true);
  const c = making(dir), a = await c.plan("create", { name: "New App" }), b = await conn(dir, { creating: true, now: () => Date.now() - 1000 }).plan("create", { name: "New App" });
  assert.equal((await c.run(a.code, P.giveKey(dir, a.code))).seen.ok, true);
  await assert.rejects(c.run(b.code, P.giveKey(dir, b.code)), /made from here already.*project 8{8}.*Nothing was sent/);
  await assert.rejects(plan("create", { name: "new app" }, undefined, dir), /made from here already/);
  const other = hook; hook = (q, json) => other(q, json) || (q.url.endsWith(NEW) && (json({}, 401), true)); await assert.rejects(plan("create", { name: "New App" }, undefined, dir), /made from here already/);
  assert.equal(sent().length, 1);
  hook = (q, json) => other(q, json) || (q.url.endsWith(NEW) && (json({}, 404), true)); assert.ok(await plan("create", { name: "New App" }, undefined, dir));
});

test("the roles of another company can't be read: removing still works, the others say why and who can", async () => {
  hook = (q, json) => /\/roles\?/.test(q.url) && (json({}, 401), true);
  const r = await go("member-remove", { person: "Bob C" }); assert.equal(r.ok, true, r.line); assert.ok(says(r.plan, /didn't say what this role may do/)); assert.ok(says(r.plan, /couldn't see whether anyone else has full rights/));
  for (const [a, g] of [["member-add", { person: EVE, name: "Eve D", role: "Developer" }], ["member-role", { person: ANN, role: "Developer" }]]) await assert.rejects(plan(a, g), (e) => e instanceof P.Refused && /doesn't show you the roles of Acme.*401.*Who can do this: someone from Acme with full rights/.test(e.message), a);
  hook = (q, json) => /\/roles\?/.test(q.url) && (json({}, 503), true); await assert.rejects(plan("member-remove", { person: "Ann B" }), /503/);
});

test("a 401 afterwards counts only when the token still opens the list it could open before", async () => {
  const after401 = (lists) => (q, json) => { if (q.method !== "GET" || !seen.some((x) => x.method === "DELETE")) return false; if (q.url === `/projects/projects/${APP}`) return json({}, 401), true; if (/\/users\//.test(q.url)) return lists(json), true; return false; };
  for (const [a, g, done] of [["member-remove", { person: JOSH }, /Josh N isn't on the team/], ["project-delete", {}, /is gone, and its repository/]]) {
    m = mendix(); m.license = a === "project-delete" ? "free" : "licensed"; seen = []; hook = after401((json) => json({ page: { totalElements: 1 }, items: [{ projectId: NEW }] }));
    let r = await go(a, g); assert.equal(r.ok, true, r.line); assert.match(r.line, done);
    for (const lists of [(json) => json({}, 401), (json) => json({ page: { totalElements: 1 }, items: [{ projectId: APP }] }), (json) => json({ ok: 1 })]) { m = mendix(); m.license = a === "project-delete" ? "free" : "licensed"; seen = []; hook = after401(lists); r = await go(a, g); assert.equal(r.ok, false, a); }
  }
  // any other failure after a deletion says nothing either
  for (const s of [403, 500, 400]) { m = mendix(); m.license = "free"; m.me = "nobody"; seen = []; hook = (q, json) => q.method === "GET" && seen.some((x) => x.method === "DELETE") && (json({}, s), true); assert.equal((await go("project-delete", {})).ok, false, String(s)); }
});

test("which member Josh is: only when it is certain", async () => {
  const you = async () => { const o = (await cli(["people"], workspace())).out; return /\(you\), /.test(o); };
  assert.equal(await you(), true);
  // an Admin who isn't on it: the one active member's list opens, and so may that of someone Mendix failed to answer for
  m.members = m.members.slice(2); m.admin = true; assert.equal(await you(), false); assert.ok(await plan("member-role", { person: BOB, role: "Scrum Master" }), "not held back by that person's role");
  m = mendix(); hook = (q, json) => q.url.includes(`/users/${ANN}`) && (json({}, 503), true); assert.equal(await you(), false);
  assert.ok(says(await plan("member-remove", { person: "Josh N" }), /can't tell which member you are/));
});

test("not known to be an Admin isn't the same as not being one", async () => {
  m.contact = ["ann@x.test", "Ann B", ANN]; m.rows.e1[0].canManagePrivileges = "false"; m.me = "nobody";
  const p = await plan("rights", { person: "ann@x.test", deploy: "no" }, "Acceptance"); assert.ok(says(p, /can't tell whether you are a Mendix Admin.*Who can: ann@x\.test and a Mendix Admin/));
  m.me = JOSH; await assert.rejects(plan("rights", { person: "ann@x.test", deploy: "no" }, "Acceptance"), /you \(josh@x\.test\) may not/);
});

test("who may change permissions is sent only when it changes; Mendix's no about it names the technical contact", async () => {
  await go("rights", { person: "ann@x.test", manage: "yes" }, "Acceptance"); assert.equal(JSON.parse(seen.find((x) => x.method === "PATCH").body).permissions[0].canManagePrivileges, true);
  m = mendix(); seen = []; hook = (q, json) => q.method === "PATCH" && (json({ error: { code: 403, "invalid-params": [{ name: "Authentication", reason: "Only technical contact can change manage permission" }] } }, 403), true);
  m.rows.e1.push({ ...m.rows.e1[0], member: { userId: "cat@x.test" } });
  const r = await go("rights", { person: "ann@x.test", deploy: "no" }, "Acceptance"); assert.equal(r.ok, false); assert.match(r.line, /Who can do this: josh@x\.test and a Mendix Admin/); assert.doesNotMatch(r.line, /cat@x/);
});

test("a failure before anything is sent says so", async () => {
  let looks = 0; hook = (q, json) => q.method === "GET" && /permissions/.test(q.url) && ++looks > 6 && (json({}, 503), true);   // planned, planned again to run, then the look before sending
  const ws = workspace(), c = conn(ws), { code } = await c.plan("rights", { person: "ann@x.test", deploy: "no" }, "Acceptance");
  assert.equal(looks, 3); await assert.rejects(c.run(code, P.giveKey(ws, code)), (e) => /503.*Nothing was sent, so nothing was changed/.test(e.message) && !/partly/.test(e.message)); assert.deepEqual(sent(), []);
  assert.equal(P.journal(ws).at(-1).result, "stopped, nothing was sent");
});

test("small stops: a role through a Mendix team, another role than asked, a name taken meanwhile, a long list", async () => {
  m.members[2].source = "team"; await assert.rejects(plan("member-role", { person: "Bob C", role: "Scrum Master" }), /through a Mendix team/);
  m = mendix(); hook = (q, json, b) => { if (q.method === "POST" && /members$/.test(q.url)) { m.members.push({ userId: EVE, fullName: "Eve D", roleId: MASTER, source: "collaborator" }); json({}, 201); return true; } };
  let r = await go("member-add", { person: EVE, name: "Eve D", role: "Developer" }); assert.equal(r.ok, false); assert.match(r.line, /as Scrum Master, not Developer/); hook = null;
  // someone else makes one of that name after the plan was worked out again: the third time the list is read
  m = mendix(); seen = []; let lists = 0; hook = (q) => { if (/accounts\/.*\/projects/.test(q.url) && /offset=0/.test(q.url) && ++lists === 3) m.projects.unshift({ projectId: OTHER, name: "New App" }); };
  r = await go("create", { name: "New App" }, undefined, folder()); assert.equal(r.ok, false); assert.match(r.line, /by now\. Nothing was sent/); assert.deepEqual(sent(), []); hook = null;
  m = mendix(); m.projects = [...Array.from({ length: 150 }, (_, i) => ({ projectId: `${String(i).padStart(8, "0")}-0000-4000-8000-000000000000`, name: `P${i}` })), { projectId: OTHER, name: "Old One" }];
  await assert.rejects(plan("create", { name: "Old One" }, undefined, folder()), /already a project called Old One/);
});

test("delete: a licence that isn't known, or a look that failed, stops the plan", async () => {
  hook = (q, json) => q.url === `/cloud4/apps/${APP}` && (json({ name: "My App", subdomain: "myapp" }), true); await assert.rejects(plan("project-delete", {}), /didn't say whether this app is on a licensed node/);
  for (const s of [401, 403, 500]) { hook = (q, json) => q.url === `/cloud4/apps/${APP}` && (json({}, s), true); await assert.rejects(plan("project-delete", {}), new RegExp(String(s))); }
});

test("delete: refused for a licensed app and a proof copy; Mendix's no and a lost answer are said", async () => {
  await assert.rejects(plan("project-delete", {}), /licensed node/); assert.deepEqual(sent(), []);
  await assert.rejects(plan("project-delete", {}, undefined, workspace({ settings: { cloud: { appId: APP } }, remote: path.join(root, "copy.git") })), (e) => e.code === "NOT-LINKED");
  m.license = null; assert.ok(says(await plan("project-delete", {}), /no app in the cloud/));
  m.license = "free"; hook = (q, json) => q.method === "DELETE" && (json({}, 409), true); assert.match((await go("project-delete", {})).line, /nothing was deleted\. It does that for an app on a licensed node/);
  seen = []; lose("DELETE", /./); const r = await go("project-delete", {}); assert.equal(r.ok, false); assert.match(r.line, /isn't known whether it was deleted, and it wasn't sent twice/); assert.equal(sent().length, 1);
});

// ---- the last review (round 3) ----
const why = (h) => h?.hookSpecificOutput.permissionDecisionReason ?? null;
const bash = (command, cwd = root) => why(hookRun("guard-portal.mjs", { hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command }, cwd }));
const old = (dir, change) => { const f = path.join(P.portalDir(dir), "changes.jsonl"); fs.writeFileSync(f, P.journal(dir).map((l) => JSON.stringify(l.create ? { ...l, create: change(l.create) } : l)).join("\n") + "\n"); };
const LONG_AGO = "2026-01-01T00:00:00Z";
const unlisted = (more) => { m.companyList = false; hook = (q, json) => (q.url.startsWith("/cloud4/apps?") && (json({ apps: [] }), true)) || more?.(q, json) || false; };

test("two runs at the same moment, in one program and in two: one project", async () => {
  unlisted();
  const dir = folder(), t0 = Date.now(), two = [];
  for (const d of [0, 1000]) { const c = conn(dir, { creating: true, now: () => t0 - d }), { code } = await c.plan("create", { name: "New App" }); two.push([c, code, P.giveKey(dir, code)]); }
  const r = await Promise.all(two.map(([c, code, key]) => c.run(code, key)));
  assert.equal(sent().length, 1); assert.deepEqual(r.map((x) => x.seen.ok).sort(), [false, true]); assert.match(r.find((x) => !x.seen.ok).seen.line, /by another run from this folder\. Nothing was sent/);
  // two programs that take the same lock over and over: never both inside, and none gives up
  const at = folder(); fs.mkdirSync(P.portalDir(at), { recursive: true }); const count = path.join(at, "count"); fs.writeFileSync(count, "0");
  const js = `import { alone } from ${JSON.stringify(new URL("../lib/portal.mjs", import.meta.url).href)}; import fs from "node:fs"; const [ws, f] = process.argv.slice(1); let n = 0; for (let i = 0; i < 40; i++) if (await alone(ws, () => { fs.writeFileSync(f, String(Number(fs.readFileSync(f, "utf8")) + 1)); return true; }, 60000)) n++; console.log(n);`;
  const out = await Promise.all([1, 2, 3].map(() => new Promise((ok) => execFile(process.execPath, ["--input-type=module", "-e", js, at, count], (e, o, err) => ok(e ? err : o.trim())))));
  assert.deepEqual(out, ["40", "40", "40"]); assert.equal(fs.readFileSync(count, "utf8"), "120");
});

test("a lock a dead run left doesn't block; a live one's does, and nothing is sent", async () => {
  const dir = folder(); fs.mkdirSync(P.portalDir(dir), { recursive: true }); const lock = path.join(P.portalDir(dir), "create.lock");
  const gone = Number(execFileSync(process.execPath, ["-e", "console.log(process.pid)"], { encoding: "utf8" }));
  fs.writeFileSync(lock, `${gone} x`); assert.equal(await P.alone(dir, () => "in", 0), "in"); assert.ok(!fs.existsSync(lock));
  fs.writeFileSync(lock, `${process.pid} x`); assert.equal(await P.alone(dir, () => "in", 0), undefined); assert.equal(fs.readFileSync(lock, "utf8"), `${process.pid} x`, "another run's lock is left alone");
  fs.utimesSync(lock, new Date(Date.now() - 120000), new Date(Date.now() - 120000)); assert.equal(await P.alone(dir, () => "in", 0), "in", "the number may be another program's by now");
  fs.writeFileSync(lock, ""); assert.equal(await P.alone(dir, () => "in", 0), undefined); fs.utimesSync(lock, new Date(0), new Date(0)); assert.equal(await P.alone(dir, () => "in", 0), "in");
  assert.deepEqual(fs.readdirSync(P.portalDir(dir)), []);
  await assert.rejects(P.alone(dir, () => { throw new Error("full"); }), /full/); assert.ok(!fs.existsSync(lock));
  // another run clears the dead one's lock first, and makes its own: that one isn't used as if it were ours
  const { renameSync, writeFileSync } = fs; let ran = 0; const f = () => { ran++; return "in"; };
  fs.writeFileSync(lock, `${gone} x`); fs.renameSync = (a, b) => { if (a === lock) writeFileSync(lock, `${process.pid} live`); return renameSync(a, b); };
  try { assert.equal(await P.alone(dir, f, 0), undefined); } finally { fs.renameSync = renameSync; }
  // and a run whose lock was taken from it so doesn't go on
  fs.writeFileSync = (a, b, c) => { writeFileSync(a, b, c); if (a === lock) writeFileSync(lock, `${process.pid} other`); };
  try { assert.equal(await P.alone(dir, f, 0), undefined); } finally { fs.writeFileSync = writeFileSync; }
  assert.equal(ran, 0); assert.equal(fs.readFileSync(lock, "utf8"), `${process.pid} other`); fs.rmSync(lock);
  // it can't be made at all: that is said, not "another run"
  for (const code of ["EACCES", "ENOSPC"]) {
    fs.writeFileSync = (a, ...b) => { if (a === lock) throw Object.assign(new Error("no"), { code }); return writeFileSync(a, ...b); };
    try { await assert.rejects(P.alone(dir, f, 0), new RegExp(`couldn't be made in .*\\(${code}\\), and no other run is in the way`)); if (code === "ENOSPC") await assert.rejects(go("create", { name: "New App" }, undefined, dir), /couldn't be made.*Nothing was sent/); } finally { fs.writeFileSync = writeFileSync; }
  }
  assert.equal(ran, 0); assert.deepEqual(sent(), []);
  fs.writeFileSync(lock, `${process.pid} x`); const r = await go("create", { name: "New App" }, undefined, dir); assert.equal(r.ok, false); assert.match(r.line, /Another run in this folder.*Nothing was sent/); assert.deepEqual(sent(), []);
});

test("settings, state and an empty repository may be in the new app's folder; an app or other work may not", async () => {
  const put = (d, f, text = "") => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), text); return d; }, git = (d, ...a) => execFileSync("git", ["-C", d, "-c", "user.name=x", "-c", "user.email=x@x.test", ...a], { stdio: "ignore" });
  const repo = () => { const d = folder(); git(d, "init", "-q"); return d; };
  // it appears between the plan and the run
  const dir = folder(), c = making(dir), { code } = await c.plan("create", { name: "New App" }); put(dir, ".claude/settings.local.json", "{}"); git(dir, "init", "-q");
  assert.equal((await making(dir).run(code, P.giveKey(dir, code))).seen.ok, true);
  for (const d of [repo(), put(folder(), ".claude/settings.json", "{}"), put(folder(), ".claude/state/failures.json", "{}")]) assert.ok(making(d), d);
  // git's newer way to keep branches (from 2.45)
  const table = () => { const d = folder(); git(d, "init", "-q", "--ref-format=reftable"); return d; };
  let newer = true; try { table(); } catch { newer = false; }
  if (newer) { assert.ok(making(table())); const d = table(); git(d, "commit", "-q", "--allow-empty", "-m", "x"); assert.throws(() => making(d), /own empty folder/); }
  assert.throws(() => making(put(repo(), ".git/refs/heads/heads", "x")), /own empty folder/);
  const commit = repo(); git(commit, "commit", "-q", "--allow-empty", "-m", "x"); const packed = repo(); git(packed, "commit", "-q", "--allow-empty", "-m", "x"); git(packed, "pack-refs", "--all"); git(packed, "repack", "-adq");
  const staged = put(repo(), "a.txt", "x"); git(staged, "add", "a.txt"); fs.rmSync(path.join(staged, "a.txt")); const app = repo(); git(app, "remote", "add", "origin", `https://git.api.mendix.com/${APP}.git`);
  for (const [d, what] of [[commit, "a commit"], [packed, "packed"], [staged, "staged"], [put(repo(), ".git/refs/heads/main", "x"), "a branch"], [put(repo(), ".git/packed-refs", "x"), "packed branches"], [app, "an app's"], [put(repo(), "App.mpr"), "a model"], [put(folder(), ".git", "gitdir: x"), "a worktree"], [put(folder(), ".claude/agents/a.md"), "agents"], [put(folder(), ".claude/CLAUDE.md"), "notes"], [put(folder(), ".claude"), "a file"]]) assert.throws(() => making(d), /own empty folder/, what);
});

test("delete words are commented on only when they are about a deletion that was planned or shown", async () => {
  fs.rmSync(path.join(root, "local", "mendix-agentic", "portal-yes"), { recursive: true, force: true });   // the notes of the tests before
  const text = ["delete ticket 123456", "Delete branch a1b2c3", "delete My App 2 123456", "delete the facade", "delete Lone App", "delete Lone App zzz", "delete Lone App 123456", "delete lone app facade", "delete Lone App today."];
  for (const t of text) assert.equal(type(t), null, t);
  m.license = "free"; m.name = "Lone App"; const ws = workspace(), { code } = await conn(ws).plan("project-delete"), six = code.slice(0, 6), word = `delete Lone App ${six}`, wrong = six === "a1b2c3" ? "a1b2c4" : "a1b2c3";
  for (const t of text) assert.equal(type(t), null, t);
  for (const t of [word, `delete lone app ${wrong}`, `delete Other ${six}`]) assert.match(type(t), /counts for nothing/, t);   // planned, never shown
  guard(code, ws);
  for (const t of text) assert.equal(type(t), null, t);
  const twelve = `${wrong}${"0".repeat(6)}`; assert.match(type(`delete Lone App ${twelve}`), /Ask Josh to type exactly/); assert.equal(type(`delete ticket ${twelve}`), null);
  for (const t of [`delete lone app ${six}`, `delete Lone App ${wrong}`, `"DELETE LONE APP ${wrong}"`, `delete Other ${six}`, `yes ${six}`]) assert.match(type(t), new RegExp(`Ask Josh to type exactly \`${word}\``), t);
  assert.equal(type("delete Lone App from the list of examples"), null); assert.match(type(`yes ${wrong}`), /counts for nothing/, "an ordinary yes is always answered");
  assert.match(type(word), /is noted/);
});

test("a project made here and deleted or renamed since frees its name, also when Mendix only answers no", async () => {
  const made = async () => { m = mendix(); hook = null; seen = []; unlisted(); const d = folder(); assert.equal((await go("create", { name: "New App" }, undefined, d)).ok, true); seen = []; return d; };
  const again = (d) => plan("create", { name: "New App" }, undefined, d), no = (s) => (q, json) => q.url === `/projects/projects/${NEW}` && (json({}, s), true);
  let d = await made();
  for (const s of [401, 403]) {
    // Josh's own list without it only shows that he isn't on it any more
    unlisted((q, json) => no(s)(q, json) || (/\/users\//.test(q.url) && (json({ page: { totalElements: 1 }, items: [{ projectId: APP }] }), true))); await assert.rejects(again(d), /made from here already.*another empty folder/);
    assert.ok(!seen.some((x) => /\/users\//.test(x.url)));
    // the company's list counts, when all of it was read: here Mendix gives its first page only
    m.companyList = true; hook = no(s); await assert.rejects(again(d), /made from here already/, "it is in the list");
    const all = m.projects; m.projects = all.filter((p) => p.projectId !== NEW);
    hook = (q, json) => no(s)(q, json) || (q.url.startsWith("/projects/projects") && q.method === "GET" && (json({ items: m.projects }), true)); await assert.rejects(again(d), /made from here already/, "not the whole list");
    hook = no(s); assert.ok(says(await again(d), /doesn't show the project made from here before under this name \(8{8}-.*taken as deleted/)); m.projects = all;
  }
  m.projects = m.projects.filter((p) => p.projectId !== NEW);
  for (const s of [500, 400]) { hook = no(s); await assert.rejects(again(d), /made from here already/); }
  // renamed: said, and the old name is free; really made again, and then that one counts
  d = await made(); m.renamed = "Dispatch"; const r = await go("create", { name: "New App" }, undefined, d); assert.ok(says(r.plan, /\(8{8}-.*\) is called "Dispatch" now\. It stays as it is/)); assert.equal(r.ok, true, r.line); assert.equal(sent().length, 1);
  await assert.rejects(again(d), /made from here already/);
  // gone, and the next try refused: the plan after that names it still
  d = await made(); m.projects = []; const gone = no(404); hook = (q, json) => gone(q, json) || (q.method === "POST" && (json({}, 400), true)); assert.match((await go("create", { name: "New App" }, undefined, d)).line, /Nothing was made/);
  hook = gone; assert.ok(says(await again(d), /\(8{8}-.*taken as deleted/));
});

test("a project whose name was never seen isn't taken for a renamed one", async () => {
  unlisted((q, json) => q.url === `/projects/projects/${NEW}` && (json({}, 503), true));
  const d = folder(), r = await go("create", { name: "New App", free: "yes" }, undefined, d); assert.equal(r.ok, false); assert.match(r.line, /couldn't be looked at.*environment wasn't asked for\. It can be asked for by itself: plan the same create with --free yes.*presses Publish.*That works once Mendix shows the project; until then it is refused/);
  await assert.rejects(plan("create", { name: "New App", free: "yes" }, undefined, d), /Josh looks in the Portal.*use that one.*Only if he saw that it is gone: make this one from another empty folder/); assert.ok(!sent().some((x) => /deploy1/.test(x)));
  unlisted(); m.renamed = "New App (1)"; seen = []; await assert.rejects(plan("create", { name: "New App" }, undefined, d), /made from here already.*8{8}-[^,]*, called "New App \(1\)" now\. Use that one/);
  const only = await go("create", { name: "New App", free: "yes" }, undefined, d); assert.ok(says(only.plan, /Make the free app environment of "New App".*It is called "New App \(1\)" now/)); assert.equal(only.plan.where, "New App (1)"); assert.match(only.line, /^New App \(1\) is project 8{8}/);
  await assert.rejects(plan("create", { name: "New App", free: "yes" }, undefined, d), /called "New App \(1\)" now, and it has its environment/);
  // without --free yes there is nothing to say about one
  seen = []; m = mendix(); unlisted((q, json) => q.url === `/projects/projects/${NEW}` && (json({}, 503), true)); assert.doesNotMatch((await go("create", { name: "New App" }, undefined, folder())).line, /environment/);
});

test("after a run that was cut off, the project it made has to be there still", async () => {
  const cut = (at) => { const e = folder(); fs.mkdirSync(P.portalDir(e), { recursive: true }); fs.writeFileSync(path.join(P.portalDir(e), "changes.jsonl"), `${JSON.stringify({ create: { name: "New App", state: "sent", job: JOB, at } })}\n`); return e; };
  m.looks = 1; const answers = (s) => { hook = (q, json) => q.url === `/projects/projects/${NEW}` && (json({}, s), true); }, now = new Date().toISOString();
  for (const free of ["yes", "no"]) {
    const again = (d) => plan("create", { name: "New App", free }, undefined, d);
    answers(404); const p = await again(cut(LONG_AGO)); assert.ok(says(p, /Make a new Mendix project/)); assert.ok(says(p, /\(8{8}-.*taken as deleted/)); assert.ok(!says(p, /LOOK IN THE PORTAL FIRST/));
    await assert.rejects(again(cut(now)), /did make New App: it is project 8.*doesn't show whether it is still there/); answers(503); await assert.rejects(again(cut(LONG_AGO)), /doesn't show whether it is still there/);
  }
});

test("a run after a cut-off try: it makes the project, once", async () => {
  for (const job of [JOB, undefined]) {
    m = mendix(); m.looks = 1; seen = []; const d = folder(); fs.mkdirSync(P.portalDir(d), { recursive: true });
    fs.writeFileSync(path.join(P.portalDir(d), "changes.jsonl"), `${JSON.stringify({ create: { name: "New App", state: "sent", job, at: LONG_AGO } })}\n`);
    hook = (q, json) => !m.made && q.url === `/projects/projects/${NEW}` && (json({}, 404), true);   // what that try made is gone
    const r = await go("create", { name: "New App" }, undefined, d); assert.equal(r.ok, true, r.line); assert.ok(says(r.plan, job ? /taken as deleted/ : /LOOK IN THE PORTAL FIRST/)); assert.deepEqual(sent(), ["POST /projects/projects"]);
  }
});

test("every project made from here under the name is looked at, not only the newest", async () => {
  const d = folder(), entry = (id, more) => JSON.stringify({ create: { name: "New App", state: "made", id, seen: true, as: "New App", at: LONG_AGO, ...more } }); fs.mkdirSync(P.portalDir(d), { recursive: true });
  fs.writeFileSync(path.join(P.portalDir(d), "changes.jsonl"), `${entry(OTHER)}\n${entry(NEW)}\n`);
  let first = { projectId: OTHER, name: "New App" }; hook = (q, json) => (q.url === `/projects/projects/${NEW}` && (json({}, 404), true)) || (q.url === `/projects/projects/${OTHER}` && (first ? json(first) : json({}, 404), true));
  const again = () => plan("create", { name: "New App" }, undefined, d);
  await assert.rejects(again(), /made from here already.*project aaaaaaaa/);
  first = { projectId: OTHER, name: "Dispatch" }; let p = await again(); assert.ok(says(p, /\(aaaaaaaa-.*is called "Dispatch" now/)); assert.ok(says(p, /\(8{8}-.*taken as deleted/));
  first = null; p = await again(); assert.ok(says(p, /\(aaaaaaaa-.*taken as deleted/)); assert.ok(says(p, /\(8{8}-.*taken as deleted/));
});

test("the list on a free app: no permissions per environment, said plainly; any other failure keeps its reason", async () => {
  const people = async (license, status) => { m = mendix(); m.license = license; hook = (q, json) => /\/permissions/.test(q.url) && (json({ message: "Application not found" }, status), true); return (await cli(["people"], workspace())).out; };
  let out = await people("free", 404); assert.match(out, /Acceptance:\n    a free app has no permissions per environment/); assert.doesNotMatch(out, /404|Application not found|couldn't be read/);
  for (const [l, s] of [["licensed", 404], ["free", 403]]) assert.match(await people(l, s), new RegExp(`couldn't be read: .*${s}.*Application not found`));
});

test("a project just made that Mendix answers 404 for: the name is kept for an hour, unless it was seen before", async () => {
  unlisted((q, json) => q.url === `/projects/projects/${NEW}` && (json({}, 404), true));
  const d = folder(), r = await go("create", { name: "New App" }, undefined, d); assert.equal(r.ok, false); assert.match(r.line, /couldn't be looked at/);
  const again = () => plan("create", { name: "New App" }, undefined, d); await assert.rejects(again(), /made from here already/);
  const at = (ms) => new Date(Date.now() - ms).toISOString();
  old(d, (c) => ({ ...c, at: at(3500000) })); await assert.rejects(again(), /made from here already/);
  old(d, (c) => ({ ...c, at: at(3700000) })); assert.ok(await again());
  old(d, (c) => ({ ...c, at: at(1000), ...(c.state === "made" ? { seen: true } : {}) })); assert.ok(await again());
});

test("only the environment is missing: the same create with --free yes asks for that alone", async () => {
  for (const list of [true, false]) {
    m = mendix(); hook = null; seen = []; if (!list) unlisted();
    const d = folder(), r0 = await go("create", { name: "New App" }, undefined, d); assert.equal(r0.ok, true); seen = [];
    await assert.rejects(plan("create", { name: "New App" }, undefined, d), /--free yes asks for that alone/);
    const r = await go("create", { name: "New App", free: "yes" }, undefined, d); assert.equal(r.ok, true, r.line); assert.match(r.line, /environment is there: https:\/\/newapp/);
    assert.ok(says(r.plan, /Make the free app environment of "New App" \(8{8}/)); assert.ok(says(r.plan, /isn't made again/)); assert.equal(r.plan.title, "Make the free environment"); assert.equal(r0.plan.title, "Make a new project"); assert.ok(!says(r.plan, /Make a new Mendix project/)); assert.deepEqual(sent(), ["POST /deploy1/apps"]); assert.equal(m.free, NEW);
    await assert.rejects(plan("create", { name: "New App", free: "yes" }, undefined, d), /it has its environment/);
  }
  // refused the first time: it says how to go on
  m = mendix(); seen = []; hook = (q, json) => q.method === "POST" && /deploy1/.test(q.url) && (json({ errorCode: "INVALID_PROJECTID" }, 400), true);
  const d = folder(); let r = await go("create", { name: "New App", free: "yes" }, undefined, d); assert.match(r.line, /NO environment.*plan the same create with --free yes.*Or Josh presses Publish/);
  // whether there is one can't be seen: not planned
  hook = (q, json) => q.url === `/cloud4/apps/${NEW}` && (json({}, 503), true); await assert.rejects(plan("create", { name: "New App", free: "yes" }, undefined, d), /503/);
  hook = null; seen = []; r = await go("create", { name: "New App", free: "yes" }, undefined, d); assert.equal(r.ok, true, r.line); assert.deepEqual(sent(), ["POST /deploy1/apps"]);
  // cut off while Mendix was making it; and a namesake somebody else made isn't touched
  m = mendix(); m.looks = 1; seen = []; const e = folder(); fs.mkdirSync(P.portalDir(e), { recursive: true }); fs.writeFileSync(path.join(P.portalDir(e), "changes.jsonl"), `${JSON.stringify({ create: { name: "New App", state: "sent", job: JOB, at: LONG_AGO } })}\n`);
  m.projects.unshift({ projectId: NEW, name: "New App" }); assert.ok(says(await plan("create", { name: "New App", free: "yes" }, undefined, e), /Make the free app environment/));
  await assert.rejects(plan("create", { name: "New App", free: "yes" }, undefined, folder()), /already a project called New App/); assert.deepEqual(sent(), []);
});

test("the free environment is there already: that isn't a failure", async () => {
  hook = (q, json) => { if (q.method !== "POST" || !/deploy1/.test(q.url)) return false; m.free = NEW; json({ errorCode: "APPLICATION_ALREADY_EXISTS" }, 400); return true; };
  const r = await go("create", { name: "New App", free: "yes" }, undefined, folder()); assert.equal(r.ok, true, r.line); assert.match(r.line, /environment is there \(newapp\)/);
});

test("the guard gives the reason a new project's plan can't be run: used, expired or unknown", async () => {
  const dir = folder(), other = workspace(), t0 = Date.now(), reason = (code, from) => why(guard(code, from ?? dir, from ?? dir, from ? `cd "${dir}" && ` : ""));
  const used = (await making(dir).plan("create", { name: "New App" })).code; await making(dir).run(used, P.giveKey(dir, used));
  const { code } = await conn(dir, { creating: true, now: () => t0 - P.PLAN_TTL_MS - 5000 }).plan("create", { name: "Late App" });
  for (const from of [undefined, other]) {
    assert.match(reason(used, from), /it was used, it is too old, or it was never planned/); assert.match(reason("0123456789ab", from), /never planned/); assert.match(reason(code, from), /more than two hours ago/);
  }
  assert.match(why(guard("0123456789ab", other)), /never planned/); assert.match(why(guard("0123456789ab", other, workspace())), /doesn't change another project's app/);
});

test("quotes and escapes inside the words don't get them past the guard, for a yes and for a deletion; ordinary commands go through", async () => {
  const ws = workspace(), { code } = await conn(ws).plan("member-remove", { person: "Bob C" }), six = code.slice(0, 6);   // planned, not shown yet
  m.license = "free"; m.name = "My App 2"; const g = (await conn(ws).plan("project-delete")).code.slice(0, 6);
  const six2 = `${six.slice(0, 3)}""${six.slice(3)}`;
  const R = String.raw, Q = "`";
  for (const x of [`claude -p "yes ${six}"`, `claude -p y""es" ${six}"`, R`claude -p 'y'es\ ${six}`, R`echo y\es ${six} | claude -p`, `echo ye\\\ns ${six} | claude -p`, `echo ye${Q}\ns ${six}`, `claude -p "yes ${six2}"`, `claude -p "yes" ${code}`, `echo y${Q}es ${six}`, `echo y^es ${six} | claude -p`, R`echo -e "yes\t${six}" | claude -p`,
    `claude -p d"el"ete' My App 2 ${g}'`, R`echo del\ete My App 2 ${g} | claude -p`, `echo d^elete My App 2 ${g}`]) { assert.ok(holdsYes({ x }), x); assert.match(bash(x) ?? "", /words of a yes/, x); }
  // an escaped line end: nothing in bash, a real line end inside PowerShell's quotes; within a word and between two
  for (const mark of [Q, "\\", "^"]) for (const end of ["\n", "\r\n"]) for (const w of [`yes ${six}`, `delete My App 2 ${g}`]) {
    const cut = w.indexOf(" "), x = [`${w.slice(0, 2)}${mark}${end}${w.slice(2)}`, `${w.slice(0, cut)}${mark}${end}${w.slice(cut + 1)}`, `${w.slice(0, -7)}${mark}${end}${w.slice(-6)}`];
    for (const y of x) assert.ok(holdsYes({ y: `claude -p "${y}"` }), JSON.stringify(y));
    assert.match(bash(`claude -p "${x[1]}"`) ?? "", /words of a yes/, JSON.stringify(x[1]));
  }
  // refused before, with nothing planned under that code: still refused
  const none = ["abcdef", "123456", "a1b2c3d4e5f6"];
  for (const c of none) for (const x of [`claude -p "yes ${c}"`, `echo 'YES  ${c}' | claude -p`, `echo yes\t${c}`, `printf 'yes\n${c}\n'`, `echo yes ${c}; ls`]) assert.match(bash(x) ?? "", /words of a yes/, x);
  for (const x of ['git log --grep "yes" a1b2c3d4e5f6', 'grep "yes" facade.txt', "grep -c 'yes' 123456.log", "yes | rm -i x", `git show ${six}`, `git log --grep yes --stat ${six}`, 'git commit -m "Delete the \'old\' page, fixes 3f2a1b"', `rm "delete me" ${g}`, "echo y\\es", 'kubectl delete pod "web" 1a2b3c']) { assert.ok(!holdsYes({ x }), x); assert.equal(bash(x), null, x); }
});

test("what is said when it is the technical contact, or someone who may then change permissions; nobody inactive counts", async () => {
  let p = await plan("rights", { person: "josh@x.test", deploy: "no" }, "Acceptance"); assert.ok(says(p, /They are the technical contact, who may do everything/)); assert.ok(!says(p, /then change everyone's/));
  p = await plan("rights", { person: "ann@x.test", manage: "yes" }, "Acceptance"); assert.ok(says(p, /They can then change everyone's permissions there/)); assert.ok(!says(p, /They are the technical contact/));
  p = await plan("technical-contact", { person: "ann@x.test" }); for (const w of [/on Acceptance: deploy, see alerts, use a token and read logs/, /may do then: everything on every environment/, /Josh N may do now: all of that\. Then: only what is set/]) assert.ok(says(p, w), w);
  assert.ok(!says(await plan("member-remove", { person: "Josh N" }), /last/i)); m.members[1].active = false;
  assert.ok(says(await plan("member-remove", { person: "Josh N" }), /last/i), "Ann has full rights but isn't active");
  assert.match((await cli(["people"], workspace())).out, /Ann B, Scrum Master, NOT ACTIVE/);
});

test("both skills say to run the long ones in the background", () => {
  assert.match(fs.readFileSync(path.join(PLUGIN, "skills", "portal-project", "SKILL.md"), "utf8"), /`create` and `project-delete`.*in the background/);
  assert.match(fs.readFileSync(path.join(PLUGIN, "..", "mendix-starter", "skills", "new-mendix-project", "SKILL.md"), "utf8"), /in the background \(it can take many minutes\)/);
});

test("every change to the project itself gives its own name for the plan", () => {
  const own = ["member-add", "member-remove", "member-role", "rights", "technical-contact", "create", "project-delete"];
  assert.deepEqual(Object.keys(ACTIONS).filter((id) => ACTIONS[id].named), own);
});

test("a permissions list too long to read whole is said, in the list, in a plan and when someone isn't found (SPB-289)", async () => {
  hook = (q, json) => { const u = new URL(q.url, "http://x"); if (q.method !== "GET" || !/\/permissions$/.test(u.pathname)) return false; const from = Number(u.searchParams.get("offset"));
    json({ technicalContact: "josh@x.test", permissions: Array.from({ length: 100 }, (_, i) => ({ member: { userId: from + i === 0 ? "josh@x.test" : from + i === 150 ? "ann@x.test" : `p${from + i}@x.test` }, canDeployApp: "true", canManageBackups: "false", canViewAlerts: "true", canAccessAPI: "true", canViewLogs: "true", canManagePrivileges: "false" })) }); return true; };
  assert.match((await cli(["people"], workspace())).out, /NOT ALL: only the first 2000 were read/);
  assert.ok(says(await plan("rights", { person: "ann@x.test", deploy: "no" }, "Acceptance"), /only the first 2000 were read.*only checked for those/));
  await assert.rejects(plan("rights", { person: "zed@x.test", deploy: "no" }, "Acceptance"), /zed@x\.test isn't among the people Mendix listed.*only the first 2000/);
  await assert.rejects(plan("technical-contact", { person: "zed@x.test" }), /isn't among the people Mendix listed.*only the first 2000/);
});

// ---- someone's number, from the projects Josh is on (SPB-288) ----
// `teams`: { project number: [[number, name, more]] } of other projects; the names of those projects are SECRET-<n>
const pid = (i) => `${String(i).padStart(8, "0")}-1111-4000-8000-000000000000`;
function elsewhere(teams, { busy = null, broken = [], me = true } = {}) {
  let now = 0; const top = { most: 0 }, ids = [APP, ...Object.keys(teams)];
  hook = (q, json) => {
    const u = new URL(q.url, "http://x"), from = Number(u.searchParams.get("offset") ?? 0); let g;
    if ((g = u.pathname.match(/\/users\/(.+)\/projects$/))) { if (g[1] !== m.me || !me) json({}, 401); else json({ page: { totalElements: ids.length }, items: ids.slice(from, from + 100).map((projectId, i) => ({ projectId, name: `SECRET-${from + i}` })) }); return true; }
    if (u.pathname === "/cloud4/apps") { json({ apps: ids.slice(from, from + 100).map((id, i) => ({ id, name: `SECRET-${from + i}` })) }); return true; }
    if (!(g = u.pathname.match(/\/projects\/projects\/([^/]+)\/members$/)) || q.method !== "GET") return false;
    top.most = Math.max(top.most, ++now);
    setTimeout(() => { now--;
      if (busy === g[1]) return json({}, 429); if (broken.includes(g[1])) return json({ message: "SECRET-9 is closed" }, 404);
      const all = g[1] === APP ? m.members.map((x) => [x.userId, x.fullName]) : teams[g[1]] ?? [];
      json({ page: { totalElements: all.length }, items: all.slice(from, from + 100).map(([userId, displayName, more]) => ({ userId, displayName, isActive: true, company: { companyName: "SECRET-company" }, ...more })) });
    }, 5);
    return true;
  };
  return top;
}
const find = async (person, ws = workspace()) => { const r = await cli(["read", "person-find", "--person", person], ws); assert.doesNotMatch(r.out, /SECRET/); assert.deepEqual(sent(), []); return { ...r, ...(r.code === 0 ? JSON.parse(r.out) : {}) }; };
const CROWD = Array.from({ length: 130 }, (_, i) => [pid(5000 + i), `Someone Else${i}`]);

test("find a person: only who matches, from any page of any project he is on, without the projects or their teams", async () => {
  elsewhere({ [pid(1)]: [...CROWD, [EVE, "Eve Dällens"]], [pid(2)]: [[EVE, "Eve Dällens"], [BOB, "Bob C"]] });
  let r = await find("eve dallens"); assert.deepEqual(r.found, [{ name: "Eve Dällens", number: EVE }]); assert.match(r.say[0], /^One person matches/); assert.equal(r.say.length, 1); assert.equal(r.lookedAt, "3 projects"); assert.doesNotMatch(r.out, /Someone|Bob/);
  r = await find("Bob C"); assert.deepEqual(r.found, [{ name: "Bob C", number: BOB, here: "on this project's team already" }]);
  r = await find("Ev"); assert.deepEqual(r.found, []);   // a part of a name isn't a match
});

test("find a person: more than one is shown for him to pick, too many aren't, and none says how to get the number otherwise", async () => {
  elsewhere({ [pid(1)]: [...CROWD, [EVE, "Eve D"], [OTHER, "Eve Q", { isActive: false }]] });
  let r = await find("eve"); assert.deepEqual(r.found.map((x) => [x.name, x.number, !!x.inactive]), [["Eve D", EVE, false], ["Eve Q", OTHER, true]]); assert.match(r.say[0], /More than one.*Josh picks/);
  r = await find("someone"); assert.deepEqual(r.found, []); assert.match(r.say[0], /130 people match, too many to show/); assert.doesNotMatch(r.out, /Else/);
  r = await find("Zed Z"); assert.deepEqual(r.found, []); assert.match(r.say[0], /Nobody found.*Mendix Admin.*invites them by e-mail/);
});

test("find a person by e-mail: only when Mendix gives addresses, else it stops early and says so", async () => {
  elsewhere(Object.fromEntries(Array.from({ length: 20 }, (_, i) => [pid(i + 1), [[EVE, "Eve D"]]])));
  let r = await find("eve@x.test"); assert.deepEqual(r.found, []); assert.ok(r.say.some((x) => /gives no e-mail addresses/.test(x))); assert.equal(seen.filter((x) => /\/members\?/.test(x.url)).length, 4);
  elsewhere({ [pid(1)]: [[EVE, "Eve D", { email: "Eve@x.test" }], [BOB, "Bob C", { email: "bob@x.test" }]] });
  r = await find("eve@x.test"); assert.deepEqual(r.found, [{ name: "Eve D", email: "Eve@x.test", number: EVE }]); assert.doesNotMatch(r.out, /bob/i);
});

test("find a person: a few requests at a time, at most 100 projects, and what wasn't looked at is said", async () => {
  const top = elsewhere(Object.fromEntries(Array.from({ length: 130 }, (_, i) => [pid(i + 1), [[pid(9000 + i), `P${i}`]]])), { broken: [pid(3)] });
  let r = await find("Zed Z"); assert.ok(top.most <= 4, `${top.most} at once`); assert.equal(seen.filter((x) => /\/members\?/.test(x.url)).length, 100);
  assert.ok(r.say.includes("1 of the projects couldn't be read")); assert.ok(r.say.some((x) => /more projects than the 100/.test(x)));
  seen = []; elsewhere(Object.fromEntries(Array.from({ length: 30 }, (_, i) => [pid(i + 1), []])), { busy: pid(2) });
  r = await find("Zed Z"); assert.ok(r.say.some((x) => /Not everything was looked at: Mendix said it was asked too much/.test(x))); assert.equal(seen.filter((x) => /\/members\?/.test(x.url)).length, 4);
  elsewhere({ [pid(1)]: [[EVE, "Eve D"]] }, { me: false }); r = await find("Eve D"); assert.equal(r.found[0].number, EVE); assert.ok(r.say.some((x) => /couldn't tell which member Josh is/.test(x)));
  elsewhere({ [pid(1)]: [] }, { broken: [APP, pid(1)] }); r = await find("Eve D"); assert.match(r.say[0], /No team could be read/);
});

test("find a person: never without one, never in a hands-off run, and its parts can't be read by themselves", async () => {
  const ws = workspace(); elsewhere({ [pid(1)]: [[EVE, "Eve D"]] });
  for (const args of [[], ["--person", " "], ["--person", "."], ["--person", "e"], ["--person", EVE]]) assert.equal((await cli(["read", "person-find", ...args], ws)).code, 2, args.join(" "));
  assert.deepEqual(seen, []);
  await assert.rejects(conn(ws, { env: { MENDIX_AUTONOMOUS_RUN: "1" } }).read("person-find", { person: "Eve D" }), (e) => e.code === "HANDS-OFF");
  await assert.rejects(conn(ws).read("person-members", { project: pid(1) }), /part of a change/); await assert.rejects(conn(ws).plan("person-find", { person: "Eve D" }), /only looks/);
  await assert.rejects(making(folder()).read("person-find", { person: "Eve D" }), /for a new project only/);
  assert.deepEqual(seen, []); assert.equal((await cli(["access"], ws)).code, 0); assert.ok(!seen.some((x) => x.url.includes(pid(1))), "access doesn't look at other projects");
});

test("find a person: a list of projects that isn't whole is said", async () => {
  const lists = async (f, more = /may not be whole/) => { elsewhere({ [pid(1)]: [[EVE, "Eve D"]] }); const was = hook; hook = (q, json) => { const u = new URL(q.url, "http://x"); if (!u.pathname.endsWith(`/users/${m.me}/projects`)) return was(q, json); json(f(Number(u.searchParams.get("offset")))); return true; };
    const r = await find("Eve D"); assert.ok(r.say.some((x) => more.test(x)), r.out); return r; };
  const some = (n) => Array.from({ length: n }, (_, i) => ({ projectId: i ? pid(i) : APP, name: "SECRET" }));
  assert.equal((await lists(() => ({ page: { totalElements: 60 }, items: some(20) }))).found.length, 1);   // the offset is ignored: 20 of 60
  assert.equal((await lists((o) => (o ? { ok: 1 } : { page: { totalElements: 60 }, items: some(20) }))).found.length, 1);
  let asks = 0; await lists(() => (asks++ ? { ok: 1 } : { page: { totalElements: 1 }, items: some(1) }), /didn't give a list of projects/);   // the first call is who Josh is
  elsewhere({ [pid(1)]: [[EVE, "Eve D"]] }, { me: false }); const was = hook; hook = (q, json) => (q.url.startsWith("/cloud4/apps?") ? (json({ apps: some(20).map((x) => ({ id: x.projectId })) }), true) : was(q, json));
  assert.ok((await find("Eve D")).say.some((x) => /may not be whole: only the first 20/.test(x)));
});

test("find a person: odd rows and numbers don't lose the others; one person twice on a team is one person, and that team is whole", async () => {
  elsewhere({ [pid(1)]: [[7, "Eve Q"], [EVE, "Eve D"], [EVE, "Eve D"]] });
  let r = await find("Eve"); assert.deepEqual(r.found.map((x) => x.number), [EVE, "7"]); assert.equal(r.say.length, 1);
  const was = hook; hook = (q, json) => (q.url.includes(`${pid(1)}/members`) ? (json({ page: { totalElements: 2 }, items: [null, { userId: EVE, displayName: "Eve D" }] }), true) : was(q, json));
  r = await find("Eve D"); assert.equal(r.found[0].number, EVE); assert.ok(r.say.includes("A team may not have been read whole"));
});

test("find a person: Josh alone on the project is looked up by his own list of projects, and whoever asks who he is still isn't told", async () => {
  m.members = m.members.slice(0, 1); elsewhere({ [pid(1)]: [[EVE, "Eve D"]] });
  let r = await find("Eve D"); assert.equal(r.found[0].number, EVE); assert.ok(r.say.some((x) => /only person on this project was taken to be Josh/.test(x))); assert.ok(!seen.some((x) => x.url.startsWith("/cloud4/apps?")));
  assert.match((await cli(["people"], workspace())).out, /Which of them you are couldn't be told/);
  seen = []; elsewhere({ [pid(1)]: [[EVE, "Eve D"]] }, { me: false }); r = await find("Eve D"); assert.ok(seen.some((x) => x.url.startsWith("/cloud4/apps?"))); assert.ok(r.say.some((x) => /couldn't tell which member Josh is/.test(x)));
});

test("find a person: a failure while listing the projects gives the status, never Mendix's words", async () => {
  elsewhere({}, { me: false }); const was = hook; hook = (q, json) => (q.url.startsWith("/cloud4/apps?") ? (json({ message: "SECRET-7 is closed" }, 403), true) : was(q, json));
  const r = await find("Eve D"); assert.equal(r.code, 1); assert.match(r.out, /couldn't be listed: Mendix answered 403/);   // find() looks for SECRET
});

test("find a person: letters that aren't a letter with a mark are found by their plain form, and the other way round", async () => {
  elsewhere({ [pid(1)]: [[EVE, "Søren Æbelø"], [OTHER, "Łukasz Großœ-Đurić"]] });
  for (const [who, id] of [["Soren Aebelo", EVE], ["SØREN", EVE], ["Lukasz Grossoe Duric", OTHER], ["łukasz", OTHER]]) assert.deepEqual((await find(who)).found.map((x) => x.number), [id], who);
});

test("the skill says a hands-off run is refused the lookup", () => {
  assert.match(fs.readFileSync(path.join(PLUGIN, "skills", "portal-project", "SKILL.md"), "utf8"), /Only for a person Josh named[^.]*; a hands-off run is refused it/);
});

test("a company with more roles than are read says so, in the list and when a role isn't found", async () => {
  hook = (q, json) => { const u = new URL(q.url, "http://x"); if (!u.pathname.endsWith("/roles")) return false; const o = Number(u.searchParams.get("offset")); json({ items: Array.from({ length: 100 }, (_, i) => (o + i < 2 ? m.roles[o + i] : { roleId: `r${o + i}`, roleName: `R${o + i}` })) }); return true; };
  assert.match((await cli(["people"], workspace())).out, /NOT ALL: only the first 2000 were read/);
  await assert.rejects(plan("member-role", { person: "Bob C", role: "Zed" }), /no role "Zed"[\s\S]*That may not be all: only the first 2000/);
});

test("find a person: projects and people without a usable number are counted and said", async () => {
  elsewhere({ [pid(1)]: [[EVE, "Eve D"], [null, "SECRET one"], [{ a: 1 }, "Eve D"], [{ a: 1 }, "Eve D"], [true, "Eve D"]] }); const was = hook;
  hook = (q, json) => (q.url.includes(`/users/${m.me}/projects`) ? (json({ page: { totalElements: 5 }, items: [{ projectId: APP }, { projectId: pid(1) }, { name: "SECRET" }, { name: "SECRET" }, { projectId: {} }] }), true) : was(q, json));
  let r = await find("Eve D"); assert.deepEqual(r.found.map((x) => x.number), [EVE]);
  assert.ok(r.say.includes("3 of the projects came without a number, so they weren't looked at"), r.out); assert.ok(r.say.includes("4 of the people on the teams came without a number that can be read and were left out"), r.out);
  elsewhere({ [pid(1)]: [[EVE, "Eve D"]] }, { me: false }); const then = hook; hook = (q, json) => (q.url.startsWith("/cloud4/apps?") ? (json({ apps: q.url.includes("offset=0") ? [{ id: pid(1) }, { name: "SECRET" }] : [] }), true) : then(q, json));
  r = await find("Eve D"); assert.equal(r.found.length, 1); assert.ok(r.say.includes("1 of the projects came without a number, so it wasn't looked at"));
});

test("find a person: a page instead of the list of projects is said as that", async () => {
  elsewhere({}, { me: false }); const was = hook; hook = (q, json) => (q.url.startsWith("/cloud4/apps?") ? (json(null), true) : was(q, json));
  const r = await find("Eve D"); assert.equal(r.code, 1); assert.match(r.out, /couldn't be listed: Mendix answered, but not with data/);
});

test("roles that aren't a list stop a plan that needs them, and `people` says they weren't shown", async () => {
  hook = (q, json) => /\/roles\?/.test(q.url) && (json({ ok: 1 }), true);
  await assert.rejects(plan("member-role", { person: "Bob C", role: "Scrum Master" }), (e) => /^Mendix didn't give a list of roles\.$/.test(e.message));
  await assert.rejects(plan("member-add", { person: EVE, name: "Eve D", role: "Developer" }), /didn't give a list of roles/);
  assert.match((await cli(["people"], workspace())).out, /The roles:\n  Mendix didn't show them/);
  assert.ok(says(await plan("member-remove", { person: "Bob C" }), /Mendix didn't say what this role may do/));
});

test("a plan to remove someone or change a role says when the list of roles may not be whole", async () => {
  hook = (q, json) => { const u = new URL(q.url, "http://x"); if (!u.pathname.endsWith("/roles")) return false; const o = Number(u.searchParams.get("offset")); json({ items: Array.from({ length: 100 }, (_, i) => m.roles[o + i] ?? { roleId: `r${o + i}`, roleName: `R${o + i}` }) }); return true; };
  assert.ok(says(await plan("member-remove", { person: "Bob C" }), /list of roles may not be whole: only the first 2000/));
  assert.ok(says(await plan("member-role", { person: "Bob C", role: "Scrum Master" }), /list of roles may not be whole/));
  hook = null; assert.ok(!says(await plan("member-remove", { person: "Bob C" }), /may not be whole/));
});
