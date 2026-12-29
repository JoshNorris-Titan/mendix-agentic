// SPB-267: backups (lib/portal-backups.mjs) against a stand-in for Mendix on this machine.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import * as P from "../lib/portal.mjs";
import { readSettings } from "../lib/settings.mjs";

const APP = "11111111-2222-3333-4444-555555555555", TOKEN = "stand-in-token-123";
const id = (n) => `${String(n).repeat(8)}-0000-4000-8000-000000000000`;
const NIGHT = id(1), HAND = id(2), PROD = id(3), HALF = id(4), RESTORE = id(8), ARCHIVE = id(9), PKG = id(5), PKG2 = id(6);
let server, root, m, seen = [], hook = null;

function mendix() {
  const snap = (snapshot_id, created_at, comment, model_version = "1.0.1.aaaa", state = "completed") => ({ snapshot_id, model_version, comment, state, created_at, expires_at: "2027-03-01T05:00:00Z" });
  const env = (n, name, prod, version, snaps) => ({ id: `e${n}`, name, isProduction: prod, state: "running", version, snaps });
  return { license: "licensed", made: 0, file: Buffer.from("a backup"), envs: [
    env(1, "Development", false, "1.0.1.aaaa", [snap(NIGHT, "2026-12-21T05:00:00Z", "Automatically created nightly snapshot"), snap(HAND, "2026-12-22T05:00:00Z", "by hand"), snap(HALF, "2026-12-23T05:00:00Z", "busy", "1.0.1.aaaa", "running")]),
    env(2, "Production", true, "1.0.2.bbbb", [snap(PROD, "2026-12-22T05:01:00Z", "Automatically created nightly snapshot", "1.0.2.bbbb")])] };
}
function answer(q, body, json, r) {
  const u = new URL(q.url, "http://x"), p = u.pathname, M = q.method;
  let g;
  if (p === `/cloud4/apps/${APP}`) return json({ name: "My: App", subdomain: "myapp", licenseType: m.license });
  if (p === `/cloud4/apps/${APP}/environments`) return json({ Environments: m.envs.map((e) => ({ id: e.id, name: e.name, isProduction: e.isProduction, state: e.state, package: { id: e.version === "1.0.1.aaaa" ? PKG : PKG2, modelVersion: e.version, runtimeVersion: e.version === "1.0.1.aaaa" ? "11.12.2" : "11.12.6" } })) });
  if (/\/settings$/.test(p)) return json({ Constants: [], ScheduledEvents: [], CustomSettings: [] });
  if (p === "/deploy1/apps/myapp/packages") return json([{ PackageId: PKG, Version: "1.0.1.aaaa", MendixVersion: "11.12.2" }, { PackageId: PKG2, Version: "1.0.2.bbbb", MendixVersion: "11.12.6" }]);
  if ((g = p.match(/^\/deploy2\/apps\/[^/]+\/environments\/(e\d)\/(.+)$/))) {
    const e = m.envs.find((x) => x.id === g[1]), rest = g[2].split("/");
    if (rest[0] === "snapshots" && !rest[1]) {
      if (M === "POST") { const s = { snapshot_id: `${String(++m.made).padStart(8, "a")}-0000-4000-8000-000000000000`, model_version: e.version, comment: body.comment, state: "queued", looks: 0, created_at: new Date().toISOString(), expires_at: "2027-03-23T05:00:00Z" }; e.snaps.push(s); return json(s); }
      const from = Number(u.searchParams.get("offset")); return json({ total: e.snaps.length, limit: 2, offset: from, snapshots: e.snaps.slice(from, from + 2) });
    }
    if (rest[0] === "snapshots" && rest[2] === "archives") return json({ archive_id: ARCHIVE, state: M === "POST" ? "queued" : "completed", url: M === "POST" ? null : `${process.env.MENDIX_PORTAL_TEST}/s3/file?sig=SECRETSIG` });
    const s = e.snaps.find((x) => x.snapshot_id === rest[1]);
    if (rest[0] === "snapshots" && M === "DELETE") { e.snaps = e.snaps.filter((x) => x !== s); r.writeHead(204); return r.end(); }
    if (rest[0] === "snapshots") { if (s.looks !== undefined && ++s.looks > 1) s.state = m.backupEnds ?? "completed"; return json({ ...s, status_message: m.backupEnds ? "disk full" : null }); }
    if (rest[0] === "restores" && M === "POST") { if (e.state !== "stopped") return json({ errorCode: "ERROR_NOT_ALLOWED" }, 400); m.restored = [e.name, u.searchParams.get("source_snapshot_id"), u.searchParams.get("db_only")]; m.looks = 0; return json({ restore_id: RESTORE, state: "queued" }); }
    if (rest[0] === "restores") { const done = m.looks++ > 0; if (done && m.startsItself) e.state = "running"; return json({ restore_id: RESTORE, state: done ? m.restoreEnds ?? "completed" : "running", status_message: m.restoreEnds ? "pg_restore password=hunter2" : null }); }
  }
  if ((g = p.match(/^\/deploy1\/apps\/myapp\/environments\/([^/]+)(?:\/(.+))?$/))) {
    const e = m.envs.find((x) => x.name === g[1]);
    if (!g[2]) return json({ Status: e.state === "running" ? "Running" : "Stopped", ModelVersion: e.version });
    if (g[2] === "stop") { e.state = "stopped"; return json({}); }
    if (g[2] === "clean") { if (e.state !== "stopped") return json({ errorCode: "ENVIRONMENT_NOT_STOPPED" }, 403); m.emptied = e.name; return json([{ Status: "Stopped" }]); }
    if (g[2] === "start") { if (!m.startFails) e.state = "running"; return json({ JobId: "j1" }); }
    if (g[2] === "start/j1") return m.startFails ? json({ errorCode: "START_FAILED", errorMessage: "no" }, 500) : json({ Status: "Started" });
    if (/^logs\//.test(g[2])) return json({ DownloadUrl: `${process.env.MENDIX_PORTAL_TEST}/s3/log` });
  }
  if (p === "/s3/log") { r.writeHead(200); return r.end(""); }
  if (p === "/s3/file") { r.writeHead(200, { "content-length": m.file.length }); return r.end(m.file); }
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
  root = fs.mkdtempSync(path.join(os.tmpdir(), "portal-backups-"));
  process.env.LOCALAPPDATA = path.join(root, "local");   // planning a change notes its words there: never this user's own
});
after(() => { server.close(); server.closeAllConnections(); fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }); });
beforeEach(() => { m = mendix(); seen = []; hook = null; });

