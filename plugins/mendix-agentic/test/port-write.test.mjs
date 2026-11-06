// SPB-151: the mirror's port write (`npm run port -- <Page> --apply`, a shell command) gets the suite's
// restore point, first-write checks and error gate, as a pg_patch_page of that page would.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const HOOKS = path.join(ROOT, "hooks");
const { portWrite, portPageName } = await import(pathToFileURL(path.join(HOOKS, "lib.mjs")).href);

function hook(name, event, env = {}) {
  const r = spawnSync("node", [path.join(HOOKS, name)], { input: JSON.stringify(event), encoding: "utf8", env: { ...process.env, MIRROR_MCP_PORT: "", ...env } });
  assert.equal(r.status, 0, `${name} exited ${r.status}: ${r.stderr}`);
  return r.stdout ? JSON.parse(r.stdout) : null;
}

const git = (cwd, ...a) => execFileSync("git", ["-C", cwd, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

// A workspace whose checkout is a clone of a local bare "server" (so it is current), with a mirror
// that has pulled one page, Core.Login.
function workspace() {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-port-"));
  const seed = path.join(ws, "seed");
  fs.mkdirSync(seed);
  git(seed, "init", "-q", "-b", "main");
  git(seed, "config", "user.email", "t@example.com");
  git(seed, "config", "user.name", "Test");
  fs.writeFileSync(path.join(seed, "Demo.mpr"), "index");
  fs.mkdirSync(path.join(seed, "mprcontents"));
  fs.writeFileSync(path.join(seed, "mprcontents", "a.mxunit"), "unit");
  git(seed, "add", "-A");
  git(seed, "commit", "-q", "-m", "one");
  const server = path.join(ws, "server.git");
  execFileSync("git", ["clone", "-q", "--bare", seed, server]);
  const app = path.join(ws, "app");
  execFileSync("git", ["clone", "-q", server, app]);
  fs.mkdirSync(path.join(ws, "mirror", "fixtures", "model"), { recursive: true });
  fs.writeFileSync(path.join(ws, "mirror", "fixtures", "model", "Core.Login.json"), "{}");
  fs.mkdirSync(path.join(ws, ".claude"), { recursive: true });
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "Demo", checkout: "app", mpr: "Demo.mpr", mcpPort: 1 }));
  const cfg = path.join(ws, "config");
  fs.mkdirSync(cfg);
  return { ws, app, env: { CLAUDE_PROJECT_DIR: ws, CLAUDE_CONFIG_DIR: cfg }, done: () => fs.rmSync(ws, { recursive: true, force: true }) };
}

const shell = (command, id = "t1", tool = "Bash", event = "PreToolUse") => ({ hook_event_name: event, session_id: "s1", tool_use_id: id, tool_name: tool, tool_input: { command } });
const ledger = (ws) => {
  try { return JSON.parse(fs.readFileSync(path.join(ws, ".claude", "state", "ledger.json"), "utf8")); } catch { return { pending: {} }; }
};
const checkpoints = (ws) => {
  try { return fs.readFileSync(path.join(ws, ".claude", "state", "checkpoints.log"), "utf8"); } catch { return ""; }
};
const APPLY = 'cd mirror && npm run port -- Core.Login --apply --i-have-a-gate --instance "Demo"';

