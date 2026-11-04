// The suite's core instructions (core.md) reach every session at start, whole and under Claude Code's limit
// (SPB-111); the longer sections have homes in the suite's skills; the starter writes only project sections.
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
  for (const phrase of ["studio-pro-authoring", "Never commit, push or otherwise change git in the Mendix checkout", "A timeout is not a failure",
    "Undo doesn't undo", "Read the live model", "# Questions", "Subagents never launch subagents", "handoff", "Quiet mode is the default"]) {
    assert.ok(core.includes(phrase), phrase);
  }
  for (let g = 1; g <= 7; g++) assert.match(core, new RegExp(`\\b${g} [A-Z]`), `gate ${g}`);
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
    for (let i = 0; i < 200; i++) fs.writeFileSync(path.join(ws, "work", "plans", `ORX-${i}.md`), `**Status:** Gate 4, building a long thing ${"x".repeat(40)}\n`);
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
  const gate3 = read(PLUGIN, "skills", "gate-3-mirror", "SKILL.md");
  assert.match(gate3, /## The styling fast lane/);
  assert.match(gate3, /its own git repo/);
  const release = read(PLUGIN, "skills", "release-runbook", "SKILL.md");
  assert.match(release, /Never restore a production backup into a non-production environment/);
  assert.match(release, /environment-register\.md/);
});

test("the starter writes only project sections, and marks a new app as starter-style", { skip: !fs.existsSync(STARTER) && "no starter beside the suite" }, () => {
  const tpl = read(STARTER, "skills", "scaffold-workspace", "templates", "CLAUDE.md");
  assert.ok(tpl.length < 2000, `the template is ${tpl.length} characters`);
  assert.doesNotMatch(tpl, /<!-- section:/);
  for (const h of ["Golden rules", "## Model", "## Security", "## Screens and styling", "## The UI mirror", "## Environments", "## How work runs", "## Working style"]) {
    assert.ok(!tpl.includes(h), `the template still has ${h}`);
  }
  assert.match(tpl, /## Where things are/);
  assert.match(tpl, /## This project's rules/);
  const settings = read(STARTER, "skills", "scaffold-workspace", "templates", "mendix-project.json");
  assert.match(settings, /"conventions": "starter"/);
});
