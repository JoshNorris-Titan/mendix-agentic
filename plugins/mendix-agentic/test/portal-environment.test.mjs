// SPB-268: settings, start and stop, scaling, tags and webhooks (lib/portal-environment.mjs) against a stand-in for Mendix on this machine.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as P from "../lib/portal.mjs";
import { main } from "../skills/portal-access/scripts/portal.mjs";
import { readSettings } from "../lib/settings.mjs";

const APP = "11111111-2222-3333-4444-555555555555", TOKEN = "stand-in-token-123", HOOK_SECRET = "OLDSECRET".padEnd(40, "a"), SECRETS = ["hunter2", "s3cr3t-new", HOOK_SECRET, "HEADERSECRET", "PATHSECRET", "NEWPATH"];
let server, root, m, seen = [], hook = null;
const con = (Name, Value, DataType = "String", DeployedValue = Value) => ({ Name, DataType, Value, DeployedValue });
function mendix() {
  const settings = () => ({ Constants: [con("Core.Limit", "5", "Integer"), con("Core.Key", "hunter2"), con("Core.Text", "hello"), con("Core.Flag", "false", "_Boolean", "true"), con("Core.Url", "https://api.test/PATHSECRET")],
    ScheduledEvents: [{ Name: "Core.SE_Mail", Value: "Disabled", DeployedValue: "Disabled" }, { Name: "Core.SE_Clean", Value: "Enabled", DeployedValue: "Enabled" }], CustomSettings: [{ Name: "SessionTimeout", Value: "600000" }] });
  const env = (n, name, prod) => ({ id: `e${n}`, name, isProduction: prod, state: "running", settings: settings(), tags: ["europe"], size: { Instances: 1, MemoryPerInstance: 1024, TotalMemory: 4096 } });
  return { license: "licensed", envs: [env(1, "Development", false), env(2, "Production", true)], sizeShown: true,
    hooks: [{ id: "mxep_1", name: "Build", url: "https://ci.test/PATHSECRET", eventTypes: ["teamserver.push"], isActive: true, validationSecret: HOOK_SECRET, headers: [{ key: "Authorization", value: "HEADERSECRET" }] }] };
}
function answer(q, body, json, r) {
  const p = q.url.split("?")[0], M = q.method; let g;
  if (p === `/cloud4/apps/${APP}`) return json({ name: "My App", subdomain: "myapp", licenseType: m.license });
  if (p === `/cloud4/apps/${APP}/environments`) return json({ Environments: m.envs.map((e) => ({ id: e.id, name: e.name, isProduction: e.isProduction, state: m.listed ?? e.state, url: "https://my.test", package: { id: "p1", modelVersion: "1.0.1.aaaa" } })) });
  if ((g = p.match(/^\/deploy1\/apps\/myapp\/environments\/([^/]+)(?:\/(.+))?$/))) {
    const e = m.envs.find((x) => x.name === g[1]);
    if (!g[2]) return json({ Status: (m.states?.shift() ?? e.state) === "running" ? "Running" : "Stopped", ModelVersion: m.runs ?? "1.0.1.aaaa", ...(m.sizeShown ? e.size : {}) });
    if (g[2] === "settings") { if (M === "POST") { m.write ? m.write(e, body) : (e.settings = body); } return json(e.settings); }
    if (g[2] === "tags") { if (M === "GET") return json(e.tags.map((Tag) => ({ Tag }))); if (M === "POST") e.tags = m.tagReplaces ? [body.Tag] : [...e.tags, body.Tag]; else { e.tags = e.tags.filter((x) => x !== body.Tag); r.writeHead(204); return r.end(); } return json(body); }
    if (g[2] === "scale") { e.size = { ...e.size, ...body }; return json({ Status: "Running", ...e.size }); }
    if (g[2] === "stop") { e.state = "stopped"; return json({}); }
    if (g[2] === "start") { if (!m.startFails) e.state = "running"; return json({ JobId: "j1" }); }
    if (g[2] === "start/j1") return m.startFails ? json({ errorCode: "MISSING_CONSTANT", errorMessage: "no" }, 500) : json({ Status: "Started" });
    if (/^logs\//.test(g[2])) return json({ DownloadUrl: `${process.env.MENDIX_PORTAL_TEST}/s3/log` });
  }
  if (p === "/s3/log") { r.writeHead(200); return r.end(""); }
  if ((g = p.match(new RegExp(`^/webhooks/apps/${APP}/webhooks(?:/(.+))?$`)))) {
    const w = m.hooks.find((x) => x.id === g[1]);
    if (!g[1]) {
      if (M === "POST") { const x = { id: `mxep_${m.hooks.length + 1}`, ...body }; m.hooks.push(x); return json(x); }
      const at = Number(new URL(q.url, "http://x").searchParams.get("cursor") ?? 0);   // one a page
      return json({ webhooks: m.hooks.slice(at, at + 1).map(({ validationSecret, headers, ...x }) => x), cursors: at + 1 < m.hooks.length ? { next: String(at + 1) } : {} });
    }
    if (M === "PUT") { Object.assign(w, body); return json(w, 202); }
    if (M === "DELETE") { m.hooks = m.hooks.filter((x) => x !== w); r.writeHead(204); return r.end(); }
    return w ? json(w) : json({}, 404);
  }
  json({}, 404);
}
before(async () => {
  server = http.createServer((q, r) => { let b = ""; q.on("data", (c) => (b += c)); q.on("end", () => {
    const body = b ? JSON.parse(b) : null;
    seen.push({ method: q.method, url: q.url, body });
    const json = (x, s = 200) => { r.writeHead(s, { "content-type": "application/json" }); r.end(JSON.stringify(x)); };
    if (hook?.(q, json, body, r)) return;
    answer(q, body, json, r);
  }); });
  server.keepAliveTimeout = 120000;   // a slow machine: the server doesn't hang up between two requests
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  process.env.MENDIX_PORTAL_TEST = `http://127.0.0.1:${server.address().port}`;
  delete process.env.MENDIX_AUTONOMOUS_RUN;
  root = fs.mkdtempSync(path.join(os.tmpdir(), "portal-environment-"));
});
after(() => { server.close(); server.closeAllConnections(); fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }); });
beforeEach(() => { m = mendix(); seen = []; hook = null; });

