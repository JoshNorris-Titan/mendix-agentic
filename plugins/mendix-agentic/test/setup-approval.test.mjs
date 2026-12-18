// A new app's setup approval (SPB-097): approvals.mjs setupGate and setup-approval.mjs, and jobs.mjs creating the
// starter's scheduled event under it. Nothing here opens Studio Pro: each test builds a throwaway workspace under the
// OS temp folder, a model-service token under a throwaway LOCALAPPDATA, and a fake model service on 127.0.0.1 that
// keeps its units in memory. Never reads or writes the real ~/.claude.json or a real checkout.
// Run with: node --test plugins/mendix-agentic/test/setup-approval.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPTS = path.join(PLUGIN, "skills", "autonomous", "scripts");
const APPROVALS = pathToFileURL(path.join(SCRIPTS, "approvals.mjs")).href;
const APP = "setup-demo";
const EVENT = "ScheduledEvents$ScheduledEvent";
// the starter's own line (mendix-starter scaffold-core-module/reference/scheduled-jobs.md), after "jobs.mjs"
const PRUNE = ["event-new", "Core.ChangeLog_Prune", "Core.SCE_ChangeLog_Prune_Guarded", "--daily", "04:00", "--doc", "Prunes Core.ChangeLog past CONST_ChangeLogRetentionDays."];

// begun: the starter's begin marker, as setup-approval.mjs begin writes it (SPB-132); a setup under way by default
function workspace({ ledger = true, begun = ledger } = {}) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-setup-approval-"));
  fs.mkdirSync(path.join(ws, "main"));
  fs.writeFileSync(path.join(ws, "main", "App.mpr"), "");
  fs.mkdirSync(path.join(ws, ".claude"));
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "Setup Demo", checkout: "main", mcpPort: 7797, studioProVersion: "11.12.6", autonomous: { app: APP, modelPort: 8797, reviewPort: 8897 } }));
  if (ledger) { fs.mkdirSync(path.join(ws, "work"), { recursive: true }); fs.writeFileSync(path.join(ws, "work", "setup.md"), "# Setup Demo setup\n"); }
  if (begun) { fs.mkdirSync(path.join(ws, ".claude", "state"), { recursive: true }); fs.writeFileSync(path.join(ws, ".claude", "state", "setup-approval.begun"), JSON.stringify({ scope: "setup", app: APP, begun: new Date().toISOString() })); }
  const lad = fs.mkdtempSync(path.join(os.tmpdir(), "mx-setup-lad-"));
  return { ws, lad, done: () => { fs.rmSync(ws, { recursive: true, force: true }); fs.rmSync(lad, { recursive: true, force: true }); } };
}

// a hand session's environment: no run, no ticket named, this workspace, a throwaway LOCALAPPDATA
function envOf(w, extra = {}) {
  const e = { ...process.env, MENDIX_WORKSPACE: w.ws, LOCALAPPDATA: w.lad };
  delete e.MENDIX_AUTONOMOUS_RUN; delete e.MENDIX_TICKET; delete e.CLAUDE_PROJECT_DIR;
  return { ...e, ...extra };
}
const node = (w, args, extra) => spawnSync(process.execPath, args, { cwd: w.ws, encoding: "utf8", env: envOf(w, extra) });
const evalIn = (w, code, extra) => JSON.parse(node(w, ["--input-type=module", "-e", `const a = await import(${JSON.stringify(APPROVALS)}); console.log(JSON.stringify(${code}));`], extra).stdout);
const writeGate = (w, extra) => evalIn(w, "a.writeGate()", extra);
const setupCli = (w, cmd, extra) => node(w, [path.join(SCRIPTS, "setup-approval.mjs"), cmd], extra);
const record = (w) => path.join(w.ws, ".claude", "state", "setup-approval.json");

