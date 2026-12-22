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

// begun: the starter's begin marker, as setup-approval.mjs begin writes it (SPB-132); a setup under way by default.
// git: the workspace's own repo, as the starter's step 1 makes it: true (no commits yet), a number (a first commit that
// many hours old), or false (no repo)
function workspace({ ledger = true, begun = ledger, git = true } = {}) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-setup-approval-"));
  fs.mkdirSync(path.join(ws, "main"));
  fs.writeFileSync(path.join(ws, "main", "App.mpr"), "");
  fs.mkdirSync(path.join(ws, ".claude"));
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "Setup Demo", checkout: "main", mcpPort: 7797, studioProVersion: "11.12.6", autonomous: { app: APP, modelPort: 8797, reviewPort: 8897 } }));
  if (ledger) { fs.mkdirSync(path.join(ws, "work"), { recursive: true }); fs.writeFileSync(path.join(ws, "work", "setup.md"), "# Setup Demo setup\n"); }
  if (begun) { fs.mkdirSync(path.join(ws, ".claude", "state"), { recursive: true }); fs.writeFileSync(path.join(ws, ".claude", "state", "setup-approval.begun"), JSON.stringify({ scope: "setup", workspace: ws, begun: new Date().toISOString() })); }
  if (git !== false) gitRepo(ws, git === true ? null : git);
  const lad = fs.mkdtempSync(path.join(os.tmpdir(), "mx-setup-lad-"));
  return { ws, lad, done: () => { fs.rmSync(ws, { recursive: true, force: true }); fs.rmSync(lad, { recursive: true, force: true }); } };
}

// a git repo in ws; with hours, a first commit dated that many hours ago
function gitRepo(ws, hours) {
  const g = (args, env = {}) => { const r = spawnSync("git", ["-C", ws, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...args], { encoding: "utf8", env: { ...process.env, ...env } }); assert.equal(r.status, 0, r.stderr); };
  g(["init", "-q", "-b", "main"]);
  if (hours == null) return;
  const when = new Date(Date.now() - hours * 3600000).toISOString();
  fs.writeFileSync(path.join(ws, "README.md"), "x\n");
  g(["add", "README.md"]);
  g(["commit", "-q", "-m", "first"], { GIT_AUTHOR_DATE: when, GIT_COMMITTER_DATE: when });
}