let n = 0;
function workspace(settings = {}, register = null) {
  const ws = path.join(root, `w${n++}`), co = path.join(ws, "main");
  fs.mkdirSync(path.join(ws, ".claude"), { recursive: true }); fs.mkdirSync(co); fs.mkdirSync(path.join(ws, "docs"));
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify(settings));
  if (register) fs.writeFileSync(path.join(ws, "docs", "environment-register.md"), register);
  execFileSync("git", ["init", "-q", co]); execFileSync("git", ["-C", co, "remote", "add", "origin", `https://git.api.mendix.com/${APP}.git`]);
  return ws;
}
const file = (content, name = `f${n++}.txt`) => { const f = path.join(root, name); fs.writeFileSync(f, content); return f; };
const conn = (ws) => P.open({ workspace: ws, project: readSettings(ws), token: TOKEN, pauseMs: 2, minuteMs: 30 });
const writes = () => seen.filter((x) => x.method !== "GET").map((x) => `${x.method} ${x.url.split("/").at(-1)}`);
const env = (name) => m.envs.find((e) => e.name === name);
const val = (name, e = "Development") => Object.values(env(e).settings).flat().find((x) => x.Name === name)?.Value;
const plan = async (action, args, name, ws = workspace()) => (await conn(ws).plan(action, args, name)).plan;
const says = (p, re) => p.says.some((s) => re.test(s));
const clean = (x) => { for (const s of SECRETS) assert.ok(!JSON.stringify(x).includes(s), `${s} shows`); };
// every plan, everything on disk and everything said is looked through for the secrets
async function go(action, args, name, ws = workspace()) {
  const c = conn(ws), { code, plan } = await c.plan(action, args, name);
  assert.deepEqual(writes(), [], "planning only looks");
  clean(fs.readFileSync(P.planFile(ws, code), "utf8"));
  const r = await c.run(code, P.giveKey(ws, code)), log = P.journal(ws);
  clean([plan, r.seen, log]);
  return { ws, plan, log, ...r.seen };
}

