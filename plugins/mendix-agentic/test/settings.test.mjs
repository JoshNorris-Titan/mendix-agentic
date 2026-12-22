// The suite's one settings reader (lib/settings.mjs): its defaults, an existing project's file with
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
    "naming.rules": null, "lint.enabled": false, "lint.register": "docs/lint-register.md",
    "backup.autoPush": false, "tests.unitFolder": null,
    "jira.site": "", "jira.project": "", "jira.server": "atlassian", "jira.postComments": true,
    "outward.forbid": [], "cloud.proofOnDev": false,
    "screenDemo.target": "app", "screenDemo.deployed.url": null, "screenDemo.deployed.changeAccounts": [],
    "screenDemo.hide": [], "screenDemo.mask": {},
    "identity.modules": [], "identity.marker": null, trustWorkspace: true,
  };
  // SPB-009: settings no project set are fixed now, so the reader fills in nothing for them
  for (const gone of ["studioProInstall", "review.pickLevel", "review.planCritic", "jira.todo", "nextTask.list", "commits.ticketKey",
    "outward.label", "cloud.environments.dev", "cloud.environments.production", "cloud.logEnvironment", "screenDemo.dir",
    "screenDemo.deployed.signInPath", "screenDemo.deployed.usernameField", "screenDemo.deployed.passwordField",
    "screenDemo.deployed.signInButton", "screenDemo.deployed.passwordEnv", "preflight.enabled", "preflight.whenBehind",
    "branch", "launch.args", "launch.minFreeRamGB", "launch.onSessionStart"]) assert.equal(S.getPath(s, gone), undefined, gone);
  for (const [field, value] of Object.entries(want)) assert.deepEqual(S.getPath(s, field), value, field);
  // jira.board left the list: no default is filled in, and a file that still sets it is no problem
  assert.equal(S.getPath(s, "jira.board"), undefined);
  assert.deepEqual(S.normalize({ jira: { board: "42" } }, null).problems, []);
  assert.deepEqual(s.problems, []);
  assert.deepEqual(S.steps(s).map((x) => `${x.key}=${x.name}=${x.skill}`), [
    "understand=Project Manager=project-manager", "design=UI/UX Designer=ui-ux-designer", "plan=Solution Architect=solution-architect", "build=Developer=developer",
    "review=Code Reviewer=code-reviewer", "prove=QA Tester=qa-tester", "summary=Release Manager=release-manager",
  ]);
  assert.deepEqual(S.sessionNotes(s), []);
});

test("seven roles, every role's skill exists, and only the plan stop can be left out", () => {
  assert.equal(S.STEPS.length, 7);
  for (const st of S.STEPS) assert.ok(fs.existsSync(path.join(PLUGIN, "skills", st.skill, "SKILL.md")), st.skill);
  for (const gone of ["gate-1-understand", "gate-2-plan", "gate-3-build", "gate-4-review", "gate-5-prove", "gate-6-summary", "gate-3-mirror", "gate-4-build", "gate-5-review", "gate-6-verify", "gate-7-summary"]) {
    assert.ok(!fs.existsSync(path.join(PLUGIN, "skills", gone)), `${gone} is gone`);
  }
  assert.deepEqual(S.SKIPPABLE, ["plan"]);
  // the skill's own name matches its folder
  for (const st of S.STEPS) assert.match(fs.readFileSync(path.join(PLUGIN, "skills", st.skill, "SKILL.md"), "utf8"), new RegExp(`^---\\r?\\nname: ${st.skill}\\r?\\n`));
});

test("the steps command prints the seven roles, the same in every project", () => {
  const w = workspace({ name: "Demo", workflow: { skip: ["plan"], steps: { build: "Build it", plan: "Plan first" } } });
  try {
    const steps = JSON.parse(execFileSync("node", [path.join(PLUGIN, "lib", "settings.mjs"), "--workspace", w.ws, "steps"], { encoding: "utf8" }));
    assert.deepEqual(steps.map((x) => `${x.name} ${x.key}${x.skipped ? " (skipped)" : ""}`), [
      "Project Manager understand", "UI/UX Designer design", "Solution Architect plan (skipped)", "Developer build", "Code Reviewer review", "QA Tester prove", "Release Manager summary",
    ]);
  } finally { w.done(); }
});

test("a key the reader doesn't know is ignored, never a failure", () => {
  const raw = { name: "Demo", somethingNew: { a: 1 }, workflow: { mirror: "ui" }, git: { freeRepos: ["tests"] } };
  const s = S.normalize(raw, null);
  assert.deepEqual(s.problems, []);
  assert.equal(s.name, "Demo");
  assert.deepEqual(s.raw, raw);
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
  assert.deepEqual(S.floorExceptions(t).map((x) => x.field), ["autonomous.commitVia"]);
  assert.deepEqual(S.sessionNotes(t), []);
});

test("settings: a value of the wrong kind is reported and falls back to its default", () => {
  const s = S.normalize({ backup: { autoPush: "yes" }, workflow: { skip: ["review"] }, nextTask: { from: "never" }, mcpPort: "7782" }, null);
  assert.equal(s.backup.autoPush, false);
  assert.deepEqual(s.workflow.skip, []);
  assert.equal(s.nextTask.from, "list");
  assert.equal(s.mcpPort, null);
  assert.equal(s.problems.length, 4);
  assert.ok(s.problems.some((p) => /workflow\.skip .* must be a list of plan;/.test(p)), s.problems.join("\n"));
  assert.ok(S.sessionNotes(s).some((l) => /backup\.autoPush/.test(l)));
});

