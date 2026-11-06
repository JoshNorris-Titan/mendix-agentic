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
const { portPageName } = await import(pathToFileURL(path.join(HOOKS, "lib.mjs")).href);
const { portWrites } = await import(pathToFileURL(path.join(HOOKS, "port-command.mjs")).href);
const { mayBePort } = await import(pathToFileURL(path.join(HOOKS, "shell-gate.mjs")).href);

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

test("portWrites: only an applying port is a write, and its page and port are read from the command", () => {
  const w = (c, tool = "Bash") => portWrites(tool, { command: c }).map(({ page, mcpPort }) => ({ page, mcpPort }));
  const one = (page, mcpPort = null) => [{ page, mcpPort }];
  assert.deepEqual(w(APPLY), one("Core.Login"));
  assert.deepEqual(w(APPLY, "PowerShell"), one("Core.Login"));
  assert.deepEqual(w(APPLY, "mcp__mendix__pg_patch_page"), [], "only shell commands");
  assert.deepEqual(w(APPLY, "BashOutput"), [], "only Bash and PowerShell themselves");
  assert.deepEqual(w("npm run port -- Core.Login"), [], "a dry run writes nothing");
  assert.deepEqual(w("npm run port:report -- Core.Login --apply"), [], "the report is not the port");
  assert.deepEqual(w('echo "npm run port -- Core.Login --apply"'), [], "a mention is not a run");
  assert.deepEqual(w("npm run dev; echo --apply"), []);
  assert.deepEqual(w("npm run port -- Core.Login --tsx src/pages/X.tsx --mode root-replace --apply --i-have-a-gate --instance Demo"), one("Core.Login"));
  assert.deepEqual(w("npm run port -- --rename a=b --donor Core.Other Login --apply --port 7790"), one("Login", 7790));
  assert.deepEqual(w("npm --prefix mirror run port -- Core.Login --apply"), one("Core.Login"));
  assert.deepEqual(w("npm run-script port -- Core.Login --apply"), one("Core.Login"));
  assert.deepEqual(w("pnpm port Core.Login --apply"), one("Core.Login"));
  assert.deepEqual(w("pnpm -C mirror run port Core.Login --apply"), one("Core.Login"));
  assert.deepEqual(w("yarn port Core.Login --apply"), one("Core.Login"));
  assert.deepEqual(w("npm port Core.Login --apply"), [], "npm runs a script only through run");
  assert.deepEqual(w("node --import tsx scripts/port.mjs Core.Login --apply --i-have-a-gate --instance Demo"), one("Core.Login"));
  assert.deepEqual(w("npx tsx scripts/port.mjs Core.Login --apply"), one("Core.Login"));
  assert.deepEqual(w("code scripts/port.mjs --apply"), [], "a program that only opens port.mjs is not a run");
  assert.deepEqual(w("cat scripts/port.mjs --apply"), []);
  assert.deepEqual(w("npm run port -- --apply --i-have-a-gate"), one(null));
  // several ports in one command: every page
  assert.deepEqual(w("npm run port -- Core.A --apply && npm run port -- Core.B --apply"), [...one("Core.A"), ...one("Core.B")]);
  assert.deepEqual(w("npm run port -- Core.A; npm run port -- Core.B --apply"), one("Core.B"), "only the one that applies");
  // continuations and comments, read as the shell reads them
  assert.deepEqual(w("npm run port -- Core.A \\\n  --apply"), one("Core.A"), "bash backslash-newline");
  assert.deepEqual(w("npm run port -- Core.A `\n  --apply", "PowerShell"), one("Core.A"), "PowerShell backtick-newline");
  assert.deepEqual(w("npm run port -- Core.A # --apply later"), [], "a comment is not an argument");
  assert.deepEqual(w("# npm run port -- Core.A --apply\nls"), [], "a commented-out port is not a run");
  // here-documents: text written to a file is never a run; a script fed to a shell is
  assert.deepEqual(w("cat > notes.md <<'EOF'\nnpm run port -- Core.A --apply\nEOF"), []);
  assert.deepEqual(w("bash <<'EOF'\nnpm run port -- Core.A --apply\nEOF"), one("Core.A"));
  // shells inside the command
  assert.deepEqual(w("bash -c 'cd mirror && npm run port -- Core.A --apply'"), one("Core.A"));
  assert.deepEqual(w("powershell -NoProfile -Command \"npm run port -- Core.A --apply\""), one("Core.A"));
  assert.deepEqual(w('cmd /c "npm run port -- Core.A --apply"', "PowerShell"), one("Core.A"));
  const enc = Buffer.from("npm run port -- Core.A --apply", "utf16le").toString("base64");
  assert.deepEqual(w(`powershell -EncodedCommand ${enc}`, "PowerShell"), one("Core.A"));
  assert.deepEqual(w("echo $(npm run port -- Core.A --apply)"), one("Core.A"));
  // MIRROR_MCP_PORT: on the port's own statement or set before it in the command, never from another statement's text
  assert.deepEqual(w("$env:MIRROR_MCP_PORT=7790; npm.cmd run port -- Core.Login --apply", "PowerShell"), one("Core.Login", 7790));
  assert.deepEqual(w("MIRROR_MCP_PORT=7790 npm run port -- Core.Login --apply"), one("Core.Login", 7790));
  assert.deepEqual(w("export MIRROR_MCP_PORT=7790 && npm run port -- Core.Login --apply"), one("Core.Login", 7790));
  assert.deepEqual(w("npm run port -- Core.Login --apply; echo MIRROR_MCP_PORT=7790"), one("Core.Login"), "a later mention is not the port's");
  assert.deepEqual(w("echo 'MIRROR_MCP_PORT=7790' && npm run port -- Core.Login --apply"), one("Core.Login"), "nor a quoted one");
});

