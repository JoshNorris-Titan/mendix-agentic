// setup.mjs's app id and ports (setup-ids.mjs; SPB-097 review round 2): no two workspaces share a model-service token
// name, and a workspace's MCP, model-service and review ports are all different and clear of its neighbours'.
// Each test makes a private parent folder under the OS temp folder with throwaway workspaces side by side, and a
// throwaway LOCALAPPDATA. Run with: node --test plugins/mendix-agentic/test/setup-ids.test.mjs
import { test, mock } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execSync, spawn, spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const SETUP = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "autonomous", "scripts", "setup.mjs");

function parent() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mx-setup-ids-"));
  const lad = path.join(dir, "_localappdata");
  fs.mkdirSync(path.join(lad, "mendix-agentic"), { recursive: true });
  const ws = (name, project) => {
    const w = path.join(dir, name);
    fs.mkdirSync(path.join(w, ".claude"), { recursive: true });
    fs.mkdirSync(path.join(w, "main"), { recursive: true });
    fs.writeFileSync(path.join(w, ".gitignore"), ".claude/state/\n");
    fs.writeFileSync(path.join(w, ".mcp.json"), "{}");
    fs.writeFileSync(path.join(w, ".claude", "mendix-project.json"), JSON.stringify({ name, checkout: "main", studioProVersion: "11.12.6", ...project }));
    return w;
  };
  const setup = (w, ...args) => spawnSync(process.execPath, [SETUP, ...args], { cwd: w, encoding: "utf8", env: { ...process.env, LOCALAPPDATA: lad } });
  const auto = (w) => JSON.parse(fs.readFileSync(path.join(w, ".claude", "mendix-project.json"), "utf8")).autonomous;
  return { dir, lad, ws, setup, auto, done: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

test("mcpPort 7810: the model service's 8810 and the review page's port can't be the same", () => {
  const p = parent();
  try {
    const w = p.ws("Solo", { mcpPort: 7810 });
    const r = p.setup(w);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(p.auto(w), { ...p.auto(w), app: "solo", modelPort: 8810, reviewPort: 8811 });
    assert.match(r.stdout, /autonomous\.reviewPort 8810 is taken \(this workspace's autonomous\.modelPort\), so it is 8811/);
  } finally { p.done(); }
});

// SPB-122: the default id comes from the project's name; one that slugs to a Windows device name gets "-app"
test("a project named Con or Nul doesn't get a Windows device name as its app id", () => {
  const p = parent();
  try {
    for (const [folder, name, want, port] of [["ConProj", "Con", "con-app", 7820], ["NulProj", "NUL", "nul-app", 7822], ["Com1Proj", "com 1", "com-1", 7824], ["Lpt1Proj", "Lpt1", "lpt1-app", 7826]]) {
      const w = p.ws(folder, { name, mcpPort: port });
      const r = p.setup(w);
      assert.equal(r.status, 0, r.stderr);
      assert.equal(p.auto(w).app, want, name);
    }
  } finally { p.done(); }
});

test("a neighbour's app id and ports, or an app's token on this machine, are never reused by default", () => {
  const p = parent();
  try {
    p.ws("Other", { name: "Orion X", mcpPort: 7791, autonomous: { app: "orion-x", modelPort: 8790, reviewPort: 8810 } });
    const w = p.ws("Orion X", { mcpPort: 7790 });
    let r = p.setup(w);
    assert.equal(r.status, 0, r.stderr);
    const a = p.auto(w);
    assert.deepEqual([a.app, a.modelPort, a.reviewPort], ["orion-x-2", 8791, 8811]);
    assert.match(r.stdout, /notes:\n.*app id orion-x is taken/);
    // a token file names an app opened with the service somewhere on this machine
    fs.writeFileSync(path.join(p.lad, "mendix-agentic", "demo.model-token"), "8799 t");
    const d = p.ws("Demo", { mcpPort: 7792 });
    r = p.setup(d);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(p.auto(d).app, "demo-2");
    // running it again keeps what it chose
    r = p.setup(w);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual([p.auto(w).app, p.auto(w).modelPort, p.auto(w).reviewPort], ["orion-x-2", 8791, 8811]);
  } finally { p.done(); }
});

// SPB-140
test("two workspaces on one machine, not beside each other, get different review ports", () => {
  const p = parent();
  try {
    const a = p.ws(path.join("one", "Alpha"), { name: "Alpha", mcpPort: 7790 });
    const b = p.ws(path.join("two", "Beta"), { name: "Beta", mcpPort: 7791 });
    assert.equal(p.setup(a).status, 0);
    const r = p.setup(b);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual([p.auto(a).reviewPort, p.auto(b).reviewPort], [8810, 8811]);
    assert.match(r.stdout, /autonomous\.reviewPort 8810 is taken \(Alpha's autonomous\.reviewPort \(.*Alpha\)\), so it is 8811/);
    // again: kept, one entry each, its own entry is no clash
    const again = p.setup(b);
    assert.equal(p.auto(b).reviewPort, 8811);
    assert.doesNotMatch(again.stdout, /notes:/);
    const list = path.join(p.lad, "mendix-agentic", "workspaces");
    assert.equal(fs.readdirSync(list).length, 2);
    // a junk entry and a folder that is gone are skipped
    fs.writeFileSync(path.join(list, "junk.json"), "{ not json");
    fs.rmSync(a, { recursive: true });
    const c = p.ws(path.join("three", "Gamma"), { name: "Gamma", mcpPort: 7792 });
    assert.equal(p.setup(c).status, 0);
    assert.equal(p.auto(c).reviewPort, 8810);
    // a list that can't be written doesn't stop the setup
    fs.rmSync(list, { recursive: true });
    fs.writeFileSync(list, "a file");
    const d = p.ws(path.join("four", "Delta"), { name: "Delta", mcpPort: 7793 });
    const rd = p.setup(d);
    assert.equal(rd.status, 0, rd.stderr);
    assert.match(rd.stdout, /couldn't be listed on this machine/);
  } finally { p.done(); }
});

// SPB-140 review: one folder under another spelling is itself, not a clash; an entry with a byte-order mark reads
test("the machine's list: a workspace listed under another spelling is itself", async () => {
  const ids = await import(pathToFileURL(path.join(path.dirname(SETUP), "setup-ids.mjs")).href);
  const p = parent();
  try {
    const a = p.ws(path.join("one", "Alpha"), { name: "Alpha", mcpPort: 7790, autonomous: { app: "alpha", reviewPort: 8810, modelPort: 8790 } });
    const junction = path.join(p.dir, "via-junction");
    fs.symlinkSync(a, junction, "junction");
    const spellings = [junction, `\\\\?\\${a}`, a.toUpperCase()];
    try {
      const short = execSync(`cmd /c for %I in ("${a}") do @echo %~sI`).toString().trim();
      if (short.toLowerCase() !== a.toLowerCase()) spellings.push(short); // 8.3 names can be off on a volume
    } catch {}
    for (const s of spellings) {
      const lad = fs.mkdtempSync(path.join(p.dir, "lad-"));
      assert.equal(ids.listWorkspace(s, lad), null, s);
      assert.deepEqual(ids.otherWorkspaces(a, lad).map((o) => o.ws), [], s);
    }
    // the same folder listed twice under two spellings is one other workspace, not two
    const b = p.ws(path.join("two", "Beta"), { name: "Beta", mcpPort: 7791 });
    const lad = fs.mkdtempSync(path.join(p.dir, "lad-"));
    ids.listWorkspace(a, lad);
    ids.listWorkspace(junction, lad);
    assert.equal(ids.otherWorkspaces(b, lad).length, 1);
  } finally { p.done(); }
});

test("the machine's list: an entry written with a byte-order mark still counts", async () => {
  const ids = await import(pathToFileURL(path.join(path.dirname(SETUP), "setup-ids.mjs")).href);
  const p = parent();
  try {
    const a = p.ws(path.join("one", "Alpha"), { name: "Alpha", mcpPort: 7790 });
    // an entry written with a UTF-8 byte-order mark (PowerShell's Set-Content -Encoding utf8)
    const bom = fs.mkdtempSync(path.join(p.dir, "lad-"));
    fs.mkdirSync(path.join(bom, "mendix-agentic", "workspaces"), { recursive: true });
    fs.writeFileSync(path.join(bom, "mendix-agentic", "workspaces", "x.json"), "\uFEFF" + JSON.stringify({ workspace: a }));
    assert.deepEqual(ids.listedWorkspaces(bom), [a]);
  } finally { p.done(); }
});

// SPB-140 review: setups that run at the same moment take turns, so none share a review port
test("six setups at once, each in its own folder, get six different review ports", async () => {
  const p = parent();
  try {
    const ws = [0, 1, 2, 3, 4, 5].map((i) => p.ws(path.join(`d${i}`, `W${i}`), { name: `W${i}`, mcpPort: 7700 + i }));
    const run = (w) => new Promise((done) => {
      const c = spawn(process.execPath, [SETUP], { cwd: w, env: { ...process.env, LOCALAPPDATA: p.lad } });
      let out = "";
      c.stdout.on("data", (d) => { out += d; });
      c.on("exit", (code) => done({ code, out }));
    });
    const results = await Promise.all(ws.map(run));
    for (const r of results) { assert.equal(r.code, 0, r.out); assert.doesNotMatch(r.out, /without the machine's setup lock/); }
    const ports = ws.map((w) => p.auto(w).reviewPort);
    assert.equal(new Set(ports).size, 6, `review ports ${ports}`);
    assert.equal(fs.existsSync(path.join(p.lad, "mendix-agentic", "workspaces", "setup.lock")), false, "the lock is let go");
  } finally { p.done(); }
});

test("the setup lock: a stale one is taken over; one held past the wait runs without it, noted", async () => {
  const ids = await import(pathToFileURL(path.join(path.dirname(SETUP), "setup-ids.mjs")).href);
  const p = parent();
  try {
    const lockFile = path.join(p.lad, "mendix-agentic", "workspaces", "setup.lock");
    const first = ids.lockMachine(p.lad);
    assert.equal(first.why, null);
    const waited = ids.lockMachine(p.lad, { waitMs: 200 });
    assert.match(waited.why, /another setup has held .*setup\.lock/);
    first.release();
    assert.equal(fs.existsSync(lockFile), false);
    fs.writeFileSync(lockFile, "1\n");
    const old = new Date(Date.now() - 120000);
    fs.utimesSync(lockFile, old, old);
    const taken = ids.lockMachine(p.lad, { waitMs: 200 });
    assert.equal(taken.why, null);
    taken.release();
  } finally { p.done(); }
});

// SPB-140 review round 2: a stale lock is taken over by one waiter only, and a taken-over owner can't remove the new one
test("the setup lock: six waiters on a stale lock hold it one at a time", async () => {
  const p = parent();
  const IDS = pathToFileURL(path.join(path.dirname(SETUP), "setup-ids.mjs")).href;
  try {
    let overlaps = 0;
    for (let round = 0; round < 3; round++) {
      const lad = fs.mkdtempSync(path.join(p.dir, "lad-"));
      const lockFile = path.join(lad, "mendix-agentic", "workspaces", "setup.lock");
      fs.mkdirSync(path.dirname(lockFile), { recursive: true });
      fs.writeFileSync(lockFile, "1\n");
      const old = new Date(Date.now() - 120000);
      fs.utimesSync(lockFile, old, old);
      const go = Date.now() + 1500;
      const holds = await Promise.all([...Array(6)].map(() => new Promise((done) => {
        let out = "";
        const c = spawn(process.execPath, ["--input-type=module", "-e", `const ids = await import(${JSON.stringify(IDS)}); while (Date.now() < ${go}) {} const l = ids.lockMachine(${JSON.stringify(lad)}); const a = Date.now(); while (Date.now() < a + 200) {} console.log(JSON.stringify({ a, b: Date.now(), why: l.why })); l.release();`]);
        c.stdout.on("data", (d) => { out += d; });
        c.on("exit", () => done(JSON.parse(out)));
      })));
      const got = holds.filter((h) => !h.why).sort((x, y) => x.a - y.a);
      assert.equal(got.length, 6);
      for (let i = 1; i < got.length; i++) if (got[i].a < got[i - 1].b) overlaps++;
    }
    assert.equal(overlaps, 0, "two setups held the lock at once");
  } finally { p.done(); }
});

test("the setup lock: an owner that was taken over lets the new owner's lock be", async () => {
  const ids = await import(pathToFileURL(path.join(path.dirname(SETUP), "setup-ids.mjs")).href);
  const p = parent();
  try {
    const lockFile = path.join(p.lad, "mendix-agentic", "workspaces", "setup.lock");
    const a = ids.lockMachine(p.lad, { staleMs: 300 });
    assert.equal(a.why, null);
    await new Promise((r) => setTimeout(r, 500));
    const b = ids.lockMachine(p.lad, { staleMs: 300, waitMs: 2000 });
    assert.equal(b.why, null);
    a.release();
    assert.equal(fs.existsSync(lockFile), true, "a's release left b's lock");
    assert.match(ids.lockMachine(p.lad, { waitMs: 200 }).why, /another setup has held/);
    b.release();
    assert.equal(fs.existsSync(lockFile), false);
    // a lock this process never held isn't removed by a release that didn't get it
    fs.writeFileSync(lockFile, "999999 x\n");
    ids.lockMachine(p.lad, { waitMs: 100 }).release();
    assert.equal(fs.existsSync(lockFile), true);
  } finally { p.done(); }
});

test("a given app id or port that collides is refused and nothing is written", () => {
  const p = parent();
  try {
    p.ws("Other", { mcpPort: 7791, autonomous: { app: "orion-x", modelPort: 8790, reviewPort: 8810 } });
    const w = p.ws("Mine", { mcpPort: 7790 });
    const before = fs.readFileSync(path.join(w, ".claude", "mendix-project.json"), "utf8");
    const refused = (args, re) => {
      const r = p.setup(w, ...args);
      assert.equal(r.status, 1, r.stdout);
      assert.match(r.stderr, re);
      assert.equal(fs.readFileSync(path.join(w, ".claude", "mendix-project.json"), "utf8"), before);
    };
    refused(["--app", "orion-x"], /--app orion-x is already Orion X's app|--app orion-x is already Other's app/);
    refused(["--model-port", "7790"], /--model-port 7790 is already this workspace's mcpPort/);
    refused(["--model-port", "8790"], /--model-port 8790 is already Other's autonomous\.modelPort/);
    refused(["--review-port", "8080"], /--review-port 8080 is already a reserved port/);
    refused(["--model-port", "8800", "--review-port", "8800"], /--review-port 8800 is already this workspace's autonomous\.modelPort/);
  } finally { p.done(); }
});

test("values kept from an earlier setup: a clash inside the workspace refuses, a clash with a neighbour only notes", () => {
  const p = parent();
  try {
    p.ws("Other", { mcpPort: 7791, autonomous: { app: "shared", modelPort: 8790, reviewPort: 8810 } });
    const w = p.ws("Mine", { mcpPort: 7790, autonomous: { app: "shared", modelPort: 8790, reviewPort: 8810 } });
    let r = p.setup(w);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /autonomous\.app shared is also Other's/);
    assert.match(r.stdout, /autonomous\.reviewPort 8810 is also Other's autonomous\.reviewPort/);
    const bad = p.ws("Bad", { mcpPort: 7793, autonomous: { app: "bad", modelPort: 7793, reviewPort: 8820 } });
    r = p.setup(bad);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /autonomous\.modelPort 7793 is already this workspace's mcpPort; give it another/);
  } finally { p.done(); }
});

// review round 3
test("every port is checked, kept and default ones too: a kept 80 or \"x\", or mcpPort 65000, is refused with nothing written", () => {
  const p = parent();
  try {
    const cases = [
      [{ mcpPort: 7790, autonomous: { app: "a1", modelPort: 80, reviewPort: 8810 } }, /autonomous\.modelPort 80 isn't a port .*give --model-port/],
      [{ mcpPort: 7791, autonomous: { app: "a2", modelPort: 8791, reviewPort: "x" } }, /autonomous\.reviewPort "x" isn't a port .*give --review-port/],
      [{ mcpPort: 65000 }, /no free port for autonomous\.modelPort from 66000 up to 65535; give --model-port/],
    ];
    cases.forEach(([project, re], i) => {
      const w = p.ws(`W${i}`, project);
      const before = fs.readFileSync(path.join(w, ".claude", "mendix-project.json"), "utf8");
      const r = p.setup(w);
      assert.equal(r.status, 1, r.stdout);
      assert.match(r.stderr, re);
      assert.equal(fs.readFileSync(path.join(w, ".claude", "mendix-project.json"), "utf8"), before);
    });
  } finally { p.done(); }
});

test("a neighbour whose settings don't read is avoided by its text; string ports and reservedPorts count", () => {
  const p = parent();
  try {
    const broken = p.ws("Broken", { mcpPort: 7791 });
    fs.writeFileSync(path.join(broken, ".claude", "mendix-project.json"), '{ "name": "Broken", "autonomous": { "app": "orion-x", "modelPort": 8790, ');
    p.ws("Strings", { mcpPort: 7792, autonomous: { app: "s", modelPort: "8791", reviewPort: 8810 } });
    const w = p.ws("Orion X", { mcpPort: 7790, reservedPorts: [8792] });
    const r = p.setup(w);
    assert.equal(r.status, 0, r.stderr);
    const a = p.auto(w);
    assert.deepEqual([a.app, a.modelPort, a.reviewPort], ["orion-x-2", 8793, 8811]);
    assert.match(r.stdout, /Broken's settings don't read .*any id or port in its text is avoided|Broken.*settings don't read/);
  } finally { p.done(); }
});

test("tokens: a given --app or port another app's token uses is refused; this workspace's own token is its own, after --off too", () => {
  const p = parent();
  try {
    fs.writeFileSync(path.join(p.lad, "mendix-agentic", "elsewhere.model-token"), "8850 t");
    const w = p.ws("Alpha", { mcpPort: 7790 });
    let r = p.setup(w, "--app", "elsewhere");
    assert.equal(r.status, 1);
    assert.match(r.stderr, /--app elsewhere is already the app of a model-service token on this machine/);
    r = p.setup(w, "--model-port", "8850");
    assert.equal(r.status, 1);
    assert.match(r.stderr, /--model-port 8850 is already the port of elsewhere's model-service token/);
    r = p.setup(w);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(p.auto(w).app, "alpha");
    // its launch wrote a token; off and on again: still alpha, its own token isn't someone else's
    fs.writeFileSync(path.join(p.lad, "mendix-agentic", "alpha.model-token"), `${p.auto(w).modelPort} t`);
    assert.equal(p.setup(w, "--off").status, 0);
    assert.equal(p.auto(w), undefined);
    r = p.setup(w);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual([p.auto(w).app, p.auto(w).modelPort], ["alpha", 8790]);
    assert.doesNotMatch(r.stdout, /taken/);
    // another workspace with the same name still can't take alpha (the token is alpha's)
    const b = p.ws("alpha-copy", { name: "Alpha", mcpPort: 7795 });
    r = p.setup(b);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(p.auto(b).app, "alpha-2");
  } finally { p.done(); }
});

test("--app must be able to name a token file; a key in a broken neighbour's text isn't an id in use", () => {
  const p = parent();
  try {
    const broken = p.ws("Broken", { mcpPort: 7791 });
    fs.writeFileSync(path.join(broken, ".claude", "mendix-project.json"), '{ "name": "Broken", "autonomous": { "app": "zeta", ');
    const w = p.ws("App", { mcpPort: 7790 });
    // SPB-122: a Windows device name can't name a file
    for (const bad of ["../evil", "a/b", "x:y", "a..b", "CON", "nul", "COM1", "lpt9.x"]) {
      const r = p.setup(w, "--app", bad);
      assert.equal(r.status, 1, bad);
      assert.match(r.stderr, /can't name a model-service token/);
    }
    const r = p.setup(w);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(p.auto(w).app, "app", "the key \"app\" in Broken's text isn't the id app");
    const z = p.ws("Zeta", { mcpPort: 7792 });
    assert.equal(p.setup(z).status, 0);
    assert.equal(p.auto(z).app, "zeta-2", "the value \"zeta\" in Broken's text is");
  } finally { p.done(); }
});

// SPB-214 review: a kept autonomous.app that isn't a string is refused the same way, and --app still gets past it
test("a kept autonomous.app that isn't a string (7, true, {}, a list) is refused, not a crash, and --app gets past it", async () => {
  const { pickIds } = await import(pathToFileURL(path.join(path.dirname(SETUP), "setup-ids.mjs")).href);
  const p = parent();
  try {
    for (const bad of [7, true, {}, ["x"]]) {
      const picked = pickIds({ ws: path.join(p.dir, "nowhere"), project: { name: "X", mcpPort: 7840 }, prev: { app: bad }, localAppData: p.lad });
      assert.deepEqual(picked.ids, {}, JSON.stringify(bad));
      assert.match(picked.refuse.join("\n"), /can't name a model-service token.*--app/, JSON.stringify(bad));
      const fixed = pickIds({ ws: path.join(p.dir, "nowhere"), project: { name: "X", mcpPort: 7840 }, prev: { app: bad }, given: { app: "fix7" }, localAppData: p.lad });
      assert.deepEqual(fixed.refuse, [], JSON.stringify(bad));
      assert.equal(fixed.ids.app, "fix7");
    }
    const w = p.ws("Seven", { mcpPort: 7842, autonomous: { app: 7, modelPort: 8842, reviewPort: 8843 } });
    const r = p.setup(w);
    assert.equal(r.status, 1, r.stderr);
    assert.match(r.stderr, /REFUSED: autonomous\.app 7 in .*--app <id>/);
    assert.doesNotMatch(r.stderr, /TypeError/);
    const ok = p.setup(w, "--app", "fix7");
    assert.equal(ok.status, 0, ok.stderr);
    assert.equal(p.auto(w).app, "fix7");
  } finally { p.done(); }
});

// SPB-214: a kept autonomous.app is checked as --app is; one that can't name a token is refused, naming --app
test("a kept autonomous.app that is a Windows device name is refused, nothing is written, and --app gets past it", async () => {
  const { pickIds } = await import(pathToFileURL(path.join(path.dirname(SETUP), "setup-ids.mjs")).href);
  const p = parent();
  try {
    for (const bad of ["CON", "nul", "COM1", "lpt9.x", "a/b"]) {
      const picked = pickIds({ ws: path.join(p.dir, "nowhere"), project: { name: "X", mcpPort: 7830 }, prev: { app: bad }, localAppData: p.lad });
      assert.deepEqual(picked.ids, {}, bad);
      assert.equal(picked.refuse.length, 1, bad);
      assert.match(picked.refuse[0], /can't name a model-service token.*--app/, bad);
    }
    const w = p.ws("Dev", { mcpPort: 7832, autonomous: { app: "CON", modelPort: 8832, reviewPort: 8833 } });
    const before = fs.readFileSync(path.join(w, ".claude", "mendix-project.json"), "utf8");
    const r = p.setup(w);
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stderr, /REFUSED: autonomous\.app "CON" in \.claude\/mendix-project\.json can't name a model-service token.*run setup again with --app <id>/);
    assert.match(r.stderr, /nothing in the workspace was changed/);
    assert.equal(fs.readFileSync(path.join(w, ".claude", "mendix-project.json"), "utf8"), before, "the settings are as they were");
    const ok = p.setup(w, "--app", "dev");
    assert.equal(ok.status, 0, ok.stderr);
    assert.equal(p.auto(w).app, "dev");
    assert.equal(p.auto(w).modelPort, 8832, "the kept ports stay");
  } finally { p.done(); }
});

test("--off keeps the id and ports for this workspace only; --app equal to its own id still can't share a neighbour's", () => {
  const p = parent();
  try {
    const state = (w) => path.join(w, ".claude", "state", "autonomous-app");
    // custom ports survive off and on again, and the record names this workspace
    const w = p.ws("A", { mcpPort: 7790 });
    assert.equal(p.setup(w, "--model-port", "9100", "--review-port", "9101").status, 0);
    fs.writeFileSync(path.join(p.lad, "mendix-agentic", "a.model-token"), "9100 t");
    assert.equal(p.setup(w, "--off").status, 0);
    const rec = JSON.parse(fs.readFileSync(state(w), "utf8"));
    assert.deepEqual(rec, { workspace: path.resolve(w), app: "a", modelPort: 9100, reviewPort: 9101 });
    let r = p.setup(w);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual([p.auto(w).app, p.auto(w).modelPort, p.auto(w).reviewPort], ["a", 9100, 9101]);
    assert.doesNotMatch(r.stdout, /notes:/);
    // its own token on another port than the kept one: a note
    fs.writeFileSync(path.join(p.lad, "mendix-agentic", "a.model-token"), "9200 t");
    r = p.setup(w);
    assert.match(r.stdout, /a's model-service token is for port 9200, not 9100/);
    // --app equal to its own id, while a neighbour has it too: refused (only its own token is its own)
    p.ws("B", { mcpPort: 7791, autonomous: { app: "a", modelPort: 8791, reviewPort: 8811 } });
    r = p.setup(w, "--app", "a");
    assert.equal(r.status, 1);
    assert.match(r.stderr, /--app a is already B's app/);
    assert.equal(p.setup(w, "--off").status, 0);
    r = p.setup(w, "--app", "a");
    assert.equal(r.status, 1, "after --off too");
    assert.match(r.stderr, /--app a is already B's app/);
    // a copy made elsewhere carrying the record takes nothing from it: the id stays the token's
    const away = fs.mkdtempSync(path.join(p.dir, "away-"));
    const c = path.join(away, "A");
    fs.cpSync(w, c, { recursive: true });
    r = p.setup(c);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(p.auto(c).app, "a-2", "a is the token's (and B's)");
    assert.match(r.stdout, /autonomous-app was written for .*, not this one \(a copy\?\)/);
    // a record whose id can't name a token file is ignored
    const d = p.ws("D", { mcpPort: 7793 });
    fs.mkdirSync(path.join(d, ".claude", "state"), { recursive: true });
    fs.writeFileSync(state(d), JSON.stringify({ workspace: path.resolve(d), app: "..\\..\\evil", modelPort: 9300 }));
    r = p.setup(d);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual([p.auto(d).app, p.auto(d).modelPort], ["d", 8793]);
    assert.match(r.stdout, /can't name a model-service token; it is ignored/);
  } finally { p.done(); }
});

// SPB-195
test("a re-run keeps every autonomous key it doesn't set itself, and still updates its own", () => {
  const p = parent();
  try {
    const w = p.ws("Keep", { mcpPort: 7790 });
    assert.equal(p.setup(w).status, 0);
    const file = path.join(w, ".claude", "mendix-project.json");
    const extra = (more) => {
      const proj = JSON.parse(fs.readFileSync(file, "utf8"));
      proj.autonomous = { ...proj.autonomous, ...more };
      fs.writeFileSync(file, JSON.stringify(proj, null, 2));
    };
    // a reviewLink through a forward (another port) is kept when the review port moves, with a note to check it
    extra({ reviewLink: "http://localhost:18810", runConfiguration: "Local two", other: { x: 1 } });
    let r = p.setup(w, "--review-port", "9101", "--commit-via", "studio-pro", "--studio-pro-args", "--a --b", "--load-plugin");
    assert.equal(r.status, 0, r.stderr);
    const mine = { app: "keep", reviewPort: 9101, modelPort: 8790, studioProArgs: ["--a", "--b"], commitVia: "studio-pro", loadPlugin: true };
    assert.deepEqual(p.auto(w), { ...mine, reviewLink: "http://localhost:18810", runConfiguration: "Local two", other: { x: 1 } });
    assert.match(r.stdout, /the review port moved from 8810 to 9101; autonomous\.reviewLink http:\/\/localhost:18810 is kept: check it still reaches the review page/);
    // a plain re-run keeps them too, its own keys as they were, and no note
    r = p.setup(w);
    assert.equal(r.status, 0);
    assert.deepEqual(p.auto(w), { ...mine, reviewLink: "http://localhost:18810", runConfiguration: "Local two", other: { x: 1 } });
    assert.doesNotMatch(r.stdout, /review port moved|named the old review port/);
    // a reviewLink naming the old review port goes when the port moves, said, and links fall back to the new port
    extra({ reviewLink: "http://studio-box-1:9101/" });
    r = p.setup(w, "--review-port", "9102");
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(p.auto(w), { ...mine, reviewPort: 9102, runConfiguration: "Local two", other: { x: 1 } });
    assert.match(r.stdout, /autonomous\.reviewLink http:\/\/studio-box-1:9101\/ named the old review port 9101, so it is removed: links now go to http:\/\/127\.0\.0\.1:9102/);
    // written without a scheme, it is read as http and goes the same way
    extra({ reviewLink: "localhost:9102" });
    r = p.setup(w, "--review-port", "9103");
    assert.equal(r.status, 0, r.stderr);
    assert.equal(p.auto(w).reviewLink, undefined);
    assert.match(r.stdout, /autonomous\.reviewLink localhost:9102 named the old review port 9102, so it is removed: links now go to http:\/\/127\.0\.0\.1:9103/);
    extra({ reviewLink: "studio-box-1:18810" });
    r = p.setup(w, "--review-port", "9102");
    assert.equal(p.auto(w).reviewLink, "studio-box-1:18810", "a scheme-less link to another port stays");
    assert.match(r.stdout, /the review port moved from 9103 to 9102; autonomous\.reviewLink studio-box-1:18810 is kept/);
    // the same port given again changes nothing about the link
    extra({ reviewLink: "http://studio-box-1:9102" });
    r = p.setup(w, "--review-port", "9102");
    assert.equal(p.auto(w).reviewLink, "http://studio-box-1:9102");
    assert.doesNotMatch(r.stdout, /review port moved|named the old review port/);
    // --off then on: the block is gone, as before, so only what --off keeps comes back
    assert.equal(p.setup(w, "--off").status, 0);
    assert.equal(p.setup(w).status, 0);
    assert.equal(p.auto(w).reviewLink, undefined);
    assert.equal(p.auto(w).reviewPort, 9102);
  } finally { p.done(); }
});

// SPB-196
test("setup prunes the machine's list of folders that are gone, and leaves entries on a missing drive or share alone", () => {
  const p = parent();
  try {
    const list = path.join(p.lad, "mendix-agentic", "workspaces");
    fs.mkdirSync(list, { recursive: true });
    const entry = (name, workspace) => fs.writeFileSync(path.join(list, `${name}.json`), typeof workspace === "string" ? JSON.stringify({ workspace }) + "\n" : workspace);
    // a drive letter that isn't there on this machine
    const free = [..."ZYXWVUTSRQPONMLKJIHG"].find((l) => !fs.existsSync(`${l}:\\`));
    assert.ok(free, "a free drive letter");
    const deleted = p.ws("Deleted", { mcpPort: 7799 });
    fs.rmSync(deleted, { recursive: true, force: true });
    const alive = p.ws("Alive", { mcpPort: 7798 });
    entry("gone", deleted);
    entry("gonedeep", path.join(p.dir, "no", "such", "parent", "Ws"));
    entry("alive", alive);
    entry("drive", `${free}:\\Mendix\\Unplugged`);
    entry("share", "\\\\localhost\\no-such-share-spb196$\\Mendix\\Ws");
    entry("broken", "{ not json");
    entry("relative", JSON.stringify({ workspace: "Mendix\\Ws" }));
    const w = p.ws("Fresh", { mcpPort: 7790 });
    const r = p.setup(w);
    assert.equal(r.status, 0, r.stderr);
    const left = fs.readdirSync(list).filter((n) => n.endsWith(".json"));
    for (const n of ["gone.json", "gonedeep.json"]) assert.ok(!left.includes(n), `${n} is removed`);
    for (const n of ["alive.json", "drive.json", "share.json", "broken.json", "relative.json"]) assert.ok(left.includes(n), `${n} stays`);
    assert.equal(left.length, 6, "the five that stay and Fresh's own");
    assert.match(r.stdout, /this machine's workspace list: 2 entries for folders that are gone removed/);
    assert.ok(!fs.existsSync(path.join(list, "setup.lock")), "the lock is released");
    // nothing left to remove: no line
    const again = p.setup(w);
    assert.equal(again.status, 0, again.stderr);
    assert.doesNotMatch(again.stdout, /workspace list/);
  } finally { p.done(); }
});

// SPB-207: autonomous/SKILL.md describes the lock as lockMachine does it: a lock over a minute old is taken over at
// once, and only a younger one is waited for, up to 30 s (here the wait is cut short; the minute is the real default)
test("the setup lock as autonomous/SKILL.md describes it: an old one taken over at once, a younger one waited for up to 30 s", async () => {
  const skill = fs.readFileSync(path.join(path.dirname(SETUP), "..", "SKILL.md"), "utf8").replace(/\r?\n/g, " ");
  assert.doesNotMatch(skill, /killed mid-run leaves its lock, so the next setup waits 30 s/);
  assert.match(skill, /waits up to 30 s for the one holding the lock, then runs without it/);
  assert.match(skill, /A running setup keeps its lock's time fresh between its steps, so a lock over a minute old is almost always a setup that was killed mid-run, and the next setup takes it over at once \(the exception: a single step that takes over a minute, such as reading one folder on a share that doesn't answer, can let another setup take a live setup's lock\)/);
  assert.doesNotMatch(fs.readFileSync(path.join(path.dirname(SETUP), "setup-ids.mjs"), "utf8"), /really is a setup that died/);
  const ids = await import(pathToFileURL(path.join(path.dirname(SETUP), "setup-ids.mjs")).href);
  const p = parent();
  try {
    const lockFile = path.join(p.lad, "mendix-agentic", "workspaces", "setup.lock");
    fs.mkdirSync(path.dirname(lockFile), { recursive: true });
    const aged = (s) => { fs.writeFileSync(lockFile, "1 dead\n"); const t = new Date(Date.now() - s * 1000); fs.utimesSync(lockFile, t, t); };
    // 61 s old, with the default staleMs: taken over at once, well inside the wait
    aged(61);
    let t0 = Date.now();
    const taken = ids.lockMachine(p.lad, { waitMs: 3000 });
    assert.equal(taken.why, null);
    assert.ok(Date.now() - t0 < 1500, `took ${Date.now() - t0} ms`);
    taken.release();
    // 30 s old: waited for (the whole wait), then run without, with the reason
    aged(30);
    t0 = Date.now();
    const waited = ids.lockMachine(p.lad, { waitMs: 400 });
    assert.ok(Date.now() - t0 >= 400, `waited ${Date.now() - t0} ms`);
    assert.match(waited.why, /another setup has held .*setup\.lock for over 0 s/);
    assert.equal(fs.readFileSync(lockFile, "utf8"), "1 dead\n", "the younger lock is left alone");
    // the defaults are the ones the doc names: 30 s and a minute
    assert.match(fs.readFileSync(path.join(path.dirname(SETUP), "setup-ids.mjs"), "utf8"), /export function lockMachine\(localAppData = process\.env\.LOCALAPPDATA, \{ waitMs = 30000, staleMs = 60000 \} = \{\}\)/);
  } finally { p.done(); }
});

// SPB-196/207 review: a running setup keeps its lock's time fresh through its long steps (each workspace it reads, each
// list entry it prunes), so a lock over a minute old is almost always a setup that died; refresh never touches a lock that
// was taken over
test("the setup lock: refresh keeps a held lock from going stale, and leaves a taken-over one alone; the long steps tick", async () => {
  const ids = await import(pathToFileURL(path.join(path.dirname(SETUP), "setup-ids.mjs")).href);
  const p = parent();
  try {
    const lockFile = path.join(p.lad, "mendix-agentic", "workspaces", "setup.lock");
    const back = (s) => { const t = new Date(Date.now() - s * 1000); fs.utimesSync(lockFile, t, t); };
    const a = ids.lockMachine(p.lad);
    assert.equal(a.why, null);
    assert.equal(typeof a.refresh, "function");
    // a long step later: two minutes on the clock, then a refresh
    back(120);
    a.refresh();
    assert.ok(Date.now() - fs.statSync(lockFile).mtimeMs < 5000, "refreshed to now");
    assert.match(ids.lockMachine(p.lad, { waitMs: 200 }).why, /another setup has held/, "a fresh lock isn't taken over");
    // taken over after all (a setup that really stopped): its refresh leaves the new owner's lock as it is
    back(120);
    const b = ids.lockMachine(p.lad, { waitMs: 1000 });
    assert.equal(b.why, null);
    back(10);
    const before = fs.statSync(lockFile).mtimeMs;
    a.refresh();
    assert.equal(fs.statSync(lockFile).mtimeMs, before, "a's refresh left b's lock");
    b.release();
    a.release();
    // a refresh without the lock does nothing
    ids.lockMachine("relative\\path").refresh();
    // the long steps call tick once per folder and per entry
    const list = path.join(p.lad, "mendix-agentic", "workspaces");
    for (const n of ["a", "b", "c"]) fs.writeFileSync(path.join(list, `${n}.json`), JSON.stringify({ workspace: path.join(p.dir, "gone", n) }));
    let ticks = 0;
    assert.equal(ids.pruneWorkspaces(p.lad, { tick: () => ticks++ }).length, 3);
    assert.equal(ticks, 3);
    for (const n of ["a", "b"]) { const w = p.ws(n, { mcpPort: 7700 + n.charCodeAt(0) }); ids.listWorkspace(w, p.lad); }
    ticks = 0;
    ids.otherWorkspaces(path.join(p.dir, "a"), p.lad, { tick: () => ticks++ });
    assert.ok(ticks >= 3, `ticked ${ticks} times`);
  } finally { p.done(); }
});

// SPB-196 review 2: on Windows, creating setup.lock while another setup deletes it fails with EPERM for a moment; that is
// retried within the wait, not taken as a reason to run without the lock
test("the setup lock: EPERM, EBUSY or EACCES while creating it is retried within the wait; one that lasts is said", async () => {
  const ids = await import(pathToFileURL(path.join(path.dirname(SETUP), "setup-ids.mjs")).href);
  const p = parent();
  const real = fs.writeFileSync;
  try {
    const lockFile = path.join(p.lad, "mendix-agentic", "workspaces", "setup.lock");
    // a few failures as the lock changes hands, then it is free
    let fails = 0;
    const flaky = mock.method(fs, "writeFileSync", function (file, ...rest) {
      if (String(file) === lockFile && fails < 5) { fails++; throw Object.assign(new Error(`${["EPERM", "EBUSY", "EACCES"][fails % 3]}: operation not permitted, open '${file}'`), { code: ["EPERM", "EBUSY", "EACCES"][fails % 3] }); }
      return real.call(this, file, ...rest);
    });
    const got = ids.lockMachine(p.lad, { waitMs: 3000 });
    flaky.mock.restore();
    assert.equal(fails, 5);
    assert.equal(got.why, null, got.why);
    assert.equal(fs.existsSync(lockFile), true);
    got.release();
    // one that never clears: run without the lock when the wait is up, saying why
    const stuck = mock.method(fs, "writeFileSync", function (file, ...rest) {
      if (String(file) === lockFile) throw Object.assign(new Error("EPERM: operation not permitted"), { code: "EPERM" });
      return real.call(this, file, ...rest);
    });
    const t0 = Date.now();
    const none = ids.lockMachine(p.lad, { waitMs: 300 });
    stuck.mock.restore();
    assert.ok(Date.now() - t0 >= 300, "it waited");
    assert.match(none.why, /couldn't create .*setup\.lock within 0 s \(EPERM: /);
  } finally { fs.writeFileSync = real; p.done(); }
});
