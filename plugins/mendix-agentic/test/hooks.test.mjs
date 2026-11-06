// Runs each hook as Claude Code would: one JSON event on stdin, answer on stdout.
// Every test builds its own throwaway workspace and Mendix checkout (git repos) under the
// OS temp folder and removes it afterwards. Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HOOKS = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "hooks");

function run(hook, event, env = {}, args = []) {
  const r = spawnSync("node", [path.join(HOOKS, hook), ...args], {
    input: JSON.stringify(event),
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
  assert.equal(r.status, 0, `${hook} exited ${r.status}: ${r.stderr}`);
  return r.stdout ? JSON.parse(r.stdout) : null;
}

const git = (cwd, ...a) => execFileSync("git", ["-C", cwd, ...a], { encoding: "utf8" }).trim();

function workspace() {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-ws-"));
  git(ws, "init", "-q", "-b", "main");
  git(ws, "config", "user.email", "t@example.com");
  git(ws, "config", "user.name", "Test");
  fs.writeFileSync(path.join(ws, ".gitignore"), "app/\n.claude/state/\n");
  const app = path.join(ws, "app");
  fs.mkdirSync(app);
  git(app, "init", "-q", "-b", "main");
  git(app, "config", "user.email", "t@example.com");
  git(app, "config", "user.name", "Test");
  fs.writeFileSync(path.join(app, "Demo.mpr"), "index");
  fs.mkdirSync(path.join(app, "mprcontents"));
  fs.writeFileSync(path.join(app, "mprcontents", "a.mxunit"), "unit");
  git(app, "add", "-A");
  git(app, "commit", "-q", "-m", "init");
  fs.mkdirSync(path.join(ws, ".claude"), { recursive: true });
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "Demo", checkout: "app", mpr: "Demo.mpr", backup: { autoPush: true }, naming: { rules: "starter" } }));
  return { ws, app, env: { CLAUDE_PROJECT_DIR: ws }, done: () => fs.rmSync(ws, { recursive: true, force: true }) };
}

const decision = (out) => out && out.hookSpecificOutput && out.hookSpecificOutput.permissionDecision;
const bash = (command, cwd) => ({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command }, cwd });
const ps = (command, cwd) => ({ hook_event_name: "PreToolUse", tool_name: "PowerShell", tool_input: { command }, cwd });

test("git guard: read-only git passes, model repo changes are denied, other changes ask", () => {
  const w = workspace();
  try {
    assert.equal(run("guard-git.mjs", bash("git status", w.app), w.env), null);
    assert.equal(run("guard-git.mjs", bash("git merge-base HEAD main", w.app), w.env), null); // Gate 5 works out the ticket's base
    assert.equal(run("guard-git.mjs", bash("git log --oneline -5", w.ws), w.env), null);
    assert.equal(decision(run("guard-git.mjs", bash("git commit -m x", w.app), w.env)), "deny");
    assert.equal(decision(run("guard-git.mjs", bash("git -C app commit -m x", w.ws), w.env)), "deny");
    assert.equal(decision(run("guard-git.mjs", bash("cd app && git push", w.ws), w.env)), "deny");
    assert.equal(decision(run("guard-git.mjs", bash("git add -A", w.app), w.env)), "deny");
    assert.equal(decision(run("guard-git.mjs", bash("git commit -m 'workspace notes'", w.ws), w.env)), "ask");
    assert.equal(decision(run("guard-git.mjs", bash("git branch -D old", w.ws), w.env)), "ask");
    assert.equal(run("guard-git.mjs", bash("git branch", w.ws), w.env), null);
  } finally { w.done(); }
});

test("git guard: destructive forms are denied in every repo", () => {
  const w = workspace();
  try {
    for (const c of ["git reset --hard", "git clean -fd", "git checkout -- .", "git restore .", "git stash drop"]) {
      assert.equal(decision(run("guard-git.mjs", bash(c, w.ws), w.env)), "deny", c);
    }
  } finally { w.done(); }
});