// a hand session's environment: no run, no ticket named, this workspace, a throwaway LOCALAPPDATA
function envOf(w, extra = {}) {
  const e = { ...process.env, MENDIX_WORKSPACE: w.ws, LOCALAPPDATA: w.lad };
  delete e.MENDIX_AUTONOMOUS_RUN; delete e.MENDIX_TICKET; delete e.CLAUDE_PROJECT_DIR; delete e.CLAUDECODE;
  return { ...e, ...extra };
}
const node = (w, args, extra) => spawnSync(process.execPath, args, { cwd: w.ws, encoding: "utf8", env: envOf(w, extra) });
const evalIn = (w, code, extra) => JSON.parse(node(w, ["--input-type=module", "-e", `const a = await import(${JSON.stringify(APPROVALS)}); console.log(JSON.stringify(${code}));`], extra).stdout);
const writeGate = (w, extra) => evalIn(w, "a.writeGate()", extra);
const setupCli = (w, cmd, extra) => node(w, [path.join(SCRIPTS, "setup-approval.mjs"), ...cmd.split(" ")], extra);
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
    const g = node(w, [path.join(SCRIPTS, "gate.mjs"), "developer"]);
    assert.equal(g.status, 0, g.stdout + g.stderr);
    assert.match(g.stdout, /^ok: the Developer may start for setup/);
    // another app than the workspace's: gate.mjs --app refuses, as model.mjs does
    const other = node(w, [path.join(SCRIPTS, "gate.mjs"), "developer", "--app", "other-app"]);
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
    for (const [dir, name] of [["project-manager", "Project Manager"], ["ui-ux-designer", "UI/UX Designer"], ["gate-1", "Gate 1"]]) {
      fs.mkdirSync(path.join(w.ws, "work", dir), { recursive: true });
      fs.writeFileSync(path.join(w.ws, "work", dir, "T-1.json"), "{}");
      for (const cmd of ["begin", "start"]) {
        s = setupCli(w, cmd);
        assert.equal(s.status, 1, `${cmd} with ${dir}`);
        assert.ok(s.stderr.includes(`a ${name} record (work/${dir}/T-1.json)`), `${cmd} with ${dir}: ${s.stderr}`);
      }
      assert.ok(!fs.existsSync(record(w)));
      fs.rmSync(path.join(w.ws, "work", dir), { recursive: true });
    }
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
    assert.match(r.reason, /the old Gate 1 page for B-1 isn't approved yet/);
    fs.rmSync(path.join(w.ws, "work", "gate-1"), { recursive: true });
    // the roles' own folders end it the same way
    for (const dir of ["project-manager", "ui-ux-designer"]) {
      fs.mkdirSync(path.join(w.ws, "work", dir), { recursive: true });
      fs.writeFileSync(path.join(w.ws, "work", dir, "B-1.json"), JSON.stringify({ round: 1 }));
      assert.match(evalIn(w, "a.setupGate()").reason, new RegExp(`ends where ticket work starts: a .* record \\(work/${dir}/B-1\\.json\\)`));
      r = writeGate(w);
      assert.equal(r.ok, false, dir);
      assert.equal(r.ticket, "B-1");
      fs.rmSync(path.join(w.ws, "work", dir), { recursive: true });
    }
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
    assert.match(r.reason, /no ticket's record in work\/project-manager/);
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

test("a folder named setup.md is no ledger; date-only or numeric times count for nothing; a Project Manager record in capitals is ticket work", () => {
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

test("after end, the gate says setup's approval has ended for good and that a ticket's own approvals apply now; a second end keeps the first time (review round 4)", () => {
  const w = workspace();
  try {
    assert.match(writeGate(w).fix, /setup-approval\.mjs start \(new-mendix-project\)/, "before start: start it");
    assert.equal(setupCli(w, "start").status, 0);
    assert.equal(setupCli(w, "end").status, 0);
    const first = JSON.parse(fs.readFileSync(record(w), "utf8")).ended;
    const g = writeGate(w);
    assert.equal(g.ok, false);
    assert.match(g.fix, /Setup's approval has ended for good .*model writes now wait for a ticket's own approvals and its plan/);
    assert.doesNotMatch(g.fix, /setup-approval\.mjs start \(/);
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 30);
    assert.equal(setupCli(w, "end").status, 0);
    assert.equal(JSON.parse(fs.readFileSync(record(w), "utf8")).ended, first);
  } finally { w.done(); }
});

// SPB-132: start needs setup under way, not just a ledger: the starter's begin marker (made only in a workspace that is
// evidently new, or by Josh himself), or an older starter's recent record
const begunFile = (w) => path.join(w.ws, ".claude", "state", "setup-approval.begun");
const hour = 3600000;
const putRecord = (w, rec) => { fs.mkdirSync(path.dirname(record(w)), { recursive: true }); fs.writeFileSync(record(w), JSON.stringify(rec)); };
const putBegun = (w, v) => { fs.mkdirSync(path.dirname(begunFile(w)), { recursive: true }); fs.writeFileSync(begunFile(w), typeof v === "string" ? v : JSON.stringify(v)); };

test("a new workspace: begin, start, a resume and the final pass renew, end removes the mark and leaves a ledger start refuses (SPB-132)", () => {
  const w = workspace({ begun: false, git: 1 });
  try {
    // the ledger alone: refused, and the refusal names Josh's step, not a plain begin
    let s = setupCli(w, "start");
    assert.equal(s.status, 1);
    assert.match(s.stderr, /REFUSED: setup isn't under way here: no begin marker .*that is Josh's call: he runs, from the workspace root in a terminal of his own \(not through Claude\), node ".*setup-approval\.mjs" begin --josh/);
    assert.ok(!fs.existsSync(record(w)), "nothing written");
    let g = writeGate(w);
    assert.equal(g.ok, false);
    assert.notEqual(g.ticket, "setup", "the gate gives the ticket's own refusal, not setup's");
    // step 1: a repo whose history starts an hour ago
    let b = setupCli(w, "begin");
    assert.equal(b.status, 0, b.stderr);
    assert.match(b.stdout, /^setup under way in .* since /);
    const first = JSON.parse(fs.readFileSync(begunFile(w), "utf8"));
    assert.deepEqual([first.scope, path.resolve(first.workspace), first.by], ["setup", path.resolve(w.ws), undefined]);
    b = setupCli(w, "begin");
    assert.match(b.stdout, /setup already under way/);
    assert.equal(JSON.parse(fs.readFileSync(begunFile(w), "utf8")).begun, first.begun, "begin again keeps the first mark");
    assert.equal(setupCli(w, "start").status, 0);
    // a resume after a day away: the record ran out, start alone renews it
    putRecord(w, { scope: "setup", app: APP, at: new Date(Date.now() - 30 * hour).toISOString(), until: new Date(Date.now() - 6 * hour).toISOString() });
    assert.match(writeGate(w).reason, /ran out at/);
    assert.equal(setupCli(w, "start").status, 0, "resume renews");
    assert.equal(writeGate(w).ok, true);
    assert.equal(setupCli(w, "start").status, 0, "the final pass renews");
    assert.equal(setupCli(w, "end").status, 0);
    assert.ok(!fs.existsSync(begunFile(w)), "end removes the begin marker");
    assert.ok(fs.existsSync(path.join(w.ws, "work", "setup.md")), "the ledger is kept");
    s = setupCli(w, "start");
    assert.equal(s.status, 1);
    assert.match(s.stderr, /isn't started again/);
    b = setupCli(w, "begin");
    assert.equal(b.status, 1);
    assert.match(b.stderr, /setup isn't begun again/);
    assert.equal(writeGate(w).ok, false);
  } finally { w.done(); }
});

test("a finished workspace with its state gone, or a copy of one: start refuses and begin can't reopen it (SPB-132 review)", () => {
  for (const [what, opts] of [["a history from two days ago", { git: 48 }], ["no git repo", { git: false }]]) {
    const w = workspace({ begun: false, ...opts });
    try {
      let s = setupCli(w, "start");
      assert.equal(s.status, 1, what);
      assert.match(s.stderr, /setup isn't under way here/);
      const b = setupCli(w, "begin");
      assert.equal(b.status, 1, `${what}: begin refused`);
      assert.match(b.stderr, opts.git === false ? /isn't a git repository/ : /git history starts .*more than 24 hours ago: setup has evidently run here already, or this is a copy/);
      assert.match(b.stderr, /that is Josh's call: .*begin --josh/);
      assert.ok(!fs.existsSync(begunFile(w)), `${what}: no marker`);
      s = setupCli(w, "start");
      assert.equal(s.status, 1, `${what}: start still refused`);
      assert.equal(writeGate(w).ok, false);
    } finally { w.done(); }
  }
  // a workspace inside another git repo
  const w = workspace({ begun: false, git: false });
  try {
    const outer = fs.mkdtempSync(path.join(os.tmpdir(), "mx-setup-outer-"));
    try {
      gitRepo(outer, null);
      const inner = path.join(outer, "ws");
      fs.cpSync(w.ws, inner, { recursive: true });
      const wi = { ws: inner, lad: w.lad };
      const b = setupCli(wi, "begin");
      assert.equal(b.status, 1);
      assert.match(b.stderr, /inside another git repository/);
    } finally { fs.rmSync(outer, { recursive: true, force: true }); }
  } finally { w.done(); }
});

test("begin --josh: Josh's way through for a setup really under way; refused inside Claude Code; still refused after end (SPB-132 review)", () => {
  const w = workspace({ begun: false, git: 48 });
  try {
    // inside a Claude Code session, whatever the variable's value, even empty
    let b;
    for (const v of ["1", ""]) {
      b = setupCli(w, "begin --josh", { CLAUDECODE: v });
      assert.equal(b.status, 1, `CLAUDECODE=${JSON.stringify(v)}`);
      assert.match(b.stderr, /begin --josh is Josh's own step, run in a terminal of his own; it can't run inside a Claude Code session/);
      assert.doesNotMatch(b.stderr, /CLAUDECODE/);
      assert.ok(!fs.existsSync(begunFile(w)));
    }
    assert.match(setupCli(w, "begin --other").stderr, /Usage: node setup-approval\.mjs begin \[--josh\]/);
    b = setupCli(w, "begin --josh");
    assert.equal(b.status, 0, b.stderr);
    assert.equal(JSON.parse(fs.readFileSync(begunFile(w), "utf8")).by, "josh");
    assert.equal(setupCli(w, "start").status, 0);
    assert.equal(writeGate(w).ok, true);
    assert.equal(setupCli(w, "end").status, 0);
    b = setupCli(w, "begin --josh");
    assert.equal(b.status, 1);
    assert.match(b.stderr, /setup isn't begun again/);
    // nor in a hands-off run, nor once ticket work exists
    const w2 = workspace({ begun: false, git: 48 });
    try {
      assert.match(setupCli(w2, "begin --josh", { MENDIX_AUTONOMOUS_RUN: "1" }).stderr, /hands-off run can't begin/);
      assert.match(setupCli(w2, "begin --josh", { MENDIX_TICKET: "T-4" }).stderr, /ticket work has started/);
    } finally { w2.done(); }
  } finally { w.done(); }
});

test("a begin marker that doesn't count here counts for nothing and is never written over (SPB-132 review)", () => {
  const now = Date.now();
  const cases = [
    ["another workspace's", (ws) => JSON.stringify({ scope: "setup", workspace: path.join(path.dirname(ws), "elsewhere"), begun: new Date(now).toISOString() }), /isn't this workspace's begin marker \(it names .*elsewhere\)/],
    ["an app-keyed one, no workspace", () => JSON.stringify({ scope: "setup", app: APP, begun: new Date(now).toISOString() }), /isn't this workspace's begin marker \(it names no workspace\)/],
    ["a date alone", (ws) => JSON.stringify({ scope: "setup", workspace: ws, begun: "2026-12-18" }), /has no full begin time/],
    ["dated in the future", (ws) => JSON.stringify({ scope: "setup", workspace: ws, begun: "2099-01-01T00:00:00Z" }), /is dated in the future \(2099-01-01T00:00:00Z\)/],
    ["not JSON", () => "garbage", /is there but doesn't read \(not JSON\)/],
    ["not one record", () => "[]", /is there but doesn't read \(not one record\)/],
  ];
  for (const [what, make, why] of cases) {
    const w = workspace({ begun: false });
    const text = make(w.ws);
    try {
      putBegun(w, text);
      const s = setupCli(w, "start");
      assert.equal(s.status, 1, `${what}: start refused`);
      assert.match(s.stderr, why, what);
      assert.match(s.stderr, /so it counts for nothing/);
      const b = setupCli(w, "begin");
      assert.equal(b.status, 1, `${what}: begin refused`);
      assert.match(b.stderr, /it isn't written over/);
      assert.equal(fs.readFileSync(begunFile(w), "utf8"), text, `${what}: left as it was`);
      assert.ok(!fs.existsSync(record(w)));
    } finally { w.done(); }
  }
  // a folder where the marker goes: begin refuses plainly; end still ends, and says the marker couldn't go
  const w = workspace({ begun: false });
  try {
    fs.mkdirSync(begunFile(w), { recursive: true });
    const b = setupCli(w, "begin");
    assert.equal(b.status, 1);
    assert.match(b.stderr, /^REFUSED: \.claude\/state\/setup-approval\.begun is there but doesn't read \(EISDIR\)/);
    assert.match(setupCli(w, "start").stderr, /doesn't read \(EISDIR\), so it counts for nothing/);
    const e = setupCli(w, "end");
    assert.equal(e.status, 0, e.stderr);
    assert.match(e.stdout, /setup-approval\.begun couldn't be removed/);
    assert.equal(setupCli(w, "status").status, 1);
  } finally { w.done(); }
});

test("begin refuses where start does: a record that doesn't read, an ended record, a hands-off run, ticket work, no ledger (SPB-132 review)", () => {
  const w = workspace({ begun: false });
  try {
    fs.mkdirSync(path.dirname(record(w)), { recursive: true });
    fs.writeFileSync(record(w), "{bad");
    let b = setupCli(w, "begin");
    assert.equal(b.status, 1);
    assert.match(b.stderr, /setup-approval\.json is there but doesn't read .*setup isn't begun over it/);
    assert.ok(!fs.existsSync(begunFile(w)));
    putRecord(w, { scope: "setup", app: APP, at: new Date().toISOString(), until: new Date().toISOString(), ended: new Date().toISOString() });
    assert.match(setupCli(w, "begin").stderr, /setup's approval ended at .*setup isn't begun again/);
    fs.rmSync(record(w));
    assert.match(setupCli(w, "begin", { MENDIX_AUTONOMOUS_RUN: "1" }).stderr, /hands-off run can't begin/);
    assert.match(setupCli(w, "begin", { MENDIX_TICKET: "T-9" }).stderr, /ticket work has started/);
    const plan = path.join(w.ws, "work", "plans", "T-1.md");
    fs.mkdirSync(path.dirname(plan), { recursive: true });
    fs.writeFileSync(plan, "# plan\n");
    assert.match(setupCli(w, "begin").stderr, /ticket work has started \(a plan/);
    fs.rmSync(path.dirname(plan), { recursive: true });
    fs.rmSync(path.join(w.ws, "work", "setup.md"));
    assert.match(setupCli(w, "begin").stderr, /no work\/setup\.md/);
    assert.ok(!fs.existsSync(begunFile(w)));
  } finally { w.done(); }
});

test("an end that races a begin wins: no marker is left and start refuses after (SPB-132 review)", { timeout: 300000 }, async () => {
  const cli = (w, cmd) => new Promise((resolve) => {
    const p = spawn(process.execPath, [path.join(SCRIPTS, "setup-approval.mjs"), cmd], { cwd: w.ws, env: envOf(w) });
    let err = "";
    p.stderr.on("data", (d) => (err += d));
    p.on("close", (status) => resolve({ status, stderr: err }));
  });
  for (let round = 0; round < 8; round++) {
    const w = workspace({ begun: false });
    try {
      const [, e] = await Promise.all([cli(w, "begin"), cli(w, "end")]);
      assert.equal(e.status, 0, `round ${round}: end ${e.stderr}`);
      assert.ok(!fs.existsSync(begunFile(w)), `round ${round}: no begin marker left`);
      assert.equal(setupCli(w, "start").status, 1);
      assert.equal(writeGate(w).ok, false);
    } finally { w.done(); }
  }
});

test("an older starter's setup (its record, no begin marker) renews only while its record is recent (SPB-132 review)", () => {
  const now = Date.now();
  // starter 2.3.x mid-setup: its record ran out a day ago; start renews it, and the final pass ends it
  const w = workspace({ begun: false });
  try {
    putRecord(w, { scope: "setup", app: APP, at: new Date(now - 30 * hour).toISOString(), until: new Date(now - 6 * hour).toISOString() });
    assert.match(writeGate(w).fix, /setup-approval\.mjs start \(new-mendix-project\)/, "the gate points at start");
    const s = setupCli(w, "start");
    assert.equal(s.status, 0, s.stderr);
    assert.equal(writeGate(w).ok, true);
    assert.equal(setupCli(w, "start").status, 0);
    assert.equal(setupCli(w, "end").status, 0);
    assert.equal(setupCli(w, "start").status, 1);
  } finally { w.done(); }
  // stale: written 90 days ago, ran out 89 days ago; or ran out just over 3 days ago; or another app's; or dated ahead
  for (const [what, rec] of [
    ["90 days old", { scope: "setup", app: APP, at: new Date(now - 90 * 24 * hour).toISOString(), until: new Date(now - 89 * 24 * hour).toISOString() }],
    ["ran out 3 days and an hour ago", { scope: "setup", app: APP, at: new Date(now - 97 * hour).toISOString(), until: new Date(now - 73 * hour).toISOString() }],
    ["another app's", { scope: "setup", app: "another-app", at: new Date(now - hour).toISOString(), until: new Date(now + hour).toISOString() }],
    ["dated ahead", { scope: "setup", app: APP, at: new Date(now + 2 * hour).toISOString(), until: new Date(now + 3 * hour).toISOString() }],
  ]) {
    const w2 = workspace({ begun: false });
    try {
      putRecord(w2, rec);
      const s = setupCli(w2, "start");
      assert.equal(s.status, 1, `${what}: refused`);
      assert.match(s.stderr, /setup isn't under way here: .*no setup approval that ran out in the last 3 days/);
      assert.deepEqual(JSON.parse(fs.readFileSync(record(w2), "utf8")), rec, `${what}: left as it was`);
    } finally { w2.done(); }
  }
});

// SPB-132 review round 2: begin before the .mpr, the marker's age, and what "evidently new" rules out
const gitAt = (dir, args, env = {}) => { const r = spawnSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...args], { encoding: "utf8", env: { ...process.env, ...env } }); assert.equal(r.status, 0, r.stderr); return r; };
const commitAt = (dir, hours, { author = hours } = {}) => {
  const c = new Date(Date.now() - hours * hour).toISOString(), a = new Date(Date.now() - author * hour).toISOString();
  fs.writeFileSync(path.join(dir, `f${Math.random().toString(36).slice(2)}.txt`), "x");
  gitAt(dir, ["add", "-A"]);
  gitAt(dir, ["commit", "-q", "-m", "c"], { GIT_AUTHOR_DATE: a, GIT_COMMITTER_DATE: c });
};

test("begin works before the workspace has its .mpr or app id (step 5.4), and the mark then counts for start (SPB-132 review 2)", () => {
  const w = workspace({ begun: false });
  try {
    const proj = path.join(w.ws, ".claude", "mendix-project.json");
    const full = fs.readFileSync(proj, "utf8");
    // as step 5.2 leaves it: no .mpr named and none in the checkout, no autonomous block
    fs.writeFileSync(proj, JSON.stringify({ name: "Setup Demo", checkout: "main", mcpPort: 7797, studioProVersion: "11.12.6" }));
    fs.rmSync(path.join(w.ws, "main", "App.mpr"));
    // begin from a subfolder, no MENDIX_WORKSPACE: found like config.mjs finds it
    fs.mkdirSync(path.join(w.ws, "work", "deep"), { recursive: true });
    const e = envOf(w); delete e.MENDIX_WORKSPACE;
    const b = spawnSync(process.execPath, [path.join(SCRIPTS, "setup-approval.mjs"), "begin"], { cwd: path.join(w.ws, "work", "deep"), encoding: "utf8", env: e });
    assert.equal(b.status, 0, b.stderr);
    assert.ok(fs.existsSync(begunFile(w)));
    // start before the settings read says why in one line, no stack
    const early = setupCli(w, "start");
    assert.equal(early.status, 1);
    assert.doesNotMatch(early.stderr, /\n\s+at /);
    // step 6 and setup.mjs fill the rest in; check 3's start counts the mark
    fs.writeFileSync(path.join(w.ws, "main", "App.mpr"), "");
    fs.writeFileSync(proj, full);
    const s = setupCli(w, "start");
    assert.equal(s.status, 0, s.stderr);
    assert.equal(writeGate(w).ok, true);
  } finally { w.done(); }
});

test("the mark lasts 30 days from begin or the last start; past that, start refuses and only Josh can mark it again (SPB-132 review 2)", () => {
  const w = workspace({ begun: false, git: 9000 });
  const day = 24 * hour, now = Date.now();
  try {
    putBegun(w, { scope: "setup", workspace: w.ws, begun: new Date(now - 365 * day).toISOString() });
    let s = setupCli(w, "start");
    assert.equal(s.status, 1);
    assert.match(s.stderr, /setup hasn't been renewed in the 30 days since .*so it counts for nothing.*begin --josh/);
    // a plain begin can't renew it in an old workspace; Josh's can, and writes a fresh one over the stale one
    let b = setupCli(w, "begin");
    assert.equal(b.status, 1);
    assert.match(b.stderr, /git history starts .*more than 24 hours ago/);
    b = setupCli(w, "begin --josh");
    assert.equal(b.status, 0, b.stderr);
    assert.equal(setupCli(w, "start").status, 0);
    // begun 40 days ago but renewed 10 days ago: still counts
    putBegun(w, { scope: "setup", workspace: w.ws, begun: new Date(now - 40 * day).toISOString() });
    putRecord(w, { scope: "setup", app: APP, at: new Date(now - 10 * day).toISOString(), until: new Date(now - 9 * day).toISOString() });
    assert.equal(setupCli(w, "start").status, 0);
    // begun 40 days ago, last renewed 31 days ago: past it
    putBegun(w, { scope: "setup", workspace: w.ws, begun: new Date(now - 40 * day).toISOString() });
    putRecord(w, { scope: "setup", app: APP, at: new Date(now - 31 * day).toISOString(), until: new Date(now - 30 * day).toISOString() });
    assert.match(setupCli(w, "start").stderr, /hasn't been renewed in the 30 days/);
  } finally { w.done(); }
});

test("a file copy of a workspace mid-setup carries the mark, but it doesn't count in the copy's folder (SPB-132 review 2)", () => {
  const w = workspace({ begun: false });
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), "mx-setup-copy-"));
  try {
    assert.equal(setupCli(w, "begin").status, 0);
    assert.equal(setupCli(w, "start").status, 0);
    commitAt(w.ws, 48);
    fs.cpSync(w.ws, copy, { recursive: true });
    const c = { ws: copy, lad: w.lad };
    assert.ok(fs.existsSync(begunFile(c)), "the copy carries the mark");
    const s = setupCli(c, "start");
    assert.equal(s.status, 1);
    assert.match(s.stderr, /isn't this workspace's begin marker/);
    assert.match(setupCli(c, "begin").stderr, /it isn't written over/);
  } finally { fs.rmSync(copy, { recursive: true, force: true }); w.done(); }
});

test("evidently new rules out a shallow clone, an orphan branch, an amended first commit, GIT_DIR, and a repo inside another (SPB-132 review 2)", () => {
  const refuse = (w, re, extra, what) => {
    const b = setupCli(w, "begin", extra);
    assert.equal(b.status, 1, `${what}: ${b.stdout}`);
    assert.match(b.stderr, re, what);
    assert.ok(!fs.existsSync(begunFile(w)), `${what}: no mark`);
  };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mx-setup-fresh-"));
  try {
    // a shallow clone of a 2000-hour-old repo whose newest commit is an hour old
    const src = workspace({ begun: false, git: 2000 });
    try {
      commitAt(src.ws, 500); commitAt(src.ws, 1);
      const shallow = path.join(tmp, "shallow");
      const r = spawnSync("git", ["clone", "-q", "--depth", "1", "file:///" + src.ws.replace(/\\/g, "/"), shallow], { encoding: "utf8" });
      assert.equal(r.status, 0, r.stderr);
      refuse({ ws: shallow, lad: src.lad }, /shallow clone/, {}, "shallow");
    } finally { src.done(); }
    // an orphan branch checked out in an old repo (HEAD unborn, main still there)
    const orphan = workspace({ begun: false, git: 400 });
    try {
      gitAt(orphan.ws, ["checkout", "-q", "--orphan", "fresh"]);
      refuse(orphan, /git history starts .*more than 24 hours ago/, {}, "orphan");
      // and with main deleted too: the reflog still has it
      gitAt(orphan.ws, ["branch", "-q", "-D", "main"]);
      refuse(orphan, /git history starts .*more than 24 hours ago/, {}, "orphan, main deleted");
    } finally { orphan.done(); }
    // an old first commit amended now: its author date is still old
    const amended = workspace({ begun: false, git: 400 });
    try {
      gitAt(amended.ws, ["commit", "-q", "--amend", "-m", "x"]);
      refuse(amended, /git history starts .*more than 24 hours ago/, {}, "amended");
    } finally { amended.done(); }
    // a committer date made new by hand while the author date stays old
    const mixed = workspace({ begun: false, git: false });
    try {
      gitRepo(mixed.ws, null);
      commitAt(mixed.ws, 1, { author: 400 });
      refuse(mixed, /git history starts .*more than 24 hours ago/, {}, "old author date");
    } finally { mixed.done(); }
    // GIT_DIR and GIT_WORK_TREE pointing at an empty repo: ignored
    const old = workspace({ begun: false, git: 400 });
    try {
      const empty = path.join(tmp, "empty");
      spawnSync("git", ["init", "-q", empty]);
      refuse(old, /git history starts .*more than 24 hours ago/, { GIT_DIR: path.join(empty, ".git"), GIT_WORK_TREE: old.ws }, "GIT_DIR");
    } finally { old.done(); }
    // the workspace's own new repo, inside an older one
    const outer = path.join(tmp, "outer");
    fs.mkdirSync(outer);
    gitRepo(outer, 400);
    const inner = workspace({ begun: false, git: false });
    try {
      const ws = path.join(outer, "inner");
      fs.cpSync(inner.ws, ws, { recursive: true });
      gitRepo(ws, null);
      refuse({ ws, lad: inner.lad }, /inside another git repository/, {}, "nested, own repo");
      fs.rmSync(path.join(ws, ".git"), { recursive: true, force: true });
      refuse({ ws, lad: inner.lad }, /inside another git repository/, {}, "nested, no own repo");
    } finally { inner.done(); }
    // and the plain cases still pass: no commits, and a history an hour old
    for (const git of [true, 1]) {
      const n = workspace({ begun: false, git });
      try { assert.equal(setupCli(n, "begin").status, 0, `git: ${git}`); } finally { n.done(); }
    }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
