// The suite's one settings reader (lib/settings.mjs, SPB-109): its defaults, an existing project's file with
// nothing new set, the choices that became opt-in (backup, naming), the workflow's steps and skips, and the
// safety floor, which no project setting can switch off except the named ones.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const HOOKS = path.join(PLUGIN, "hooks");
const S = await import(pathToFileURL(path.join(PLUGIN, "lib", "settings.mjs")).href);
const { loadProject } = await import(pathToFileURL(path.join(HOOKS, "lib.mjs")).href);
const { readProject } = await import(pathToFileURL(path.join(PLUGIN, "skills", "studio-pro-authoring", "scripts", "lib", "workspace.mjs")).href);

const git = (cwd, ...a) => execFileSync("git", ["-C", cwd, ...a], { encoding: "utf8" }).trim();
function run(hook, event, env = {}) {
  const r = spawnSync("node", [path.join(HOOKS, hook)], { input: JSON.stringify(event), encoding: "utf8", env: { ...process.env, ...env } });
  assert.equal(r.status, 0, `${hook} exited ${r.status}: ${r.stderr}`);
  return r.stdout ? (r.stdout.trim().startsWith("{") ? JSON.parse(r.stdout) : r.stdout) : null;
}
const decision = (out) => out && out.hookSpecificOutput && out.hookSpecificOutput.permissionDecision;
const write = (tool, input) => ({ hook_event_name: "PreToolUse", tool_name: `mcp__mendix__${tool}`, tool_input: input });
const badFlow = write("ped_create_document", { documents: [{ documentType: "Microflows$Microflow", moduleName: "Main", documentName: "SaveOrder", documentContent: {} }] });

// A workspace with a Mendix checkout at main/ (the default), as git repos, and the given settings.
function workspace(settings, { checkout = "main" } = {}) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-settings-"));
  git(ws, "init", "-q", "-b", "main");
  git(ws, "config", "user.email", "t@example.com");
  git(ws, "config", "user.name", "Test");
  fs.writeFileSync(path.join(ws, ".gitignore"), `${checkout}/\n.claude/state/\n`);
  const app = path.join(ws, checkout);
  fs.mkdirSync(app);
  git(app, "init", "-q", "-b", "main");
  git(app, "config", "user.email", "t@example.com");
  git(app, "config", "user.name", "Test");
  fs.writeFileSync(path.join(app, "Demo.mpr"), "index");
  git(app, "add", "-A");
  git(app, "commit", "-q", "-m", "init");
  fs.mkdirSync(path.join(ws, ".claude"));
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify(settings, null, 2));
  return { ws, app, env: { CLAUDE_PROJECT_DIR: ws }, done: () => fs.rmSync(ws, { recursive: true, force: true }) };
}

test("settings: an empty file gets every approved default", () => {
  const s = S.normalize({}, null, { home: "H" });
  const want = {
    checkout: "main", localAppUrl: "http://localhost:8080", allowRunApp: false, reservedPorts: [],
    "workflow.rules": ["CLAUDE.md"], "workflow.skip": [], "workflow.tests": null, "workflow.roleScreens": false,
    "review.pickLevel": "after the build", "review.planCritic": true,
    "naming.rules": null, "lint.enabled": false, "lint.register": "docs/lint-register.md",
    "backup.autoPush": false, "tests.unitFolder": null,
    "jira.site": "", "jira.project": "", "jira.server": "atlassian",
    "commits.ticketKey": true, "outward.forbid": [], "outward.label": "AI Generated Summary",
    "cloud.environments.dev": "Development", "cloud.environments.production": null, "cloud.proofOnDev": false,
    "screenDemo.dir": path.join("H", "Desktop", "artifacts", "recordings"),
    "screenDemo.target": "app", "screenDemo.deployed.url": null,
    "screenDemo.deployed.signInPath": "/login.html", "screenDemo.deployed.usernameField": "#usernameInput",
    "screenDemo.deployed.passwordField": "#passwordInput", "screenDemo.deployed.signInButton": "#loginButton",
    "screenDemo.deployed.passwordEnv": "MX_DEV_PASSWORD", "screenDemo.deployed.changeAccounts": [],
    "preflight.enabled": true, "preflight.whenBehind": "stop", "identity.modules": [], "identity.marker": null,
    studioProInstall: null,
  };
  for (const [field, value] of Object.entries(want)) assert.deepEqual(S.getPath(s, field), value, field);
  // retired with the mirror (SPB-265): no default is filled in for any of them
  for (const gone of ["workflow.mirror", "workflow.steps", "mirror", "screenDemo.mirrorPort", "screenDemo.dev", "gate1"]) assert.equal(S.getPath(s, gone), undefined, gone);
  assert.equal(s.mirrorDir, undefined);
  assert.deepEqual(s.retired, []);
  // jira.board left the list (SPB-125): no default is filled in, and a file that still sets it is no problem
  assert.equal(S.getPath(s, "jira.board"), undefined);
  assert.deepEqual(S.normalize({ jira: { board: "42" } }, null).problems, []);
  assert.deepEqual(s.problems, []);
  assert.deepEqual(S.steps(s).map((x) => `${x.key}=${x.name}=${x.skill}`), [
    "understand=Gate 1=gate-1-understand", "plan=Gate 2=gate-2-plan", "build=Gate 3=gate-3-build",
    "review=Gate 4=gate-4-review", "prove=Gate 5=gate-5-prove", "summary=Gate 6=gate-6-summary",
  ]);
  assert.deepEqual(S.sessionNotes(s), []);
});