test("portWrites: loops, branches, prefixes, eval, pipes into a shell, xargs, Start-Process, npm exec, the background", () => {
  const w = (c, tool = "Bash", extra = {}) => portWrites(tool, { command: c, ...extra });
  const page = (c, tool) => w(c, tool).map((p) => p.page);
  assert.deepEqual(page("if true; then npm run port -- Core.A --apply; fi"), ["Core.A"]);
  assert.deepEqual(page("timeout 300 npm run port -- Core.A --apply"), ["Core.A"]);
  assert.deepEqual(page("sudo -u me npm run port -- Core.A --apply"), ["Core.A"]);
  assert.deepEqual(page("eval 'npm run port -- Core.A --apply'"), ["Core.A"]);
  assert.deepEqual(page("Invoke-Expression 'npm run port -- Core.A --apply'", "PowerShell"), ["Core.A"]);
  assert.deepEqual(page("printf 'npm run port -- Core.A --apply' | sh"), ["Core.A"]);
  assert.deepEqual(page("cat <<EOF | bash\nnpm run port -- Core.A --apply\nEOF"), ["Core.A"]);
  assert.deepEqual(page("npm exec -- node scripts/port.mjs Core.A --apply"), ["Core.A"]);
  assert.deepEqual(page("pnpm exec tsx scripts/port.mjs Core.A --apply"), ["Core.A"]);
  assert.deepEqual(page("npm start port -- Core.A --apply"), [], "npm start runs the start script");
  const st = w("Start-Process npm -ArgumentList 'run','port','--','Core.A','--apply'", "PowerShell");
  assert.deepEqual(st.map((p) => [p.page, p.background]), [["Core.A", true]], "Start-Process without -Wait is in the background");
  assert.deepEqual(w("Start-Process npm -ArgumentList 'run','port','--','Core.A','--apply' -Wait", "PowerShell").map((p) => p.background), [false]);
  // a page the command doesn't name
  for (const c of ["for p in A.B C.D; do npm run port -- $p --apply; done", "while read p; do npm run port -- \"$p\" --apply; done < pages.txt",
    "npm run port -- $PAGE --apply", "xargs -I{} npm run port -- {} --apply < pages.txt"]) {
    assert.deepEqual(w(c).map((p) => [p.page, p.dynamic]), [[null, true]], c);
  }
  assert.deepEqual(w("foreach ($p in 'A.B','C.D') { npm run port -- $p --apply }", "PowerShell").map((p) => p.dynamic), [true]);
  // the background
  assert.deepEqual(w("npm run port -- Core.A --apply &").map((p) => p.background), [true]);
  assert.deepEqual(w("npm run port -- Core.A --apply & echo started").map((p) => p.background), [true]);
  assert.deepEqual(w("npm run port -- Core.A --apply && echo done").map((p) => p.background), [false]);
  assert.deepEqual(w("Start-Job { npm run port -- Core.A --apply }", "PowerShell").map((p) => p.background), [true]);
  assert.deepEqual(w("npm run port -- Core.A --apply", "Bash", { run_in_background: true }).map((p) => p.background), [true]);
  // MIRROR_* only where the port sees it
  assert.deepEqual(w("set MIRROR_MCP_PORT=7790; npm run port -- Core.A --apply").map((p) => p.mcpPort), [null], "bash set sets no variable");
  assert.deepEqual(w("cmd /c \"set MIRROR_MCP_PORT=7790&& npm run port -- Core.A --apply\"", "PowerShell").map((p) => p.mcpPort), [7790], "cmd set does");
  assert.deepEqual(w("(export MIRROR_MCP_PORT=7790); npm run port -- Core.A --apply").map((p) => p.mcpPort), [null], "a subshell's export stays in it");
  assert.deepEqual(w("(export MIRROR_MCP_PORT=7790; npm run port -- Core.A --apply)").map((p) => p.mcpPort), [7790]);
  assert.deepEqual(w("MIRROR_WORKSPACE=../other npm run port -- Core.A --apply").map((p) => p.workspace), ["../other"]);
  assert.deepEqual(w("$env:MIRROR_CHECKOUT='C:/x'; npm run port -- Core.A --apply", "PowerShell").map((p) => p.checkout), ["C:/x"]);
});

