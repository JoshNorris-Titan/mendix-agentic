// SPB-237: a workspace whose .claude/mendix-project.json has no "autonomous" block (or no settings at all). Every
// command in skills/autonomous/scripts that loads config.mjs (itself, directly, through approvals.mjs or model.mjs,
// statically or by a dynamic import) ends with one REFUSED line naming the missing block and exit 1, never a Node
// stack trace. Imported by anything outside that folder (a hook, a test) config.mjs still throws, so require-approval
// keeps deciding for itself. Nothing here opens Studio Pro: each test builds a throwaway workspace under the OS temp
// folder. Run with: node --test plugins/mendix-agentic/test/config-missing-block.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPTS = path.join(PLUGIN, "skills", "autonomous", "scripts");

// each command and the way it reaches config.mjs; the arguments get it past any usage check to the settings
const COMMANDS = [
  ["config.mjs", [], "itself"],
  ["config.mjs", ["apps"], "itself (the PowerShell scripts' call)"],
  ["side-repos.mjs", [], "static import of config.mjs"],
  ["gate.mjs", ["SPB-1", "1"], "static import of approvals.mjs"],
  ["run.mjs", ["status"], "static import of approvals.mjs"],
  ["start.mjs", ["SPB-1"], "static import of approvals.mjs"],
  ["serve.mjs", [], "static import of approvals.mjs"],
  ["commit.mjs", ["SPB-1"], "static import of approvals.mjs"],
  ["merge.mjs", ["SPB-1"], "static import of approvals.mjs"],
  ["park.mjs", ["SPB-1"], "static import of approvals.mjs"],
  ["page.mjs", ["SPB-1"], "static import of approvals.mjs"],
  ["gate-result.mjs", ["SPB-1"], "static import of approvals.mjs"],
  ["role-screens.mjs", ["SPB-1"], "static import of approvals.mjs"],
  ["model.mjs", ["list", "Pages$Layout"], "static import of approvals.mjs"],
  ["nanoflow.mjs", ["list"], "static import of model.mjs"],
  ["layout.mjs", ["list"], "static import of model.mjs"],
  ["security.mjs", ["list"], "static import of model.mjs"],
  ["settings.mjs", ["list"], "static import of model.mjs"],
  ["convert.mjs", ["Main.MF_X", "nanoflow"], "static import of model.mjs"],
  ["setup-approval.mjs", ["start"], "dynamic import of approvals.mjs"],
  ["setup-approval.mjs", ["end"], "dynamic import of approvals.mjs"],
  ["setup-approval.mjs", ["status"], "dynamic import of approvals.mjs"],
  ["jobs.mjs", ["list"], "dynamic import of approvals.mjs"],
  ["restructure.mjs", ["plan", "delete", "Main.X"], "dynamic import of approvals.mjs"],
  ["json.mjs", ["create", "Main.JSON_X", "-"], "dynamic import of model.mjs"],
];

function workspace(settings) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-no-autonomous-"));
  fs.mkdirSync(path.join(ws, "main"));
  fs.writeFileSync(path.join(ws, "main", "App.mpr"), "");
  if (settings) {
    fs.mkdirSync(path.join(ws, ".claude"));
    fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify(settings));
  }
  const lad = fs.mkdtempSync(path.join(os.tmpdir(), "mx-no-autonomous-lad-"));
  return { ws, lad, done: () => { fs.rmSync(ws, { recursive: true, force: true }); fs.rmSync(lad, { recursive: true, force: true }); } };
}
function run(w, script, args, extraEnv = {}) {
  const env = { ...process.env, LOCALAPPDATA: w.lad, ...extraEnv };
  delete env.MENDIX_AUTONOMOUS_RUN; delete env.MENDIX_TICKET; delete env.CLAUDE_PROJECT_DIR; delete env.MENDIX_WORKSPACE;
  Object.assign(env, extraEnv);
  return spawnSync(process.execPath, [path.join(SCRIPTS, script), ...args], { cwd: w.ws, encoding: "utf8", env, input: "", timeout: 60000 });
}
const NO_STACK = /\n\s+at |node:internal|^\s*\^\s*$|Error: /m;

test("every command that loads config.mjs, in a workspace with no autonomous block: one REFUSED line, no stack, exit 1", () => {
  const w = workspace({ name: "No Mode", checkout: "main", mcpPort: 7797, studioProVersion: "11.12.6" });
  try {
    for (const [script, args, how] of COMMANDS) {
      const r = run(w, script, args);
      const label = `${script} ${args.join(" ")} (${how}): ${JSON.stringify({ status: r.status, stdout: r.stdout, stderr: r.stderr })}`;
      assert.equal(r.status, 1, label);
      assert.equal(r.stdout, "", label);
      const lines = r.stderr.split(/\r?\n/).filter(Boolean);
      assert.equal(lines.length, 1, label);
      assert.match(lines[0], /^REFUSED: .* hasn't switched the autonomous mode on: \.claude\/mendix-project\.json has no "autonomous" block\. Add it with node ".*setup\.mjs" from the workspace root \(the autonomous skill's SKILL\.md, "Switching it on"\)$/, label);
      assert.doesNotMatch(r.stderr, NO_STACK, label);
    }
  } finally { w.done(); }
});

test("no settings at all (no .claude/mendix-project.json anywhere up): one REFUSED line, exit 1", () => {
  const w = workspace(null);
  try {
    for (const [script, args] of [["config.mjs", []], ["gate.mjs", ["SPB-1", "1"]], ["nanoflow.mjs", ["list"]], ["setup-approval.mjs", ["start"]]]) {
      const r = run(w, script, args);
      const label = `${script}: ${JSON.stringify({ status: r.status, stderr: r.stderr })}`;
      assert.equal(r.status, 1, label);
      const lines = r.stderr.split(/\r?\n/).filter(Boolean);
      assert.equal(lines.length, 1, label);
      assert.match(lines[0], /^REFUSED: no workspace: no \.claude\/mendix-project\.json here or above/, label);
      assert.doesNotMatch(r.stderr, NO_STACK, label);
    }
  } finally { w.done(); }
});