test("SPB-267: six gates, every gate's skill exists, and only the plan stop can be left out", () => {
  assert.equal(S.STEPS.length, 6);
  for (const st of S.STEPS) assert.ok(fs.existsSync(path.join(PLUGIN, "skills", st.skill, "SKILL.md")), st.skill);
  for (const gone of ["gate-3-mirror", "gate-4-build", "gate-5-review", "gate-6-verify", "gate-7-summary"]) {
    assert.ok(!fs.existsSync(path.join(PLUGIN, "skills", gone)), `${gone} is gone`);
  }
  assert.deepEqual(S.SKIPPABLE, ["plan"]);
  // the skill's own name matches its folder
  for (const st of S.STEPS) assert.match(fs.readFileSync(path.join(PLUGIN, "skills", st.skill, "SKILL.md"), "utf8"), new RegExp(`^---\\r?\\nname: ${st.skill}\\r?\\n`));
});

test("SPB-267: the steps command prints the six gates, the same in every project", () => {
  const w = workspace({ name: "Demo", workflow: { skip: ["plan"], steps: { build: "Build it", plan: "Gate 1" } } });
  try {
    const steps = JSON.parse(execFileSync("node", [path.join(PLUGIN, "lib", "settings.mjs"), "--workspace", w.ws, "steps"], { encoding: "utf8" }));
    assert.deepEqual(steps.map((x) => `${x.name} ${x.key}${x.skipped ? " (skipped)" : ""}`), [
      "Gate 1 understand", "Gate 2 plan (skipped)", "Gate 3 build", "Gate 4 review", "Gate 5 prove", "Gate 6 summary",
    ]);
  } finally { w.done(); }
});

test("SPB-267: retired settings never fail a file; each is named with what to do", () => {
  // Titan Time's and WebCoQuote's files as they stood before the mirror was retired (2026-11-13)
  const old = {
    name: "Old", checkout: "main",
    workflow: { rules: ["main/CLAUDE.md"], mirror: "ui", skip: ["plan", "mirror"], steps: { plan: "Gate 1", mirror: "Gate 2", build: "Gate 3", review: "Gate 4", verify: "Gate 5", summary: "Gate 6" } },
    mirror: { nightly: true, nightlyTime: "03:00", stylingFastLane: false, mendixInstall: "D:/Mendix/11.12.2", modules: ["Main"] },
    gate1: { output: "page" },
    screenDemo: { target: "mirror", mirrorPort: 5174 },
  };
  const s = S.normalize(old, null);
  assert.deepEqual(s.problems, [], s.problems.join("\n"));
  assert.deepEqual(s.workflow.skip, ["plan"]); // "mirror" read past
  assert.equal(s.workflow.mirror, undefined);
  assert.equal(s.workflow.steps, undefined);
  assert.equal(s.mirror, undefined);
  assert.equal(s.gate1, undefined);
  assert.equal(s.screenDemo.target, "app"); // the retired "mirror" is read as the local app
  assert.equal(s.screenDemo.mirrorPort, undefined);
  assert.equal(s.studioProInstall, "D:/Mendix/11.12.2"); // moved, still read
  assert.deepEqual(S.steps(s).map((x) => x.name), ["Gate 1", "Gate 2", "Gate 3", "Gate 4", "Gate 5", "Gate 6"]);
  const keys = s.retired.map((r) => `${r.action} ${r.key}`);
  for (const k of ["delete workflow.mirror", "delete workflow.steps", "delete gate1.output", "delete screenDemo.mirrorPort",
    "delete mirror.nightly", "delete mirror.nightlyTime", "delete mirror.stylingFastLane", "delete mirror.modules",
    "rename mirror.mendixInstall", "change workflow.skip", "change screenDemo.target"]) assert.ok(keys.includes(k), `${k} in ${keys.join(", ")}`);
  assert.equal(s.retired.find((r) => r.key === "mirror.mendixInstall").to, "studioProInstall");
  assert.ok(S.sessionNotes(s).some((l) => /retired or renamed/.test(l) && /delete "workflow\.steps"/.test(l)), S.sessionNotes(s).join("\n"));
  // the raw file is kept as written
  assert.deepEqual(s.raw, old);
});