test("git guard: hidden or unparseable git is denied, mentions of git are not", () => {
  const w = workspace();
  try {
    assert.equal(decision(run("guard-git.mjs", bash('bash -c "git commit -m x"', w.ws), w.env)), "deny");
    assert.equal(decision(run("guard-git.mjs", bash('git commit -m "unbalanced', w.ws), w.env)), "deny");
    assert.equal(decision(run("guard-git.mjs", bash("git -C $REPO commit -m x", w.ws), w.env)), "deny");
    assert.equal(run("guard-git.mjs", bash('echo "remember to git commit later"', w.ws), w.env), null);
    assert.equal(run("guard-git.mjs", bash("grep -r gitignore docs", w.ws), w.env), null);
  } finally { w.done(); }
});

test("git guard: PowerShell paths and the call operator", () => {
  const w = workspace();
  try {
    assert.equal(decision(run("guard-git.mjs", ps(`& "C:\\Program Files\\Git\\cmd\\git.exe" commit -m x`, w.app), w.env)), "deny");
    assert.equal(decision(run("guard-git.mjs", ps(`git -C "${w.app}" commit -m x`, w.ws), w.env)), "deny");
    assert.equal(run("guard-git.mjs", ps(`git -C "${w.app}" status`, w.ws), w.env), null);
  } finally { w.done(); }
});

const write = (tool, input, extra = {}) => ({ hook_event_name: "PreToolUse", tool_name: `mcp__mendix__${tool}`, tool_input: input, ...extra });
const check = (names, text = "No errors found.") => ({
  hook_event_name: "PostToolUse",
  tool_name: "mcp__mendix__ped_check_errors",
  tool_input: { documents: names.map((n) => ({ documentType: "x", documentName: n })) },
  tool_response: [{ type: "text", text }],
});
const ledger = (ws) => JSON.parse(fs.readFileSync(path.join(ws, ".claude", "state", "ledger.json"), "utf8"));

test("error gate: a write blocks the stop until a clean error check of that document", () => {
  const w = workspace();
  try {
    run("before-write.mjs", write("ped_create_document", { documents: [{ documentType: "Microflows$Microflow", moduleName: "Main", documentName: "ACT_Save" }] }), w.env);
    run("before-write.mjs", write("ped_update_document", { documentType: "DomainModels$DomainModel", documentName: "Main", operations: [] }), w.env);
    assert.deepEqual(Object.keys(ledger(w.ws).pending).sort(), ["main", "main.act_save"]);
    assert.match(fs.readFileSync(path.join(w.ws, ".claude", "state", "checkpoints.log"), "utf8"), /ped_create_document/);

    const blocked = run("error-gate.mjs", { hook_event_name: "Stop", stop_hook_active: false }, w.env);
    assert.equal(blocked.decision, "block");
    assert.match(blocked.reason, /Main\.ACT_Save/);

    // Stopping again with nothing cleared lets the turn end, with a warning.
    const second = run("error-gate.mjs", { hook_event_name: "Stop", stop_hook_active: true }, w.env);
    assert.equal(second.decision, undefined);
    assert.match(second.systemMessage, /never passed the error check/);

    // An error check that finds problems clears nothing.
    run("after-tool.mjs", check(["Main.ACT_Save"], "1 error: something"), w.env);
    assert.equal(Object.keys(ledger(w.ws).pending).length, 2);

    run("after-tool.mjs", check(["Main.ACT_Save", "Main"]), w.env);
    assert.deepEqual(ledger(w.ws).pending, {});
    assert.equal(run("error-gate.mjs", { hook_event_name: "Stop", stop_hook_active: false }, w.env), null);
  } finally { w.done(); }
});

