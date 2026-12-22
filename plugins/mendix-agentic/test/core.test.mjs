// The suite's core instructions (core.md) reach every session at start, whole and under Claude Code's limit
//; the longer sections have homes in the suite's skills; the starter writes only project sections.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const STARTER = path.join(PLUGIN, "..", "mendix-starter");
const read = (...p) => fs.readFileSync(path.join(...p), "utf8");
const core = read(PLUGIN, "core.md");
const S = await import(pathToFileURL(path.join(PLUGIN, "lib", "settings.mjs")).href);
const { compose, LIMIT } = await import(pathToFileURL(path.join(PLUGIN, "hooks", "session-start.mjs")).href);

// Claude Code swaps session-start output over 10,000 characters for a short preview without saying so.
const CLAUDE_CODE_CAP = 10000;

function workspace(settings) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-core-"));
  fs.mkdirSync(path.join(ws, ".claude"));
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), typeof settings === "string" ? settings : JSON.stringify(settings));
  fs.mkdirSync(path.join(ws, "main"));
  fs.writeFileSync(path.join(ws, "main", "Demo.mpr"), "");
  return ws;
}
function start(ws, source = "startup") {
  const r = spawnSync(process.execPath, [path.join(PLUGIN, "hooks", "session-start.mjs")], {
    input: JSON.stringify({ hook_event_name: "SessionStart", source }), encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: ws },
  });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
}

test("core: under 5,000 characters, with every general section", () => {
  assert.ok(core.length < 5000, `core.md is ${core.length} characters`);
  for (const h of ["## Which rules win", "## The safety floor", "## Working in the app", "## How work runs", "## Working style"]) {
    assert.ok(core.includes(h), h);
  }
  for (const phrase of ["studio-pro-authoring", "Git in the Mendix checkout only looks", "mendix-agentic:version-control", "A timeout is not a failure",
    "Undo doesn't undo", "Read the live model", "# Questions", "Subagents never launch subagents", "handoff", "Quiet mode is the default"]) {
    assert.ok(core.includes(phrase), phrase);
  }
  // seven roles, in order, each with whether it stops for Josh, and no auto-approve
  const roles = core.slice(core.indexOf("## How work runs"));
  let at = 0;
  for (const [role, stops] of [["Project Manager", "Stops for Josh"], ["UI/UX Designer", "only when a screen changes. Stops for Josh"], ["Solution Architect", "Stops for Josh"], ["Developer", "Stops only for his review-level pick"], ["Code Reviewer", ""], ["QA Tester", "run on"], ["Release Manager", "Stops for Josh"]]) {
    const i = roles.indexOf(`**${role}**`, at);
    assert.ok(i >= at, `${role} comes after the role before it`);
    assert.ok(roles.slice(i, roles.indexOf("\n", i)).includes(stops), `${role}: ${stops}`);
    at = i;
  }
  assert.doesNotMatch(core, /auto-approve/i);
  // a project's own rules may still say the old numbers
  assert.match(core, /Gate 1 = Project Manager then Designer, 2 = Architect,\s+3 = Developer, 4 = Code Reviewer, 5 = QA, 6 = Release Manager/);
});