test("start, status, the gate and gate.mjs: a setup approval opens model writes in a session Josh drives", () => {
  const w = workspace();
  try {
    let r = writeGate(w);
    assert.equal(r.ok, false);
    assert.equal(r.ticket, "setup");
    assert.match(r.reason, /no setup approval/);
    assert.match(r.fix, /setup-approval\.mjs start/);
    assert.equal(setupCli(w, "status").status, 1);
    const s = setupCli(w, "start");
    assert.equal(s.status, 0, s.stderr);
    assert.match(s.stdout, new RegExp(`setup approval recorded for ${APP} until `));
    const rec = JSON.parse(fs.readFileSync(record(w), "utf8"));
    assert.equal(rec.scope, "setup");
    assert.equal(rec.app, APP);
    assert.equal(Date.parse(rec.until) - Date.parse(rec.at), 24 * 3600000);
    r = writeGate(w);
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(r.ticket, "setup");
    assert.match(setupCli(w, "status").stdout, /^open: setup approval since /);
    const g = node(w, [path.join(SCRIPTS, "gate.mjs"), "3"]);
    assert.equal(g.status, 0, g.stdout + g.stderr);
    assert.match(g.stdout, /^ok: Gate 3 may start for setup/);
    // another app than the workspace's: gate.mjs --app refuses, as model.mjs does
    const other = node(w, [path.join(SCRIPTS, "gate.mjs"), "3", "--app", "other-app"]);
    assert.equal(other.status, 1);
    assert.match(other.stdout, /writes to other-app aren't covered/);
    // a resumed setup renews it
    assert.equal(setupCli(w, "start").status, 0);
  } finally { w.done(); }
});

test("start refuses outside a new app's setup: no ledger, a hands-off run, ticket work, after end", () => {
  const w = workspace({ ledger: false });
  try {
    let s = setupCli(w, "start");
    assert.equal(s.status, 1);
    assert.match(s.stderr, /no work\/setup\.md/);
    assert.ok(!fs.existsSync(record(w)));
    fs.mkdirSync(path.join(w.ws, "work"), { recursive: true });
    fs.writeFileSync(path.join(w.ws, "work", "setup.md"), "# setup\n");
    s = setupCli(w, "start", { MENDIX_AUTONOMOUS_RUN: "1" });
    assert.equal(s.status, 1);
    assert.match(s.stderr, /hands-off run can't approve setup/);
    s = setupCli(w, "start", { MENDIX_TICKET: "T-1" });
    assert.equal(s.status, 1);
    assert.match(s.stderr, /ticket work has started \(MENDIX_TICKET is set/);
    fs.mkdirSync(path.join(w.ws, "work", "gate-1"), { recursive: true });
    fs.writeFileSync(path.join(w.ws, "work", "gate-1", "T-1.json"), "{}");
    s = setupCli(w, "start");
    assert.equal(s.status, 1);
    assert.match(s.stderr, /a Gate 1 record \(work\/gate-1\/T-1\.json\)/);
    assert.ok(!fs.existsSync(record(w)));
    fs.rmSync(path.join(w.ws, "work", "gate-1"), { recursive: true });
    // the ledger alone isn't a setup under way (SPB-132): begin first
    s = setupCli(w, "start");
    assert.equal(s.status, 1);
    assert.match(s.stderr, /setup isn't under way here: no begin marker/);
    assert.equal(setupCli(w, "begin").status, 0);
    assert.equal(setupCli(w, "start").status, 0);
    const e = setupCli(w, "end");
    assert.equal(e.status, 0, e.stderr);
    assert.match(e.stdout, /setup approval ended at /);
    s = setupCli(w, "start");
    assert.equal(s.status, 1);
    assert.match(s.stderr, /approval ended .*isn't started again/);
    assert.equal(writeGate(w).ok, false);
    assert.match(writeGate(w).reason, /setup's approval ended/);
  } finally { w.done(); }
});

test("narrow: never in a hands-off run, never once ticket work exists, not past 24 hours, not for another app, not malformed", () => {
  const w = workspace();
  try {
    assert.equal(setupCli(w, "start").status, 0);
    assert.equal(writeGate(w).ok, true);
    // a hands-off run: the review page only, setup's approval counts for nothing
    let r = writeGate(w, { MENDIX_AUTONOMOUS_RUN: "1" });
    assert.equal(r.ok, false);
    assert.match(r.fix, /review page/);
    assert.equal(evalIn(w, "a.setupGate()", { MENDIX_AUTONOMOUS_RUN: "1" }).ok, false);
    // ticket work, each kind: setup's approval stops counting, and the refusal is the ticket's own
    r = writeGate(w, { MENDIX_TICKET: "T-2" });
    assert.equal(r.ok, false);
    assert.equal(r.ticket, "T-2");
    assert.match(evalIn(w, "a.setupGate()", { MENDIX_TICKET: "T-2" }).reason, /ends where ticket work starts: MENDIX_TICKET/);
    const cur = path.join(w.ws, ".claude", "state", "autonomous", "current-ticket");
    fs.mkdirSync(path.dirname(cur), { recursive: true });
    fs.writeFileSync(cur, "T-3");
    assert.match(evalIn(w, "a.setupGate()").reason, /a current ticket \(T-3\)/);
    assert.equal(writeGate(w).ok, false);
    fs.rmSync(cur);
    const plan = path.join(w.ws, "work", "plans", "email-2026-12-11.md");
    fs.mkdirSync(path.dirname(plan), { recursive: true });
    fs.writeFileSync(plan, "# plan\n");
    assert.match(evalIn(w, "a.setupGate()").reason, /a plan \(work\/plans\/email-2026-12-11\.md\)/);
    r = writeGate(w);
    assert.equal(r.ok, false);
    assert.notEqual(r.ticket, "setup");
    fs.rmSync(plan);
    fs.mkdirSync(path.join(w.ws, "work", "gate-1"), { recursive: true });
    fs.writeFileSync(path.join(w.ws, "work", "gate-1", "B-1.json"), JSON.stringify({ round: 1 }));
    r = writeGate(w);
    assert.equal(r.ok, false);
    assert.equal(r.ticket, "B-1");
    assert.match(r.reason, /Gate 1 for B-1 isn't approved yet/);
    fs.rmSync(path.join(w.ws, "work", "gate-1"), { recursive: true });
    assert.equal(writeGate(w).ok, true);
    // past its limit, or claiming more than 24 hours, or for another app, or not JSON: closed
    const hour = 3600000, now = Date.now();
    const put = (rec) => fs.writeFileSync(record(w), typeof rec === "string" ? rec : JSON.stringify(rec));
    put({ scope: "setup", app: APP, at: new Date(now - 25 * hour).toISOString(), until: new Date(now - hour).toISOString() });
    assert.match(writeGate(w).reason, /ran out at/);
    put({ scope: "setup", app: APP, at: new Date(now - hour).toISOString(), until: new Date(now + 48 * hour).toISOString() });
    assert.match(writeGate(w).reason, /isn't in its own shape/);
    put({ scope: "setup", app: "another-app", at: new Date(now - hour).toISOString(), until: new Date(now + hour).toISOString() });
    assert.match(writeGate(w).reason, /isn't in its own shape \(or is for another app\)/);
    put({ scope: "ticket", app: APP, at: new Date(now - hour).toISOString(), until: new Date(now + hour).toISOString() });
    assert.equal(writeGate(w).ok, false);
    put({ scope: "setup", app: APP, at: new Date(now + hour).toISOString(), until: new Date(now + 2 * hour).toISOString() });
    assert.match(writeGate(w).reason, /dated in the future \(/);
    put("not json");
    assert.match(writeGate(w).reason, /setup-approval\.json doesn't read .*counts for nothing/);
    put({ scope: "setup", app: APP, at: new Date(now - hour).toISOString(), until: new Date(now + hour).toISOString() });
    assert.equal(writeGate(w).ok, true);
    // the ledger gone: not a setup any more
    fs.rmSync(path.join(w.ws, "work", "setup.md"));
    r = writeGate(w);
    assert.equal(r.ok, false);
    assert.match(r.reason, /no Gate 1 record in work\/gate-1/);
  } finally { w.done(); }
});

// A fake model service: the units in memory, the endpoints model.mjs uses, the token checked.
function modelService(token) {
  const units = new Map();
  const add = (u) => { units.set(u.$ID, u); return u; };
  add({ $ID: "mod-core", $Type: "Projects$Module", name: "Core", $ModuleName: "Core" });
  add({ $ID: "mf-prune", $Type: "Microflows$Microflow", name: "SCE_ChangeLog_Prune_Guarded", $ModuleName: "Core", $QualifiedName: "Core.SCE_ChangeLog_Prune_Guarded", objectCollection: { objects: [] } });
  const posts = [];
  const srv = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const send = (code, v) => res.writeHead(code, { "content-type": "application/json" }).end(JSON.stringify(v));
      if (req.headers.authorization !== `Bearer ${token}`) return send(401, { error: "token" });
      const url = new URL(req.url, "http://x");
      if (req.method === "GET" && url.pathname === "/model/units") {
        const type = url.searchParams.get("documentType");
        return send(200, [...units.values()].filter((u) => !type || u.$Type === type).map((u) => ({ $ID: u.$ID, $Type: u.$Type, name: u.name, $ModuleName: u.$ModuleName })));
      }
      const byId = url.pathname.match(/^\/model\/unit\/by-id\/(.+)$/);
      if (req.method === "GET" && byId) return units.has(byId[1]) ? send(200, units.get(byId[1])) : send(404, {});
      if (req.method === "POST" && url.pathname === "/model/units") {
        const { unitJson, containerId } = JSON.parse(body);
        const mod = units.get(containerId);
        if (!mod) return send(400, { error: "container" });
        const u = add({ ...unitJson, $ID: unitJson.$ID ?? `u-${units.size}`, $ModuleName: mod.name });
        posts.push(u);
        return send(200, { $ID: u.$ID });
      }
      send(404, {});
    });
  });
  return new Promise((resolve) => srv.listen(0, "127.0.0.1", () => resolve({ port: srv.address().port, posts, close: () => srv.close() })));
}

// jobs.mjs as the starter runs it, asynchronously, so this process's fake service keeps answering
function jobs(w, args, extra) {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [path.join(SCRIPTS, "jobs.mjs"), ...args], { cwd: w.ws, env: envOf(w, extra) });
    let out = "", err = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    p.on("close", (status) => resolve({ status, stdout: out, stderr: err }));
  });
}

test("jobs.mjs event-new (the starter's own line) is refused before start and after end, and writes the event while setup's approval holds", async () => {
  const w = workspace();
  const token = "test-token-not-secret";
  const svc = await modelService(token);
  try {
    fs.mkdirSync(path.join(w.lad, "mendix-agentic"), { recursive: true });
    fs.writeFileSync(path.join(w.lad, "mendix-agentic", `${APP}.model-token`), `${svc.port} ${token}`);
    let r = await jobs(w, PRUNE);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /^REFUSED: no setup approval .*setup-approval\.mjs start/);
    assert.equal(svc.posts.length, 0);
    assert.equal(setupCli(w, "start").status, 0);
    r = await jobs(w, PRUNE);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /scheduled event Core\.ChangeLog_Prune created .*runs Core\.SCE_ChangeLog_Prune_Guarded daily at 04:00.*disabled/);
    assert.equal(svc.posts.length, 1);
    const ev = svc.posts[0];
    assert.deepEqual([ev.$Type, ev.name, ev.microflow, ev.timeZone, ev.enabled, ev.schedule.hourOfDay, ev.schedule.minuteOfHour], [EVENT, "ChangeLog_Prune", "Core.SCE_ChangeLog_Prune_Guarded", "Server", false, 4, 0]);
    // the same app named explicitly is fine; another app's token is refused by the gate, not written
    fs.writeFileSync(path.join(w.lad, "mendix-agentic", "other-app.model-token"), `${svc.port} ${token}`);
    r = await jobs(w, ["--app", "other-app", "event-new", "Core.Other", "Core.SCE_ChangeLog_Prune_Guarded", "--daily", "05:00"]);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /model writes to other-app aren't covered/);
    // a hands-off run in the same workspace: refused
    r = await jobs(w, ["event-new", "Core.Second", "Core.SCE_ChangeLog_Prune_Guarded", "--daily", "05:00"], { MENDIX_AUTONOMOUS_RUN: "1" });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /REFUSED: .*review page/);
    assert.equal(setupCli(w, "end").status, 0);
    r = await jobs(w, ["event-new", "Core.Third", "Core.SCE_ChangeLog_Prune_Guarded", "--daily", "05:00"]);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /REFUSED: setup's approval ended/);
    assert.equal(svc.posts.length, 1);
  } finally { svc.close(); w.done(); }
});

test("the safety switch: any 'ended' key ends it; a record that doesn't read refuses start; records are written whole (review round 2)", () => {
  const w = workspace();
  try {
    const hour = 3600000, now = Date.now();
    const live = { scope: "setup", app: APP, at: new Date(now - hour).toISOString(), until: new Date(now + hour).toISOString() };
    const put = (rec) => fs.writeFileSync(record(w), typeof rec === "string" ? rec : JSON.stringify(rec));
    fs.mkdirSync(path.dirname(record(w)), { recursive: true });
    put(live);
    assert.equal(writeGate(w).ok, true);
    for (const ended of ["", false, 0, null, "2026-12-11T00:00:00Z"]) {
      put({ ...live, ended });
      const r = writeGate(w);
      assert.equal(r.ok, false, `ended: ${JSON.stringify(ended)} keeps it closed`);
      assert.match(r.reason, /setup's approval ended at/);
      const s = setupCli(w, "start");
      assert.equal(s.status, 1, `start refused after ended: ${JSON.stringify(ended)}`);
      assert.match(s.stderr, /isn't started again/);
    }
    // a truncated, empty or non-record file: the gate closed, start refuses and leaves it as it was
    for (const bad of ['{"scope": "setup", "app": "set', "", "[]", "null", "42"]) {
      put(bad);
      assert.equal(writeGate(w).ok, false);
      const s = setupCli(w, "start");
      assert.equal(s.status, 1, `start refused over ${JSON.stringify(bad)}`);
      assert.match(s.stderr, /is there but doesn't read .*may be an ended approval/);
      assert.equal(fs.readFileSync(record(w), "utf8"), bad);
    }
    // end over a record that doesn't read: an ended record, written whole, no temporary file left
    const e = setupCli(w, "end");
    assert.equal(e.status, 0, e.stderr);
    assert.ok(Object.hasOwn(JSON.parse(fs.readFileSync(record(w), "utf8")), "ended"));
    assert.deepEqual(fs.readdirSync(path.dirname(record(w))).filter((n) => n.endsWith(".tmp")), []);
    // a fresh start writes whole too (the end marker taken away by hand, as only a person would)
    fs.rmSync(record(w));
    fs.rmSync(path.join(w.ws, ".claude", "state", "setup-approval.ended"));
    assert.equal(setupCli(w, "begin").status, 0);
    assert.equal(setupCli(w, "start").status, 0);
    assert.deepEqual(fs.readdirSync(path.dirname(record(w))).filter((n) => n.endsWith(".tmp")), []);
    assert.equal(JSON.parse(fs.readFileSync(record(w), "utf8")).scope, "setup");
  } finally { w.done(); }
});

// review round 3: end wins for good, even racing a start; the ledger must be a file; only full times count
const cliAsync = (w, cmd) => new Promise((resolve) => {
  const p = spawn(process.execPath, [path.join(SCRIPTS, "setup-approval.mjs"), cmd], { cwd: w.ws, env: envOf(w) });
  let err = "";
  p.stderr.on("data", (d) => (err += d));
  p.on("close", (status) => resolve({ status, stderr: err }));
});

test("an end that races a start wins every time: the gate stays closed and start refuses after", { timeout: 300000 }, async () => {
  for (let round = 0; round < 12; round++) {
    const w = workspace();
    try {
      const [s, e] = await Promise.all([cliAsync(w, "start"), cliAsync(w, "end")]);
      assert.equal(e.status, 0, `round ${round}: end ${e.stderr}`);
      assert.ok(fs.existsSync(path.join(w.ws, ".claude", "state", "setup-approval.ended")), `round ${round}: the end marker`);
      const g = writeGate(w);
      assert.equal(g.ok, false, `round ${round}: start ${s.status} ${s.stderr}`);
      assert.match(g.reason, /setup's approval ended/);
      assert.equal(setupCli(w, "start").status, 1);
    } finally { w.done(); }
  }
});

test("the end marker counts whatever the record says; end says exactly what to do when it can't end", () => {
  const w = workspace();
  try {
    assert.equal(setupCli(w, "start").status, 0);
    const live = fs.readFileSync(record(w), "utf8");
    assert.equal(setupCli(w, "end").status, 0);
    // the record rewritten as live by hand: the marker still ends it
    fs.writeFileSync(record(w), live);
    assert.match(writeGate(w).reason, /setup's approval ended \(\.claude\/state\/setup-approval\.ended\)/);
    assert.match(setupCli(w, "start").stderr, /ended \(\.claude\/state\/setup-approval\.ended\); it isn't started again/);
    // the record a folder: end still ends (the marker), and says the record wasn't rewritten
    const w2 = workspace();
    try {
      fs.mkdirSync(record(w2), { recursive: true });
      const e = setupCli(w2, "end");
      assert.equal(e.status, 0, e.stderr);
      assert.match(e.stdout, /the record itself couldn't be rewritten.*the end marker is what counts/);
      assert.equal(setupCli(w2, "status").status, 1);
    } finally { w2.done(); }
    // the state folder a file: nothing can be made, and end says it is NOT ended and what to do
    const w3 = workspace({ begun: false });
    try {
      fs.writeFileSync(path.join(w3.ws, ".claude", "state"), "not a folder");
      const e = setupCli(w3, "end");
      assert.equal(e.status, 1);
      assert.match(e.stderr, /setup's approval is NOT ended: .*setup-approval\.ended couldn't be made .*Make that file by hand .*setup-approval\.mjs status: it must say closed/);
    } finally { w3.done(); }
  } finally { w.done(); }
});

test("a folder named setup.md is no ledger; date-only or numeric times count for nothing; a Gate 1 record in capitals is ticket work", () => {
  const w = workspace();
  try {
    fs.rmSync(path.join(w.ws, "work", "setup.md"));
    fs.mkdirSync(path.join(w.ws, "work", "setup.md"));
    assert.match(setupCli(w, "start").stderr, /no work\/setup\.md \(a file\)/);
    fs.rmSync(path.join(w.ws, "work", "setup.md"), { recursive: true });
    fs.writeFileSync(path.join(w.ws, "work", "setup.md"), "# setup\n");
    const now = Date.now();
    fs.mkdirSync(path.dirname(record(w)), { recursive: true });
    for (const [at, until] of [["2026-12-11", "2026-12-12"], [String(now - 1000), String(now + 3600000)], [new Date(now - 1000).toISOString().replace("Z", "+00:00"), new Date(now + 3600000).toISOString()]]) {
      fs.writeFileSync(record(w), JSON.stringify({ scope: "setup", app: APP, at, until }));
      assert.match(writeGate(w).reason, /isn't in its own shape/, `${at} .. ${until}`);
    }
    fs.writeFileSync(record(w), JSON.stringify({ scope: "setup", app: APP, at: new Date(now - 1000).toISOString(), until: new Date(now + 3600000).toISOString() }));
    assert.equal(writeGate(w).ok, true);
    fs.mkdirSync(path.join(w.ws, "work", "gate-1"), { recursive: true });
    fs.writeFileSync(path.join(w.ws, "work", "gate-1", "T-7.JSON"), "{}");
    assert.match(evalIn(w, "a.setupGate()").reason, /a Gate 1 record \(work\/gate-1\/T-7\.JSON\)/);
    fs.rmSync(path.join(w.ws, "work", "gate-1"), { recursive: true });
    // a blank MENDIX_TICKET is no ticket
    assert.equal(writeGate(w, { MENDIX_TICKET: "  " }).ok, true);
  } finally { w.done(); }
});

test("after end, the gate says setup's approval has ended for good and that Gate 1 applies now; a second end keeps the first time (review round 4)", () => {
  const w = workspace();
  try {
    assert.match(writeGate(w).fix, /setup-approval\.mjs start \(new-mendix-project\)/, "before start: start it");
    assert.equal(setupCli(w, "start").status, 0);
    assert.equal(setupCli(w, "end").status, 0);
    const first = JSON.parse(fs.readFileSync(record(w), "utf8")).ended;
    const g = writeGate(w);
    assert.equal(g.ok, false);
    assert.match(g.fix, /Setup's approval has ended for good .*a ticket's Gate 1 approval and its plan/);
    assert.doesNotMatch(g.fix, /setup-approval\.mjs start \(/);
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 30);
    assert.equal(setupCli(w, "end").status, 0);
    assert.equal(JSON.parse(fs.readFileSync(record(w), "utf8")).ended, first);
  } finally { w.done(); }
});

// SPB-132: start needs setup under way, not just a ledger: the starter's begin marker, or an older starter's record
const begunFile = (w) => path.join(w.ws, ".claude", "state", "setup-approval.begun");

test("start refuses where setup is finished: a ledger kept after end, a cloned workspace with no state, a ledger with no begin (SPB-132)", () => {
  // finished: begin, start, end. The ledger stays (the starter keeps it); the marker goes; start refuses
  const w = workspace({ begun: false });
  try {
    let b = setupCli(w, "begin");
    assert.equal(b.status, 0, b.stderr);
    assert.match(b.stdout, new RegExp(`setup under way for ${APP} since `));
    const first = JSON.parse(fs.readFileSync(begunFile(w), "utf8"));
    assert.deepEqual([first.scope, first.app], ["setup", APP]);
    // begin again keeps the first marker
    b = setupCli(w, "begin");
    assert.match(b.stdout, /setup already under way/);
    assert.equal(JSON.parse(fs.readFileSync(begunFile(w), "utf8")).begun, first.begun);
    assert.equal(setupCli(w, "start").status, 0);
    assert.equal(setupCli(w, "end").status, 0);
    assert.ok(!fs.existsSync(begunFile(w)), "end removes the begin marker");
    assert.ok(fs.existsSync(path.join(w.ws, "work", "setup.md")), "the ledger is kept");
    let s = setupCli(w, "start");
    assert.equal(s.status, 1);
    assert.match(s.stderr, /isn't started again/);
    // begin can't reopen it either
    b = setupCli(w, "begin");
    assert.equal(b.status, 1);
    assert.match(b.stderr, /setup isn't begun again/);
    // the same finished workspace as a fresh clone (.claude/state is never backed up): only the ledger is there
    fs.rmSync(path.join(w.ws, ".claude", "state"), { recursive: true });
    s = setupCli(w, "start");
    assert.equal(s.status, 1);
    assert.match(s.stderr, /REFUSED: setup isn't under way here: no begin marker .*only a new app's setup/);
    assert.ok(!fs.existsSync(record(w)), "nothing written");
    const g = writeGate(w);
    assert.equal(g.ok, false);
    assert.notEqual(g.ticket, "setup", "the gate gives the ticket's own refusal, not setup's");
    assert.doesNotMatch(g.fix, /setup-approval\.mjs start/);
  } finally { w.done(); }
});

test("start refuses in a workspace the starter didn't make: a ledger and nothing else, or another app's marker; begin refuses where start does (SPB-132)", () => {
  const w = workspace({ begun: false });
  try {
    let s = setupCli(w, "start");
    assert.equal(s.status, 1);
    assert.match(s.stderr, /setup isn't under way here/);
    assert.ok(!fs.existsSync(record(w)));
    assert.equal(setupCli(w, "status").status, 1);
    fs.mkdirSync(path.dirname(begunFile(w)), { recursive: true });
    for (const bad of [JSON.stringify({ scope: "setup", app: "another-app", begun: new Date().toISOString() }), JSON.stringify({ scope: "setup", app: APP, begun: "2026-12-18" }), "not json", "[]"]) {
      fs.writeFileSync(begunFile(w), bad);
      s = setupCli(w, "start");
      assert.equal(s.status, 1, `start refused with marker ${bad}`);
      assert.match(s.stderr, /isn't this app's .*begin marker|setup isn't under way/);
    }
    fs.rmSync(begunFile(w));
    // begin: a hands-off run, ticket work, no ledger
    assert.match(setupCli(w, "begin", { MENDIX_AUTONOMOUS_RUN: "1" }).stderr, /hands-off run can't begin/);
    assert.match(setupCli(w, "begin", { MENDIX_TICKET: "T-9" }).stderr, /ticket work has started/);
    fs.rmSync(path.join(w.ws, "work", "setup.md"));
    assert.match(setupCli(w, "begin").stderr, /no work\/setup\.md/);
    assert.ok(!fs.existsSync(begunFile(w)));
  } finally { w.done(); }
});

test("an older starter's setup under way (its record, no begin marker) still renews; the starter's resume and final pass renew it (SPB-132)", () => {
  const w = workspace({ begun: false });
  try {
    // what starter 2.3.x left mid-setup: a record from its first start, run out after a day away
    const hour = 3600000, now = Date.now();
    fs.mkdirSync(path.dirname(record(w)), { recursive: true });
    fs.writeFileSync(record(w), JSON.stringify({ scope: "setup", app: APP, at: new Date(now - 30 * hour).toISOString(), until: new Date(now - 6 * hour).toISOString() }));
    assert.match(writeGate(w).fix, /setup-approval\.mjs start \(new-mendix-project\)/, "the gate points at start");
    let s = setupCli(w, "start");
    assert.equal(s.status, 0, s.stderr);
    assert.equal(writeGate(w).ok, true);
    // the final pass renews it again, then ends it
    assert.equal(setupCli(w, "start").status, 0);
    assert.equal(setupCli(w, "end").status, 0);
    assert.equal(setupCli(w, "start").status, 1);
    // another app's record is no setup here
    const w2 = workspace({ begun: false });
    try {
      fs.mkdirSync(path.dirname(record(w2)), { recursive: true });
      fs.writeFileSync(record(w2), JSON.stringify({ scope: "setup", app: "another-app", at: new Date(now - hour).toISOString(), until: new Date(now + hour).toISOString() }));
      assert.match(setupCli(w2, "start").stderr, /setup isn't under way here/);
    } finally { w2.done(); }
  } finally { w.done(); }
  // a new starter's setup: begin in step 1, then start on each resume (past 24 hours too) and in the final pass
  const n = workspace({ begun: false });
  try {
    assert.equal(setupCli(n, "begin").status, 0);
    assert.equal(setupCli(n, "start").status, 0);
    const hour = 3600000, now = Date.now();
    fs.writeFileSync(record(n), JSON.stringify({ scope: "setup", app: APP, at: new Date(now - 30 * hour).toISOString(), until: new Date(now - 6 * hour).toISOString() }));
    assert.match(writeGate(n).reason, /ran out at/);
    assert.equal(setupCli(n, "start").status, 0, "resume renews");
    assert.equal(writeGate(n).ok, true);
    assert.equal(setupCli(n, "start").status, 0, "final pass renews");
    assert.equal(setupCli(n, "end").status, 0);
    assert.equal(writeGate(n).ok, false);
  } finally { n.done(); }
});