test("shell gate: only Bash, PowerShell and the mendix tools get past it, and only a command that may be a port", () => {
  const run = (event) => spawnSync("node", ["--input-type=module", "-e", `import { hookEvent } from ${JSON.stringify(pathToFileURL(path.join(HOOKS, "shell-gate.mjs")).href)}; hookEvent(); console.log("passed");`], { input: JSON.stringify(event), encoding: "utf8" }).stdout.trim();
  assert.equal(run({ tool_name: "BashOutput", tool_input: { command: APPLY } }), "", "an unanchored matcher's extra tools stop here");
  assert.equal(run({ tool_name: "Bash", tool_input: { command: "npm run dev" } }), "");
  assert.equal(run({ tool_name: "Bash", tool_input: { command: APPLY } }), "passed");
  assert.equal(run({ tool_name: "mcp__mendix__pg_patch_page", tool_input: {} }), "passed");
  assert.equal(run({ tool_name: "mcp__other__thing", tool_input: {} }), "");
  assert.ok(mayBePort({ command: `powershell -enc ${Buffer.from("npm run port -- A.B --apply", "utf16le").toString("base64")}` }), "an encoded command could hide one");
  assert.ok(!mayBePort({ command: "git status" }));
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
    assert.deepEqual(ledger(w.ws).pending, {}, "nothing owed before the command has run: another hook or Josh may still refuse it");
    const cp = checkpoints(w.ws);
    assert.match(cp, /\tnpm run port --apply Login\trestore: git -C ".*" checkout [0-9a-f]{40} -- \*\.mpr mprcontents\//);
    const sha = cp.match(/checkout ([0-9a-f]{40})/)[1];
    assert.equal(git(w.app, "show", `${sha}:mprcontents/a.mxunit`), "saved but uncommitted", "the restore point holds the saved state");

    const pf = hook("model-preflight.mjs", shell(APPLY.replace("Core.Login", "Login")), w.env);
    assert.ok(!pf.hookSpecificOutput.permissionDecision, "a current checkout: the port goes ahead");
    assert.match(pf.hookSpecificOutput.additionalContext, /run ped_check_errors on Core\.Login yourself/);

    assert.equal(hook("error-gate.mjs", { hook_event_name: "Stop", stop_hook_active: false }, w.env), null, "a port refused at the prompt owes nothing");
    const after = hook("after-tool.mjs", shell(APPLY.replace("Core.Login", "Login"), "t1", "Bash", "PostToolUse"), w.env);
    assert.deepEqual(Object.keys(ledger(w.ws).pending), ["core.login"]);
    assert.equal(ledger(w.ws).pending["core.login"].type, "Pages$Page");
    assert.match(after.hookSpecificOutput.additionalContext, /its own error check doesn't count/);
    assert.match(after.hookSpecificOutput.additionalContext, /Core\.Login/);

    const gate = hook("error-gate.mjs", { hook_event_name: "Stop", stop_hook_active: false }, w.env);
    assert.equal(gate.decision, "block");
    assert.match(gate.reason, /Core\.Login/);

    // a clean 11.12-shaped check of the page (the shape the port itself sends) clears it
    hook("after-tool.mjs", { hook_event_name: "PostToolUse", tool_name: "mcp__mendix__ped_check_errors", tool_input: { documents: [{ documentType: "Pages$Page", documentName: "Core.Login" }] }, tool_response: [{ type: "text", text: "No errors found." }] }, w.env);
    assert.equal(hook("error-gate.mjs", { hook_event_name: "Stop", stop_hook_active: false }, w.env), null);

    // a port that exits non-zero (refused, or reverted) still owes the check
    hook("before-write.mjs", shell(APPLY, "t2", "PowerShell"), w.env);
    assert.equal(hook("error-gate.mjs", { hook_event_name: "Stop", stop_hook_active: false }, w.env), null);
    const failed = hook("after-tool.mjs", shell(APPLY, "t2", "PowerShell", "PostToolUseFailure"), w.env);
    assert.match(failed.hookSpecificOutput.additionalContext, /run ped_check_errors on the page now/);
    assert.equal(hook("error-gate.mjs", { hook_event_name: "Stop", stop_hook_active: false }, w.env).decision, "block");
    hook("after-tool.mjs", { hook_event_name: "PostToolUse", tool_name: "mcp__mendix__ped_check_errors", tool_input: { documents: [{ documentType: "Pages$Page", documentName: "Core.Login" }] }, tool_response: [{ type: "text", text: "No errors found." }] }, w.env);

    // two ports in one command: both pages owe a check, and one restore point covers the command
    const two = "npm run port -- Core.Login --apply && npm run port -- Core.Other --apply";
    fs.writeFileSync(path.join(w.ws, "mirror", "fixtures", "model", "Core.Other.json"), "{}");
    hook("before-write.mjs", shell(two, "t3"), w.env);
    assert.match(checkpoints(w.ws).trim().split("\n").pop(), /\tnpm run port --apply Core\.Login, Core\.Other\t/);
    const pf2 = hook("model-preflight.mjs", shell(two, "t3"), w.env);
    assert.match(pf2.hookSpecificOutput.additionalContext, /Core\.Login, Core\.Other/);
    hook("after-tool.mjs", shell(two, "t3", "Bash", "PostToolUse"), w.env);
    assert.deepEqual(Object.keys(ledger(w.ws).pending).sort(), ["core.login", "core.other"]);
    assert.match(hook("error-gate.mjs", { hook_event_name: "Stop", stop_hook_active: false }, w.env).reason, /Core\.Login, Core\.Other/);
  } finally { w.done(); }
});

test("a page the suite can't qualify is never recorded (it could never be cleared): Claude is told instead", () => {
  const w = workspace();
  try {
    const pj = path.join(w.ws, ".claude", "mendix-project.json");
    fs.writeFileSync(pj, JSON.stringify({ ...JSON.parse(fs.readFileSync(pj, "utf8")), preflight: { enabled: false } }));
    const cmd = "npm run port -- Missing --apply --i-have-a-gate --instance Demo";
    assert.equal(hook("model-preflight.mjs", shell(cmd, "u1"), w.env), null, "the preflight is off");
    hook("before-write.mjs", shell(cmd, "u1"), w.env);
    assert.match(checkpoints(w.ws), /npm run port --apply Missing/, "the restore point is still taken");
    const after = hook("after-tool.mjs", shell(cmd, "u1", "Bash", "PostToolUse"), w.env);
    assert.match(after.hookSpecificOutput.additionalContext, /can't tell which page "Missing" is/);
    assert.deepEqual(ledger(w.ws).pending, {});
    assert.equal(hook("error-gate.mjs", { hook_event_name: "Stop", stop_hook_active: false }, w.env), null);
  } finally { w.done(); }
});

test("the preflight refuses a port it can't place: an unknown page, or another port than mcpPort", () => {
  const w = workspace();
  try {
    let id = 0;
    const refused = (command, env = {}, tool = "Bash") => {
      const ev = shell(command, `r${++id}`, tool);
      hook("before-write.mjs", ev, { ...w.env, ...env });
      const out = hook("model-preflight.mjs", ev, { ...w.env, ...env }); // denied: Claude Code never runs it, so no PostToolUse
      assert.equal(out.hookSpecificOutput.permissionDecision, "deny", command);
      assert.equal(hook("error-gate.mjs", { hook_event_name: "Stop", stop_hook_active: false }, w.env), null, `a refused port owes no check: ${command}`);
      return out.hookSpecificOutput.permissionDecisionReason;
    };
    assert.match(refused("npm run port -- Missing --apply --i-have-a-gate --instance Demo"), /"Missing" can't be told as a Module\.Page/);
    assert.match(refused("npm run port -- Core.Login --apply --i-have-a-gate --instance Demo --port 7790"), /port 7790.*mcpPort 1/);
    assert.match(refused("$env:MIRROR_MCP_PORT=7790; npm run port -- Core.Login --apply", {}, "PowerShell"), /port 7790/);
    assert.match(refused("npm run port -- Core.Login --apply", { MIRROR_MCP_PORT: "7790" }), /port 7790/);
    assert.match(refused("npm run port -- Core.Login --apply && npm run port -- Missing --apply"), /"Missing"/, "every port in the command is checked");
    // the right port named outright is fine
    const ok = hook("model-preflight.mjs", shell("npm run port -- Core.Login --apply --port 1", "ok1"), w.env);
    assert.ok(!ok.hookSpecificOutput.permissionDecision);
    // switched off: the preflight stays out of it, the restore point and the gate still apply
    const pj = path.join(w.ws, ".claude", "mendix-project.json");
    fs.writeFileSync(pj, JSON.stringify({ ...JSON.parse(fs.readFileSync(pj, "utf8")), preflight: { enabled: false } }));
    assert.equal(hook("model-preflight.mjs", shell(APPLY, "off1"), w.env), null);
  } finally { w.done(); }
});

test("port-pre: one hook for a shell call runs the restore point and the preflight for a port, and nothing else", () => {
  const w = workspace();
  try {
    assert.equal(hook("port-pre.mjs", shell("git status", "p0"), w.env), null);
    assert.equal(hook("port-pre.mjs", shell("npm run port -- Core.Login", "p0"), w.env), null, "a dry run");
    assert.equal(checkpoints(w.ws), "");
    const out = hook("port-pre.mjs", shell(APPLY, "p1"), w.env);
    assert.ok(!out.hookSpecificOutput.permissionDecision);
    assert.match(out.hookSpecificOutput.additionalContext, /run ped_check_errors on Core\.Login yourself/);
    assert.match(checkpoints(w.ws), /\t\(clean\)\tnpm run port --apply Core\.Login\tworking tree matches HEAD/, "the checkout is clean: HEAD is the restore point");
    assert.deepEqual(ledger(w.ws).pending, {});
    const denied = hook("port-pre.mjs", shell("npm run port -- Core.Login --apply --port 7790", "p2"), w.env);
    assert.equal(denied.hookSpecificOutput.permissionDecision, "deny");
  } finally { w.done(); }
});

test("port-pre refuses what the error gate can't hold, whatever the preflight setting", () => {
  const w = workspace();
  try {
    const pj = path.join(w.ws, ".claude", "mendix-project.json");
    fs.writeFileSync(pj, JSON.stringify({ ...JSON.parse(fs.readFileSync(pj, "utf8")), preflight: { enabled: false } }));
    const reason = (command, extra = {}) => {
      const ev = { ...shell(command, "q"), tool_input: { command, ...extra }, cwd: w.ws };
      const out = hook("port-pre.mjs", ev, w.env);
      return out && out.hookSpecificOutput.permissionDecision === "deny" ? out.hookSpecificOutput.permissionDecisionReason : null;
    };
    const loop = reason("for p in Core.Login Core.Other; do npm run port -- $p --apply; done");
    assert.match(loop, /given by a variable, a loop or xargs.*one port per page/);
    assert.ok(!/\u0001/.test(loop), "no placeholder in the message");
    assert.match(reason("npm run port -- Core.Login --apply &"), /in the background/);
    assert.match(reason("npm run port -- Core.Login --apply", { run_in_background: true }), /in the background/);
    assert.match(reason("MIRROR_WORKSPACE=C:/elsewhere npm run port -- Core.Login --apply"), /another workspace/);
    assert.match(reason("MIRROR_CHECKOUT=C:/elsewhere npm run port -- Core.Login --apply"), /another checkout/);
    assert.equal(reason(`MIRROR_WORKSPACE="${w.ws}" npm run port -- Core.Login --apply`), null, "this workspace, named outright, is fine");
    assert.equal(checkpoints(w.ws).split("\n").filter(Boolean).length, 1, "a refused port takes no restore point; the allowed one did");
  } finally { w.done(); }
});

test("port-pre fails closed for a port only", () => {
  const w = workspace();
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), "mx-hooks-"));
  try {
    const hooksCopy = path.join(copy, "plugin", "hooks");
    fs.cpSync(path.join(ROOT, "hooks"), hooksCopy, { recursive: true });
    fs.cpSync(path.join(ROOT, "lib"), path.join(copy, "plugin", "lib"), { recursive: true });
    fs.cpSync(path.join(ROOT, "skills", "studio-pro-authoring", "scripts"), path.join(copy, "plugin", "skills", "studio-pro-authoring", "scripts"), { recursive: true });
    const run = (command) => {
      const r = spawnSync("node", [path.join(hooksCopy, "port-pre.mjs")], { input: JSON.stringify({ ...shell(command, "f"), cwd: w.ws }), encoding: "utf8", env: { ...process.env, ...w.env } });
      assert.equal(r.status, 0, r.stderr);
      return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput.permissionDecision : null;
    };
    // a preflight that crashes
    fs.writeFileSync(path.join(hooksCopy, "model-preflight.mjs"), "process.exit(3);\n");
    assert.equal(run(APPLY), "deny");
    assert.equal(run("git status"), null);
    // a reader that can't load
    fs.writeFileSync(path.join(hooksCopy, "port-command.mjs"), "throw new Error('broken');\n");
    assert.equal(run(APPLY), "deny");
    assert.equal(run("npm run port -- Core.Login"), null, "not a port: the call goes ahead");
  } finally { w.done(); fs.rmSync(copy, { recursive: true, force: true }); }
});

test("hooks.json sends shell commands to the write hooks, so the port is seen", () => {
  const cfg = JSON.parse(fs.readFileSync(path.join(HOOKS, "hooks.json"), "utf8")).hooks;
  // Matched unanchored, as a regular expression may be: BashOutput and the like get through too, and the hooks
  // themselves stop them (shell-gate.mjs, tested above).
  const matches = (event, script, tool) => cfg[event].some((h) => h.hooks.some((x) => x.command.includes(script)) && new RegExp(h.matcher).test(tool));
  for (const tool of ["Bash", "PowerShell"]) {
    assert.ok(matches("PreToolUse", "port-pre.mjs", tool), `port-pre on ${tool}`);
    assert.ok(!matches("PreToolUse", "before-write.mjs", tool) && !matches("PreToolUse", "model-preflight.mjs", tool), "one process per shell call, not two");
    assert.ok(matches("PostToolUse", "after-tool.mjs", tool), `after-tool on ${tool}`);
    assert.ok(matches("PostToolUseFailure", "after-tool.mjs", tool), `after-tool on a failed ${tool}`);
    assert.ok(!matches("PostToolUse", "after-page-write.mjs", tool), "the port verifies its own page");
  }
});