test("portWrite: only an applying port is a write, and its page and port are read from the command", () => {
  const w = (c, tool = "Bash") => portWrite(tool, { command: c });
  assert.deepEqual(w(APPLY), { page: "Core.Login", mcpPort: null });
  assert.deepEqual(w(APPLY, "PowerShell"), { page: "Core.Login", mcpPort: null });
  assert.equal(w(APPLY, "mcp__mendix__pg_patch_page"), null, "only shell commands");
  assert.equal(w("npm run port -- Core.Login"), null, "a dry run writes nothing");
  assert.equal(w("npm run port:report -- Core.Login --apply"), null, "the report is not the port");
  assert.equal(w('echo "npm run port -- Core.Login --apply"'), null, "a mention is not a run");
  assert.equal(w("npm run dev; echo --apply"), null);
  assert.deepEqual(w("npm run port -- Core.Login --tsx src/pages/X.tsx --mode root-replace --apply --i-have-a-gate --instance Demo"), { page: "Core.Login", mcpPort: null });
  assert.deepEqual(w("npm run port -- --rename a=b --donor Core.Other Login --apply --port 7790"), { page: "Login", mcpPort: 7790 });
  assert.deepEqual(w("npm --prefix mirror run port -- Core.Login --apply"), { page: "Core.Login", mcpPort: null });
  assert.deepEqual(w("node --import tsx scripts/port.mjs Core.Login --apply --i-have-a-gate --instance Demo"), { page: "Core.Login", mcpPort: null });
  assert.deepEqual(w("$env:MIRROR_MCP_PORT=7790; npm.cmd run port -- Core.Login --apply", "PowerShell"), { page: "Core.Login", mcpPort: 7790 });
  assert.deepEqual(w("npm run port -- --apply --i-have-a-gate"), { page: null, mcpPort: null });
});

test("portPageName: a qualified name stands, a bare one is found among the mirror's pulled pages", () => {
  const w = workspace();
  try {
    const project = { mirrorDir: path.join(w.ws, "mirror") };
    assert.equal(portPageName("Core.Login", project), "Core.Login");
    assert.equal(portPageName("login", project), "Core.Login");
    assert.equal(portPageName("Missing", project), null);
    assert.equal(portPageName("Login", {}), null, "no mirror: a bare name can't be told");
    assert.equal(portPageName(null, project), null);
  } finally { w.done(); }
});