let n = 0;
function workspace(settings = {}) {
  const ws = path.join(root, `w${n++}`), co = path.join(ws, "main");
  fs.mkdirSync(path.join(ws, ".claude"), { recursive: true }); fs.mkdirSync(co);
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify(settings));
  execFileSync("git", ["init", "-q", co]); execFileSync("git", ["-C", co, "remote", "add", "origin", `https://git.api.mendix.com/${APP}.git`]);
  return ws;
}
const conn = (ws, more = {}) => P.open({ workspace: ws, project: readSettings(ws), token: TOKEN, pauseMs: 2, minuteMs: 30, downloads: path.join(root, "home", "Mendix backups"), ...more });
const sent = () => seen.filter((x) => x.method !== "GET").map((x) => `${x.method === "DELETE" ? "DELETE " : ""}${x.url.split("?")[0].split("/").at(-1)}`);
const env = (name) => m.envs.find((e) => e.name === name);
const plan = async (action, args, name, ws = workspace()) => (await conn(ws).plan(action, args, name)).plan;
const says = (p, re) => p.says.some((s) => re.test(s));
async function go(action, args, name, ws = workspace()) {
  const c = conn(ws), { code, plan } = await c.plan(action, args, name);
  assert.deepEqual(sent(), [], "planning only looks");
  const r = await c.run(code, P.giveKey(ws, code));
  return { ws, plan, ...r.seen, log: P.journal(ws) };
}