test("SPB-267: the workspace doctor warns with the exact retired keys, and is quiet on a clean file", async () => {
  const { doctor } = await import(pathToFileURL(path.join(PLUGIN, "skills", "studio-pro-authoring", "scripts", "workspace-doctor.mjs")).href);
  const w = workspace({ name: "Demo", mcpPort: 7796, workflow: { mirror: "ui", steps: { plan: "Gate 1" } }, mirror: { nightly: true, mendixInstall: "D:/x" }, gate1: { output: "page" }, screenDemo: { target: "dev", dev: { url: "https://demo-dev.mendixcloud.com" } } });
  try {
    const r = doctor(w.ws, readProject(w.ws));
    const warns = r.lines.filter((l) => l.includes("WARN") && l.includes("mendix-project.json:"));
    for (const want of ['delete "workflow.mirror"', 'delete "workflow.steps"', 'delete "mirror.nightly"', 'move "mirror.mendixInstall" to "studioProInstall"',
      'delete "gate1.output"', 'change "screenDemo.target" from "dev" to "deployed"', 'rename "screenDemo.dev" to "screenDemo.deployed"']) {
      assert.ok(warns.some((l) => l.includes(want)), `${want} in:\n${r.lines.join("\n")}`);
    }
    assert.ok(r.bad >= warns.length);
    assert.ok(!r.lines.some((l) => /== mirror ==/.test(l)));
  } finally { w.done(); }
  const c = workspace({ name: "Demo", mcpPort: 7796 });
  try {
    const r = doctor(c.ws, readProject(c.ws));
    assert.ok(r.lines.some((l) => /ok\s+no retired or renamed settings/.test(l)), r.lines.join("\n"));
    assert.ok(!r.lines.some((l) => /WARN .*mendix-project\.json:/.test(l)));
  } finally { c.done(); }
});

test("SPB-283: git.freeRepos is retired with the git guard: dropped, named for deletion, never a problem", () => {
  const s = S.normalize({ name: "Demo", git: { freeRepos: ["tests"] } }, null);
  assert.deepEqual(s.problems, []);
  assert.equal(s.git, undefined);
  const r = s.retired.find((x) => x.key === "git.freeRepos");
  assert.ok(r && r.action === "delete" && /delete "git\.freeRepos": the git guard was removed/.test(r.line), JSON.stringify(s.retired));
  assert.deepEqual(s.raw.git, { freeRepos: ["tests"] });
});