test("session start names the git ask rules the project's settings.json is missing, and any still denied", async () => {
  const { ASK_RULES } = await import(pathToFileURL(path.join(PLUGIN, "lib", "git-ask.mjs")).href);
  const ws = workspace({ name: "Demo" });
  try {
    const settings = path.join(ws, ".claude", "settings.json");
    // none at all (a copy that never upgraded)
    let out = start(ws);
    assert.match(out, /is missing 12 of the suite's git ask rules.*Bash\(git reset:\*\).*PowerShell\(git switch:\*\).*run the upgrade \(upgrade-suite\) to add them/);
    assert.doesNotMatch(out, /still denies/);
    // one missing: named exactly
    fs.writeFileSync(settings, JSON.stringify({ permissions: { ask: ASK_RULES.filter((r) => r !== "Bash(git clean:*)") } }));
    out = start(ws);
    assert.match(out, /is missing 1 of the suite's git ask rules \(in neither permissions\.ask nor permissions\.deny\), so those git commands could run without asking.*: Bash\(git clean:\*\)\. .*run the upgrade \(upgrade-suite\)/);
    // all there: quiet
    fs.writeFileSync(settings, JSON.stringify({ permissions: { ask: ASK_RULES, deny: ["Bash(git push --force:*)"] } }));
    assert.doesNotMatch(start(ws), /git ask rules|git rules/);
    // 2.1.0's deny rules, not moved yet (2.2.0 is upgraded to by 2.1.0's script, which doesn't move them): refused
    // outright until moved, never "could run without asking"
    fs.writeFileSync(settings, JSON.stringify({ permissions: { deny: ["Bash(git push --force:*)", ...ASK_RULES] } }));
    out = start(ws);
    assert.doesNotMatch(out, /is missing|could run without asking/);
    assert.match(out, /still denies 12 of the suite's git rules, so they are refused outright, and Josh can't approve one at the prompt until the upgrade moves them: Bash\(git reset:\*\).*PowerShell\(git switch:\*\)\. Run the upgrade \(upgrade-suite\) to move them to permissions\.ask\./);
    assert.doesNotMatch(out, /git push --force/, "a project's own deny entry is not named");
    // half moved by hand: six still denied, the other six in neither list: each half said as what it is
    const denied = ASK_RULES.filter((r) => /reset|checkout|restore/.test(r));
    const neither = ASK_RULES.filter((r) => !denied.includes(r));
    fs.writeFileSync(settings, JSON.stringify({ permissions: { deny: denied } }));
    out = start(ws);
    assert.match(out, new RegExp(`is missing 6 of the suite's git ask rules \\(in neither permissions\\.ask nor permissions\\.deny\\), so those git commands could run without asking and throw away uncommitted model work: ${neither.join(", ").replace(/[()*]/g, "\\$&")}\\.`));
    assert.match(out, new RegExp(`still denies 6 of the suite's git rules, .*: ${denied.join(", ").replace(/[()*]/g, "\\$&")}\\.`));
    // asked for, but one also left in deny: only the leftover is said
    fs.writeFileSync(settings, JSON.stringify({ permissions: { ask: ASK_RULES, deny: ["PowerShell(git stash:*)"] } }));
    out = start(ws);
    assert.doesNotMatch(out, /is missing/);
    assert.match(out, /still denies 1 of the suite's git rules, .*: PowerShell\(git stash:\*\)\./);
    // a file that isn't JSON: said, not crashed on
    fs.writeFileSync(settings, "{ nope");
    assert.match(start(ws), /\.claude\/settings\.json isn't valid JSON .*git ask rules can't be checked/);
  } finally { fs.rmSync(ws, { recursive: true, force: true }); }
});

test("the main session is told to read the Studio Pro server's system prompt before its first connection call", () => {
  const rule = /first Studio Pro connection call of a session\*\*, a read included, read\s+`mendix:\/\/studio-pro\/system-prompt`/;
  assert.match(core, rule);
  const authoring = read(PLUGIN, "skills", "studio-pro-authoring", "SKILL.md");
  const front = authoring.slice(0, authoring.indexOf("## Every write"));
  assert.match(front, /`mendix:\/\/studio-pro\/system-prompt`/);
  for (const agent of ["model-builder.md", "model-reviewer.md"]) {
    assert.match(read(PLUGIN, "agents", agent), /mendix:\/\/studio-pro\/system-prompt/, agent);
  }
});

test("session start: every Mendix session gets the core whole, and the project's lines after it", () => {
  const ws = workspace({ name: "Demo" });
  try {
    const out = start(ws);
    assert.ok(out.startsWith(core.trim()), "the core comes first, whole");
    assert.match(out, /## This session\n\nMendix workspace: Demo \(checkout: main\)\./);
    assert.ok(out.length < CLAUDE_CODE_CAP);
    // a resumed session gets it too
    assert.ok(start(ws, "resume").startsWith(core.trim()));
  } finally { fs.rmSync(ws, { recursive: true, force: true }); }
});

test("session start: a settings file that doesn't parse still gets the core, with the problem", () => {
  const ws = workspace("{ not json");
  try {
    const out = start(ws);
    assert.ok(out.startsWith(core.trim()));
    assert.match(out, /doesn't parse/);
  } finally { fs.rmSync(ws, { recursive: true, force: true }); }
});

test("session start: a folder that isn't a Mendix workspace gets nothing", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mx-none-"));
  try { assert.equal(start(dir), ""); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("session start: many project lines are cut, never the core, and the total stays under Claude Code's limit", () => {
  const ws = workspace({ name: "Demo" });
  try {
    fs.mkdirSync(path.join(ws, "work", "plans"), { recursive: true });
    for (let i = 0; i < 200; i++) fs.writeFileSync(path.join(ws, "work", "plans", `ORX-${i}.md`), `**Status:** the Code Reviewer, building a long thing ${"x".repeat(40)}\n`);
    const out = start(ws);
    assert.ok(out.length <= LIMIT && LIMIT < CLAUDE_CODE_CAP, `output is ${out.length}`);
    assert.ok(out.startsWith(core.trim()));
    assert.match(out, /\(\d+ more lines? cut to fit the session-start limit/);
  } finally { fs.rmSync(ws, { recursive: true, force: true }); }
});

test("compose: everything that fits is kept; the cut note says how many were left out", () => {
  assert.equal(compose("C\n", []), "C");
  assert.equal(compose("C", ["a", "b"]), "C\n\n## This session\n\na\nb");
  const long = Array.from({ length: 50 }, (_, i) => `${i} ${"y".repeat(400)}`);
  const out = compose("C", long);
  assert.ok(out.length <= LIMIT);
  const kept = out.split("\n").filter((l) => /^\d+ y/.test(l)).length;
  assert.match(out, new RegExp(`\\(${50 - kept} more lines cut`));
});

test("conventions: unset by default; \"starter\" names the house-style chapter at session start; anything else is a problem", () => {
  assert.equal(S.normalize({}, null).conventions, null);
  assert.ok(!S.sessionNotes(S.normalize({}, null)).some((l) => /house style/.test(l)));
  const st = S.normalize({ conventions: "starter" }, null);
  assert.ok(S.sessionNotes(st).some((l) => /starter-house-style\.md/.test(l)));
  const bad = S.normalize({ conventions: "titan" }, null);
  assert.equal(bad.conventions, null);
  assert.ok(bad.problems.some((p) => /conventions/.test(p)));
  assert.ok(fs.existsSync(path.join(PLUGIN, "skills", "studio-pro-authoring", "reference", "starter-house-style.md")));
});

test("each longer section the starter used to copy has a home in the suite", () => {
  const style = read(PLUGIN, "skills", "studio-pro-authoring", "reference", "starter-house-style.md");
  for (const h of ["## Model", "## Security", "## Runtime patterns (Core)", "## Screens and styling"]) assert.ok(style.includes(h), h);
  for (const phrase of ["995 Unit Tests", "defaultMemberAccessRights", "SUB_Migration_HasRun", "_tokens.scss", "check-theme.mjs"]) assert.ok(style.includes(phrase), phrase);
  assert.match(read(PLUGIN, "skills", "studio-pro-authoring", "SKILL.md"), /starter-house-style\.md/);
  assert.match(read(PLUGIN, "skills", "qa-tester", "SKILL.md"), /## 3a\. Styling reach/);
  const release = read(PLUGIN, "skills", "release-runbook", "SKILL.md");
  assert.match(release, /Never restore a production backup into a non-production environment/);
  assert.match(release, /environment-register\.md/);
});

test("the starter writes only project sections, and marks a new app as starter-style", { skip: !fs.existsSync(STARTER) && "no starter beside the suite" }, () => {
  const tpl = read(STARTER, "skills", "scaffold-workspace", "templates", "CLAUDE.md");
  assert.ok(tpl.length < 2000, `the template is ${tpl.length} characters`);
  assert.doesNotMatch(tpl, /<!-- section:/);
  for (const h of ["Golden rules", "## Model", "## Security", "## Screens and styling", "## Environments", "## How work runs", "## Working style"]) {
    assert.ok(!tpl.includes(h), `the template still has ${h}`);
  }
  assert.match(tpl, /## Where things are/);
  assert.match(tpl, /## This project's rules/);
  const settings = read(STARTER, "skills", "scaffold-workspace", "templates", "mendix-project.json");
  assert.match(settings, /"conventions": "starter"/);
});

test("session start runs on every way a session starts, /clear included", () => {
  const hooks = JSON.parse(read(PLUGIN, "hooks", "hooks.json")).hooks.SessionStart;
  const entry = hooks.find((h) => h.hooks.some((x) => x.command.includes("session-start.mjs")));
  for (const source of ["startup", "resume", "clear", "compact"]) assert.match(source, new RegExp(`^(${entry.matcher})$`), source);
});

test("a core that can't be read is said, not left out silently", () => {
  const out = compose("", ["Mendix workspace: Demo (checkout: main)."]);
  assert.match(out, /core rules .* could not be read/);
  assert.match(out, /Mendix workspace: Demo/);
});

test("a cancelled or finished plan isn't reported as work in progress; the cut note points at the plans", () => {
  const ws = workspace({ name: "Demo" });
  try {
    fs.mkdirSync(path.join(ws, "work", "plans"), { recursive: true });
    fs.writeFileSync(path.join(ws, "work", "plans", "A.md"), "**Status:** Cancelled by Josh 2026-10-29\n");
    fs.writeFileSync(path.join(ws, "work", "plans", "B.md"), "**Status:** done\n");
    fs.writeFileSync(path.join(ws, "work", "plans", "C.md"), "**Status:** the Solution Architect approved\n");
    const out = start(ws);
    assert.doesNotMatch(out, /A\.md|B\.md/);
    assert.match(out, /work\/plans\/C\.md \(the Solution Architect approved\)/);
    assert.match(compose("C", Array.from({ length: 40 }, () => "z".repeat(400))), /work\/plans\//);
  } finally { fs.rmSync(ws, { recursive: true, force: true }); }
});

test("a wrong conventions value is said at session start", () => {
  assert.ok(S.sessionNotes(S.normalize({ conventions: "titan" }, null)).some((l) => /conventions/.test(l)));
});

test("no suite or starter file still points at the old workspace manual", () => {
  const hits = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (!["node_modules", "test", "__pycache__"].includes(e.name)) walk(p); continue; }
      if (!/\.(md|json|mjs|js|ts)$/.test(e.name) || /^CHANGELOG(-archive)?.md$/.test(e.name)) continue;
      const t = fs.readFileSync(p, "utf8");
      if (/workspace manual|root manual|project manual|manual's (model|theme|gates) section|golden rule/i.test(t)) hits.push(path.relative(PLUGIN, p));
    }
  };
  walk(PLUGIN);
  if (fs.existsSync(STARTER)) walk(STARTER);
  assert.deepEqual(hits, []);
});