test("a port write gets a restore point and a ledger entry, and the error gate holds the turn until a clean check", () => {
  const w = workspace();
  try {
    // an ordinary shell command: every hook leaves at once, nothing recorded
    for (const h of ["before-write.mjs", "model-preflight.mjs"]) assert.equal(hook(h, shell("npm run dev", "t0"), w.env), null, h);
    assert.equal(hook("after-tool.mjs", shell("npm run dev", "t0", "Bash", "PostToolUse"), w.env), null);
    assert.equal(hook("after-tool.mjs", shell("npm run port -- Core.Login", "t0", "Bash", "PostToolUse"), w.env), null, "a dry run");
    assert.equal(checkpoints(w.ws), "");
    assert.deepEqual(ledger(w.ws).pending, {});

    // the port with --apply, by its bare name
    fs.writeFileSync(path.join(w.app, "mprcontents", "a.mxunit"), "saved but uncommitted");
    assert.equal(hook("before-write.mjs", shell(APPLY.replace("Core.Login", "Login")), w.env), null);
    assert.deepEqual(Object.keys(ledger(w.ws).pending), ["core.login"]);
    assert.equal(ledger(w.ws).pending["core.login"].type, "Pages$Page");
    const cp = checkpoints(w.ws);
    assert.match(cp, /\tnpm run port --apply Login\trestore: git -C ".*" checkout [0-9a-f]{40} -- \*\.mpr mprcontents\//);
    const sha = cp.match(/checkout ([0-9a-f]{40})/)[1];
    assert.equal(git(w.app, "show", `${sha}:mprcontents/a.mxunit`), "saved but uncommitted", "the restore point holds the saved state");

    const pf = hook("model-preflight.mjs", shell(APPLY.replace("Core.Login", "Login")), w.env);
    assert.ok(!pf.hookSpecificOutput.permissionDecision, "a current checkout: the port goes ahead");
    assert.match(pf.hookSpecificOutput.additionalContext, /run ped_check_errors on Core\.Login yourself/);

    const after = hook("after-tool.mjs", shell(APPLY.replace("Core.Login", "Login"), "t1", "Bash", "PostToolUse"), w.env);
    assert.match(after.hookSpecificOutput.additionalContext, /its own error check doesn't count/);
    assert.match(after.hookSpecificOutput.additionalContext, /Core\.Login/);

    const gate = hook("error-gate.mjs", { hook_event_name: "Stop", stop_hook_active: false }, w.env);
    assert.equal(gate.decision, "block");
    assert.match(gate.reason, /Core\.Login/);

    // the 11.12 check the port itself sends clears it
    hook("after-tool.mjs", { hook_event_name: "PostToolUse", tool_name: "mcp__mendix__ped_check_errors", tool_input: { documents: [{ documentType: "Pages$Page", documentName: "Core.Login" }] }, tool_response: [{ type: "text", text: "No errors found." }] }, w.env);
    assert.equal(hook("error-gate.mjs", { hook_event_name: "Stop", stop_hook_active: false }, w.env), null);

    // a port that exits non-zero (refused, or reverted) still owes the check
    hook("before-write.mjs", shell(APPLY, "t2", "PowerShell"), w.env);
    const failed = hook("after-tool.mjs", shell(APPLY, "t2", "PowerShell", "PostToolUseFailure"), w.env);
    assert.match(failed.hookSpecificOutput.additionalContext, /run ped_check_errors on the page now/);
    assert.equal(hook("error-gate.mjs", { hook_event_name: "Stop", stop_hook_active: false }, w.env).decision, "block");
  } finally { w.done(); }
});

test("the preflight refuses a port it can't place: an unknown page, or another port than mcpPort", () => {
  const w = workspace();
  try {
    let id = 0;
    const refused = (command, env = {}) => {
      const ev = shell(command, `r${++id}`);
      hook("before-write.mjs", ev, { ...w.env, ...env });
      const out = hook("model-preflight.mjs", ev, { ...w.env, ...env });
      assert.equal(out.hookSpecificOutput.permissionDecision, "deny", command);
      assert.equal(hook("error-gate.mjs", { hook_event_name: "Stop", stop_hook_active: false }, w.env), null, `a refused port owes no check: ${command}`);
      return out.hookSpecificOutput.permissionDecisionReason;
    };
    assert.match(refused("npm run port -- Missing --apply --i-have-a-gate --instance Demo"), /"Missing" can't be told as a Module\.Page/);
    assert.match(refused("npm run port -- Core.Login --apply --i-have-a-gate --instance Demo --port 7790"), /port 7790.*mcpPort 1/);
    assert.match(refused("$env:MIRROR_MCP_PORT=7790; npm run port -- Core.Login --apply"), /port 7790/);
    assert.match(refused("npm run port -- Core.Login --apply", { MIRROR_MCP_PORT: "7790" }), /port 7790/);
    // the right port named outright is fine
    const ok = hook("model-preflight.mjs", shell("npm run port -- Core.Login --apply --port 1", "ok1"), w.env);
    assert.ok(!ok.hookSpecificOutput.permissionDecision);
    // switched off: the preflight stays out of it, the restore point and the gate still apply
    const pj = path.join(w.ws, ".claude", "mendix-project.json");
    fs.writeFileSync(pj, JSON.stringify({ ...JSON.parse(fs.readFileSync(pj, "utf8")), preflight: { enabled: false } }));
    assert.equal(hook("model-preflight.mjs", shell(APPLY, "off1"), w.env), null);
  } finally { w.done(); }
});

test("hooks.json sends shell commands to the write hooks, so the port is seen", () => {
  const cfg = JSON.parse(fs.readFileSync(path.join(HOOKS, "hooks.json"), "utf8")).hooks;
  const matches = (event, script, tool) => cfg[event].some((h) => h.hooks.some((x) => x.command.includes(script)) && new RegExp(`^(?:${h.matcher})$`).test(tool));
  for (const tool of ["Bash", "PowerShell"]) {
    assert.ok(matches("PreToolUse", "before-write.mjs", tool), `before-write on ${tool}`);
    assert.ok(matches("PreToolUse", "model-preflight.mjs", tool), `model-preflight on ${tool}`);
    assert.ok(matches("PostToolUse", "after-tool.mjs", tool), `after-tool on ${tool}`);
    assert.ok(matches("PostToolUseFailure", "after-tool.mjs", tool), `after-tool on a failed ${tool}`);
    assert.ok(!matches("PostToolUse", "after-page-write.mjs", tool), "the port verifies its own page");
  }
});