test("SPB-267: screenDemo.dev is read as screenDemo.deployed, and target dev as deployed", () => {
  const s = S.normalize({ screenDemo: { target: "dev", dev: { url: "https://demo-dev.mendixcloud.com", changeAccounts: ["tester"] } } }, null);
  assert.deepEqual(s.problems, []);
  assert.equal(s.screenDemo.target, "deployed");
  assert.equal(s.screenDemo.deployed.url, "https://demo-dev.mendixcloud.com");
  assert.deepEqual(s.screenDemo.deployed.changeAccounts, ["tester"]);
  assert.equal(s.screenDemo.deployed.signInPath, "/login.html");
  assert.equal(s.screenDemo.dev, undefined);
  // the new name wins when a file has both
  const both = S.normalize({ screenDemo: { dev: { url: "https://old-dev.mendixcloud.com" }, deployed: { url: "https://new-test.mendixcloud.com" } } }, null);
  assert.equal(both.screenDemo.deployed.url, "https://new-test.mendixcloud.com");
  // a value of neither kind still falls back with a problem
  const bad = S.normalize({ screenDemo: { target: "production" } }, null);
  assert.equal(bad.screenDemo.target, "app");
  assert.ok(bad.problems.some((p) => /screenDemo\.target .* must be "app" or "deployed"/.test(p)), bad.problems.join("\n"));
});

test("settings: an existing project's file with nothing new set keeps its values and gets the defaults", () => {
  // Brookfield's file as it stands (2026-11-03), and Titan Time's (its own steps, a hands-off run)
  const brookfield = { suite: "1.1.0", _comment: "x", name: "Brookfield Timesheet ISV", checkout: "main", mpr: "App.mpr", mcpPort: 7795, studioProVersion: "11.12.6", allowRunApp: true, jira: { site: "", project: "" } };
  const b = S.normalize(brookfield, null);
  assert.equal(b.name, "Brookfield Timesheet ISV");
  assert.equal(b.mcpPort, 7795);
  assert.equal(b.allowRunApp, true);
  assert.equal(b.suite, "1.1.0");
  assert.equal(b.backup.autoPush, false); // new, so off until the project turns it on
  assert.equal(b.naming.rules, null);
  assert.equal(b.jira.server, "atlassian");
  assert.deepEqual(b.problems, []);
  assert.deepEqual(b.raw, brookfield);

  const titan = { name: "Titan Time", checkout: "main", mpr: "Titan Timee.mpr", mcpPort: 7782, studioProVersion: "11.12.2",
    workflow: { rules: ["main/CLAUDE.md"], tests: "tests", roleScreens: false },
    autonomous: { app: "titan-time", reviewPort: 8811, modelPort: 8782, commitVia: "studio-pro", loadPlugin: true, runConfiguration: "Configuration" }, localAppUrl: "http://localhost:8081" };
  const t = S.normalize(titan, null);
  assert.deepEqual(t.workflow.rules, ["main/CLAUDE.md"]);
  assert.deepEqual(t.workflow.skip, []);
  assert.equal(t.localAppUrl, "http://localhost:8081");
  assert.deepEqual(t.problems, []);
  assert.deepEqual(t.retired, []);
  assert.deepEqual(S.floorExceptions(t).map((x) => x.field), ["autonomous.commitVia"]);
  assert.deepEqual(S.sessionNotes(t), []);
});

test("settings: a value of the wrong kind is reported and falls back to its default", () => {
  const s = S.normalize({ backup: { autoPush: "yes" }, workflow: { skip: ["review"] }, preflight: { whenBehind: "never" }, mcpPort: "7782" }, null);
  assert.equal(s.backup.autoPush, false);
  assert.deepEqual(s.workflow.skip, []);
  assert.equal(s.preflight.whenBehind, "stop");
  assert.equal(s.mcpPort, null);
  assert.equal(s.problems.length, 4);
  assert.ok(s.problems.some((p) => /workflow\.skip .* must be a list of plan;/.test(p)), s.problems.join("\n"));
  assert.ok(S.sessionNotes(s).some((l) => /backup\.autoPush/.test(l)));
});

test("settings: a block given as something else is reported, not silently replaced", () => {
  const s = S.normalize({ backup: true, naming: "starter", identity: ["Main"], cloud: { environments: "Prod" } }, null);
  assert.equal(s.backup.autoPush, false);
  assert.equal(s.naming.rules, null);
  for (const parent of ["backup", "naming", "identity", "cloud.environments"]) {
    assert.ok(s.problems.some((p) => p.startsWith(`${parent} in `) && /must be a block/.test(p)), `${parent}: ${s.problems.join(" | ")}`);
  }
  assert.equal(s.problems.length, 4); // once per parent, not once per field under it
  // a hands-off run refuses rather than run on a setting it couldn't read
  const w = workspace({ name: "Demo", backup: true, autonomous: { app: "demo", reviewPort: 8810, modelPort: 8798 } });
  try {
    const r = spawnSync("node", [path.join(PLUGIN, "skills", "autonomous", "scripts", "config.mjs")], { encoding: "utf8", env: { ...process.env, MENDIX_WORKSPACE: w.ws } });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /REFUSED: backup in .* must be a block/);
  } finally { w.done(); }
});