test("make: only done once it is finished; Production asks; a failed one says so", async () => {
  const r = await go("backup-make", { comment: "Before the import" }, "Development");
  assert.equal(r.plan.why, null); assert.equal(r.ok, true, r.line); assert.match(r.line, /aaaaaaa1-.* of Development is finished/);
  assert.equal(JSON.parse(seen.find((x) => x.method === "POST").body).comment, "Before the import");
  assert.ok(r.log.some((l) => /Backup aaaaaaa1-/.test(l.line ?? "")), "its number is in the log, for when it is cut off");
  assert.match((await plan("backup-make", {}, "Production")).why, /changes Production/);
  m = mendix(); seen = []; m.backupEnds = "failed";
  const f = await go("backup-make", {}, "Development"); assert.equal(f.ok, false); assert.match(f.line, /disk full\. No backup was made/);
  await assert.rejects(plan("backup-make", { comment: "By Claude" }, "Development", workspace({ outward: { forbid: ["Claude"] } })), /"Claude".*doesn't allow/);
});

test("a restore: always asked, the fresh backup first, then stop, restore, start; the way back is named", async () => {
  const r = await go("backup-restore", { backup: NIGHT }, "Development");
  assert.match(r.plan.why, /destroys data/);
  for (const w of [/Replace ALL data, files included, of Development with the backup of Development from 2026-12-21 05:00 UTC/, /since then is lost\. There is 1 newer/, /made first/, /starts again afterwards/, /with the build that is there now/]) assert.ok(says(r.plan, w), w);
  assert.equal(r.ok, true, r.line); assert.deepEqual(sent(), ["snapshots", "stop", "restores", "start"]);
  assert.deepEqual(m.restored, ["Development", NIGHT, null]); assert.equal(env("Development").state, "running");
  assert.match(r.line, /plan backup-restore --env "Development" --backup aaaaaaa1-/);
  assert.equal(env("Development").snaps.at(-1).comment, "Before a restore");
});

test("Production's data elsewhere: said plainly, and the app stays stopped, also when Mendix starts it", async () => {
  for (const itself of [false, true]) {
    m = mendix(); seen = []; m.startsItself = itself;
    const r = await go("backup-restore", { backup: "latest", from: "production", content: "database" }, "Development");
    for (const w of [/REAL PEOPLE'S DATA goes from Production into Development/, /STAYS STOPPED/, /Everything that is in Development now is lost/, /files aren't restored/, /another build \(1\.0\.2\.bbbb\)/, /newer Mendix version \(11\.12\.6\)/]) assert.ok(says(r.plan, w), w);
    assert.equal(r.ok, true, r.line); assert.deepEqual(m.restored, ["Development", PROD, "true"]); assert.equal(env("Development").state, "stopped"); assert.match(r.line, /stopped on purpose/);
    assert.deepEqual(sent(), ["snapshots", "stop", "restores", ...(itself ? ["stop"] : [])]);
  }
  assert.ok(!says(await plan("backup-restore", { backup: PROD }, "Production"), /REAL PEOPLE/));
});

test("no finished fresh backup, or an environment that changed meanwhile: nothing is touched", async () => {
  m.backupEnds = "failed";
  const r = await go("backup-restore", { backup: NIGHT }, "Development");
  assert.equal(r.ok, false); assert.match(r.line, /disk full[\s\S]*wasn't touched/); assert.deepEqual(sent(), ["snapshots"]); assert.equal(env("Development").state, "running");
  m = mendix(); seen = []; hook = (q) => { if (q.method === "POST" && /snapshots$/.test(q.url)) env("Development").version = "1.0.2.bbbb"; };
  const c = await go("empty", {}, "Development"); assert.match(c.line, /changed while the backup was made[\s\S]*wasn't touched/); assert.deepEqual(sent(), ["snapshots"]);
});

test("a restore that fails, is refused, or whose answer is lost", async () => {
  m.restoreEnds = "failed";
  let r = await go("backup-restore", { backup: NIGHT }, "Development");
  assert.equal(r.ok, false); assert.match(r.line, /half replaced[\s\S]*read restore --env "Development" --restore 8{8}[\s\S]*Development is stopped now[\s\S]*The way back/); assert.doesNotMatch(r.line + JSON.stringify(r.log), /hunter2/);
  assert.deepEqual(sent(), ["snapshots", "stop", "restores"]);
  // a plain no: nothing was touched, so the app is started again
  m = mendix(); seen = []; hook = (q, json) => q.method === "POST" && /restores/.test(q.url) && (json({ errorCode: "NO_ACCESS" }, 403), true);
  r = await go("backup-restore", { backup: NIGHT }, "Development");
  assert.match(r.line, /wasn't touched[\s\S]*The app is running/); assert.deepEqual(sent(), ["snapshots", "stop", "restores", "start"]);
  // busy for a moment after the stop: asked again
  m = mendix(); seen = []; let busy = 0; hook = (q, json) => q.method === "POST" && /restores/.test(q.url) && busy++ < 2 && (json({ errorCode: "ENVIRONMENT_BUSY" }, 400), true);
  assert.equal((await go("backup-restore", { backup: NIGHT }, "Development")).ok, true); assert.equal(busy, 3);
  // no answer: never twice, never started
  m = mendix(); seen = []; hook = (q, json) => q.method === "POST" && /restores/.test(q.url) && (json({}, 502), true);
  r = await go("backup-restore", { backup: NIGHT }, "Development");
  assert.match(r.line, /isn't known whether/); assert.deepEqual(sent(), ["snapshots", "stop", "restores"]); assert.equal(env("Development").state, "stopped");
});

test("lost sight of a restore: a few failed looks are fine, many are said", async () => {
  let bad = 0; hook = (q, json) => q.method === "GET" && /restores\//.test(q.url) && bad++ < 5 && (json({}, 502), true);
  assert.equal((await go("backup-restore", { backup: NIGHT }, "Development")).ok, true);
  m = mendix(); seen = []; hook = (q, json) => q.method === "GET" && /restores\//.test(q.url) && (json({}, 502), true);
  const r = await go("backup-restore", { backup: NIGHT }, "Development");
  assert.match(r.line, /no longer says how the restore is going[\s\S]*The app wasn't started/); assert.equal(env("Development").state, "stopped");
});

test("an app that doesn't start after the restore, and one that was stopped already", async () => {
  m.startFails = true;
  let r = await go("backup-restore", { backup: NIGHT }, "Development");
  assert.equal(r.ok, false); assert.match(r.line, /START_FAILED[\s\S]*is now from the backup[\s\S]*didn't start again[\s\S]*The way back/);
  m = mendix(); seen = []; env("Development").state = "stopped";
  r = await go("backup-restore", { backup: NIGHT }, "Development");
  assert.equal(r.ok, true, r.line); assert.deepEqual(sent(), ["snapshots", "restores"]); assert.ok(says(r.plan, /stays stopped/));
});

test("emptying: asked, a backup first, then the wipe; a lost answer isn't sent again", async () => {
  let r = await go("empty", {}, "Development");
  assert.match(r.plan.why, /destroys data/); assert.ok(says(r.plan, /Wipe ALL data of Development/));
  assert.equal(r.ok, true, r.line); assert.equal(m.emptied, "Development"); assert.deepEqual(sent(), ["snapshots", "stop", "clean", "start"]); assert.equal(env("Development").snaps.at(-1).comment, "Before emptying");
  m = mendix(); seen = []; hook = (q, json) => /clean$/.test(q.url) && (json({}, 504), true);
  r = await go("empty", {}, "Development"); assert.match(r.line, /isn't known whether/); assert.deepEqual(sent(), ["snapshots", "stop", "clean"]);
});

test("delete: asked, by number only, and gone from the list", async () => {
  await assert.rejects(plan("backup-delete", { backup: "latest" }, "Development"), /not a value/);
  let r = await go("backup-delete", { backup: NIGHT }, "Development");
  assert.match(r.plan.why, /destroys data/); assert.ok(says(r.plan, /1 finished backup is left; the newest is from 2026-12-22/));
  assert.equal(r.ok, true, r.line); assert.deepEqual(sent(), [`DELETE ${NIGHT}`]); assert.ok(!env("Development").snaps.some((s) => s.snapshot_id === NIGHT));
  assert.ok(says(await plan("backup-delete", { backup: PROD }, "Production"), /ONLY finished backup/));
  m = mendix(); seen = []; hook = (q, json) => q.method === "DELETE" && (json({}, 403), true);
  r = await go("backup-delete", { backup: NIGHT }, "Development"); assert.match(r.line, /wasn't deleted/);
});

test("download: whole, outside every repository, without the token or its address showing; Production asks", async () => {
  let r = await go("backup-download", {}, "Development");
  const file = path.join(root, "home", "Mendix backups", "My- App", "Development 2026-12-22 0500 22222222.tar.gz");
  assert.equal(r.ok, true, r.line); assert.equal(fs.readFileSync(file, "utf8"), "a backup"); assert.equal(r.plan.why, null, "the newest finished one, not the busy one");
  assert.equal(seen.find((x) => /s3\/file/.test(x.url)).auth, undefined); assert.doesNotMatch(r.line + JSON.stringify(r.log) + JSON.stringify(r.plan), /SECRETSIG/);
  assert.match(seen.find((x) => x.method === "POST").url, /data_type=files_and_database/);
  const p = await plan("backup-download", { content: "database" }, "Production"); assert.match(p.why, /real people's data in a file/); assert.doesNotMatch(p.why, /changes Production/); assert.ok(says(p, /\.backup$/));
  // half a file is no file, and the old one stays
  hook = (q, json, res) => /s3\/file/.test(q.url) && (res.writeHead(200, { "content-length": 100 }), res.write("half"), setTimeout(() => res.destroy(), 5), true); seen = [];
  r = await go("backup-download", {}, "Development"); assert.equal(r.ok, false); assert.match(r.line, /Nothing was saved/); assert.equal(fs.readFileSync(file, "utf8"), "a backup"); assert.deepEqual(fs.readdirSync(path.dirname(file)).filter((f) => /part$/.test(f)), []);
  assert.doesNotMatch(r.line, /SECRETSIG/); assert.equal(seen.filter((x) => /s3\/file/.test(x.url)).length, 3);
  // an old one is mentioned
  hook = null; seen = []; const old = path.join(path.dirname(file), "Development old.tar.gz"); fs.writeFileSync(old, "x"); fs.utimesSync(old, 1, 1);
  assert.match((await go("backup-download", {}, "Development")).line, /Older than 30 days in that folder: Development old\.tar\.gz/);
  const ws = workspace(); await assert.rejects(conn(ws, { downloads: path.join(ws, "main", "x") }).plan("backup-download", {}, "Development"), /inside a repository/);
});

test("after the data is replaced: failed or late looks don't leave the app down, or up", async () => {
  // one failed look, before the start
  let bad = 0; hook = (q, json) => m.looks > 1 && /environments\?/.test(q.url) && bad++ < 1 && (json({}, 502), true);
  let r = await go("backup-restore", { backup: NIGHT }, "Development");
  assert.equal(r.ok, true, r.line); assert.deepEqual(sent(), ["snapshots", "stop", "restores", "start"]);
  // the list still says "running" after the stop
  m = mendix(); seen = []; hook = (q, json) => { if (!/environments\?/.test(q.url)) return false; const s = env("Development").state; env("Development").state = "running"; answer(q, null, json); env("Development").state = s; return true; };
  r = await go("empty", {}, "Development");
  assert.equal(r.ok, true, r.line); assert.deepEqual(sent(), ["snapshots", "stop", "clean", "start"]); assert.equal(env("Development").state, "running");
  // Production's data, and Mendix is just starting the app by itself
  m = mendix(); seen = []; let late = 0;
  hook = (q, json) => { if (!(m.looks > 1) || !/environments\?/.test(q.url)) return false; if (late++ === 1) env("Development").state = "running"; if (late === 1) { json({ Environments: [{ id: "e1", name: "Development", isProduction: false, state: "starting", package: { id: PKG } }] }); return true; } return false; };
  r = await go("backup-restore", { backup: PROD, from: "Production" }, "Development");
  assert.equal(r.ok, true, r.line); assert.equal(env("Development").state, "stopped"); assert.deepEqual(sent(), ["snapshots", "stop", "restores", "stop"]);
});

test("a restore and emptying go by the environment itself when the list is behind", async () => {
  // the list says the other one until the data was replaced
  for (const [action, args, last] of [["backup-restore", { backup: NIGHT }, "restores"], ["empty", {}, "clean"]]) for (const real of ["running", "stopped"]) {
    m = mendix(); seen = []; const e = env("Development"); e.state = real;
    hook = (q, json) => { if (sent().includes(last) || !/environments\?/.test(q.url)) return false; const s = e.state; e.state = real === "running" ? "stopped" : "running"; answer(q, null, json); e.state = s; return true; };
    const r = await go(action, args, "Development"); assert.equal(r.ok, true, r.line); assert.equal(e.state, real, `${action} ${real}`);
    assert.deepEqual(sent(), real === "running" ? ["snapshots", "stop", last, "start"] : ["snapshots", last], `${action} ${real}`);
    assert.ok(says(r.plan, real === "running" ? /starts again afterwards/ : /stopped now and stays stopped/));
  }
  // stopped by someone while the backup ran, which the list doesn't show
  m = mendix(); seen = []; hook = (q, json) => { if (sent().includes("snapshots")) env("Development").state = "stopped"; if (!/environments\?/.test(q.url)) return false; const s = env("Development").state; env("Development").state = "running"; answer(q, null, json); env("Development").state = s; return true; };
  const r = await go("empty", {}, "Development"); assert.equal(r.ok, false); assert.match(r.line, /changed while the backup was made \(it is stopped on[\s\S]*Development is stopped now\. The list of environments says "running"/); assert.deepEqual(sent(), ["snapshots"]);
  for (const [a, g] of [["backup-restore", { backup: NIGHT }], ["empty", {}]]) { m = mendix(); hook = (q, json) => /environments\/Development$/.test(q.url) && (json({ Status: "Starting" }), true); await assert.rejects(plan(a, g, "Development"), /is "Starting" now/); }
});

test("a stop that isn't confirmed, and a start after a refusal whose answer is lost: the app comes back, or it says so", async () => {
  let no = 0; hook = (q, json) => q.method === "GET" && /environments\/Development$/.test(q.url) && seen.some((x) => /stop$/.test(x.url)) && no++ < 1 && (json({}, 403), true);
  let r = await go("backup-restore", { backup: NIGHT }, "Development");
  assert.equal(r.ok, false); assert.match(r.line, /wasn't touched[\s\S]*The app is running/); assert.deepEqual(sent(), ["snapshots", "stop", "start"]);
  m = mendix(); seen = []; hook = (q, json) => q.method === "POST" && (/restores/.test(q.url) ? (json({}, 403), true) : /start$/.test(q.url) && (json({}, 502), true));
  r = await go("backup-restore", { backup: NIGHT }, "Development");
  assert.match(r.line, /couldn't be started again/); assert.doesNotMatch(r.line, /The app is running\./);
});

test("the plan says what else the restart brings: a copied build and waiting settings", async () => {
  hook = (q, json) => (/environments\/Development$/.test(q.url) ? (json({ Status: "Running", ModelVersion: "1.0.0.cccc" }), true) : /settings$/.test(q.url) && (json({ Constants: [{ Name: "Mod.Url", Value: "a", DeployedValue: "b" }], CustomSettings: [{ Name: "x.y" }] }), true));
  for (const [a, g] of [["backup-restore", { backup: NIGHT }], ["empty", {}]]) { const p = await plan(a, g, "Development"); for (const w of [/1\.0\.1\.aaaa was copied there but isn't running yet \(1\.0\.0\.cccc is\)/, /take effect: Mod\.Url/, /x\.y/]) assert.ok(says(p, w), w); }
});

test("a backup of a test environment that was given Production's data is real people's data too, until it is emptied", async () => {
  const ws = workspace(); await go("backup-restore", { backup: PROD, from: "Production" }, "Development", ws);
  seen = []; assert.equal((await go("backup-make", {}, "Development", ws)).ok, true);
  const mine = env("Development").snaps.at(-1).snapshot_id;
  env("Development").state = "running"; let p = await plan("backup-restore", { backup: mine }, "Development", ws);
  assert.ok(says(p, /REAL PEOPLE'S DATA goes into Development: Development was given Production's data on/)); assert.ok(says(p, /STAYS STOPPED/));
  assert.ok(!says(await plan("backup-restore", { backup: NIGHT }, "Development", ws), /REAL PEOPLE/), "one from before it");
  seen = []; await go("empty", {}, "Development", ws); seen = []; await go("backup-make", {}, "Development", ws);
  assert.ok(!says(await plan("backup-restore", { backup: env("Development").snaps.at(-1).snapshot_id }, "Development", ws), /REAL PEOPLE/));
});

test("real people's data: a target called Preprod, a restore over it that fails or leaves the files, and downloads", async () => {
  env("Development").name = "Preprod";
  let r = await go("backup-restore", { backup: PROD, from: "Production" }, "Preprod");
  assert.ok(says(r.plan, /REAL PEOPLE'S DATA goes from Production into Preprod/)); assert.equal(env("Preprod").state, "stopped"); assert.match(r.plan.why, /destroys data/);
  assert.ok(!says(await plan("backup-restore", { backup: NIGHT }, "Preprod"), /REAL PEOPLE/), "its own backup");
  // named like Production, but Mendix says it isn't: as a source it is no Production either
  m = mendix(); m.envs.push({ ...env("Production"), id: "e3", name: "Preprod", isProduction: false });
  let t = await plan("backup-restore", { backup: PROD, from: "Preprod" }, "Development"); assert.ok(!says(t, /REAL PEOPLE/)); assert.ok(says(t, /starts again afterwards/));
  t = await plan("backup-download", {}, "Preprod"); assert.ok(t.why); assert.ok(!says(t, /It holds real/));
  m = mendix(); seen = []; const ws = workspace(), again = (a, g) => { seen = []; return go(a, g, "Development", ws); };
  const mine = async () => { await again("backup-make", {}); return env("Development").snaps.at(-1).snapshot_id; };
  await again("backup-restore", { backup: PROD, from: "Production" });
  m.restoreEnds = "failed"; await again("backup-restore", { backup: NIGHT }); m.restoreEnds = null;
  assert.ok(says(await plan("backup-restore", { backup: await mine() }, "Development", ws), /REAL PEOPLE/));
  await again("backup-restore", { backup: NIGHT, content: "database" });
  const b = await mine(), d = await plan("backup-download", { backup: b }, "Development", ws);
  assert.match(d.why, /real people's data in a file/); assert.ok(says(d, /It holds real people's data \(Development was given Production's data/));
  await again("backup-restore", { backup: NIGHT });
  assert.equal((await plan("backup-download", { backup: await mine() }, "Development", ws)).why, null, "a whole restore of other data");
  // stays stopped: no restart, so it doesn't say there is one
  m = mendix(); hook = (q, json) => /settings$/.test(q.url) && (json({ Constants: [{ Name: "M.U", Value: "a", DeployedValue: "b" }], CustomSettings: [{ Name: "x.y" }] }), true);
  const p = await plan("backup-restore", { backup: PROD, from: "Production" }, "Development"); assert.ok(says(p, /Custom runtime settings take effect at the next start/)); assert.ok(says(p, /The next start makes these waiting settings take effect: M\.U/)); assert.ok(!says(p, /The restart also/));
});

test("a look that is refused afterwards isn't a refusal of the change", async () => {
  hook = (q, json) => q.method === "GET" && /snapshots\?/.test(q.url) && seen.some((x) => x.method === "DELETE") && (json({}, 403), true);
  assert.match((await go("backup-delete", { backup: NIGHT }, "Development")).line, /Mendix took the delete/);
  m = mendix(); seen = []; hook = (q, json) => q.method === "GET" && /snapshots\/a/.test(q.url) && (json({}, 403), true);
  assert.match((await go("backup-make", {}, "Development")).line, /Mendix did start it \(aaaaaaa1/);
  hook = null; m = mendix(); env("Development").snaps = env("Development").snaps.filter((s) => s.state !== "completed");
  const p = await plan("backup-delete", { backup: HALF }, "Development"); assert.ok(says(p, /isn't a finished one: Mendix calls it "running"/)); assert.ok(says(p, /has no finished backup/));
});

test("refused while planning", async () => {
  await assert.rejects(plan("backup-restore", { backup: HALF }, "Development"), /isn't finished/);
  await assert.rejects(plan("backup-restore", { backup: PROD }, "Development"), /no backup .*--from/);
  await assert.rejects(plan("backup-restore", { backup: NIGHT, from: "Test" }, "Development"), /no environment called "Test"/);
  env("Development").state = "starting"; await assert.rejects(plan("empty", {}, "Development"), /has to be running or stopped/);
  m.license = "free"; for (const [a, g] of [["backup-make", {}], ["backup-restore", { backup: NIGHT }], ["empty", {}]]) await assert.rejects(plan(a, g, "Development"), /free app/);
  process.env.MENDIX_AUTONOMOUS_RUN = "1"; try { await assert.rejects(plan("backup-make", {}, "Development"), /hands-off/); } finally { delete process.env.MENDIX_AUTONOMOUS_RUN; }
  assert.deepEqual(sent(), []);
});

test("cut off while the restore was being sent: real people's data is noted already; a plain refusal takes that back (SPB-298)", async () => {
  const ws = workspace(); let noted = null;
  hook = (q) => { if (q.method === "POST" && /restores/.test(q.url)) noted = P.journal(ws).findLast((x) => x.data)?.data; };
  await go("backup-restore", { backup: PROD, from: "Production" }, "Development", ws); assert.deepEqual(noted, { env: "e1", real: true });
  m = mendix(); seen = []; const w2 = workspace(); hook = (q, json) => q.method === "POST" && /restores/.test(q.url) && (json({ errorCode: "NO_ACCESS" }, 403), true);
  await go("backup-restore", { backup: PROD, from: "Production" }, "Development", w2); assert.equal(P.journal(w2).findLast((x) => x.data).data.real, false);
});

test("a stop that Mendix took but is slow with: running isn't promised (SPB-298)", async () => {
  // the look right after the stop is refused, and the app still says Running
  let no = 0; hook = (q, json) => { if (/stop$/.test(q.url)) { json({}); return true; } return q.method === "GET" && /environments\/Development$/.test(q.url) && sent().includes("stop") && no++ < 1 && (json({}, 403), true); };
  const r = await go("backup-restore", { backup: NIGHT }, "Development");
  assert.equal(r.ok, false); assert.match(r.line, /wasn't touched[\s\S]*running now, but Mendix took the stop, or may have, and could still carry it out/); assert.deepEqual(sent(), ["snapshots", "stop"]);
});

test("two at once on one environment: the later one stops before it touches anything (SPB-298)", async () => {
  const ws = workspace(), a = conn(ws), b = conn(ws), x = await a.plan("backup-restore", { backup: NIGHT }, "Development"), y = await b.plan("empty", {}, "Development");
  const r = (await Promise.all([a.run(x.code, P.giveKey(ws, x.code)), b.run(y.code, P.giveKey(ws, y.code))])).map((z) => z.seen);
  assert.deepEqual(r.map((z) => z.ok).sort(), [false, true], r.map((z) => z.line).join("\n")); assert.match(r.find((z) => !z.ok).line, /wasn't touched/);
  assert.equal(sent().filter((s) => s === "restores" || s === "clean").length, 1);
});

test("a last look that fails doesn't undo a success; latest isn't the suite's own copy; no date is no 1970 (SPB-298)", async () => {
  let r = await go("backup-restore", { backup: "latest" }, "Development"); assert.deepEqual(m.restored[1], HAND);
  seen = []; r = await go("backup-restore", { backup: "latest" }, "Development"); assert.equal(m.restored[1], HAND, "not the copy made before the first");
  m = mendix(); seen = []; let after = 0; hook = (q, json) => sent().includes("start") && /environments\?/.test(q.url) && after++ >= 1 && (json({}, 403), true);
  r = await go("backup-restore", { backup: NIGHT }, "Development"); assert.doesNotMatch(r.line, /didn't start again/);
  hook = null; m = mendix(); seen = []; hook = (q, json) => q.method === "GET" && /snapshots\/a/.test(q.url) && (json({ state: "completed", expires_at: null }), true);
  assert.match((await go("backup-make", {}, "Development")).line, /until unknown date/);
});

test("a second one that starts while the first is replacing the data stops too; one that was cut off is no reason (SPB-298)", async () => {
  const ws = workspace(), a = conn(ws), b = conn(ws); env("Development").state = "stopped";
  const x = await a.plan("backup-restore", { backup: NIGHT }, "Development"), y = await b.plan("empty", {}, "Development"); let second = null;
  hook = (q, json) => { if (q.method === "GET" && /restores\//.test(q.url)) { second ??= b.run(y.code, P.giveKey(ws, y.code)); if (!sent().includes("clean") && P.journal(ws).filter((l) => l.over).length < 1) { json({ state: "running" }); return true; } } return false; };
  const first = await a.run(x.code, P.giveKey(ws, x.code)), z = await second;
  assert.equal(first.seen.ok, true, first.seen.line); assert.equal(z.seen.ok, false); assert.match(z.seen.line, /another restore or emptying[\s\S]*wasn't touched/); assert.ok(!sent().includes("clean"));
  hook = null; seen = []; const w2 = workspace(); fs.mkdirSync(path.join(w2, ".claude", "state", "portal"), { recursive: true });
  const c = await conn(w2).plan("empty", {}, "Development"); fs.appendFileSync(path.join(w2, ".claude", "state", "portal", "changes.jsonl"), `${JSON.stringify({ at: new Date(Date.now() - 1000).toISOString(), replacing: "e1", run: "gone", pid: 999999999 })}\n`);
  assert.equal((await conn(w2).run(c.code, P.giveKey(w2, c.code))).seen.ok, true);
});
