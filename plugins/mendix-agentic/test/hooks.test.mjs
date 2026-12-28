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
import { isCheck, recordAsked, recordSent } from "../hooks/lib.mjs";

const HOOKS = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "hooks");
const PLUGIN = path.join(HOOKS, "..");

let checks = 0;
function run(hook, event, env = {}, args = []) {
  // and connection-app.mjs, that a check was asked for
  if (hook === "after-tool.mjs" && env.CLAUDE_PROJECT_DIR && isCheck(event.tool_name, event.tool_input)) recordAsked(env.CLAUDE_PROJECT_DIR, event.tool_use_id ??= `check-${++checks}`);
  const r = spawnSync("node", [path.join(HOOKS, hook), ...args], {
    input: JSON.stringify(event),
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
  assert.equal(r.status, 0, `${hook} exited ${r.status}: ${r.stderr}`);
  // before-write.mjs on its own stands for pre-write.mjs here, which notes that the call went out (SPB-323)
  if (hook === "before-write.mjs" && env.CLAUDE_PROJECT_DIR) recordSent(env.CLAUDE_PROJECT_DIR, event.tool_use_id);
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
  // this Studio Pro's checker is known to keep up, so a clean answer counts at once (SPB-293; its own tests: error-check.test.mjs)
  fs.mkdirSync(path.join(ws, ".claude", "state"), { recursive: true });
  fs.writeFileSync(path.join(ws, ".claude", "state", "last-check.json"), JSON.stringify({ unknown: { steady: true, seenAt: Date.now() } }));
  return { ws, app, env: { CLAUDE_PROJECT_DIR: ws }, done: () => fs.rmSync(ws, { recursive: true, force: true }) };
}

const decision = (out) => out && out.hookSpecificOutput && out.hookSpecificOutput.permissionDecision;

// The old git guard hook is gone. Behind guard-discard.mjs, the git commands that throw away uncommitted work also wait for approval by Claude
// Code's own permission rules (ask rules, no longer deny), which the upgrade writes into the project's
// .claude/settings.json (lib/git-ask.mjs).
test("the old git guard hook is gone (guard-discard.mjs is the typed yes); the ask list is exactly the six commands, for Bash and PowerShell", async () => {
  const cfg = JSON.parse(fs.readFileSync(path.join(PLUGIN, "hooks", "hooks.json"), "utf8"));
  const commands = Object.values(cfg.hooks).flat().flatMap((g) => g.hooks.map((h) => h.command)).join(" ");
  assert.doesNotMatch(commands, /guard-git/);
  assert.equal(fs.existsSync(path.join(PLUGIN, "hooks", "guard-git.mjs")), false);
  assert.equal(fs.existsSync(path.join(PLUGIN, "hooks", "look-only.mjs")), false);
  const shell = cfg.hooks.PreToolUse.filter((h) => h.matcher === "^(Bash|PowerShell|Monitor)$").flatMap((h) => h.hooks.map((x) => x.command)).join(" ");
  assert.match(shell, /guard-exec\.mjs/);
  assert.match(shell, /guard-vc\.mjs/);
  assert.equal(fs.existsSync(path.join(PLUGIN, "lib", "git-deny.mjs")), false);
  const D = await import("../lib/git-ask.mjs");
  assert.deepEqual(D.ASKED_GIT, ["reset", "checkout", "restore", "clean", "stash", "switch"]);
  assert.deepEqual(D.ASK_RULES, D.ASKED_GIT.flatMap((c) => [`Bash(git ${c}:*)`, `PowerShell(git ${c}:*)`]));
});

// SPB-116: every tool matcher reaches exactly its own tools, whichever way Claude Code reads it, so a tool whose name
// only contains another's (BashOutput, mcp__x__run_Bash) never reaches a hook meant for that other tool. Claude Code
// reads a matcher made only of letters, digits, _ and | as a list of exact names, "*" as every tool, and anything else
// as a regular expression tested unanchored; reached() does the same.
const reached = (matcher, tool) => !matcher || matcher === "*" ? true
  : /^[a-zA-Z0-9_|]+$/.test(matcher) ? matcher.split("|").includes(tool) : new RegExp(matcher).test(tool);
// a regex anchored round all of it: ^ first, $ last, and no | outside a group (^a|b$ is "^a" or "b$")
function anchored(re) {
  if (!re.startsWith("^") || !re.endsWith("$") || re.endsWith("\\$")) return false;
  let depth = 0, inClass = false;
  for (let i = 0; i < re.length; i++) {
    const c = re[i];
    if (c === "\\") { i++; continue; }
    if (inClass) { if (c === "]") inClass = false; continue; }
    if (c === "[") inClass = true;
    else if (c === "(") depth++;
    else if (c === ")") depth--;
    else if (c === "|" && depth === 0) return false;
  }
  return true;
}
const LOOKALIKES = ["BashOutput", "KillBash", "PowerShellX", "MonitorX", "mcp__x__run_Bash", "xBash", "Bash2"];
function matcherProblems(cfg) {
  const problems = [];
  for (const ev of ["PreToolUse", "PostToolUse", "PostToolUseFailure"])
    for (const g of cfg.hooks[ev]) {
      if (g.matcher === "*") continue;
      // a regex is anchored round the whole alternation, so read unanchored it means what it says
      if (!/^[a-zA-Z0-9_|]+$/.test(g.matcher) && !anchored(g.matcher)) problems.push(`${ev}: ${g.matcher} isn't anchored round all of it`);
      const shell = g.hooks.some((h) => /guard-exec|guard-vc/.test(h.command));
      for (const t of LOOKALIKES) if (reached(g.matcher, t)) problems.push(`${ev}: ${g.matcher} reaches ${t}`);
      if (shell) for (const t of ["Bash", "PowerShell", "Monitor"]) if (!reached(g.matcher, t)) problems.push(`${ev}: ${g.matcher} misses ${t}`);
    }
  return problems;
}
test("every tool matcher in hooks.json is *, exact names or anchored round all of it, and reaches only its own tools, never a look-alike", () => {
  const cfg = JSON.parse(fs.readFileSync(path.join(PLUGIN, "hooks", "hooks.json"), "utf8"));
  assert.deepEqual(matcherProblems(cfg), []);
  const jira = cfg.hooks.PreToolUse.find((g) => g.hooks.some((h) => h.command.includes("outward-wording.mjs"))).matcher;
  assert.ok(reached(jira, "mcp__atlassian__addCommentToJiraIssue"));
  assert.ok(!reached(jira, "x_mcp__atlassian__addCommentToJiraIssue"), "a name that only contains an MCP tool's name");
});
test("the matcher check catches an alternation anchored only at its ends, and an unanchored one", () => {
  const withShell = (matcher) => ({ hooks: { PreToolUse: [{ matcher, hooks: [{ command: "node guard-exec.mjs" }] }], PostToolUse: [], PostToolUseFailure: [] } });
  assert.ok(reached("^Bash|PowerShell$", "BashOutput"), "^Bash|PowerShell$ is ^Bash or PowerShell$");
  const weak = matcherProblems(withShell("^Bash|PowerShell$"));
  assert.ok(weak.some((p) => /isn't anchored/.test(p)) && weak.some((p) => /reaches BashOutput/.test(p)), weak.join("\n"));
  assert.ok(matcherProblems(withShell("Bash.*|PowerShell")).some((p) => /reaches BashOutput/.test(p)));
  assert.ok(matcherProblems(withShell("^(Bash)$|^(PowerShell)$")).some((p) => /isn't/.test(p)));
  assert.deepEqual(matcherProblems(withShell("^(Bash|PowerShell|Monitor)$")), []);
  assert.ok(matcherProblems(withShell("^(Bash|PowerShell)$")).some((p) => /misses Monitor/.test(p)));
  assert.deepEqual(matcherProblems(withShell("Bash|PowerShell|Monitor")), [], "an exact-name list is exact");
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

// the block names the call in the shape this project's Studio Pro takes; 11.12.x refuses `filters`.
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
    assert.ok(r.includes(`Studio Pro it takes a documents list and has no filters: ped_check_errors ${docs}`), r);
    assert.doesNotMatch(r, /documentNamePrefix/);
    r = block("11.15.0");
    assert.ok(r.includes('ped_check_errors {"filters":{"documentNamePrefix":"Main"}}, then {"filters":{"documentNamePrefix":"Main.ACT_Save"}}'), r);
    assert.doesNotMatch(r, /"documents"/);
    for (const v of [null, "11.16.99", "12.0.0"]) {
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
    assert.doesNotMatch(ctx(run("after-tool.mjs", listing(7), w.env)), /old/);
    // Same ID with no write in between: a plain re-check, not stale.
    assert.doesNotMatch(ctx(run("after-tool.mjs", listing(7), w.env)), /old/);
    run("before-write.mjs", doc, w.env);
    assert.match(ctx(run("after-tool.mjs", listing(7), w.env)), /repeated check ID 7 .*may be old/);
    // A fresh ID after a write is fine.
    run("before-write.mjs", doc, w.env);
    assert.doesNotMatch(ctx(run("after-tool.mjs", listing(8), w.env)), /old/);
  } finally { w.done(); }
});

test("handler guard: commit and push denied; run/stop follow allowRunApp; status passes", () => {
  const w = workspace();
  try {
    const h = (name, payload = {}) => ({ hook_event_name: "PreToolUse", tool_name: "mcp__mendix__execute_handler", tool_input: { name, payload } });
    assert.equal(decision(run("guard-handlers.mjs", h("vc_commit", { message: "x" }), w.env)), "deny");
    for (const n of ["vc_push", " vc_push", "vc_pull\n", "\tVC_Commit "]) assert.equal(decision(run("guard-handlers.mjs", h(n), w.env)), "deny", JSON.stringify(n));
    assert.equal(decision(run("guard-handlers.mjs", h(" mendix_app", { action: "run" }), w.env)), "deny");
    for (const payload of [{ action: "run" }, { action: "stop" }, { action: "restart" }, {}]) {
      const out = run("guard-handlers.mjs", h("mendix_app", payload), w.env);
      assert.equal(decision(out), "deny"); assert.match(out.hookSpecificOutput.permissionDecisionReason, /allowRunApp isn't true.*Only Josh decides on that setting/);
    }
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

// SPB-218: a session run from the checkout has its memory folder inside the app; the reviewer may not write there
test("reviewer guard: a memory note is refused when the session runs from the Mendix checkout, unless .claude is kept there", () => {
  const w = workspace();
  try {
    const ev = (file_path) => ({ hook_event_name: "PreToolUse", tool_name: "Write", agent_type: "mendix-agentic:model-reviewer", tool_input: { file_path, content: "x" } });
    const appMem = path.join(w.app, ".claude", "agent-memory", "mendix-agentic-model-reviewer", "MEMORY.md");
    const fromApp = { CLAUDE_PROJECT_DIR: w.app };
    const out = run("guard-reviewers.mjs", ev(appMem), fromApp);
    assert.equal(decision(out), "deny");
    assert.match(out.hookSpecificOutput.permissionDecisionReason, /runs from the Mendix checkout .*holds an \.mpr.*run sessions from the workspace folder/);
    // from the workspace, the checkout's memory folder isn't the reviewer's, and the workspace's own is allowed
    assert.equal(decision(run("guard-reviewers.mjs", ev(appMem), w.env)), "deny");
    assert.equal(run("guard-reviewers.mjs", ev(path.join(w.ws, ".claude", "agent-memory", "m", "MEMORY.md")), w.env), null);
    // the workspace keeps .claude in its checkout on purpose (Titan Time): allowed from the checkout
    const cfg = path.join(w.ws, ".claude", "mendix-project.json");
    fs.writeFileSync(cfg, JSON.stringify({ ...JSON.parse(fs.readFileSync(cfg, "utf8")), keepInCheckout: ["CLAUDE.md", ".claude"] }));
    assert.equal(run("guard-reviewers.mjs", ev(appMem), fromApp), null);
    // another agent, and the main session, are not limited
    assert.equal(run("guard-reviewers.mjs", { ...ev(appMem), agent_type: "general-purpose" }, fromApp), null);
    // review of SPB-218: a session started in a folder under the checkout is inside the app too; the nearest folder up
    // that holds the .mpr is the checkout, and keepInCheckout is read for it
    fs.writeFileSync(cfg, JSON.stringify({ ...JSON.parse(fs.readFileSync(cfg, "utf8")), keepInCheckout: [] }));
    const sub = path.join(w.app, "javasource");
    fs.mkdirSync(sub);
    const subMem = path.join(sub, ".claude", "agent-memory", "mendix-agentic-model-reviewer", "MEMORY.md");
    const fromSub = run("guard-reviewers.mjs", ev(subMem), { CLAUDE_PROJECT_DIR: sub });
    assert.equal(decision(fromSub), "deny");
    assert.ok(fromSub.hookSpecificOutput.permissionDecisionReason.includes(`(${w.app} holds an .mpr; the session's folder ${sub} is inside it)`), fromSub.hookSpecificOutput.permissionDecisionReason);
    fs.writeFileSync(cfg, JSON.stringify({ ...JSON.parse(fs.readFileSync(cfg, "utf8")), keepInCheckout: [".claude"] }));
    assert.equal(run("guard-reviewers.mjs", ev(subMem), { CLAUDE_PROJECT_DIR: sub }), null);
  } finally { w.done(); }
});

// SPB-233: session start tells the main session itself when it runs from the checkout, by the reviewer guard's own check
const startIn = (dir) => {
  const r = spawnSync("node", [path.join(HOOKS, "session-start.mjs")], { input: JSON.stringify({ source: "startup" }), encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: dir } });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
};
const IN_CHECKOUT = /mendix-agentic: WARNING: this session runs from the Mendix checkout/;
test("session start warns when the session runs from the Mendix checkout or a folder under it, not from the workspace", () => {
  const w = workspace();
  const cfg = path.join(w.ws, ".claude", "mendix-project.json");
  const setCfg = (extra) => fs.writeFileSync(cfg, JSON.stringify({ ...JSON.parse(fs.readFileSync(cfg, "utf8")), ...extra }));
  try {
    // from the workspace: the core and the project's lines, no warning
    const fromWs = startIn(w.ws);
    assert.match(fromWs, /Mendix workspace: Demo/);
    assert.doesNotMatch(fromWs, IN_CHECKOUT);
    // from the checkout: the warning alone (the workspace's settings and rules aren't there), naming both folders
    const fromApp = startIn(w.app);
    assert.match(fromApp, IN_CHECKOUT);
    assert.ok(fromApp.includes(`(${w.app} is the app's checkout)`), fromApp);
    assert.ok(fromApp.includes(`start the session from the workspace folder, ${w.ws}.`), fromApp);
    assert.match(fromApp, /\.claude\/agent-memory\/ included, is inside the app and can be committed with it/);
    assert.match(fromApp, /weren't loaded for this session/);
    assert.match(fromApp, /Before any work, tell Josh in one line, write no files here/);
    assert.doesNotMatch(fromApp, /## This session|Mendix workspace:/);
    // from a folder under the checkout
    const sub = path.join(w.app, "javasource");
    fs.mkdirSync(sub);
    assert.ok(startIn(sub).includes(`(${w.app} is the app's checkout; this session's folder ${sub} is inside it)`));
    // the project keeps .claude in its checkout on purpose (Titan Time): nothing said, as the guard allows it
    setCfg({ keepInCheckout: ["CLAUDE.md", ".claude"] });
    assert.equal(startIn(w.app), "");
    assert.equal(startIn(sub), "");
    setCfg({ keepInCheckout: [".claude/agent-memory"] });
    assert.equal(startIn(w.app), "");
    setCfg({ keepInCheckout: [] });
    // settings inside the checkout (a stray copy): the session gets the suite's lines, the warning first among them
    fs.mkdirSync(path.join(w.app, ".claude"));
    fs.writeFileSync(path.join(w.app, ".claude", "mendix-project.json"), JSON.stringify({ name: "Stray", checkout: "main" }));
    const stray = startIn(w.app);
    assert.match(stray, new RegExp(`## This session\\n\\n${IN_CHECKOUT.source}`));
    assert.doesNotMatch(stray, /weren't loaded/);
    // a settings file there that doesn't parse: the workspace's settings still name the checkout, so the warning comes
    fs.writeFileSync(path.join(w.app, ".claude", "mendix-project.json"), "{ not json");
    assert.match(startIn(w.app), IN_CHECKOUT);
    fs.rmSync(path.join(w.app, ".claude"), { recursive: true, force: true });
    // review of SPB-233: a stray .mpr at the workspace's own top level doesn't make the workspace a checkout
    fs.writeFileSync(path.join(w.ws, "old.mpr"), "");
    const wsStray = startIn(w.ws);
    assert.match(wsStray, /Mendix workspace: Demo/);
    assert.doesNotMatch(wsStray, IN_CHECKOUT);
    // the reviewer guard keeps SPB-218's rule there (a folder holding an .mpr), so it still refuses the memory note
    const note = { hook_event_name: "PreToolUse", tool_name: "Write", agent_type: "mendix-agentic:model-reviewer", tool_input: { file_path: path.join(w.ws, ".claude", "agent-memory", "m", "MEMORY.md"), content: "x" } };
    assert.equal(decision(run("guard-reviewers.mjs", note, w.env)), "deny");
    fs.rmSync(path.join(w.ws, "old.mpr"));
    assert.equal(run("guard-reviewers.mjs", note, w.env), null);
    // nor a folder of the workspace beside the checkout
    fs.mkdirSync(path.join(w.ws, "docs"));
    assert.equal(startIn(path.join(w.ws, "docs")), "");
    // a checkout further down (apps/main) is named by the workspace's settings, and its keepInCheckout counts
    setCfg({ checkout: "apps/main" });
    const nested = path.join(w.ws, "apps", "main");
    fs.mkdirSync(nested, { recursive: true });
    assert.ok(startIn(nested).includes(`(${nested} is the app's checkout)`));
    setCfg({ keepInCheckout: [".claude"] });
    assert.equal(startIn(nested), "");
  } finally { w.done(); }
});

// review of SPB-233: a stray .mpr in a parent folder (a Mendix folder, a home folder) isn't a checkout
test("session start: a stray .mpr above a workspace or an ordinary folder says nothing; a git checkout with no workspace does", () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "mx-stray-"));
  try {
    const mk = (p, c = "") => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, c); };
    // ...\Mendix\Stray.mpr beside ...\Mendix\Proj (a workspace whose checkout main\ holds its own .mpr)
    const parent = path.join(base, "Mendix"), ws = path.join(parent, "Proj");
    mk(path.join(parent, "Stray.mpr"));
    mk(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "Proj", checkout: "main" }));
    mk(path.join(ws, "main", "App.mpr"));
    const fromWs = startIn(ws);
    assert.match(fromWs, /Mendix workspace: Proj/);
    assert.doesNotMatch(fromWs, IN_CHECKOUT);
    assert.match(startIn(path.join(ws, "main")), IN_CHECKOUT, "its own checkout still warns");
    // an ordinary folder under the stray .mpr, and a home folder holding one
    fs.mkdirSync(path.join(parent, "notes"));
    assert.equal(startIn(path.join(parent, "notes")), "");
    const home = path.join(base, "home"), repo = path.join(home, "code", "repo");
    mk(path.join(home, "x.mpr"));
    fs.mkdirSync(repo, { recursive: true });
    assert.equal(startIn(repo), "");
    // with no workspace anywhere: a folder holding an .mpr warns, and so does a folder under a git checkout holding one
    const lone = path.join(base, "lone");
    mk(path.join(lone, "L.mpr"));
    const fromLone = startIn(lone);
    assert.ok(fromLone.includes(`(${lone} is the app's checkout)`), fromLone);
    assert.match(fromLone, /workspace folder \(the one with \.claude\/mendix-project\.json, usually just above the checkout\)/);
    fs.mkdirSync(path.join(lone, "javasource"));
    assert.equal(startIn(path.join(lone, "javasource")), "", "not a git checkout: a folder under it says nothing");
    fs.mkdirSync(path.join(lone, ".git"));
    assert.match(startIn(path.join(lone, "javasource")), IN_CHECKOUT, "a git checkout: a folder under it warns");
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

// review round 2 of SPB-233: the reviewer guard never refuses less than SPB-218's rule did, and session start warns
// where the session's own folder, or its git repository's top, plainly is an app
test("checkout folders the settings don't name: the guard refuses as SPB-218 did, session start warns where it is plainly an app", () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "mx-r2-"));
  try {
    const mk = (p, c) => { const f = path.join(base, p); fs.mkdirSync(c === undefined ? f : path.dirname(f), { recursive: true }); if (c !== undefined) fs.writeFileSync(f, c); return f; };
    const SF = path.join(".claude", "mendix-project.json");
    const guard = (dir) => decision(run("guard-reviewers.mjs", { hook_event_name: "PreToolUse", tool_name: "Write", agent_type: "mendix-agentic:model-reviewer", tool_input: { file_path: path.join(dir, ".claude", "agent-memory", "m", "MEMORY.md"), content: "x" } }, { CLAUDE_PROJECT_DIR: dir }));
    const cases = [];
    // a second git checkout beside the one the settings name
    mk(path.join("ws", SF), JSON.stringify({ checkout: "main" })); mk("ws/main/App.mpr", ""); mk("ws/main/.git"); mk("ws/other/App2.mpr", ""); mk("ws/other/.git");
    cases.push(["ws/other", "deny", true]);
    // a checkout carrying settings of its own ({}) and no workspace above
    mk(path.join("ws14", "main", SF), "{}"); mk("ws14/main/App.mpr", ""); mk("ws14/main/.git");
    cases.push(["ws14/main", "deny", true]);
    // a folder in a checkout that isn't a git repository (SVN): the guard refuses; session start can't tell it's an app
    mk("svn/App.mpr", ""); mk("svn/.svn"); mk("svn/sub");
    cases.push(["svn/sub", "deny", false]);
    // a folder in a checkout with no .git under a workspace whose settings don't parse: the same
    mk(path.join("ws8c", SF), "{ broken"); mk("ws8c/main/App.mpr", ""); mk("ws8c/main/sub");
    cases.push(["ws8c/main/sub", "deny", false]);
    // the checkout the settings name, and the workspace itself, for contrast
    cases.push(["ws/main", "deny", true], ["ws", null, false]);
    for (const [rel, refused, warned] of cases) {
      const dir = path.join(base, rel);
      assert.equal(guard(dir), refused, `guard in ${rel}`);
      const out = startIn(dir);
      assert.equal(IN_CHECKOUT.test(out), warned, `session start in ${rel}: ${out.slice(0, 300)}`);
      if (warned && rel !== "ws/main") assert.ok(out.includes(`(${dir} is the app's checkout)`), out);
    }
    // the guard says what it found: an .mpr in the folder, or the checkout a workspace's settings name
    const said = (dir) => run("guard-reviewers.mjs", { hook_event_name: "PreToolUse", tool_name: "Write", agent_type: "mendix-agentic:model-reviewer", tool_input: { file_path: path.join(dir, ".claude", "agent-memory", "m", "MEMORY.md"), content: "x" } }, { CLAUDE_PROJECT_DIR: dir }).hookSpecificOutput.permissionDecisionReason;
    assert.ok(said(path.join(base, "ws", "other")).includes(`(${path.join(base, "ws", "other")} holds an .mpr)`));
    mk(path.join("wn", SF), JSON.stringify({ checkout: "apps/main" })); mk("wn/apps/main/sub");
    assert.ok(said(path.join(base, "wn", "apps", "main", "sub")).includes(`(${path.join(base, "wn", "apps", "main")} is the app's checkout, as ${path.join(base, "wn")}'s settings name it; the session's folder ${path.join(base, "wn", "apps", "main", "sub")} is inside it)`));
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

// review of SPB-233: a workspace that is its own checkout (checkout ".", as the throwaway is)
test("session start: a workspace that is its own checkout is quiet at its top level, and a folder under it is sent there", () => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-dot-"));
  try {
    fs.mkdirSync(path.join(ws, ".claude"));
    fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "Throwaway", checkout: "." }));
    fs.writeFileSync(path.join(ws, "T.mpr"), "");
    const top = startIn(ws);
    assert.match(top, /Mendix workspace: Throwaway/);
    assert.doesNotMatch(top, IN_CHECKOUT);
    const sub = path.join(ws, "javasource");
    fs.mkdirSync(sub);
    const fromSub = startIn(sub);
    assert.ok(fromSub.includes(`(${ws} is the app's checkout; this session's folder ${sub} is inside it)`), fromSub);
    assert.ok(fromSub.includes(`start the session from the workspace folder, ${ws}.`), fromSub);
    // its settings broken: session start names the broken file and doesn't send the session to the folder it is in
    fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), "{ bad");
    const broken = startIn(ws);
    assert.match(broken, /doesn't parse/);
    assert.doesNotMatch(broken, IN_CHECKOUT);
  } finally { fs.rmSync(ws, { recursive: true, force: true }); }
});

test("reviewer guard on 11.17: a review agent's scripts may read, never write", () => {
  const w = workspace();
  try {
    const ev = (agent_type, script) => ({ hook_event_name: "PreToolUse", tool_name: "mcp__mendix__lisp_run_script", agent_type, tool_input: { script } });
    const read = '(read (Microflows$Microflow M.ACT_X :depth 4))\n(check-errors :type Microflows$Microflow :document M.ACT_X)';
    assert.equal(run("guard-reviewers.mjs", ev("mendix-agentic:model-reviewer", read), w.env), null);
    for (const write of ["(update Microflows$Microflow M.ACT_X (set (id \"a1\") :caption \"x\"))", "(read (A B))\n(delete-document Microflows$Microflow M.ACT_X)", "(create-module Z)"]) {
      assert.equal(decision(run("guard-reviewers.mjs", ev("mendix-agentic:model-reviewer", write), w.env)), "deny", write);
      assert.equal(decision(run("guard-reviewers.mjs", ev("adjudicator", write), w.env)), "deny", write);
    }
    // a command 11.17 doesn't have counts as a write, and the refusal names it and what lists instead (SPB-234)
    const listing = run("guard-reviewers.mjs", ev("mendix-agentic:model-reviewer", "(list-documents)\n(list-modules)"), w.env);
    assert.equal(decision(listing), "deny");
    assert.match(listing.hookSpecificOutput.permissionDecisionReason, /list-documents, list-modules are not read commands over this connection.*find-document.*list-folder.*list_modules tool/);
    const known = run("guard-reviewers.mjs", ev("adjudicator", "(create-module Z)"), w.env);
    assert.equal(decision(known), "deny");
    assert.doesNotMatch(known.hookSpecificOutput.permissionDecisionReason, /not a read command/, "a known write isn't called unknown");
    // review of SPB-234: each of these is refused, and the reason names only what is really there
    const reason = (script) => {
      const r = run("guard-reviewers.mjs", ev("mendix-agentic:model-reviewer", script), w.env);
      assert.equal(decision(r), "deny", script);
      return r.hookSpecificOutput.permissionDecisionReason;
    };
    for (const s of ["(read (A B)) ; (list-documents)", "(read (A B)) #| (list-documents) |#"]) {
      assert.match(reason(s), /has a comment/, s);
      assert.doesNotMatch(reason(s), /list-documents|no command/, s);
    }
    for (const s of ["foo", "((list-documents))"]) assert.match(reason(s), /a form with no command name/, s);
    for (const s of ["foo", "((list-documents))"]) assert.doesNotMatch(reason(s), /\(no command\)|list_modules/, s);
    assert.doesNotMatch(reason("(let ((m 1)) (read (A B)))"), /list_modules|find-document \(|list-folder Module/);
    const mixed = reason("(find-document Pages$Page Main) (list-documents) (create-module Z)");
    assert.doesNotMatch(mixed, /list-documents is not|list_modules/, "a known write is the reason");
    assert.equal(run("guard-reviewers.mjs", ev("mendix-agentic:model-reviewer", "(find-document Pages$Page Main)\n(list-folder Main \"Pages\")"), w.env), null);
    // the builder and the main session are not review agents
    assert.equal(run("guard-reviewers.mjs", ev("mendix-agentic:model-builder", "(create-module Z)"), w.env), null);
    assert.equal(run("guard-reviewers.mjs", { hook_event_name: "PreToolUse", tool_name: "mcp__mendix__lisp_run_script", tool_input: { script: "(create-module Z)" } }, w.env), null);
  } finally { w.done(); }
});

test("session start mentions parked plans", () => {
  const w = workspace();
  try {
    fs.mkdirSync(path.join(w.ws, "work", "plans"), { recursive: true });
    fs.writeFileSync(path.join(w.ws, "work", "plans", "ORX-12.md"), "# ORX-12 — x\n\n**Status:** the Code Reviewer, building · **Updated:** 2026-10-22\n");
    fs.writeFileSync(path.join(w.ws, "work", "plans", "ORX-9.md"), "# ORX-9 — y\n\n**Status:** done · **Updated:** 2026-10-21\n");
    const r = spawnSync("node", [path.join(HOOKS, "session-start.mjs")], { input: JSON.stringify({ source: "startup" }), encoding: "utf8", env: { ...process.env, ...w.env } });
    assert.match(r.stdout, /ORX-12\.md \(the Code Reviewer, building\)/);
    assert.doesNotMatch(r.stdout, /ORX-9/);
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

// SPB-058: WebCoQuote, 11.12.2. A refused create made nothing, so it owes no check and no save.
const REFUSED_QUEUE = "Creating documents failed (1 of 1):\nERROR: 'SalesQuotation.TaskQueue_SendEmails': Document type 'Queues$Queue' cannot be created.";
const queueCreate = { documents: [{ documentType: "Queues$Queue", moduleName: "SalesQuotation", documentName: "TaskQueue_SendEmails" }] };
const after = (tool, input, text, extra = {}) => ({ hook_event_name: "PostToolUse", tool_name: `mcp__mendix__${tool}`, tool_input: input, tool_response: { content: [{ type: "text", text }] }, ...extra });
function onOld1112(w) {
  const settings = path.join(w.ws, ".claude", "mendix-project.json");
  fs.writeFileSync(settings, JSON.stringify({ ...JSON.parse(fs.readFileSync(settings, "utf8")), studioProVersion: "11.12.2" }));
  const past = new Date(Date.now() - 60000);
  fs.utimesSync(path.join(w.app, "Demo.mpr"), past, past);
}

test("SPB-058: a refused ped_create_document is not recorded as written and gets no save note", () => {
  const w = workspace();
  try {
    onOld1112(w);
    run("before-write.mjs", write("ped_create_document", queueCreate, { tool_use_id: "c1" }), w.env);
    assert.deepEqual(Object.keys(ledger(w.ws).pending), ["salesquotation.taskqueue_sendemails"]);
    const text = run("after-tool.mjs", after("ped_create_document", queueCreate, REFUSED_QUEUE, { tool_use_id: "c1" }), w.env)?.hookSpecificOutput?.additionalContext || "";
    assert.doesNotMatch(text, /Unchecked|Not yet saved|save-app/);
    assert.match(text, /refused this create, so nothing was made: SalesQuotation\.TaskQueue_SendEmails owes no error check and no save/);
    assert.deepEqual(ledger(w.ws).pending, {});
    assert.deepEqual(ledger(w.ws).writes, []);
    assert.equal(run("error-gate.mjs", { hook_event_name: "Stop", stop_hook_active: false }, w.env), null);
    // the same reply as a bare list of content blocks
    run("before-write.mjs", write("ped_create_document", queueCreate, { tool_use_id: "c2" }), w.env);
    run("after-tool.mjs", { ...after("ped_create_document", queueCreate, ""), tool_use_id: "c2", tool_response: [{ type: "text", text: REFUSED_QUEUE }] }, w.env);
    assert.deepEqual(ledger(w.ws).pending, {});
  } finally { w.done(); }
});

// 11.12.6 / 11.15.0's refused update (spb-015-evidence/11.12.6-throwaway-run2-role-missing.json): a remove before the
// failing operation can have persisted, so the document still owes its check
const REFUSED_UPDATE = "ERROR: Update operation failed with errors (in format [<operation index>]<operationPath>: <output>):\n'[0]/entities/0/accessRules': Validation errors in form {path: message}: {\"/moduleRoles/0\":\"Reference with qualified name MyFirstModule.Administrator of type Security$ModuleRole not found.\"}\n<system-reminder>No changes have been saved. However, remove, overwrite, or rename operations can have persisted side effects. If any such operations were attempted, check whether their effects persisted and revert them if necessary. CAREFULLY ANALYZE THE ERROR MESSAGES AND PLAN THE NEXT STEPS.</system-reminder>";

test("SPB-058: a refused update, page patch or module create keeps its check (only creates are cleared)", () => {
  const w = workspace();
  try {
    onOld1112(w);
    const upd = { documentType: "DomainModels$DomainModel", documentName: "Main", operations: [{ op: "remove" }, { op: "add" }] };
    run("before-write.mjs", write("ped_update_document", upd, { tool_use_id: "u1" }), w.env);
    const text = run("after-tool.mjs", after("ped_update_document", upd, REFUSED_UPDATE, { tool_use_id: "u1" }), w.env).hookSpecificOutput.additionalContext;
    assert.match(text, /Unchecked until ped_check_errors runs clean on them: Main\./);
    assert.doesNotMatch(text, /refused/);
    assert.deepEqual(Object.keys(ledger(w.ws).pending), ["main"]);
    assert.equal(run("error-gate.mjs", { hook_event_name: "Stop", stop_hook_active: false }, w.env).decision, "block");
    // 11.12.2's every-operation-failed shape on an update, a page patch and a module create: all still tracked
    const upd2 = { documentType: "Microflows$Microflow", documentName: "Main.ACT_X", operations: [] };
    run("before-write.mjs", write("ped_update_document", upd2, { tool_use_id: "u2" }), w.env);
    run("after-tool.mjs", after("ped_update_document", upd2, "Applying operations failed (1 of 1):\nERROR: '[0]/x': bad op", { tool_use_id: "u2" }), w.env);
    const pg = { moduleName: "Main", pageName: "Home", patches: [] };
    run("before-write.mjs", write("pg_patch_page", pg, { tool_use_id: "p1" }), w.env);
    run("after-tool.mjs", after("pg_patch_page", pg, "ERROR: patch refused", { tool_use_id: "p1" }), w.env);
    run("before-write.mjs", write("ped_create_module", { moduleName: "Core" }, { tool_use_id: "m1" }), w.env);
    run("after-tool.mjs", after("ped_create_module", { moduleName: "Core" }, "ERROR: module refused", { tool_use_id: "m1" }), w.env);
    assert.deepEqual(Object.keys(ledger(w.ws).pending).sort(), ["core", "main", "main.act_x", "main.home"]);
  } finally { w.done(); }
});

test("SPB-058: a refused create never clears a name another write made, with or without an id", () => {
  const w = workspace();
  try {
    onOld1112(w);
    // an earlier applied write with no tool_use_id (its toolUseIds stay [])
    const upd = { documentType: "Queues$Queue", documentName: "SalesQuotation.TaskQueue_SendEmails", operations: [] };
    run("before-write.mjs", write("ped_update_document", upd), w.env);
    assert.deepEqual(ledger(w.ws).pending["salesquotation.taskqueue_sendemails"].toolUseIds, []);
    run("before-write.mjs", write("ped_create_document", queueCreate, { tool_use_id: "t2" }), w.env);
    run("after-tool.mjs", after("ped_create_document", queueCreate, REFUSED_QUEUE, { tool_use_id: "t2" }), w.env);
    assert.ok(ledger(w.ws).pending["salesquotation.taskqueue_sendemails"]);
    // and an earlier call with an id
    const v = workspace();
    try {
      onOld1112(v);
      run("before-write.mjs", write("ped_update_document", upd, { tool_use_id: "t1" }), v.env);
      run("before-write.mjs", write("ped_create_document", queueCreate, { tool_use_id: "t2" }), v.env);
      run("after-tool.mjs", after("ped_create_document", queueCreate, REFUSED_QUEUE, { tool_use_id: "t2" }), v.env);
      assert.ok(ledger(v.ws).pending["salesquotation.taskqueue_sendemails"]);
    } finally { v.done(); }
  } finally { w.done(); }
});

// second review's probes: a name is cleared only when the create-failure reply names it and the call asked for it once
test("SPB-058: a create is cleared only by name, only when asked for once; a bare ERROR clears nothing", () => {
  const d = (m, n) => ({ documentType: "Microflows$Microflow", moduleName: m, documentName: n });
  const cases = [
    // [documents, reply, pending afterwards]
    [[d("M", "Q"), d("M", "Q")], "Creating documents partially succeeded (1 of 2). Failures:\nERROR: 'M.Q': A document with name 'Q' already exists.", ["m.q"]],
    [[d("M", "Q"), d("M", "q")], "Creating documents partially succeeded (1 of 2). Failures:\nERROR: 'M.q': name already in use.", ["m.q"]],
    [[d("M", "A"), d("M", "B")], "Creating documents failed (1 of 1):\nERROR: 'M.B': cannot be created.", ["m.a"]],
    [[d("M", "A"), d("M", "B")], "ERROR: Backend failed to handle the request. Response code: 500.", ["m.a", "m.b"]],
    [[d("M", "A")], "ERROR: The operation has timed out.", ["m.a"]],
  ];
  cases.forEach(([documents, reply, want], i) => {
    const w = workspace();
    try {
      onOld1112(w);
      const input = { documents };
      run("before-write.mjs", write("ped_create_document", input, { tool_use_id: `x${i}` }), w.env);
      run("after-tool.mjs", after("ped_create_document", input, reply, { tool_use_id: `x${i}` }), w.env);
      assert.deepEqual(Object.keys(ledger(w.ws).pending).sort(), want, reply);
    } finally { w.done(); }
  });
});

test("SPB-058: a content list sent as a JSON string is read; a refusal that keeps a name keeps its save note", () => {
  const w = workspace();
  try {
    onOld1112(w);
    run("before-write.mjs", write("ped_create_document", queueCreate, { tool_use_id: "j1" }), w.env);
    run("after-tool.mjs", { ...after("ped_create_document", queueCreate, ""), tool_use_id: "j1", tool_response: JSON.stringify([{ type: "text", text: REFUSED_QUEUE }]) }, w.env);
    assert.deepEqual(ledger(w.ws).pending, {});
    // a string that only looks like JSON is read as text, and stays safe
    run("before-write.mjs", write("ped_create_document", queueCreate, { tool_use_id: "j2" }), w.env);
    run("after-tool.mjs", { ...after("ped_create_document", queueCreate, ""), tool_use_id: "j2", tool_response: "[not json" }, w.env);
    assert.ok(ledger(w.ws).pending["salesquotation.taskqueue_sendemails"]);
  } finally { w.done(); }
  // an id-less earlier write trimmed from the log: the refused create keeps the name, and its own write still owes a save
  const v = workspace();
  try {
    onOld1112(v);
    run("before-write.mjs", write("ped_update_document", { documentType: "Queues$Queue", documentName: "SalesQuotation.TaskQueue_SendEmails", operations: [] }), v.env);
    const f = path.join(v.ws, ".claude", "state", "ledger.json");
    fs.writeFileSync(f, JSON.stringify({ ...ledger(v.ws), writes: [] }));
    run("before-write.mjs", write("ped_create_document", queueCreate, { tool_use_id: "b" }), v.env);
    const text = run("after-tool.mjs", after("ped_create_document", queueCreate, REFUSED_QUEUE, { tool_use_id: "b" }), v.env).hookSpecificOutput.additionalContext;
    assert.ok(ledger(v.ws).pending["salesquotation.taskqueue_sendemails"]);
    assert.deepEqual(ledger(v.ws).writes.map((x) => x.toolUseId), ["b"]);
    assert.match(text, /Not yet saved .*save-app\.ps1/);
  } finally { v.done(); }
});

test("SPB-058: replies that don't say a create was refused clear nothing", () => {
  const w = workspace();
  try {
    onOld1112(w);
    const replies = [
      "Error handler set on Main.ACT_Save", // lower-case "Error": not Studio Pro's ERROR:
      "Creating documents failed (0 of 1)", // nothing failed
      "Created 1 document. Note: ERROR: 'SalesQuotation.TaskQueue_SendEmails' was mentioned", // not a create-failure reply
    ];
    replies.forEach((r, i) => {
      run("before-write.mjs", write("ped_create_document", queueCreate, { tool_use_id: `n${i}` }), w.env);
      run("after-tool.mjs", after("ped_create_document", queueCreate, r, { tool_use_id: `n${i}` }), w.env);
      assert.ok(ledger(w.ws).pending["salesquotation.taskqueue_sendemails"], r);
    });
  } finally { w.done(); }
});

test("SPB-058: a create that succeeds is still tracked, and a refusal never clears what succeeded or an earlier write", () => {
  const w = workspace();
  try {
    onOld1112(w);
    const ok = { documents: [{ documentType: "Microflows$Microflow", moduleName: "Main", documentName: "ACT_Save" }] };
    run("before-write.mjs", write("ped_create_document", ok, { tool_use_id: "s1" }), w.env);
    const text = run("after-tool.mjs", after("ped_create_document", ok, "Created documents (1 of 1): Main.ACT_Save", { tool_use_id: "s1" }), w.env).hookSpecificOutput.additionalContext;
    assert.match(text, /Unchecked until ped_check_errors runs clean on them: Main\.ACT_Save\./);
    assert.match(text, /Not yet saved .*save-app\.ps1/);
    assert.doesNotMatch(text, /refused/);
    assert.deepEqual(Object.keys(ledger(w.ws).pending), ["main.act_save"]);

    // two creates, one refused (the partial shape Studio Pro sends, spb-015-evidence/11.12.2-tt-proof.json): only the
    // refused one leaves
    const two = { documents: [queueCreate.documents[0], { documentType: "Microflows$Microflow", moduleName: "Main", documentName: "ACT_Two" }] };
    run("before-write.mjs", write("ped_create_document", two, { tool_use_id: "s2" }), w.env);
    const partial = "Creating documents partially succeeded (1 of 2). Failures:\nERROR: 'SalesQuotation.TaskQueue_SendEmails': Document type 'Queues$Queue' cannot be created.";
    run("after-tool.mjs", after("ped_create_document", two, partial, { tool_use_id: "s2" }), w.env);
    assert.deepEqual(Object.keys(ledger(w.ws).pending).sort(), ["main.act_save", "main.act_two"]);

    // a failure (it may have timed out and still land) keeps the create pending, whatever its text
    run("before-write.mjs", write("ped_create_document", queueCreate, { tool_use_id: "s5" }), w.env);
    run("after-tool.mjs", { ...after("ped_create_document", queueCreate, REFUSED_QUEUE, { tool_use_id: "s5" }), hook_event_name: "PostToolUseFailure" }, w.env);
    assert.ok(ledger(w.ws).pending["salesquotation.taskqueue_sendemails"]);
  } finally { w.done(); }
});

// SPB-089: live 11.12.6 replies (throwaway, 2026-12-10, planning/tools/capture-refused-create.mjs), saved as the MCP
// server sent them: the JSON-RPC result, with its trailing space and <system-reminder> line. The SPB-058 parsing above
// was built from a report; these are the real thing, given to the hook as the whole result and as its content list.
const live1112 = (name) => JSON.parse(fs.readFileSync(new URL(`./fixtures/studio-pro-11.12/ped_create_document.${name}.11.12.6.json`, import.meta.url), "utf8"));
test("SPB-089: live 11.12.6 refused-create replies clear exactly the documents Studio Pro refused", () => {
  const cases = [
    // [fixture, pending afterwards, names the hook says were refused]
    ["refused", [], ["MyFirstModule.ZZ089_Queue"]],
    ["both-failed", [], ["MyFirstModule.ZZ089_Queue", "MyFirstModule.ZZ089_EnumBad"]],
    ["partial", ["myfirstmodule.zz089_enum"], ["MyFirstModule.ZZ089_Queue"]],
  ];
  for (const [name, want, refused] of cases) {
    const fx = live1112(name);
    assert.equal(fx.result.isError, false, `${name}: 11.12.6 sends a refused create as a success`);
    for (const [shape, response] of [["result", fx.result], ["content list", fx.result.content]]) {
      const w = workspace();
      try {
        onOld1112(w);
        run("before-write.mjs", write("ped_create_document", fx.arguments, { tool_use_id: "live" }), w.env);
        const text = run("after-tool.mjs", { hook_event_name: "PostToolUse", tool_name: "mcp__mendix__ped_create_document", tool_input: fx.arguments, tool_response: response, tool_use_id: "live" }, w.env)?.hookSpecificOutput?.additionalContext || "";
        assert.deepEqual(Object.keys(ledger(w.ws).pending).sort(), want, `${name} (${shape})`);
        assert.match(text, new RegExp(`refused this create, so nothing was made: ${refused.join(", ").replace(/\./g, "\\.")} owes? no error check`), `${name} (${shape})`);
        if (!want.length) assert.doesNotMatch(text, /Unchecked|Not yet saved/, `${name} (${shape})`);
        else assert.match(text, /Unchecked until ped_check_errors runs clean on them: MyFirstModule\.ZZ089_Enum\./, `${name} (${shape})`);
      } finally { w.done(); }
    }
  }
});

test("session start re-states unchecked and unsaved documents", () => {
  const w = workspace();
  try {
    // The last save happened in the past; a write after it counts as unsaved.
    const past = new Date(Date.now() - 60000);
    fs.utimesSync(path.join(w.app, "Demo.mpr"), past, past);
    run("before-write.mjs", write("ped_update_document", { documentType: "Microflows$Microflow", documentName: "Main.ACT_Save", operations: [] }), w.env);
    const r = spawnSync("node", [path.join(HOOKS, "session-start.mjs")], { input: JSON.stringify({ source: "compact" }), encoding: "utf8", env: { ...process.env, ...w.env } });
    assert.match(r.stdout, /not yet through a clean error check \(ped_check_errors, or check-errors on 11\.17\): Main\.ACT_Save/);
    assert.match(r.stdout, /Not yet saved.*Main.ACT_Save.*without asking Josh.*save-app.ps1.*-Mpr .*Demo.mpr.*-StateDir /);
    // A save attempt after the write (saved or not confirmed) stops the note repeating for it.
    fs.writeFileSync(path.join(w.ws, ".claude", "state", "save-attempt.json"), "﻿" + JSON.stringify({ at: Date.now() + 1000, saved: false }));
    const again = spawnSync("node", [path.join(HOOKS, "session-start.mjs")], { input: JSON.stringify({ source: "compact" }), encoding: "utf8", env: { ...process.env, ...w.env } });
    assert.doesNotMatch(again.stdout, /Not yet saved/);
  } finally { w.done(); }
});

test("a write is only called unsaved on a Studio Pro version whose writes don't save themselves", () => {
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
      assert.equal(/Not yet saved.*save-app.ps1/.test(text), unsaved, `${version}: ${text}`);
      const r = spawnSync("node", [path.join(HOOKS, "session-start.mjs")], { input: JSON.stringify({ source: "compact" }), encoding: "utf8", env: { ...process.env, ...w.env } });
      assert.equal(/Not yet saved/.test(r.stdout), unsaved, `${version} session start`);
    }
  } finally { w.done(); }
});

test("which Studio Pro versions save a write by themselves", async () => {
  const { writesSaveThemselves } = await import("../hooks/lib.mjs");
  // true only where tested-limits.md says so (lib/studio-pro-versions.mjs); untested versions keep the save note (null).
  const cases = { "11.12.2": false, "11.12.4": false, "11.12.5": true, "11.12.6": true, "11.12.7": true, "11.12.99": null, "11.13.0": false, "11.14.0": false, "11.14.99": null, "11.15.0": true, "11.15.99": null, "11.16.0": true, "11.17.0": true, "11.17.1": true, "11.18.0": true, "11.18.99": null, "12.0.0": null, "10.24.0": null, "": null, "Mendix 11.15": null };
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
    const side = path.join(w.ws, "tests");
    fs.mkdirSync(side);
    git(side, "init", "-q");
    fs.mkdirSync(path.join(w.ws, ".claude", "state"), { recursive: true });
    fs.writeFileSync(path.join(w.ws, ".claude", "state", "ledger.json"), "{}");
    fs.writeFileSync(path.join(w.ws, "CLAUDE.md"), "# Demo\n");
    const out = run("auto-push.mjs", { hook_event_name: "Stop" }, w.env);
    const tracked = git(w.ws, "ls-files").split("\n");
    assert.ok(tracked.includes("CLAUDE.md"));
    assert.ok(!tracked.some((t) => t === "app" || t.startsWith("app/") || t === "tests" || t.startsWith(".claude/state")), tracked.join(","));
    assert.match(out.systemMessage, /tests.*separate git repo/);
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

// ---- Studio Pro 11.17: model writes are lisp_run_script scripts (SPB-067, SPB-068) ----
const lisp = (script, extra = {}) => write("lisp_run_script", { script }, extra);
const answer = (script, strings, extra = {}) => ({
  hook_event_name: "PostToolUse", tool_name: "mcp__mendix__lisp_run_script", tool_input: { script },
  tool_response: [{ type: "text", text: `(${strings.map((s) => JSON.stringify(s)).join(" ")})` }], ...extra,
});
const onVersion = (w, v) => {
  const f = path.join(w.ws, ".claude", "mendix-project.json");
  fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, "utf8")), studioProVersion: v }));
};
const on1117 = (w) => onVersion(w, "11.17.0");

test("a handler that changes the app gets a restore point and owes the whole app a check, on 11.15.0 and 11.17.0 too (SPB-258, SPB-308)", () => {
  for (const [v, name, owes] of [["11.18.0", "batch_translate", true], ["11.18.0", "a_job_nobody_sorted", true], ["11.18.0", "check_translation_status", false], ["11.18.0", "mendix_app", false], ["11.17.0", "reset_translations", true], ["11.15.0", "reset_translations", true], ["11.15.0", "a_job_nobody_sorted", true], ["11.15.0", "mendix_app", false]]) {
    const w = workspace(), log = path.join(w.ws, ".claude", "state", "checkpoints.log");
    try {
      onVersion(w, v);
      run("before-write.mjs", write("execute_handler", { name, payload: {} }), w.env);
      assert.equal(fs.existsSync(log), owes, `${v} ${name}`);
      assert.deepEqual(Object.keys(fs.existsSync(path.join(w.ws, ".claude", "state", "ledger.json")) ? ledger(w.ws).pending : {}), owes ? ["(whole app)"] : [], `${v} ${name}`);
      if (!owes) continue;
      const { reason } = run("error-gate.mjs", { hook_event_name: "Stop", stop_hook_active: false }, w.env);
      if (v === "11.15.0") { assert.match(reason, /ped_check_errors/); run("after-tool.mjs", { ...check([]), tool_input: {} }, w.env); }
      else { assert.match(reason, /\(check-errors\)/); run("after-tool.mjs", answer("(check-errors)", ["No problems found"]), w.env); }
      assert.deepEqual(ledger(w.ws).pending, {});
    } finally { w.done(); }
  }
});

test("a handler job in a builder: refused outside its brief where it counts as a change, on every version (SPB-258, SPB-308)", () => {
  for (const [v, name, refused] of [["11.18.0", "batch_translate", true], ["11.18.0", "find_text_usages", false], ["11.17.0", "batch_translate", true], ["11.15.0", "a_job_nobody_sorted", true], ["11.15.0", "find_text_usages", false]]) {
    const w = workspace();
    try {
      onVersion(w, v);
      fs.mkdirSync(path.join(w.ws, ".claude", "state"), { recursive: true });
      fs.writeFileSync(path.join(w.ws, ".claude", "state", "build-brief.json"), JSON.stringify({ at: new Date().toISOString(), documents: ["Main.ACT_Save"] }));
      assert.equal(decision(run("builder-scope.mjs", write("execute_handler", { name, payload: {} }, { agent_type: "mendix-agentic:model-builder" }), w.env)) === "deny", refused, `${v} ${name}`);
    } finally { w.done(); }
  }
});

test("after a handler that changes the app, the note names the error check this Studio Pro has (SPB-258)", () => {
  for (const [v, want] of [["11.18.0", /Unchecked until check-errors runs/], ["11.12.6", /Unchecked until ped_check_errors runs/]]) {
    const w = workspace();
    try {
      onVersion(w, v);
      const e = write("execute_handler", { name: "batch_translate", payload: {} });
      run("before-write.mjs", e, w.env);
      assert.match(run("after-tool.mjs", { ...e, hook_event_name: "PostToolUse", tool_response: "done" }, w.env).hookSpecificOutput.additionalContext, want, v);
    } finally { w.done(); }
  }
});

test("11.17: a writing script gets a restore point and owes a check; a read-only one gets neither", () => {
  const w = workspace();
  try {
    on1117(w);
    run("before-write.mjs", lisp("(find-document Microflows$Microflow Main) (read (Microflows$Microflow Main.ACT_A)) (check-errors)"), w.env);
    assert.equal(fs.existsSync(path.join(w.ws, ".claude", "state", "checkpoints.log")), false);
    run("before-write.mjs", lisp(`(create Microflows$Microflow Main "Flows" (Microflow 'ACT_Save')) (update DomainModels$DomainModel Main (insert (into entities) (Entity "Order")))`), w.env);
    assert.deepEqual(Object.keys(ledger(w.ws).pending).sort(), ["main", "main.act_save"]);
    assert.match(fs.readFileSync(path.join(w.ws, ".claude", "state", "checkpoints.log"), "utf8"), /lisp_run_script/);
    const r = run("error-gate.mjs", { hook_event_name: "Stop", stop_hook_active: false }, w.env).reason;
    assert.ok(r.includes("lisp_run_script with (check-errors :type DomainModels$DomainModel :document Main) (check-errors :type Microflows$Microflow :document Main.ACT_Save)"), r);
  } finally { w.done(); }
});

test("11.17: a clean check-errors clears what it covers: a case-sensitive prefix, a type, or everything", () => {
  const w = workspace();
  try {
    on1117(w);
    run("before-write.mjs", lisp(`(create Microflows$Microflow Main "" (Microflow 'ACT_Save')) (create Constants$Constant Core "" (Constant 'Limit'))`), w.env);
    // lower case answers "No problems found" for anything, so it clears nothing
    run("after-tool.mjs", answer("(check-errors :document main.act_save)", ["No problems found"]), w.env);
    assert.deepEqual(Object.keys(ledger(w.ws).pending).sort(), ["core.limit", "main.act_save"]);
    run("after-tool.mjs", answer("(check-errors :document Main)", ["No problems found"]), w.env);
    assert.deepEqual(Object.keys(ledger(w.ws).pending), ["core.limit"]);
    run("after-tool.mjs", answer("(check-errors :type Constants$Constant)", ['(problems (Core.Limit Constants$Constant (error "Bad" ("-"))) :check 3 :page (1 1 1))']), w.env);
    assert.deepEqual(Object.keys(ledger(w.ws).pending), ["core.limit"]);
    run("after-tool.mjs", answer("(check-errors :type Constants$Constant)", ["No problems found"]), w.env);
    assert.deepEqual(ledger(w.ws).pending, {});
  } finally { w.done(); }
});

test("11.17: a check before a write in the same script doesn't clear that write", () => {
  const w = workspace();
  try {
    on1117(w);
    const s = `(check-errors) (update Microflows$Microflow Main.ACT_Save (set (id "ab12") :documentation "x"))`;
    run("before-write.mjs", lisp(s), w.env);
    run("after-tool.mjs", answer(s, ["No problems found", "success"]), w.env);
    assert.deepEqual(Object.keys(ledger(w.ws).pending), ["main.act_save"]);
    const s2 = `(update Microflows$Microflow Main.ACT_Save (set (id "ab12") :documentation "y")) (check-errors :document Main.ACT_Save)`;
    run("before-write.mjs", lisp(s2), w.env);
    run("after-tool.mjs", answer(s2, ["success", "No problems found"]), w.env);
    assert.deepEqual(ledger(w.ws).pending, {});
  } finally { w.done(); }
});

test("11.17: a clean check after a method call in the same script clears nothing; one in its own call does (SPB-071)", () => {
  const w = workspace();
  try {
    on1117(w);
    const s = `(update ImportMappings$ImportMapping Main.IMM_Order (call-method (id "ab12") (selectAllElements)) (call-method (id "ab12") (mapAutomatically))) (check-errors :document Main)`;
    run("before-write.mjs", lisp(s), w.env);
    // automatic mapping writes the module's domain model too
    assert.deepEqual(Object.keys(ledger(w.ws).pending).sort(), ["main", "main.imm_order"]);
    const out = run("after-tool.mjs", answer(s, ["success", "No problems found"]), w.env);
    assert.deepEqual(Object.keys(ledger(w.ws).pending).sort(), ["main", "main.imm_order"]);
    assert.match(JSON.stringify(out), /Run check-errors again in a call of its own/);
    run("after-tool.mjs", answer("(check-errors :document Main)", ["No problems found"]), w.env);
    assert.deepEqual(ledger(w.ws).pending, {});
  } finally { w.done(); }
});

test("11.17: stand-ins: one entry per create; only their own call names them; a timed-out one waits for its module's check (review, SPB-072)", () => {
  const w = workspace();
  try {
    on1117(w);
    const two = `(create Microflows$Microflow Main "" (let ((n (Microflow 'a'))) n)) (create Microflows$Microflow Main "" (let ((n (Microflow 'b'))) n))`;
    run("before-write.mjs", lisp(two, { tool_use_id: "t1" }), w.env);
    run("after-tool.mjs", answer(two, ["Created Main.A", "Created Main.B"], { tool_use_id: "t1" }), w.env);
    assert.deepEqual(Object.keys(ledger(w.ws).pending).sort(), ["main.a", "main.b"]);
    const lone = `(create Microflows$Microflow Core "" (let ((n (Microflow 'c'))) n))`;
    run("before-write.mjs", lisp(lone, { tool_use_id: "t2" }), w.env);
    // t2 timed out (no PostToolUse); another call's answer doesn't take its entry
    run("after-tool.mjs", answer("(read (Microflows$Microflow Main.A))", ["(read-result ...)"], { tool_use_id: "t3" }), w.env);
    assert.ok(Object.keys(ledger(w.ws).pending).some((k) => k.startsWith("core.(new microflows$microflow)#t2")));
    const r = run("error-gate.mjs", { hook_event_name: "Stop", stop_hook_active: false }, w.env).reason;
    assert.ok(r.includes("(check-errors :type Microflows$Microflow :document Core)"), r);
    // still on its way for all that is known: not cleared yet; a minute later it is
    run("after-tool.mjs", answer("(check-errors :type Microflows$Microflow :document Core)", ["No problems found"], { tool_use_id: "t4" }), w.env);
    assert.equal(Object.keys(ledger(w.ws).pending).length, 3);
    const state = path.join(w.ws, ".claude", "state"), l = ledger(w.ws), ago = Date.now() - 60000; for (const x of l.writes) if (x.toolUseId === "t2") x.at = ago; fs.writeFileSync(path.join(state, "ledger.json"), JSON.stringify(l));
    fs.writeFileSync(path.join(state, "sent.log"), fs.readFileSync(path.join(state, "sent.log"), "utf8").replace(/^t2\t\d+$/m, `t2\t${ago}`));
    run("after-tool.mjs", answer("(check-errors :type Microflows$Microflow :document Core)", ["No problems found"], { tool_use_id: "t4b" }), w.env);
    assert.deepEqual(Object.keys(ledger(w.ws).pending).sort(), ["main.a", "main.b"]);
    // a check before a create doesn't clear what the create became
    const s2 = `(check-errors :document Main) (create Microflows$Microflow Main "" (let ((n (Microflow 'd'))) n))`;
    run("before-write.mjs", lisp(s2, { tool_use_id: "t5" }), w.env);
    run("after-tool.mjs", answer(s2, ["No problems found", "Created Main.D"], { tool_use_id: "t5" }), w.env);
    assert.ok(ledger(w.ws).pending["main.d"]);
    // narrowed by severity, a clean answer clears nothing
    run("after-tool.mjs", answer("(check-errors :severities (warning))", ["No problems found"], { tool_use_id: "t6" }), w.env);
    assert.ok(ledger(w.ws).pending["main.d"]);
    // a write the reader can't name owes the whole app
    run("before-write.mjs", lisp(`(let ((m 1)) (update Microflows$Microflow Main.ACT_X (set (id "a") :caption "x")))`, { tool_use_id: "t7" }), w.env);
    assert.ok(ledger(w.ws).pending["(whole app)"]);
  } finally { w.done(); }
});

test("11.17: second review (SPB-072): two module documents keep both checks; a refused write isn't a change; a skipped create keeps a landed one", () => {
  const w = workspace();
  try {
    on1117(w);
    // the domain model and module security of one module: the check must cover both types
    const s = `(update DomainModels$DomainModel Main (set (id "e") :documentation "x")) (update Security$ModuleSecurity Main (insert (into (id "ms") moduleRoles) (ModuleRole "R" "d")))`;
    run("before-write.mjs", lisp(s, { tool_use_id: "a1" }), w.env);
    run("after-tool.mjs", answer(s, ["success", "success"], { tool_use_id: "a1" }), w.env);
    assert.equal(ledger(w.ws).pending["main"].type, "");
    run("after-tool.mjs", answer("(check-errors :type Security$ModuleSecurity :document Main)", ["No problems found"], { tool_use_id: "a2" }), w.env);
    assert.ok(ledger(w.ws).pending["main"], "a typed check doesn't clear both");
    run("after-tool.mjs", answer("(check-errors :document Main)", ["No problems found"], { tool_use_id: "a3" }), w.env);
    assert.deepEqual(ledger(w.ws).pending, {});
    // problems at check 3, a refused update, the same problems at check 3: not a stale checker
    const prob = '(problems (Main.ACT_A Microflows$Microflow (error "Bad" ("-"))) :check 3 :page (1 1 1))';
    run("before-write.mjs", lisp(`(update Microflows$Microflow Main.ACT_A (set (id "a") :documentation "x"))`, { tool_use_id: "b1" }), w.env);
    run("after-tool.mjs", answer("(check-errors :document Main.ACT_A)", [prob], { tool_use_id: "b2" }), w.env);
    const bad = `(update Microflows$Microflow Main.ACT_A (set (id "zz") :documentation "y"))`;
    run("before-write.mjs", lisp(bad, { tool_use_id: "b3" }), w.env);
    run("after-tool.mjs", answer(bad, ["error: no element with id zz"], { tool_use_id: "b3" }), w.env);
    const out = run("after-tool.mjs", answer("(check-errors :document Main.ACT_A)", [prob], { tool_use_id: "b4" }), w.env);
    assert.doesNotMatch(JSON.stringify(out ?? ""), /checker is probably stale/);
    // a create that ran, a refused update, the same create skipped: the first still owes its check
    const twice = `(create Constants$Constant Main "" (Constant 'Limit')) (update Microflows$Microflow Main.ACT_A (set (id "zz") :x 1)) (create Constants$Constant Main "" (Constant 'Limit'))`;
    run("before-write.mjs", lisp(twice, { tool_use_id: "c1" }), w.env);
    run("after-tool.mjs", answer(twice, ["Created Main.Limit", "error: no element", "(skipped)"], { tool_use_id: "c1" }), w.env);
    assert.ok(ledger(w.ws).pending["main.limit"]);
  } finally { w.done(); }
});

test("11.17: a create named by a binding takes Studio Pro's name; a skipped create owes nothing; a delete owes a whole-app check", () => {
  const w = workspace();
  try {
    on1117(w);
    const s = `(create Microflows$Microflow Main "" (let ((n (Microflow 'x'))) n)) (create Constants$Constant Main "" (Constant 'Never'))`;
    run("before-write.mjs", lisp(s, { tool_use_id: "t1" }), w.env);
    assert.deepEqual(Object.keys(ledger(w.ws).pending).sort(), ["main.(new microflows$microflow)#t1#0", "main.never"]);
    run("after-tool.mjs", answer(s, ["Created Main.ACT_Bound", "(skipped)"], { tool_use_id: "t1" }), w.env);
    assert.deepEqual(Object.keys(ledger(w.ws).pending), ["main.act_bound"]);
    run("before-write.mjs", lisp("(delete-document Microflows$Microflow Main.ACT_Old)"), w.env);
    run("after-tool.mjs", answer("(check-errors :document Main)", ["No problems found"]), w.env);
    assert.deepEqual(Object.keys(ledger(w.ws).pending), ["(whole app)"]);
    run("after-tool.mjs", answer("(check-errors)", ["No problems found"]), w.env);
    assert.deepEqual(ledger(w.ws).pending, {});
  } finally { w.done(); }
});

test("11.17: no save note after a write, and the note names check-errors", () => {
  const w = workspace();
  try {
    on1117(w);
    const s = `(create Constants$Constant Main "" (Constant 'Limit'))`;
    run("before-write.mjs", lisp(s), w.env);
    const ctx = run("after-tool.mjs", answer(s, ["Created Main.Limit"]), w.env).hookSpecificOutput.additionalContext;
    assert.match(ctx, /Unchecked until check-errors runs clean on them: Main\.Limit/);
    assert.doesNotMatch(ctx, /save-app|Not yet saved/);
  } finally { w.done(); }
});

test("11.17: a builder may write only its brief's documents, and must name a created document literally", () => {
  const w = workspace();
  try {
    on1117(w);
    fs.mkdirSync(path.join(w.ws, ".claude", "state"), { recursive: true });
    fs.writeFileSync(path.join(w.ws, ".claude", "state", "build-brief.json"), JSON.stringify({ at: new Date().toISOString(), documents: ["Main.ACT_Save"] }));
    const b = { agent_type: "mendix-agentic:model-builder" };
    assert.notEqual(decision(run("builder-scope.mjs", lisp(`(create Microflows$Microflow Main "" (Microflow 'ACT_Save'))`, b), w.env)), "deny");
    assert.equal(decision(run("builder-scope.mjs", lisp(`(update Microflows$Microflow Main.ACT_Other (set (id "a") :documentation "x"))`, b), w.env)), "deny");
    assert.equal(decision(run("builder-scope.mjs", lisp(`(create Microflows$Microflow Main "" (let ((m (Microflow 'ACT_Save'))) m))`, b), w.env)), "deny");
    assert.equal(run("builder-scope.mjs", lisp("(read (Microflows$Microflow Main.ACT_Other))", b), w.env), null);
  } finally { w.done(); }
});