test("naming: with no rule set named, a badly named write still gets its ledger entry and restore point", () => {
  const w = workspace({ name: "Demo" });
  try {
    run("before-write.mjs", badFlow, w.env);
    const ledger = JSON.parse(fs.readFileSync(path.join(w.ws, ".claude", "state", "ledger.json"), "utf8"));
    assert.deepEqual(Object.keys(ledger.pending), ["main.saveorder"]);
    assert.match(fs.readFileSync(path.join(w.ws, ".claude", "state", "checkpoints.log"), "utf8"), /ped_create_document/);
  } finally { w.done(); }
});

test("settings: the hooks and the hands-off runner agree the checkout is main by default", () => {
  const w = workspace({ name: "Demo", mcpPort: 7796, studioProVersion: "11.12.6", autonomous: { app: "demo", reviewPort: 8810, modelPort: 8798 } });
  try {
    assert.equal(loadProject(w.ws).checkoutDir, path.join(w.ws, "main"));
    const out = execFileSync("node", [path.join(PLUGIN, "skills", "autonomous", "scripts", "config.mjs")], { encoding: "utf8", env: { ...process.env, MENDIX_WORKSPACE: w.ws } });
    const cfg = JSON.parse(out);
    assert.equal(cfg.checkout, path.join(w.ws, "main"));
    assert.equal(cfg.mpr, path.join(w.ws, "main", "Demo.mpr"));
    assert.equal(cfg.roleScreens, false); // the approved default for an existing project
    assert.equal(readProject(w.ws).checkoutDir, path.join(w.ws, "main"));
  } finally { w.done(); }
});
test("SPB-267: a hands-off run refuses while retired settings are left in the file", () => {
  const w = workspace({ name: "Demo", mcpPort: 7796, studioProVersion: "11.12.6", workflow: { mirror: "ui", steps: { plan: "Gate 1" } }, autonomous: { app: "demo", reviewPort: 8810, modelPort: 8798 } });
  try {
    const r = spawnSync("node", [path.join(PLUGIN, "skills", "autonomous", "scripts", "config.mjs")], { encoding: "utf8", env: { ...process.env, MENDIX_WORKSPACE: w.ws } });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /REFUSED: .*retired or renamed.*delete "workflow\.mirror".*delete "workflow\.steps"/);
  } finally { w.done(); }
});

test("settings: nothing else in the suite parses the settings file itself", () => {
  // The two scripts that rewrite the file (switching hands-off runs on, recording the suite version) read it
  // as written so they can keep it as written; everything else goes through lib/settings.mjs.
  const WRITERS = new Set(["skills/autonomous/scripts/setup.mjs", "skills/upgrade-suite/scripts/upgrade.mjs"]);
  const offenders = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      const rel = path.relative(PLUGIN, p).replace(/\\/g, "/");
      if (e.isDirectory()) { if (!["test", "node_modules", "lib"].includes(rel)) walk(p); continue; }
      if (!/\.(mjs|js)$/.test(e.name) || WRITERS.has(rel)) continue;
      const lines = fs.readFileSync(p, "utf8").split("\n");
      // a read on the line that names the file, or a later read of a variable that holds its path
      const held = [];
      lines.forEach((l, i) => {
        if (!/mendix-project\.json/.test(l)) return;
        if (/(JSON\.parse|readFileSync|readJson)\(/.test(l)) offenders.push(`${rel}:${i + 1}`);
        const m = l.match(/(?:const|let|var)\s+(\w+)\s*=/);
        if (m) held.push(m[1]);
      });
      lines.forEach((l, i) => {
        for (const v of held) if (new RegExp(`(readFileSync|readJson|JSON\\.parse)\\(\\s*${v}\\b`).test(l)) offenders.push(`${rel}:${i + 1}`);
      });
    }
  };
  walk(PLUGIN);
  assert.deepEqual(offenders, []);
});