// SPB-190: the block names the call in the shape this project's Studio Pro takes; 11.12.x refuses `filters`.
test("error gate: the block gives the error-check call in the project's version's shape", () => {
  const w = workspace();
  try {
    const settings = path.join(w.ws, ".claude", "mendix-project.json");
    const base = JSON.parse(fs.readFileSync(settings, "utf8"));
    run("before-write.mjs", write("ped_create_document", { documents: [{ documentType: "Microflows$Microflow", moduleName: "Main", documentName: "ACT_Save" }] }), w.env);
    run("before-write.mjs", write("ped_update_document", { documentType: "DomainModels$DomainModel", documentName: "Main", operations: [] }), w.env);
    const block = (version) => {
      fs.writeFileSync(settings, JSON.stringify(version ? { ...base, studioProVersion: version } : base));
      const l = ledger(w.ws); l.lastBlock = null; fs.writeFileSync(path.join(w.ws, ".claude", "state", "ledger.json"), JSON.stringify(l));
      return run("error-gate.mjs", { hook_event_name: "Stop", stop_hook_active: false }, w.env).reason;
    };
    const docs = '{"documents":[{"documentType":"DomainModels$DomainModel","documentName":"Main"},{"documentType":"Microflows$Microflow","documentName":"Main.ACT_Save"}]}';
    let r = block("11.12.6");
    assert.ok(r.includes(`11.12.x) it takes a documents list and has no filters: ped_check_errors ${docs}`), r);
    assert.doesNotMatch(r, /documentNamePrefix/);
    r = block("11.15.0");
    assert.ok(r.includes('ped_check_errors {"filters":{"documentNamePrefix":"Main"}}, then {"filters":{"documentNamePrefix":"Main.ACT_Save"}}'), r);
    assert.doesNotMatch(r, /"documents"/);
    for (const v of [null, "11.16.0", "12.0.0"]) {
      r = block(v);
      assert.match(r, /read ped_check_errors's input schema/, String(v));
      assert.ok(r.includes(docs) && r.includes("documentNamePrefix"), r);
    }
  } finally { w.done(); }
});

test("error gate on 11.15: a filtered check clears only what its filter covers", () => {
  const w = workspace();
  try {
    run("before-write.mjs", write("ped_create_document", { documents: [
      { documentType: "Microflows$Microflow", moduleName: "Main", documentName: "ACT_Save" },
      { documentType: "Microflows$Microflow", moduleName: "Core", documentName: "SUB_Log" },
    ] }), w.env);
    const check15 = (filters, text = "No errors found.") => ({ hook_event_name: "PostToolUse", tool_name: "mcp__mendix__ped_check_errors", tool_input: { filters }, tool_response: [{ type: "text", text }] });
    run("after-tool.mjs", check15({ documentNamePrefix: "Main.ACT_Save" }), w.env);
    assert.deepEqual(Object.keys(ledger(w.ws).pending), ["core.sub_log"]);
    run("after-tool.mjs", check15({ documentNamePrefix: "Core" }, "Core.SUB_Log: 1 error"), w.env);
    assert.deepEqual(Object.keys(ledger(w.ws).pending), ["core.sub_log"]);
    run("after-tool.mjs", check15({}), w.env);
    assert.deepEqual(ledger(w.ws).pending, {});
  } finally { w.done(); }
});

test("error gate: a parked document does not block, is reported once, and a clean check clears it", () => {
  const w = workspace();
  const PARK = path.join(HOOKS, "..", "skills", "studio-pro-authoring", "scripts", "park.mjs");
  const park = (...a) => spawnSync("node", [PARK, ...a], { encoding: "utf8", env: { ...process.env, ...w.env } });
  const cleanCheck = (prefix) => ({ hook_event_name: "PostToolUse", tool_name: "mcp__mendix__ped_check_errors", tool_input: { filters: { documentNamePrefix: prefix } }, tool_response: [{ type: "text", text: "No errors found." }] });
  try {
    run("before-write.mjs", write("ped_create_document", { documents: [
      { documentType: "Microflows$Microflow", moduleName: "Main", documentName: "ACT_Save" },
      { documentType: "Microflows$Microflow", moduleName: "Core", documentName: "SUB_Log" },
    ] }), w.env);

    assert.equal(park("Main.ACT_Save").status, 2, "a reason is required");
    assert.equal(park("Main.Nothing", "--reason", "x").status, 2, "only unchecked documents can be parked");
    const r = park("Main.ACT_Save", "--reason", "checker stale, Check ID 7");
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.deepEqual(Object.keys(ledger(w.ws).pending), ["core.sub_log"]);

    // The unparked document still blocks.
    assert.equal(run("error-gate.mjs", { hook_event_name: "Stop" }, w.env).decision, "block");
    run("after-tool.mjs", cleanCheck("Core.SUB_Log"), w.env);

    // Only the parked one is left: no block, one notice, then quiet.
    const notice = run("error-gate.mjs", { hook_event_name: "Stop" }, w.env);
    assert.equal(notice.decision, undefined);
    assert.match(notice.systemMessage, /Main\.ACT_Save \(checker stale, Check ID 7\)/);
    assert.equal(run("error-gate.mjs", { hook_event_name: "Stop" }, w.env), null);

    // A clean check that covers it clears it.
    run("after-tool.mjs", cleanCheck("Main"), w.env);
    assert.deepEqual(ledger(w.ws).parked, {});
  } finally { w.done(); }
});

test("after-tool: a repeated Check ID after a write is flagged as a stale checker", () => {
  const w = workspace();
  const listing = (id) => ({ hook_event_name: "PostToolUse", tool_name: "mcp__mendix__ped_check_errors", tool_input: { filters: { documentNamePrefix: "Main.ACT_Save" } }, tool_response: [{ type: "text", text: `Listing problems 1-1 (out of 1). Check ID: ${id}\n'Main.ACT_Save' (Microflows$Microflow):\n- [error] No action defined` }] });
  const ctx = (out) => (out && out.hookSpecificOutput && out.hookSpecificOutput.additionalContext) || "";
  try {
    const doc = write("ped_create_document", { documents: [{ documentType: "Microflows$Microflow", moduleName: "Main", documentName: "ACT_Save" }] });
    run("before-write.mjs", doc, w.env);
    assert.doesNotMatch(ctx(run("after-tool.mjs", listing(7), w.env)), /stale/);
    // Same ID with no write in between: a plain re-check, not stale.
    assert.doesNotMatch(ctx(run("after-tool.mjs", listing(7), w.env)), /stale/);
    run("before-write.mjs", doc, w.env);
    assert.match(ctx(run("after-tool.mjs", listing(7), w.env)), /checker is probably stale/);
    // A fresh ID after a write is fine.
    run("before-write.mjs", doc, w.env);
    assert.doesNotMatch(ctx(run("after-tool.mjs", listing(8), w.env)), /stale/);
  } finally { w.done(); }
});

test("handler guard: commit and push denied; run/stop follow allowRunApp; status passes", () => {
  const w = workspace();
  try {
    const h = (name, payload = {}) => ({ hook_event_name: "PreToolUse", tool_name: "mcp__mendix__execute_handler", tool_input: { name, payload } });
    assert.equal(decision(run("guard-handlers.mjs", h("vc_commit", { message: "x" }), w.env)), "deny");
    assert.equal(decision(run("guard-handlers.mjs", h("vc_push"), w.env)), "deny");
    assert.equal(decision(run("guard-handlers.mjs", h("mendix_app", { action: "run" }), w.env)), "ask");
    assert.equal(run("guard-handlers.mjs", h("mendix_app", { action: "status" }), w.env), null);
    assert.equal(run("guard-handlers.mjs", h("search_mendix_knowledge_base", { query: "x" }), w.env), null);
    assert.equal(decision(run("guard-handlers.mjs", { hook_event_name: "PreToolUse", tool_name: "mcp__mendix__execute_handler", tool_input: {} }, w.env)), "deny");

    const cfg = path.join(w.ws, ".claude", "mendix-project.json");
    fs.writeFileSync(cfg, JSON.stringify({ ...JSON.parse(fs.readFileSync(cfg, "utf8")), allowRunApp: true }));
    assert.equal(run("guard-handlers.mjs", h("mendix_app", { action: "run" }), w.env), null);
    assert.equal(run("guard-handlers.mjs", h("mendix_app", { action: "stop" }), w.env), null);
    assert.equal(decision(run("guard-handlers.mjs", h("vc_commit", { message: "x" }), w.env)), "deny");
  } finally { w.done(); }
});

test("reviewer guard: review agents write only to their memory folder", () => {
  const w = workspace();
  try {
    const ev = (agent_type, file_path) => ({ hook_event_name: "PreToolUse", tool_name: "Write", agent_type, tool_input: { file_path, content: "x" } });
    const mem = path.join(w.ws, ".claude", "agent-memory", "model-reviewer", "MEMORY.md");
    assert.equal(decision(run("guard-reviewers.mjs", ev("mendix-agentic:model-reviewer", path.join(w.ws, "CLAUDE.md")), w.env)), "deny");
    assert.equal(decision(run("guard-reviewers.mjs", ev("plan-critic", path.join(w.ws, "work", "plans", "X.md")), w.env)), "deny");
    assert.equal(run("guard-reviewers.mjs", ev("mendix-agentic:model-reviewer", mem), w.env), null);
    assert.equal(run("guard-reviewers.mjs", ev("general-purpose", path.join(w.ws, "CLAUDE.md")), w.env), null);
    assert.equal(run("guard-reviewers.mjs", { hook_event_name: "PreToolUse", tool_name: "Write", tool_input: { file_path: path.join(w.ws, "x") } }, w.env), null);
  } finally { w.done(); }
});

test("session start mentions parked plans", () => {
  const w = workspace();
  try {
    fs.mkdirSync(path.join(w.ws, "work", "plans"), { recursive: true });
    fs.writeFileSync(path.join(w.ws, "work", "plans", "ORX-12.md"), "# ORX-12 — x\n\n**Status:** Gate 4, building · **Updated:** 2026-10-22\n");
    fs.writeFileSync(path.join(w.ws, "work", "plans", "ORX-9.md"), "# ORX-9 — y\n\n**Status:** done · **Updated:** 2026-10-21\n");
    const r = spawnSync("node", [path.join(HOOKS, "session-start.mjs")], { input: JSON.stringify({ source: "startup" }), encoding: "utf8", env: { ...process.env, ...w.env } });
    assert.match(r.stdout, /ORX-12\.md \(Gate 4, building\)/);
    assert.doesNotMatch(r.stdout, /ORX-9/);
  } finally { w.done(); }
});

test("a write the naming check refuses leaves no ledger entry and no restore point", () => {
  const w = workspace();
  try {
    run("before-write.mjs", write("ped_create_document", { documents: [{ documentType: "Microflows$Microflow", moduleName: "Main", documentName: "SaveOrder", documentContent: {} }] }), w.env);
    const ledgerFile = path.join(w.ws, ".claude", "state", "ledger.json");
    assert.ok(!fs.existsSync(ledgerFile) || Object.keys(JSON.parse(fs.readFileSync(ledgerFile, "utf8")).pending).length === 0);
    run("before-write.mjs", write("ped_create_document", { documents: [{ documentType: "Microflows$Microflow", moduleName: "Main", documentName: "ACT_Order_Save", documentContent: {} }] }), w.env);
    assert.deepEqual(Object.keys(ledger(w.ws).pending), ["main.act_order_save"]);
  } finally { w.done(); }
});

test("error gate: a subagent is held only for its own writes", () => {
  const w = workspace();
  try {
    run("before-write.mjs", write("pg_patch_page", { moduleName: "Main", pageName: "Order_View", patches: [] }, { agent_id: "porter" }), w.env);
    assert.equal(run("error-gate.mjs", { hook_event_name: "SubagentStop", agent_id: "reviewer" }, w.env), null);
    assert.equal(run("error-gate.mjs", { hook_event_name: "SubagentStop", agent_id: "porter" }, w.env).decision, "block");
  } finally { w.done(); }
});

test("after a failed write, Claude is told it may still have landed", () => {
  const w = workspace();
  try {
    run("before-write.mjs", write("ped_update_document", { documentType: "Microflows$Microflow", documentName: "Main.ACT_Save", operations: [] }), w.env);
    const out = run("after-tool.mjs", { hook_event_name: "PostToolUseFailure", tool_name: "mcp__mendix__ped_update_document", tool_input: {} }, w.env);
    assert.match(out.hookSpecificOutput.additionalContext, /can still land/);
    assert.match(out.hookSpecificOutput.additionalContext, /Main\.ACT_Save/);
  } finally { w.done(); }
});

test("session start re-states unchecked and unsaved documents", () => {
  const w = workspace();
  try {
    // The last save happened in the past; a write after it counts as unsaved.
    const past = new Date(Date.now() - 60000);
    fs.utimesSync(path.join(w.app, "Demo.mpr"), past, past);
    run("before-write.mjs", write("ped_update_document", { documentType: "Microflows$Microflow", documentName: "Main.ACT_Save", operations: [] }), w.env);
    const r = spawnSync("node", [path.join(HOOKS, "session-start.mjs")], { input: JSON.stringify({ source: "compact" }), encoding: "utf8", env: { ...process.env, ...w.env } });
    assert.match(r.stdout, /not yet through a clean ped_check_errors: Main\.ACT_Save/);
    assert.match(r.stdout, /since Josh's last save.*Main\.ACT_Save/);
  } finally { w.done(); }
});

test("a write is only called unsaved on a Studio Pro version whose writes don't save themselves (SPB-161)", () => {
  const w = workspace();
  const settings = path.join(w.ws, ".claude", "mendix-project.json");
  const base = JSON.parse(fs.readFileSync(settings, "utf8"));
  const after = { hook_event_name: "PostToolUse", tool_name: "mcp__mendix__ped_create_module", tool_input: { moduleName: "Core" } };
  try {
    // The .mpr's time stays in the past, as it does when a write lands under mprcontents/ only.
    const past = new Date(Date.now() - 60000);
    fs.utimesSync(path.join(w.app, "Demo.mpr"), past, past);
    run("before-write.mjs", write("ped_create_module", { moduleName: "Core" }), w.env);
    for (const [version, unsaved] of [["11.12.2", true], [null, true], ["11.12.6", false], ["11.15.0", false]]) {
      fs.writeFileSync(settings, JSON.stringify({ ...base, studioProVersion: version ?? undefined }));
      const text = run("after-tool.mjs", after, w.env)?.hookSpecificOutput?.additionalContext || "";
      assert.equal(/last save/.test(text), unsaved, `${version}: ${text}`);
      const r = spawnSync("node", [path.join(HOOKS, "session-start.mjs")], { input: JSON.stringify({ source: "compact" }), encoding: "utf8", env: { ...process.env, ...w.env } });
      assert.equal(/last save/.test(r.stdout), unsaved, `${version} session start`);
    }
  } finally { w.done(); }
});

test("which Studio Pro versions save a write by themselves (SPB-161)", async () => {
  const { writesSaveThemselves } = await import("../hooks/lib.mjs");
  // true only where tested-limits.md says so (11.12.6, 11.15.x); untested versions keep the save note (null).
  const cases = { "11.12.2": false, "11.12.5": false, "11.12.6": true, "11.12.7": null, "11.13.0": null, "11.14.2": null, "11.15.0": true, "11.15.3": true, "11.16.0": null, "12.0.0": null, "10.24.0": null, "": null, "Mendix 11.15": null };
  for (const [v, want] of Object.entries(cases)) assert.equal(writesSaveThemselves(v), want, v);
  assert.equal(writesSaveThemselves(null), null);
  assert.equal(writesSaveThemselves(undefined), null);
});

test("an 11.12 error check with an empty documents list clears nothing (it checked nothing)", () => {
  const w = workspace();
  try {
    run("before-write.mjs", write("ped_update_document", { documentType: "Microflows$Microflow", documentName: "Main.ACT_Save", operations: [] }), w.env);
    const check = (documents) => run("after-tool.mjs", { hook_event_name: "PostToolUse", tool_name: "mcp__mendix__ped_check_errors", tool_input: { documents }, tool_response: { content: [{ type: "text", text: "No errors found." }] } }, w.env);
    const out = check([]);
    assert.match(out.hookSpecificOutput.additionalContext, /Still unchecked after this error check: Main\.ACT_Save/);
    assert.equal(check([{ documentType: "Microflows$Microflow", documentName: "Main.ACT_Save" }]), null);
  } finally { w.done(); }
});

test("auto-push: commits and pushes the workspace, skips secrets, never touches a Mendix repo", () => {
  const w = workspace();
  const remote = fs.mkdtempSync(path.join(os.tmpdir(), "mx-remote-"));
  try {
    execFileSync("git", ["init", "-q", "--bare", remote]);
    git(w.ws, "remote", "add", "origin", remote);
    fs.writeFileSync(path.join(w.ws, "CLAUDE.md"), "# Demo\n");
    // Built at runtime so this test file itself doesn't look like it holds a secret.
    fs.writeFileSync(path.join(w.ws, "notes.md"), ["api", "_key"].join("") + ' = "abcdefghijklmnopqrstuvwxyz"\n');
    fs.writeFileSync(path.join(w.ws, ".env"), "X=1\n");
    const out = run("auto-push.mjs", { hook_event_name: "Stop" }, w.env);
    const committed = git(w.ws, "show", "--name-only", "--format=", "HEAD").split("\n");
    assert.ok(committed.includes("CLAUDE.md"));
    assert.ok(!committed.includes("notes.md") && !committed.includes(".env"));
    assert.match(out.systemMessage, /notes\.md/);
    assert.equal(git(remote, "rev-parse", "main"), git(w.ws, "rev-parse", "HEAD"));

    // A modified tracked file listed first (status " M") keeps its full path.
    fs.writeFileSync(path.join(w.ws, ".gitignore"), "app/\n.claude/state/\n# changed\n");
    run("auto-push.mjs", { hook_event_name: "Stop" }, w.env);
    assert.deepEqual(git(w.ws, "show", "--name-only", "--format=", "HEAD").split("\n"), [".gitignore"]);
    assert.equal(git(w.ws, "status", "--porcelain", "--", ".gitignore"), "");

    // A commit someone else authored is not pushed.
    execFileSync("git", ["-C", w.ws, "-c", "user.email=stray@example.com", "-c", "user.name=Stray", "commit", "-q", "--allow-empty", "-m", "stray"]);
    const held = run("auto-push.mjs", { hook_event_name: "Stop" }, w.env);
    assert.match(held.systemMessage, /not pushed: 1 unpushed commit/);
    assert.notEqual(git(remote, "rev-parse", "main"), git(w.ws, "rev-parse", "HEAD"));

    // Pointed at the Mendix checkout itself, it refuses.
    fs.mkdirSync(path.join(w.app, ".claude"));
    fs.writeFileSync(path.join(w.app, ".claude", "mendix-project.json"), JSON.stringify({ backup: { autoPush: true } }));
    const refused = run("auto-push.mjs", { hook_event_name: "Stop" }, { CLAUDE_PROJECT_DIR: w.app });
    assert.match(refused.systemMessage, /refused/);
    assert.equal(git(w.app, "rev-list", "--count", "HEAD"), "1");
  } finally { w.done(); fs.rmSync(remote, { recursive: true, force: true }); }
});

test("auto-push: without a .gitignore it still never records the checkout, a nested repo or its state", () => {
  const w = workspace();
  try {
    fs.rmSync(path.join(w.ws, ".gitignore"));
    const mirror = path.join(w.ws, "mirror");
    fs.mkdirSync(mirror);
    git(mirror, "init", "-q");
    fs.mkdirSync(path.join(w.ws, ".claude", "state"), { recursive: true });
    fs.writeFileSync(path.join(w.ws, ".claude", "state", "ledger.json"), "{}");
    fs.writeFileSync(path.join(w.ws, "CLAUDE.md"), "# Demo\n");
    const out = run("auto-push.mjs", { hook_event_name: "Stop" }, w.env);
    const tracked = git(w.ws, "ls-files").split("\n");
    assert.ok(tracked.includes("CLAUDE.md"));
    assert.ok(!tracked.some((t) => t === "app" || t.startsWith("app/") || t === "mirror" || t.startsWith(".claude/state")), tracked.join(","));
    assert.match(out.systemMessage, /mirror.*separate git repo/);
  } finally { w.done(); }
});

test("hooks stay silent outside a starter workspace", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mx-plain-"));
  try {
    git(dir, "init", "-q");
    fs.writeFileSync(path.join(dir, "x.txt"), "x");
    assert.equal(run("auto-push.mjs", { hook_event_name: "Stop" }, { CLAUDE_PROJECT_DIR: dir }), null);
    assert.equal(git(dir, "status", "--porcelain"), "?? x.txt");
    assert.equal(run("error-gate.mjs", { hook_event_name: "Stop" }, { CLAUDE_PROJECT_DIR: dir }), null);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