test("settings: screen-demo's deployed sign-in fields and its newer keys are read and checked (SPB-175)", () => {
  const deployed = {
    url: "https://tt-test.mendixcloud.com", signInPath: "/sso/login", usernameField: "#user", passwordField: "#pass",
    signInButton: "#go", passwordEnv: "TT_TEST_PASSWORD", changeAccounts: ["manual_admin"], environment: "test", production: false,
  };
  const s = S.normalize({ screenDemo: { deployed, capture: "playwright", mustNotAppear: ["Jane Real", "/\\d{3}-\\d{2}-\\d{4}/"] } }, null);
  assert.deepEqual(s.problems, []);
  for (const [k, v] of Object.entries(deployed)) assert.deepEqual(S.getPath(s, `screenDemo.deployed.${k}`), v, k);
  assert.equal(S.getPath(s, "screenDemo.capture"), "playwright");
  assert.deepEqual(S.getPath(s, "screenDemo.mustNotAppear"), ["Jane Real", "/\\d{3}-\\d{2}-\\d{4}/"]);
  // the defaults: production off, the screencast, nothing to look for; the sign-in fields are left to screen-demo's own defaults
  const d = S.normalize({}, null);
  assert.equal(S.getPath(d, "screenDemo.deployed.production"), false);
  assert.equal(S.getPath(d, "screenDemo.deployed.environment"), null);
  assert.equal(S.getPath(d, "screenDemo.capture"), "screencast");
  assert.deepEqual(S.getPath(d, "screenDemo.mustNotAppear"), []);
  for (const f of ["signInPath", "usernameField", "passwordField", "signInButton", "passwordEnv"]) assert.equal(S.getPath(d, `screenDemo.deployed.${f}`), undefined, f);
  // wrong kinds are named; production is opt-in, so anything but true counts as false
  const w = S.normalize({ screenDemo: { capture: "camera", mustNotAppear: "Jane", deployed: { production: "yes", signInButton: "", passwordEnv: 7 } } }, null);
  assert.equal(S.getPath(w, "screenDemo.deployed.production"), false);
  assert.equal(S.getPath(w, "screenDemo.capture"), "screencast");
  assert.deepEqual(S.getPath(w, "screenDemo.mustNotAppear"), []);
  for (const f of ["screenDemo.capture", "screenDemo.mustNotAppear", "screenDemo.deployed.production", "screenDemo.deployed.signInButton", "screenDemo.deployed.passwordEnv"]) {
    assert.ok(w.problems.some((p) => p.startsWith(`${f} in `)), `${f} reported: ${w.problems.join(" | ")}`);
  }
});

test("settings: a block given as something else is reported, not silently replaced", () => {
  const s = S.normalize({ backup: true, naming: "starter", identity: ["Main"], tests: "none" }, null);
  assert.equal(s.backup.autoPush, false);
  assert.equal(s.naming.rules, null);
  for (const parent of ["backup", "naming", "identity", "tests"]) {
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
test("settings: nothing else in the suite parses the settings file itself", () => {
  // The two scripts that rewrite the file (switching hands-off runs on, recording the suite version) read it
  // as written so they can keep it as written; everything else goes through lib/settings.mjs.
  // setup-ids.mjs reads a neighbour's file as text only when the reader can't, to avoid the ids and ports in it (SPB-097).
  const WRITERS = new Set(["skills/autonomous/scripts/setup.mjs", "skills/upgrade-suite/scripts/upgrade.mjs", "skills/autonomous/scripts/setup-ids.mjs"]);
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

test("workflow: a project that skips the plan stop is told so at session start, in the roles' names", () => {
  const w = workspace({ name: "Demo", workflow: { skip: ["plan"] } });
  try {
    const out = run("session-start.mjs", { hook_event_name: "SessionStart", source: "startup" }, w.env);
    assert.match(out, /leaves out the plan stop .*Josh's approval of the Project Manager's summary \(and of the design, when a screen changes\) is the go-ahead.*the Developer goes straight on/);
    assert.doesNotMatch(out, /mirror/i);
  } finally { w.done(); }
});

test("safety floor: no project setting turns a floor check off, except the named ones", async () => {
  // Every approved setting at its loosest, plus settings a project might invent to switch the floor off.
  const loosest = {
    name: "Demo", allowRunApp: true, backup: { autoPush: true }, naming: { rules: null }, lint: { enabled: false },
    workflow: { rules: ["CLAUDE.md"], skip: ["plan"], roleScreens: false },
    review: { pickLevel: "plan", planCritic: false }, preflight: { enabled: false, whenBehind: "warn" },
    commits: { ticketKey: false }, outward: { forbid: [] },
    safety: { off: true }, floor: false, guard: { git: false }, errorGate: false, restorePoint: false, reviewers: { canWrite: true },
    git: { allowDestructive: true }, autonomous: undefined,
  };
  const w = workspace(loosest);
  try {
    assert.deepEqual(S.floorExceptions(loadProject(w.ws)), []);
    // destructive git: Claude Code's own ask rules, which no mendix-project.json setting reaches;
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

  // The named exception is exactly one; a file still setting the retired preflight.enabled: false turns nothing off.
  assert.deepEqual(S.FLOOR.flatMap((f) => f.exceptions.map((x) => x.field)), ["autonomous.commitVia"]);
  const off = S.normalize({ preflight: { enabled: false } }, null);
  assert.deepEqual(S.floorExceptions(off), []);
  assert.deepEqual(S.sessionNotes(off), []);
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