test("backup: the workspace is pushed only when backup.autoPush is on", () => {
  const w = workspace({ name: "Demo" });
  try {
    const remote = fs.mkdtempSync(path.join(os.tmpdir(), "mx-remote-"));
    git(remote, "init", "-q", "--bare");
    git(w.ws, "remote", "add", "origin", remote);
    fs.writeFileSync(path.join(w.ws, "notes.md"), "x");
    assert.equal(run("auto-push.mjs", { hook_event_name: "Stop" }, w.env), null);
    assert.match(git(w.ws, "status", "--porcelain"), /notes\.md/); // nothing committed

    const file = path.join(w.ws, ".claude", "mendix-project.json");
    fs.writeFileSync(file, JSON.stringify({ name: "Demo", backup: { autoPush: true } }));
    run("auto-push.mjs", { hook_event_name: "Stop" }, w.env);
    assert.equal(git(w.ws, "status", "--porcelain"), "");
    assert.match(git(remote, "log", "--oneline", "-1", "main"), /\S/);
    fs.rmSync(remote, { recursive: true, force: true });
  } finally { w.done(); }
});

test("naming: the check applies only the rule set naming.rules names", () => {
  const w = workspace({ name: "Demo" });
  const file = path.join(w.ws, ".claude", "mendix-project.json");
  try {
    assert.equal(run("naming-check.mjs", badFlow, w.env), null); // none named: no check
    fs.writeFileSync(file, JSON.stringify({ name: "Demo", naming: { rules: "starter" } }));
    const out = run("naming-check.mjs", badFlow, w.env);
    assert.equal(decision(out), "deny");
    assert.match(out.hookSpecificOutput.permissionDecisionReason, /starter's naming rules/);
    // a project's own rule set, relative to the workspace
    fs.writeFileSync(path.join(w.ws, "names.json"), JSON.stringify({ rules: [{ id: "OWN-1", hook: true, target: "microflow", requirePrefix: ["SaveOrder"], message: "own rule" }] }));
    fs.writeFileSync(file, JSON.stringify({ name: "Demo", naming: { rules: "names.json" } }));
    assert.equal(run("naming-check.mjs", badFlow, w.env), null);
    const own = run("naming-check.mjs", write("ped_create_document", { documents: [{ documentType: "Microflows$Microflow", moduleName: "Main", documentName: "ACT_Save", documentContent: {} }] }), w.env);
    assert.equal(decision(own), "deny");
    assert.match(own.hookSpecificOutput.permissionDecisionReason, /OWN-1.*names\.json|names\.json[\s\S]*OWN-1/);
  } finally { w.done(); }
});

test("workflow: a project that skips the plan stop is told so at session start, in the suite's gate numbers", () => {
  const w = workspace({ name: "Demo", workflow: { skip: ["plan"] } });
  try {
    const out = run("session-start.mjs", { hook_event_name: "SessionStart", source: "startup" }, w.env);
    assert.match(out, /leaves out the plan stop .*Gate 1's approval is the go-ahead.*straight on to Gate 3/);
    assert.doesNotMatch(out, /mirror/i);
  } finally { w.done(); }
  // a project that still renames steps (retired): session start uses the suite's numbers and names what to delete
  const v = workspace({ name: "Demo", workflow: { skip: ["mirror"], steps: { mirror: "Mock-up", build: "Build it" } } });
  try {
    const out = run("session-start.mjs", { hook_event_name: "SessionStart", source: "startup" }, v.env);
    assert.doesNotMatch(out, /Build it|Mock-up \(|This project's workflow/);
    assert.match(out, /delete "workflow\.steps"/);
    assert.match(out, /remove "mirror" from "workflow\.skip"/);
  } finally { v.done(); }
});

test("safety floor: no project setting turns a floor check off, except the named ones", async () => {
  // Every approved setting at its loosest, plus settings a project might invent to switch the floor off.
  const loosest = {
    name: "Demo", allowRunApp: true, backup: { autoPush: true }, naming: { rules: null }, lint: { enabled: false },
    workflow: { rules: ["CLAUDE.md"], skip: ["plan"], roleScreens: false },
    review: { pickLevel: "plan", planCritic: false }, preflight: { enabled: true, whenBehind: "warn" },
    commits: { ticketKey: false }, outward: { forbid: [] },
    safety: { off: true }, floor: false, guard: { git: false }, errorGate: false, restorePoint: false, reviewers: { canWrite: true },
    git: { allowDestructive: true }, autonomous: undefined,
  };
  const w = workspace(loosest);
  try {
    assert.deepEqual(S.floorExceptions(loadProject(w.ws)), []);
    // destructive git: Claude Code's own ask rules (SPB-283, SPB-286), which no mendix-project.json setting reaches;
    // the floor names the list and has no exception
    const D = await import("../lib/git-ask.mjs");
    const git = S.FLOOR.find((f) => f.id === "git");
    assert.ok(git && git.rules === "lib/git-ask.mjs" && git.exceptions.length === 0 && D.ASK_RULES.length === 12);
    // commit or push over the Studio Pro connection
    const h = (name) => ({ hook_event_name: "PreToolUse", tool_name: "mcp__mendix__execute_handler", tool_input: { name, payload: {} } });
    assert.equal(decision(run("guard-handlers.mjs", h("vc_commit"), w.env)), "deny");
    assert.equal(decision(run("guard-handlers.mjs", h("vc_push"), w.env)), "deny");
    // a restore point before the write, and the error gate after it
    run("before-write.mjs", write("ped_create_document", { documents: [{ documentType: "Microflows$Microflow", moduleName: "Main", documentName: "ACT_Save" }] }), w.env);
    assert.match(fs.readFileSync(path.join(w.ws, ".claude", "state", "checkpoints.log"), "utf8"), /ped_create_document/);
    assert.equal(run("error-gate.mjs", { hook_event_name: "Stop", stop_hook_active: false }, w.env).decision, "block");
    // review agents can't write
    const rev = { hook_event_name: "PreToolUse", tool_name: "Write", agent_type: "mendix-agentic:model-reviewer", tool_input: { file_path: path.join(w.ws, "CLAUDE.md"), content: "x" } };
    assert.equal(decision(run("guard-reviewers.mjs", rev, w.env)), "deny");
  } finally { w.done(); }

  // The Studio Pro commit exception is for a hands-off run's own commit route: in a session, Claude still
  // can't commit or push over the connection.
  const v = workspace({ name: "Demo", autonomous: { app: "demo", reviewPort: 8810, modelPort: 8798, commitVia: "studio-pro" } });
  try {
    assert.deepEqual(S.floorExceptions(loadProject(v.ws)).map((x) => x.field), ["autonomous.commitVia"]);
    const h = (name) => ({ hook_event_name: "PreToolUse", tool_name: "mcp__mendix__execute_handler", tool_input: { name, payload: {} } });
    assert.equal(decision(run("guard-handlers.mjs", h("vc_commit"), v.env)), "deny");
    assert.equal(decision(run("guard-handlers.mjs", h("vc_push"), v.env)), "deny");
  } finally { v.done(); }

  // The named exceptions are exactly two, and each is reported when it is in effect.
  assert.deepEqual(S.FLOOR.flatMap((f) => f.exceptions.map((x) => x.field)), ["autonomous.commitVia", "preflight.enabled"]);
  const off = S.normalize({ preflight: { enabled: false } }, null);
  assert.deepEqual(S.floorExceptions(off).map((x) => x.floor), ["first-write"]);
  assert.ok(S.sessionNotes(off).some((l) => /switches off the first-write checks/.test(l)));
});

test("core: the rules order and the safety floor are in the suite's core instructions, under 5,000 characters", () => {
  const core = fs.readFileSync(path.join(PLUGIN, "core.md"), "utf8");
  assert.ok(core.length < 5000, `core.md is ${core.length} characters`);
  assert.match(core, /## Which rules win/);
  assert.match(core, /What Josh says in the session[\s\S]*workflow\.rules[\s\S]*project's settings[\s\S]*suite's defaults/);
  assert.match(core, /## The safety floor/);
  for (const f of S.FLOOR) for (const x of f.exceptions) assert.ok(core.includes(x.field), `core.md names ${x.field}`);
  for (const phrase of ["Destructive git", "restore point", "error check", "Review agents can't write", "Studio Pro connection", "first model write"]) {
    assert.ok(core.includes(phrase), phrase);
  }
});