test("imported from outside the scripts folder, config.mjs still throws (a hook or test decides for itself)", () => {
  const w = workspace({ name: "No Mode", checkout: "main", mcpPort: 7797, studioProVersion: "11.12.6" });
  try {
    const probe = path.join(w.ws, "probe.mjs");
    fs.writeFileSync(probe, `try { await import(${JSON.stringify(pathToFileURL(path.join(SCRIPTS, "approvals.mjs")).href)}); console.log("LOADED"); }
catch (e) { console.log("THREW " + e.message); }\n`);
    const r = spawnSync(process.execPath, [probe], { cwd: w.ws, encoding: "utf8", env: { ...process.env, MENDIX_WORKSPACE: w.ws, LOCALAPPDATA: w.lad } });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /^THREW .*has no "autonomous" block/);
  } finally { w.done(); }
});

test("require-approval in a run, in a workspace with no autonomous block: passes before loading any settings (mode off)", () => {
  const w = workspace({ name: "No Mode", checkout: "main", mcpPort: 7797, studioProVersion: "11.12.6" });
  try {
    const r = spawnSync(process.execPath, [path.join(PLUGIN, "hooks", "require-approval.mjs")], {
      cwd: w.ws, encoding: "utf8", input: JSON.stringify({ tool_name: "mcp__mendix__ped_create_document", tool_input: {} }),
      env: { ...process.env, CLAUDE_PROJECT_DIR: w.ws, MENDIX_AUTONOMOUS_RUN: "1", LOCALAPPDATA: w.lad },
    });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, "");
  } finally { w.done(); }
});

test("require-approval in a run, where the block is there but config.mjs can't load (no .mpr): still blocks", () => {
  const w = workspace({ name: "Broken", checkout: "main", mcpPort: 7797, studioProVersion: "11.12.6", autonomous: { app: "broken", modelPort: 8797, reviewPort: 8897 } });
  try {
    fs.rmSync(path.join(w.ws, "main", "App.mpr"));
    const r = spawnSync(process.execPath, [path.join(PLUGIN, "hooks", "require-approval.mjs")], {
      cwd: w.ws, encoding: "utf8", input: JSON.stringify({ tool_name: "mcp__mendix__ped_create_document", tool_input: {} }),
      env: { ...process.env, CLAUDE_PROJECT_DIR: w.ws, MENDIX_AUTONOMOUS_RUN: "1", LOCALAPPDATA: w.lad },
    });
    assert.equal(r.status, 2, JSON.stringify({ stdout: r.stdout, stderr: r.stderr }));
    assert.match(r.stderr, /^Blocked by the autonomous mode: its settings didn't load \(no \.mpr in .*\); fix them before the run goes on/);
    // and the same settings, run as a command from the scripts folder, refuse in one line
    const c = run(w, "gate.mjs", ["SPB-1", "1"]);
    assert.equal(c.status, 1, c.stderr);
    assert.match(c.stderr, /^REFUSED: no \.mpr in .*\r?\n?$/);
  } finally { w.done(); }
});

test("a command run through a junction to the scripts folder still refuses in one line", () => {
  const w = workspace({ name: "No Mode", checkout: "main", mcpPort: 7797, studioProVersion: "11.12.6" });
  const linkDir = fs.mkdtempSync(path.join(os.tmpdir(), "mx-no-autonomous-link-"));
  const link = path.join(linkDir, "scripts");
  try {
    fs.symlinkSync(SCRIPTS, link, "junction");
    for (const [script, args] of [["config.mjs", []], ["gate.mjs", ["SPB-1", "1"]], ["setup-approval.mjs", ["start"]]]) {
      const env = { ...process.env, LOCALAPPDATA: w.lad };
      delete env.MENDIX_AUTONOMOUS_RUN; delete env.MENDIX_TICKET; delete env.CLAUDE_PROJECT_DIR; delete env.MENDIX_WORKSPACE;
      const r = spawnSync(process.execPath, [path.join(link, script), ...args], { cwd: w.ws, encoding: "utf8", env, input: "" });
      const label = `${script} via ${link}: ${JSON.stringify({ status: r.status, stderr: r.stderr })}`;
      assert.equal(r.status, 1, label);
      const lines = r.stderr.split(/\r?\n/).filter(Boolean);
      assert.equal(lines.length, 1, label);
      assert.match(lines[0], /^REFUSED: .*has no "autonomous" block/, label);
      assert.doesNotMatch(r.stderr, NO_STACK, label);
    }
  } finally {
    // the junction first (removing it leaves the scripts folder alone), then its folder and the workspace
    try { fs.unlinkSync(link); } catch { try { fs.rmdirSync(link); } catch {} }
    fs.rmSync(linkDir, { recursive: true, force: true });
    w.done();
  }
});

test("a workspace with the block: config.mjs apps still prints its settings", () => {
  const w = workspace({ name: "Mode On", checkout: "main", mcpPort: 7797, studioProVersion: "11.12.6", autonomous: { app: "mode-on", modelPort: 8797, reviewPort: 8897 } });
  try {
    const r = run(w, "config.mjs", ["apps"], { MENDIX_WORKSPACE: w.ws });
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.equal(out.app, "mode-on");
    assert.equal(out.apps["mode-on"].port, 7797);
  } finally { w.done(); }
});