test("one setting: old and new shown, the whole list sent back, everything read again, no restart", async () => {
  const before = structuredClone(env("Development").settings), r = await go("settings-change", { constant: "Core.Limit", value: "7" }, "Development");
  assert.equal(r.plan.why, null); assert.equal(r.ok, true, r.line);
  assert.ok(says(r.plan, /^Constant Core\.Limit: "5" -> "7"$/)); assert.ok(says(r.plan, /stays as it is \(4 constants, 2 scheduled events, 1 custom runtime setting\)/)); assert.ok(says(r.plan, /needs a restart.*doesn't restart/));
  before.Constants[0].Value = "7";
  assert.deepEqual(seen.find((x) => x.method === "POST").body, before); assert.deepEqual(writes(), ["POST settings"]);
  assert.match(r.line, /every other setting is as it was[\s\S]*wasn't restarted \(plan app-restart/); assert.match(r.line, /no environment register/);
  assert.match((await plan("settings-change", { event: "Core.SE_Mail", value: "on" }, "Production")).why, /changes Production/);
});

test("several at once, from a file; what already is so is left alone; an API that takes a part works too", async () => {
  m.write = (e, b) => { for (const k of Object.keys(b)) for (const x of b[k]) { const o = e.settings[k].find((y) => y.Name === x.Name); if (o) o.Value = x.Value; else e.settings[k].push(x); } };
  const secret = file("s3cr3t-new\n"), changes = file(JSON.stringify([{ constant: "Core.Flag", value: true }, { constant: "Core.Key", valueFrom: path.basename(secret) }, { event: "Core.SE_Mail", value: "on" }, { setting: "NewOne", value: "x" }, { constant: "Core.Text", value: "hello" }]));
  const r = await go("settings-change", { changes }, "Development");
  for (const w of [/Core\.Flag: "false" -> "true" \(the app still runs with "true"\)/, /Core\.Key: \(hidden\) -> \(hidden\)/, /Core\.SE_Mail: off -> on/, /NewOne: not there yet -> "x"/, /don't say whether a new/, /left alone: Core\.Text/]) assert.ok(says(r.plan, w), w);
  assert.equal(r.ok, true, r.line); assert.deepEqual(["Core.Flag", "Core.Key", "Core.SE_Mail", "NewOne"].map((x) => val(x)), ["true", "s3cr3t-new", "Enabled", "x"]);
  await assert.rejects(plan("settings-change", { changes: file('[{"variable":"DD_API_KEY","value":"x"}]') }, "Development"), /doesn't let a token set environment variables/);
  await assert.rejects(plan("settings-change", { changes: file('[{"constant":"Core.Key" hunter2') }, "Development"), (e) => /isn't JSON/.test(e.message) && !/hunter2/.test(e.message));
});

test("a secret: only from a file outside a repository, hidden everywhere, bound to the plan by its fingerprint", async () => {
  const ws = workspace(), f = file("s3cr3t-new");
  for (const [constant, value] of [["Core.Key", "s3cr3t-new"], ["Core.Text", "https://x.test/hooks/PATHSECRET"], ["Core.Text", "a1b2c3d4e5f6a7b8c9d0e1f2"], ["Core.Text", "Server=x;Password=hunter2"]]) await assert.rejects(plan("settings-change", { constant, value }, "Development", ws), (e) => /may be a secret/.test(e.message) && !e.message.includes(value));
  assert.ok(says(await plan("settings-change", { constant: "Core.Url", "value-from": file("https://api.test/NEWPATH") }, "Development"), /Core\.Url: \(hidden\) -> \(hidden\)/));
  const inside = path.join(ws, "main", "k.txt"); fs.writeFileSync(inside, "s3cr3t-new");
  await assert.rejects(plan("settings-change", { constant: "Core.Key", "value-from": inside }, "Development", ws), /inside a repository/);
  const c = conn(ws), { code } = await c.plan("settings-change", { constant: "Core.Key", "value-from": f }, "Development");
  fs.writeFileSync(f, "another");
  await assert.rejects(c.run(code, P.giveKey(ws, code)), (e) => e.code === "CHANGED"); assert.deepEqual(writes(), []);
  // Mendix repeating the value in its refusal doesn't bring it out
  fs.writeFileSync(f, "s3cr3t-new"); hook = (q, json, b) => q.method === "POST" && (json({ errorCode: "CONSTANT_NOT_FOUND", errorMessage: `bad value ${b.Constants[1].Value}` }, 400), true);
  const r = await go("settings-change", { constant: "Core.Key", "value-from": f }, "Development");
  assert.equal(r.ok, false); assert.match(r.line, /400 CONSTANT_NOT_FOUND[\s\S]*Nothing was changed/);
});

test("removing or blanking a value asks, on any environment", async () => {
  let r = await go("settings-change", { setting: "SessionTimeout", remove: "yes" }, "Development");
  assert.match(r.plan.why, /deletes a setting's value/); assert.ok(says(r.plan, /SessionTimeout: REMOVED \(it was "600000"\)/)); assert.equal(r.ok, true, r.line); assert.deepEqual(env("Development").settings.CustomSettings, []);
  assert.match((await plan("settings-change", { constant: "Core.Text", value: "" }, "Development")).why, /deletes a setting's value/);
  // Mendix keeps what wasn't sent: said, not guessed
  m = mendix(); seen = []; m.write = () => {};
  r = await go("settings-change", { setting: "SessionTimeout", remove: "yes" }, "Development"); assert.equal(r.ok, false); assert.match(r.line, /Mendix took it, but the settings are as they were/);
});

test("another setting that moved is said loudly; a lost answer is settled by looking, and nothing is sent twice", async () => {
  m.write = (e, b) => { e.settings = b; e.settings.Constants[2].Value = "bye"; };
  let r = await go("settings-change", { constant: "Core.Limit", value: "7" }, "Development");
  assert.equal(r.ok, false); assert.match(r.line, /OTHER SETTINGS ARE DIFFERENT NOW: Core\.Text\./);
  for (const works of [true, false]) {
    m = mendix(); seen = []; hook = (q, json, b) => { if (q.method !== "POST") return false; if (works) env("Development").settings = b; json({}, 502); return true; };
    r = await go("settings-change", { constant: "Core.Limit", value: "7" }, "Development");
    assert.equal(r.ok, works, r.line); assert.match(r.line, works ? /answer from Mendix was lost/ : /The settings are as they were/); assert.deepEqual(writes(), ["POST settings"]);
  }
});

test("settings refused before anything is sent", async () => {
  const no = (args, why, ws) => assert.rejects(plan("settings-change", args, "Development", ws), why);
  await no({ constant: "Core.None", value: "1" }, /has no constant called/); await no({ constant: "Core.Limit", value: "x" }, /whole number/); await no({ constant: "Core.Flag", value: "yes" }, /true or false/); await no({ constant: "Core.Limit", value: "" }, /can't be blank/);
  await no({ event: "Core.SE_Mail", value: "maybe" }, /on or off/); await no({ constant: "Core.Limit", value: "5" }, /nothing to change/); await no({ constant: "Core.Limit", remove: "yes" }, /can't be removed/); await no({ value: "5" }, /environment variables/); await no({ constant: "Core.Limit" }, /one new value/);
  await no({ constant: "Core.Text", value: "Set by Claude" }, /"Claude".*doesn't allow/, workspace({ outward: { forbid: ["Claude"] } }));
  // a masked constant: sending the stars back would lose the real one
  env("Development").settings.Constants[1].Value = "********"; await no({ constant: "Core.Limit", value: "7" }, /whole value of Core\.Key/);
  m.license = "free"; await no({ constant: "Core.Limit", value: "7" }, /free app/); assert.deepEqual(writes(), []);
});

test("the environment register: the lines that no longer match, and never a secret", async () => {
  const reg = ["# R", "## Constants", "", "| Constant | Type | Secret | Model default | Development | Production | Notes |", "|---|---|---|---|---|---|---|", "| Core.Limit | Integer | no | 7 | `5` | default | |", "| `Core.Key` | String | yes | | blank | set | |", "| Core.Text | String | yes | | set | set | |", "",
    "## Scheduled events", "", "| Scheduled event | Flow | Runs | Development | Production | Notes |", "|---|---|---|---|---|---|", "| Core.SE_Mail | F | daily | off | on | |"].join("\n");
  const ws = workspace({}, reg), changes = file(JSON.stringify([{ constant: "Core.Limit", value: "7" }, { constant: "Core.Key", valueFrom: file("s3cr3t-new") }, { event: "Core.SE_Mail", value: "on" }, { constant: "Core.Flag", value: "true" }]));
  let r = await go("settings-change", { changes }, "Development", ws);
  for (const w of [/no longer matches:/, /line 6, Core\.Limit under Development: it says `5`; make it `default`/, /line 7, Core\.Key under Development: it says `blank`; make it `set`/, /line 14, Core\.SE_Mail under Development: it says `off`; make it `on`/, /Core\.Flag has no line; add one with `true`/]) assert.match(r.line, w);
  assert.equal(fs.readFileSync(path.join(ws, "docs", "environment-register.md"), "utf8"), reg, "the script doesn't write in it");
  seen = []; r = await go("settings-change", { event: "Core.SE_Mail", value: "on" }, "Production", ws); assert.match(r.line, /already says this/);
  await assert.rejects(plan("settings-change", { constant: "Core.Text", value: "plain" }, "Development", ws), /may be a secret/);   // the register calls it one
});

test("start, stop and restart: each sent once and seen; a start that fails says why; real people's data asks", async () => {
  let r = await go("app-stop", {}, "Development"); assert.equal(r.plan.why, null); assert.equal(r.ok, true, r.line); assert.deepEqual(writes(), ["POST stop"]); assert.match(r.line, /is stopped.*plan app-start/);
  await assert.rejects(plan("app-stop", {}, "Development"), /can't be stopped/); await assert.rejects(plan("app-restart", {}, "Development"), /can't be restarted/);
  seen = []; r = await go("app-start", {}, "Development"); assert.equal(r.ok, true, r.line); assert.deepEqual(writes(), ["POST start"]); assert.ok(says(r.plan, /waiting settings take effect: Core\.Flag/));
  seen = []; m.runs = "1.0.0.old"; assert.ok(says(await plan("app-restart", {}, "Development"), /Build 1\.0\.1\.aaaa was copied there but isn't running yet/)); m.runs = null;
  r = await go("app-restart", {}, "Development"); assert.equal(r.ok, true, r.line); assert.deepEqual(writes(), ["POST stop", "POST start"]);
  for (const a of ["app-stop", "app-restart"]) assert.match((await plan(a, {}, "Production")).why, /changes Production/);
  m.startFails = true; seen = []; r = await go("app-restart", {}, "Development"); assert.equal(r.ok, false); assert.match(r.line, /MISSING_CONSTANT[\s\S]*tried once[\s\S]*Development itself says "Stopped"[\s\S]*plan app-start/); assert.deepEqual(writes(), ["POST stop", "POST start"]);
  // a stop that never shows: the start isn't tried
  m = mendix(); seen = []; hook = (q, json) => /\/stop$/.test(q.url) && (json({}, 504), true);
  r = await go("app-restart", {}, "Development"); assert.equal(r.ok, false); assert.match(r.line, /wasn't seen to stop, so starting it wasn't tried[\s\S]*Development itself says "Running"/); assert.deepEqual(writes(), ["POST stop"]);
  hook = null; env("Development").state = "stopped"; const ws = workspace(); fs.mkdirSync(P.portalDir(ws), { recursive: true });
  fs.writeFileSync(path.join(P.portalDir(ws), "changes.jsonl"), `${JSON.stringify({ at: "2026-12-22T10:00:00Z", data: { env: "e1", real: true } })}\n`);
  const p = await plan("app-start", {}, "Development", ws); assert.match(p.why, /real people's data/); assert.ok(says(p, /REAL PEOPLE'S DATA from Production on 2026-12-22/));
  m.license = "free"; await assert.rejects(plan("app-start", {}, "Development"), /free app/);
});

test("scale: within the plan, sent once, and confirmed only when it can be seen", async () => {
  let r = await go("scale", { instances: "2" }, "Development");
  assert.equal(r.ok, true, r.line); assert.deepEqual(seen.find((x) => x.method === "POST").body, { Instances: 2, MemoryPerInstance: 1024 }); assert.match(r.line, /2 instances of 1024 MB and is running\. Before it was 1 instance of 1024 MB/);
  for (const w of [/Now: 1 instance of 1024 MB/, /restarts the app/, /waiting settings take effect/]) assert.ok(says(r.plan, w), w);
  await assert.rejects(plan("scale", { instances: "5" }, "Development"), /the plan has 4096/); await assert.rejects(plan("scale", { memory: "1000" }, "Development"), /1024 to 32768/); await assert.rejects(plan("scale", { instances: "2" }, "Development"), /already has/);
  assert.match((await plan("scale", { instances: "2" }, "Production")).why, /changes Production/);
  m = mendix(); m.sizeShown = false; seen = []; await assert.rejects(plan("scale", { instances: "2" }, "Development"), /give both/);
  r = await go("scale", { instances: "2", memory: "2048" }, "Development"); assert.equal(r.ok, false); assert.match(r.line, /Mendix answered that it has 2 instances of 2048 MB.*see it in the Portal/);
  seen = []; hook = (q, json) => /scale$/.test(q.url) && (json({}, 502), true); r = await go("scale", { instances: "1", memory: "1024" }, "Development"); assert.equal(r.ok, false); assert.match(r.line, /isn't shown to a token/); assert.deepEqual(writes(), ["POST scale"]);
  env("Development").state = "stopped"; await assert.rejects(plan("scale", { instances: "2", memory: "2048" }, "Development"), /only while it runs/);
});

test("tags: one put on or taken off, the others looked at", async () => {
  let r = await go("tag-set", { tag: "team a" }, "Development"); assert.equal(r.ok, true, r.line); assert.match(r.line, /now: "europe", "team a"/);
  seen = []; r = await go("tag-remove", { tag: "europe" }, "Development"); assert.equal(r.ok, true, r.line); assert.deepEqual(seen.find((x) => x.method === "DELETE").body, { Tag: "europe" }); assert.deepEqual(env("Development").tags, ["team a"]);
  await assert.rejects(plan("tag-set", { tag: "team a" }, "Development"), /already has/); await assert.rejects(plan("tag-remove", { tag: "x" }, "Development"), /has no tag/);
  await assert.rejects(plan("tag-set", { tag: "by Claude" }, "Development", workspace({ outward: { forbid: ["Claude"] } })), /doesn't allow/);
  seen = []; m.tagReplaces = true; r = await go("tag-set", { tag: "b" }, "Development"); assert.equal(r.ok, false); assert.match(r.line, /OTHER TAGS ARE GONE: "team a"/);
  hook = (q, json) => /tags$/.test(q.url) && (json({ Label: "x" }), true); await assert.rejects(plan("tag-set", { tag: "c" }, "Development"), /shape this doesn't know/);
});

test("webhooks: made, changed whole, turned off and deleted, each asked, with no secret showing", async () => {
  let r = await go("webhook-make", { name: "Chat", "url-from": file("https://chat.test/NEWPATH"), events: "package.uploaded,teamserver.push" });
  assert.match(r.plan.why, /whole app, Production included/); assert.ok(says(r.plan, /https:\/\/chat\.test\/\(hidden\) at: package\.uploaded, teamserver\.push/)); assert.equal(r.ok, true, r.line);
  assert.match(m.hooks[1].validationSecret, /^[\w+/=]{44}$/); assert.ok(!JSON.stringify([r.line, r.log, r.plan]).includes(m.hooks[1].validationSecret));
  await assert.rejects(plan("webhook-make", { name: "chat", url: "https://a.test", events: "x" }), /already has a webhook/); await assert.rejects(plan("webhook-make", { name: "N", url: "https://a.test/PATHSECRET", events: "x" }), /only taken from a text file/); await assert.rejects(plan("webhook-make", { name: "N", url: "http://a.test", events: "x" }), /https/);
  // a change sends all of it back, by name or id
  seen = []; r = await go("webhook-change", { webhook: "build", active: "no" }); assert.equal(r.ok, true, r.line); assert.match(r.plan.why, /Production included/); assert.ok(says(r.plan, /It is on -> off/)); assert.ok(!says(r.plan, /hides one/));
  assert.deepEqual(m.hooks[0], { ...mendix().hooks[0], isActive: false });
  seen = []; r = await go("webhook-change", { webhook: "mxep_1", "secret-from": file("whsec_".padEnd(40, "b")), "headers-from": file('{"X-A":"HEADERSECRET"}') }); assert.equal(r.ok, true, r.line); assert.ok(says(r.plan, /Authorization -> X-A \(values hidden\)/));
  await assert.rejects(plan("webhook-change", { webhook: "mxep_1" }), /say what to change/);
  assert.ok(says(await plan("webhook-change", { webhook: "mxep_1", active: "yes" }), /shows no Authorization header/));
  m.hooks[0].validationSecret = "*****"; await assert.rejects(plan("webhook-change", { webhook: "mxep_1", active: "yes" }), /doesn't show this webhook's validation secret/);
  seen = []; r = await go("webhook-delete", { webhook: "Chat" }); assert.match(r.plan.why, /can't be brought back/); assert.equal(r.ok, true, r.line); assert.deepEqual(m.hooks.map((x) => x.id), ["mxep_1"]);
  await assert.rejects(plan("webhook-delete", { webhook: "Chat" }), /has no webhook called/);
});

test("a webhook Mendix refuses or doesn't answer for: no secret in what is said, and never sent twice", async () => {
  const args = { name: "Chat", "url-from": file("https://chat.test/NEWPATH"), events: "alerts" };
  hook = (q, json, b) => q.method === "POST" && (json({ error: { code: 400, message: b.url, "invalid-params": [{ name: "eventTypes", reason: b.url }] } }, 400), true);
  let r = await go("webhook-make", args); assert.equal(r.ok, false); assert.match(r.line, /400 \(about: eventTypes\)\. No webhook was made/);
  seen = []; hook = (q, json, b) => { if (q.method !== "POST") return false; m.hooks.push({ id: "mxep_9", ...b }); json({}, 504); return true; };
  r = await go("webhook-make", args); assert.equal(r.ok, true, r.line); assert.match(r.line, /mxep_9/); assert.deepEqual(writes(), ["POST webhooks"]);
  seen = []; hook = (q, json) => q.method === "DELETE" && (json({}, 504), true); r = await go("webhook-delete", { webhook: "Chat" }); assert.equal(r.ok, false); assert.match(r.line, /wasn't seen to be gone/); assert.deepEqual(writes(), ["DELETE mxep_9"]);
});

// the review's findings
async function cli(ws, args) {
  const out = [], [l, e] = [console.log, console.error], [dir, pat] = [process.env.CLAUDE_PROJECT_DIR, process.env.MENDIX_PAT]; console.log = console.error = (x = "") => out.push(x); process.env.CLAUDE_PROJECT_DIR = ws; process.env.MENDIX_PAT = TOKEN;
  try { const code = await main(args); return { code, out: out.join("\n") }; }
  finally { console.log = l; console.error = e; for (const [k, v] of [["CLAUDE_PROJECT_DIR", dir], ["MENDIX_PAT", pat]]) v === undefined ? delete process.env[k] : (process.env[k] = v); }
}
const refused = (action, args, why, name = "Development") => assert.rejects(plan(action, args, name), why);

test("--setting takes a name for a settings change, and stays a switch for token tidy", async () => {
  const ws = workspace(), change = ["plan", "settings-change", "--env", "Development", "--setting", "SessionTimeout"];
  let r = await cli(ws, [...change, "--value", "700000"]); assert.equal(r.code, 0, r.out); assert.match(r.out, /SessionTimeout: "600000" -> "700000"/);
  r = await cli(ws, [...change, "--remove", "yes"]); assert.equal(r.code, 0, r.out); assert.match(r.out, /SessionTimeout: REMOVED/);
  // through the program itself, with a home of its own: nothing is stored there, so nothing can be deleted
  const home = path.join(root, "home"), env = { ...process.env, LOCALAPPDATA: home, USERPROFILE: home }; delete env.MENDIX_PAT; fs.mkdirSync(home, { recursive: true });
  const script = new URL("../skills/portal-access/scripts/portal.mjs", import.meta.url);
  assert.throws(() => execFileSync(process.execPath, [fileURLToPath(script), "token", "--setting", "tidy"], { env, encoding: "utf8", stdio: "pipe" }), (e) => /no encrypted copy yet/.test(e.stderr));
});

test("Production's data there: everything that can start its scheduled jobs asks and says why", async () => {
  const ws = workspace(); fs.mkdirSync(P.portalDir(ws), { recursive: true });
  fs.writeFileSync(path.join(P.portalDir(ws), "changes.jsonl"), `${JSON.stringify({ at: "2026-12-22T10:00:00Z", data: { env: "e1", real: true } })}\n`);
  const asks = async (a, args) => { const p = await plan(a, args, "Development", ws); assert.match(p.why ?? "", /scheduled jobs on real people's data/, a); assert.ok(says(p, /REAL PEOPLE'S DATA from Production on 2026-12-22/), a); };
  await asks("settings-change", { event: "Core.SE_Mail", value: "on" }); await asks("app-restart", {}); await asks("scale", { instances: "2" });
  assert.equal((await plan("settings-change", { event: "Core.SE_Clean", value: "off" }, "Development", ws)).why, null); assert.equal((await plan("app-stop", {}, "Development", ws)).why, null);
  env("Development").state = "stopped"; await asks("settings-change", { event: "Core.SE_Mail", value: "on" }); await asks("app-start", {});
});

test("an address shows at most its host, Mendix's own hosts too, also when it is the old value", async () => {
  const random = "a1b2c3d4e5f6a7b8c9d0e1f2", url = `https://ops.mendixcloud.com/rest/hook/${random}`;
  env("Development").settings.Constants[2] = con("Core.Text", url, "String", `${url}9`);
  let r = await go("settings-change", { constant: "Core.Text", value: "plain" }, "Development");
  assert.ok(says(r.plan, /Core\.Text: https:\/\/ops\.mendixcloud\.com\/\(hidden\) -> "plain" \(the app still runs with https:\/\/ops\.mendixcloud\.com\/\(hidden\)\)/)); assert.ok(!JSON.stringify([r.plan, r.line, r.log]).includes(random));
  seen = []; r = await go("settings-change", { constant: "Core.Text", "value-from": file(url) }, "Development"); assert.ok(!JSON.stringify([r.plan, r.line, r.log]).includes(random));
  // a webhook's, also a short one that looks like nothing
  await refused("webhook-make", { name: "N", url: "https://ops.mendixcloud.com/hook/PATHSECRET", events: "x" }, /only taken from a text file/, null);
  seen = []; r = await go("webhook-make", { name: "N", "url-from": file("https://ops.mendixcloud.com/hook/PATHSECRET"), events: "x" }); assert.equal(r.ok, true, r.line); assert.ok(says(r.plan, /https:\/\/ops\.mendixcloud\.com\/\(hidden\)/));
  clean((await plan("webhook-delete", { webhook: "N" })).says);
  m.hooks.shift(); const out = (await cli(workspace(), ["read", "webhooks"])).out; assert.match(out, /ops\.mendixcloud\.com/); clean(out);
});

test("the register: a value from a file is `set`, and what the register held isn't repeated", async () => {
  const reg = ["## Constants", "", "| Constant | Type | Secret | Model default | Development | Notes |", "|---|---|---|---|---|---|", "| Core.Text | String | no | | hello-old | |"].join("\n");
  const r = await go("settings-change", { constant: "Core.Text", "value-from": file("plain") }, "Development", workspace({}, reg));
  assert.match(r.line, /line 5, Core\.Text under Development: it holds a value that may be a secret; make it `set`/); assert.doesNotMatch(r.line, /hello-old|plain/);
});

test("tags: a restart is needed and isn't done; no tags is told apart from an answer that can't be read", async () => {
  const r = await go("tag-set", { tag: "a" }, "Development"); assert.ok(says(r.plan, /only after a restart, and this doesn't restart/)); assert.match(r.line, /only after a restart; the app wasn't restarted \(plan app-restart/); assert.deepEqual(writes(), ["POST tags"]);
  const none = (f) => { hook = (q, json, b, res) => q.method === "GET" && /tags$/.test(q.url) && (f(json, res), true); };
  for (const f of [(json) => json({ Tag: null }), (json) => json([]), (json, res) => { res.writeHead(204); res.end(); }]) { none(f); assert.ok(says(await plan("tag-set", { tag: "b" }, "Development"), /other tags stay: none/)); }
  for (const f of [(json) => json({ Tag: null, error: "x" }), (json) => json([{ Tag: null }])]) { none(f); await refused("tag-set", { tag: "b" }, /can't be told which tags/); }
  none((json, res) => { res.writeHead(200); res.end(); }); await refused("tag-set", { tag: "b" }, /not with data/);
});

test("a webhook's Authorization header: warned about unless the new headers have one", async () => {
  const change = (headers) => plan("webhook-change", { webhook: "Build", "headers-from": file(JSON.stringify(headers)) });
  assert.ok(says(await change({ "X-A": "1" }), /loses its Authorization header/)); assert.ok(!says(await change({ authorization: "1" }), /loses its Auth|hides one/));
  m.hooks[0].headers = []; assert.ok(says(await change({ "X-A": "1" }), /If it has one, this may lose it/)); assert.ok(!says(await change({ Authorization: "1" }), /may lose it/));
  // headers Mendix shows blank or as stars can't be sent back
  for (const value of ["", "****", "****1234"]) { m.hooks[0].headers = [{ key: "X-A", value }]; await refused("webhook-change", { webhook: "Build", active: "no" }, /changing it would lose the rest/, null); }
});

test("a file that isn't UTF-8 is refused, with how to save it; one with a byte order mark is fine", async () => {
  const save = (b) => { const f = file(""); fs.writeFileSync(f, b); return f; };
  for (const b of [Buffer.from([0x70, 0xe4, 0x73, 0x73]), Buffer.from("\ufeffpass", "utf16le"), Buffer.from("pass", "utf16le")]) await refused("settings-change", { constant: "Core.Key", "value-from": save(b) }, /isn't saved as UTF-8.*Encoding/);
  await refused("settings-change", { changes: save(Buffer.from('\ufeff[{"constant":"Core.Limit","value":"7"}]', "utf16le")) }, /isn't saved as UTF-8/);
  await go("settings-change", { constant: "Core.Key", "value-from": save("\ufeffs3cr3t-new") }, "Development"); assert.equal(val("Core.Key"), "s3cr3t-new");
});

test("a value Mendix shows only partly, or not at all, isn't sent back, unless it is the one being replaced", async () => {
  for (const v of ["****1234", "abcd●●●●", "••••", null]) { env("Development").settings.Constants[1].Value = v; await refused("settings-change", { constant: "Core.Limit", value: "7" }, /whole value of Core\.Key/); }
  delete env("Development").settings.Constants[1].Value; await refused("settings-change", { constant: "Core.Limit", value: "7" }, /whole value of Core\.Key/);
  assert.equal((await go("settings-change", { constant: "Core.Key", "value-from": file("s3cr3t-new") }, "Development")).ok, true);
  env("Development").settings.Constants[1].Value = "0 0 * * *"; await plan("settings-change", { constant: "Core.Limit", value: "7" }, "Development");
});

test("Mendix's list of environments being behind: a restart goes on, a stop says what was seen and how to start", async () => {
  hook = (q) => { if (/\/stop$/.test(q.url)) m.listed = "running"; };
  let r = await go("app-restart", {}, "Development"); assert.equal(r.ok, true, r.line); assert.deepEqual(writes(), ["POST stop", "POST start"]);
  seen = []; r = await go("app-stop", {}, "Development"); assert.equal(r.ok, false); assert.match(r.line, /did stop, but Mendix's list doesn't show it yet[\s\S]*itself says "Stopped", and the list of environments says "running"\. To start it: plan app-start --env "Development"/);
  seen = []; assert.equal((await go("app-start", {}, "Development")).ok, true, "and that start can be planned");
});

test("Mendix's own words about a setting stay out after a fault too; scaling waits for a late restart and keeps to its limit", async () => {
  const f = file("s3cr3t-new"); hook = (q, json, b) => q.method === "POST" && (json({ errorCode: "SOME_FAULT", errorMessage: `odd words ${b.Constants[1].Value}` }, 500), true);
  let r = await go("settings-change", { constant: "Core.Key", "value-from": f }, "Development"); assert.equal(r.ok, false); assert.match(r.line, /lost on the way: Mendix answered 500 SOME_FAULT\./); assert.doesNotMatch(JSON.stringify([r.line, r.log]), /odd words/);
  // up for two looks, then down for the restart and never back
  m = mendix(); seen = []; hook = (q) => { if (/\/scale$/.test(q.url)) { m.states = ["running", "running"]; env("Development").state = "stopped"; m.listed = "running"; } };
  r = await go("scale", { instances: "2" }, "Development"); assert.equal(r.ok, false, "two looks aren't enough"); assert.match(r.line, /itself says "Stopped"/);
  hook = null; m = mendix(); m.sizeShown = false; await refused("scale", { instances: "1", memory: "32769" }, /1024 to 32768/); await plan("scale", { instances: "1", memory: "32768" }, "Development");
});

test("check-register hides what a settings change hides, and still sees that it differs", async () => {
  const random = "https://ops.mendixcloud.com/x/a1b2c3d4e5f6a7b8c9d0e1f2";
  env("Development").settings.Constants[2] = con("Core.Text", random, "String", "plain"); env("Development").state = "stopped"; env("Development").settings.CustomSettings.push({ Name: "Odd", Value: random });
  const ws = workspace({}, ["## Constants", "", "| Constant | Type | Secret | Model default | Development | Notes |", "|---|---|---|---|---|---|", "| Core.Text | String | no | | https://x.test/PATHSECRET | |", "| Core.Url | String | no | | https://api.test/PATHSECRET | |", "| Core.Limit | Integer | no | | 6 | |"].join("\n"));
  const run = (args) => new Promise((ok) => { const b = process.env.MENDIX_PORTAL_TEST, p = spawn(process.execPath, [fileURLToPath(new URL("../skills/release-runbook/scripts/cloud-read.mjs", import.meta.url)), ...args, "--workspace", ws], { env: { ...process.env, MENDIX_PAT: TOKEN, LOCALAPPDATA: root, MENDIX_CLOUD_V4: `${b}/cloud4`, MENDIX_CLOUD_V1: `${b}/deploy1` } }); let out = ""; p.stdout.on("data", (c) => (out += c)); p.stderr.on("data", (c) => (out += c)); p.on("close", (code) => ok({ code, out })); });
  const c = await run(["check-register", "Development"]); assert.equal(c.code, 3, c.out); clean(c.out); assert.ok(!c.out.includes("a1b2c3"));
  const differs = JSON.parse(c.out)[0].findings.filter((x) => x.kind === "constant-differs"); assert.deepEqual(differs, [{ kind: "constant-differs", name: "Core.Text", register: "(hidden)", portal: "(set)" }, { kind: "constant-differs", name: "Core.Limit", register: "6", portal: "5" }]);
  const s = await run(["settings", "Development"]); assert.equal(s.code, 0, s.out); clean(s.out); assert.ok(!s.out.includes("a1b2c3"));
});

test("from the command line: an empty value blanks, and a value that starts like an option is refused", async () => {
  const ws = workspace(), out = [], [l, e] = [console.log, console.error]; console.log = (s = "") => out.push(s); console.error = (s) => out.push(s);
  const [dir, pat] = [process.env.CLAUDE_PROJECT_DIR, process.env.MENDIX_PAT]; process.env.CLAUDE_PROJECT_DIR = ws; process.env.MENDIX_PAT = TOKEN;
  try {
    assert.equal(await main(["plan", "settings-change", "--env", "Development", "--constant", "Core.Text", "--value", ""]), 0, out.join("\n")); assert.match(out.join("\n"), /Core\.Text: "hello" -> \(blank\)/);
    assert.equal(await main(["plan", "settings-change", "--env", "Development", "--constant", "Core.Text", "--value", "--x"]), 2);
    out.length = 0; assert.equal(await main(["read", "environment", "--env", "Development"]), 0); assert.match(out.join("\n"), /MemoryPerInstance/);
  } finally { console.log = l; console.error = e; for (const [k, v] of [["CLAUDE_PROJECT_DIR", dir], ["MENDIX_PAT", pat]]) v === undefined ? delete process.env[k] : (process.env[k] = v); }
});
