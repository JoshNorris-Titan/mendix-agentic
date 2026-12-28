// which app, checkout current, workspace doctor, page checks, who-sees-what, the
// builder's brief, and refused writes leaving the error gate alone.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { sent } from "./typed-helpers.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const HOOKS = path.join(ROOT, "hooks");
const SCRIPTS = path.join(ROOT, "skills", "studio-pro-authoring", "scripts");
const { ASK_RULES } = await import(new URL("../lib/git-ask.mjs", import.meta.url));
const lib = (f) => import(path.join(SCRIPTS, "lib", f).replace(/^([A-Za-z]):/, "file:///$1:").replace(/\\/g, "/"));
const git = (cwd, ...a) => execFileSync("git", ["-C", cwd, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));
// The workspace doctor reads the machine's list of workspaces (SPB-140); every doctor() here reads an empty one of its
// own instead, never this machine's.
const LIST_HOME = tmp("mx-pf-lad-");
// It also reads Claude Code's config for the trust section (SPB-115): a missing one here, never this machine's.
const NO_LIST = { localAppData: path.join(LIST_HOME, "lad"), claudeConfig: path.join(LIST_HOME, "no-claude", ".claude.json") };
after(() => fs.rmSync(LIST_HOME, { recursive: true, force: true }));

function hook(name, event, env = {}) {
  const r = spawnSync("node", [path.join(HOOKS, name)], { input: JSON.stringify(event), encoding: "utf8", env: { ...process.env, ...env } });
  assert.equal(r.status, 0, `${name} exited ${r.status}: ${r.stderr}`);
  return r.stdout ? JSON.parse(r.stdout) : null;
}

// the words a refusal shows for Josh to type
const wordOf = (out) => out.hookSpecificOutput.permissionDecisionReason.match(/exactly `(yes [0-9a-f]{6})`/)?.[1];

function repo(dir) {
  fs.mkdirSync(dir, { recursive: true });
  git(dir, "init", "-q", "-b", "main");
  git(dir, "config", "user.email", "t@example.com");
  git(dir, "config", "user.name", "Test");
}

// A workspace whose checkout is a clone of a local bare "server".
function workspace(project = {}) {
  // in a parent folder of its own: the doctor looks at the workspaces beside it, and other tests' share the temp folder
  const box = tmp("mx-pf-");
  const ws = path.join(box, "ws");
  fs.mkdirSync(ws);
  const server = path.join(ws, "server.git");
  const seed = path.join(ws, "seed");
  repo(seed);
  fs.writeFileSync(path.join(seed, "Demo.mpr"), "index");
  git(seed, "add", "-A");
  git(seed, "commit", "-q", "-m", "one");
  execFileSync("git", ["clone", "-q", "--bare", seed, server]);
  const app = path.join(ws, "app");
  execFileSync("git", ["clone", "-q", server, app]);
  git(app, "config", "user.email", "t@example.com");
  git(app, "config", "user.name", "Test");
  fs.mkdirSync(path.join(ws, ".claude"), { recursive: true });
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "Demo", checkout: "app", mpr: "Demo.mpr", mcpPort: 1, ...project }));
  // the suite's git ask rules, as an upgraded project has them, so the doctor's other checks stand alone
  fs.writeFileSync(path.join(ws, ".claude", "settings.json"), JSON.stringify({ permissions: { ask: ASK_RULES } }));
  const advanceServer = () => {
    fs.writeFileSync(path.join(seed, "b.txt"), "b");
    git(seed, "add", "-A");
    git(seed, "commit", "-q", "-m", "two");
    git(seed, "push", "-q", server, "main");
  };
  const cfg = path.join(ws, "config");
  fs.mkdirSync(cfg);
  // the notes of a yes go to this workspace's own folder, never this user's; and Josh types in this session
  const env = { CLAUDE_PROJECT_DIR: ws, CLAUDE_CONFIG_DIR: cfg, LOCALAPPDATA: path.join(ws, "local"), CLAUDE_CODE_ENTRYPOINT: "cli", MENDIX_AUTONOMOUS_RUN: "" };
  const says = (prompt, session, entry) => hook("portal-yes.mjs", { hook_event_name: "UserPromptSubmit", session_id: session, prompt, ...sent(path.join(ws, "session.jsonl"), entry) }, env)?.hookSpecificOutput.additionalContext ?? null;
  return { ws, app, server, cfg, advanceServer, env, says, done: () => fs.rmSync(box, { recursive: true, force: true }) };
}

test("which app: the listener table and netstat name the process on the connection port", async () => {
  const { parseRequestQueues, parseNetstat } = await lib("app-identity.mjs");
  const netsh = `Request queue name: Request queue is unnamed.
    Processes:
        ID: 3420, image: <?>
    URL groups:
            Registered URLs:
                HTTP://127.0.0.1:28390:127.0.0.1/

Request queue name: Request queue is unnamed.
    Processes:
        ID: 10460, image: C:\\Program Files\\Mendix\\11.12.6\\modeler\\studiopro.exe
    URL groups:
            Registered URLs:
                HTTP://LOCALHOST:7796/MCP/
`;
  assert.equal(parseRequestQueues(netsh, 7796), 10460);
  assert.equal(parseRequestQueues(netsh, 779), null); // a prefix of the port is not the port
  assert.equal(parseRequestQueues(netsh, 7782), null);
  // 11.17's form: the address again after the port
  const netsh17 = `Request queue name: Request queue is unnamed.
    Processes:
        ID: 3184, image: C:\\Program Files\\Mendix\\11.17.0\\modeler\\studiopro.exe
    URL groups:
            Registered URLs:
                HTTP://[::1]:7800:[::1]/MCP/
                HTTP://127.0.0.1:7800:127.0.0.1/MCP/
`;
  assert.equal(parseRequestQueues(netsh17, 7800), 3184);
  assert.equal(parseRequestQueues(netsh17, 780), null);
  assert.equal(parseRequestQueues(netsh17, 1), null);
  assert.equal(parseNetstat("  TCP    0.0.0.0:7796   0.0.0.0:0   LISTENING   4\n  TCP 127.0.0.1:50141 127.0.0.1:8797 ESTABLISHED 1988", 7796), 4);
  assert.equal(parseNetstat("  TCP    127.0.0.1:50141   127.0.0.1:7796   ESTABLISHED   1988", 7796), null);
});

test("which app: proven, another app, not open, and the optional module and marker checks", async () => {
  const { proveApp } = await lib("app-identity.mjs");
  const w = workspace();
  try {
    const project = { name: "Demo", checkout: "app", mpr: "Demo.mpr", mcpPort: 7796, checkoutDir: w.app };
    const name = (pid) => ({ 100: "studiopro.exe", 200: "studiopro.exe", 300: "node.exe" })[pid] || null;
    // not open: no lock; a Studio Pro on the port is then another app
    let r = await proveApp(project, { owner: () => 200, name });
    assert.equal(r.status, "wrong");
    r = await proveApp(project, { owner: () => null, name });
    assert.equal(r.status, "unknown");
    fs.writeFileSync(path.join(w.app, "Demo.mpr.lock"), "\uFEFF" + JSON.stringify({ SessionId: "x", ProcessId: 100 }));
    r = await proveApp(project, { owner: () => 100, name });
    assert.equal(r.status, "proven", r.lines.join("\n"));
    r = await proveApp(project, { owner: () => 200, name });
    assert.equal(r.status, "wrong");
    r = await proveApp(project, { owner: () => 300, name }); // not a Studio Pro on the port
    assert.equal(r.status, "unknown");
    const mcp = { call: async (tool, args) => (tool === "list_modules" ? '{"modules":[{"moduleName":"Sales"},{"moduleName":"SalesQuotationX"}]}' : args.path === "/m" ? "// instance: main" : "nope") };
    r = await proveApp({ ...project, identity: { modules: ["Sales"] } }, { owner: () => 100, name, mcp });
    assert.equal(r.status, "proven");
    r = await proveApp({ ...project, identity: { modules: ["SalesQuotation"] } }, { owner: () => 100, name, mcp });
    assert.equal(r.status, "wrong", "a module named only as a prefix of another does not count");
    r = await proveApp({ ...project, identity: { marker: { path: "/m", contains: "instance: main" } } }, { owner: () => 100, name, mcp });
    assert.equal(r.status, "proven");
    r = await proveApp({ ...project, identity: { marker: { path: "/m", contains: "instance: other" } } }, { owner: () => 100, name, mcp });
    assert.equal(r.status, "wrong");
    r = await proveApp({ ...project, identity: { modules: ["Sales"] } }, { owner: () => 100, name });
    assert.equal(r.status, "unknown", "a module check with no connection can't prove anything");
  } finally {
    w.done();
  }
});

test("checkout current: current, ahead, behind, unreachable; read-only", async () => {
  const { checkoutCurrent } = await lib("checkout.mjs");
  const w = workspace();
  try {
    assert.equal(checkoutCurrent(w.app).status, "current");
    git(w.app, "commit", "-q", "--allow-empty", "-m", "local");
    let r = checkoutCurrent(w.app);
    assert.equal(r.status, "ahead");
    assert.equal(r.ahead, 1);
    const refsBefore = git(w.app, "for-each-ref");
    w.advanceServer();
    r = checkoutCurrent(w.app);
    assert.equal(r.status, "behind");
    assert.equal(git(w.app, "for-each-ref"), refsBefore, "nothing fetched into the checkout");
    git(w.app, "remote", "set-url", "origin", path.join(w.ws, "missing.git"));
    assert.equal(checkoutCurrent(w.app).status, "unreachable");
  } finally {
    w.done();
  }
});

test("preflight hook: behind stops (a retired whenBehind: warn too), unreachable waits for a typed yes, a refused write leaves the error gate alone", () => {
  const w = workspace();
  try {
    const ev = (id, session = "s1") => ({ hook_event_name: "PreToolUse", session_id: session, tool_use_id: id, tool_name: "mcp__mendix__ped_update_document", tool_input: { documentType: "Microflows$Microflow", documentName: "Demo.ACT_A" }, cwd: w.ws });
    // current: no decision
    let out = hook("model-preflight.mjs", ev("t1"), w.env);
    assert.ok(!out || !out.hookSpecificOutput.permissionDecision);
    // behind: denied in a new session, and the refused call doesn't owe an error check
    w.advanceServer();
    hook("before-write.mjs", ev("t2", "s2"), w.env);
    out = hook("model-preflight.mjs", ev("t2", "s2"), w.env);
    assert.equal(out.hookSpecificOutput.permissionDecision, "deny");
    assert.match(out.hookSpecificOutput.permissionDecisionReason, /BEHIND/);
    assert.equal(hook("error-gate.mjs", { hook_event_name: "Stop", cwd: w.ws }, w.env), null, "a refused write must not block the stop");
    // a file still setting the retired "warn" stops all the same
    const pj = path.join(w.ws, ".claude", "mendix-project.json");
    fs.writeFileSync(pj, JSON.stringify({ ...JSON.parse(fs.readFileSync(pj, "utf8")), preflight: { whenBehind: "warn" } }));
    out = hook("model-preflight.mjs", ev("t3", "s3"), w.env);
    assert.equal(out.hookSpecificOutput.permissionDecision, "deny");
    // unreachable: refused on every write until Josh types the words
    git(w.app, "remote", "set-url", "origin", path.join(w.ws, "missing.git"));
    hook("before-write.mjs", ev("t4", "session-4"), w.env);
    out = hook("model-preflight.mjs", ev("t4", "session-4"), w.env);
    assert.equal(out.hookSpecificOutput.permissionDecision, "deny");
    assert.match(out.hookSpecificOutput.permissionDecisionReason, /WAITING FOR JOSH: the checkout isn't proven current/);
    assert.equal(hook("error-gate.mjs", { hook_event_name: "Stop", cwd: w.ws }, w.env), null, "a refused write owes no error check");
    w.says("go ahead", "session-4");
    out = hook("model-preflight.mjs", ev("t5", "session-4"), w.env);
    assert.equal(out.hookSpecificOutput.permissionDecision, "deny", "anything else is not a yes");
    assert.ok(!fs.existsSync(path.join(w.ws, ".claude", "state", "failures.json")) || !/WAITING|proven current/i.test(fs.readFileSync(path.join(w.ws, ".claude", "state", "failures.json"), "utf8")), "waiting for a yes is no failure");
    w.says(wordOf(out), "session-4");
    hook("before-write.mjs", ev("t6", "session-4"), w.env);
    out = hook("model-preflight.mjs", ev("t6", "session-4"), w.env);
    assert.ok(!out.hookSpecificOutput.permissionDecision);
    assert.match(out.hookSpecificOutput.additionalContext, /Josh allowed/);
    const gate = hook("error-gate.mjs", { hook_event_name: "Stop", cwd: w.ws }, w.env);
    assert.equal(gate.decision, "block", "the write that went through owes its check");
    // the session's connection goes to another port than mcpPort
    fs.writeFileSync(path.join(w.ws, ".mcp.json"), JSON.stringify({ mcpServers: { mendix: { url: "http://localhost:7782/mcp" } } }));
    out = hook("model-preflight.mjs", ev("t7", "s6"), w.env);
    assert.equal(out.hookSpecificOutput.permissionDecision, "deny");
    assert.match(out.hookSpecificOutput.permissionDecisionReason, /port 7782.*mcpPort 1/);
    fs.rmSync(path.join(w.ws, ".mcp.json"));
    // the retired switch no longer turns the checks off
    fs.writeFileSync(pj, JSON.stringify({ ...JSON.parse(fs.readFileSync(pj, "utf8")), preflight: { enabled: false } }));
    assert.notEqual(hook("model-preflight.mjs", ev("t8", "s5"), w.env), null);
  } finally {
    w.done();
  }
});

test("builder brief: a builder may write only its brief's documents; others are untouched", () => {
  const w = workspace();
  try {
    const ev = (name, agentType = "mendix-agentic:model-builder") => ({ hook_event_name: "PreToolUse", agent_type: agentType, agent_id: "a1", tool_use_id: `t-${name}`, tool_name: "mcp__mendix__ped_update_document", tool_input: { documentType: "Microflows$Microflow", documentName: name }, cwd: w.ws });
    let out = hook("builder-scope.mjs", ev("Demo.ACT_A"), w.env);
    assert.equal(out.hookSpecificOutput.permissionDecision, "deny", "no brief: refused");
    execFileSync("node", [path.join(ROOT, "skills", "developer", "scripts", "build-brief.mjs"), "set", "Demo.ACT_A", "Demo"], { cwd: w.ws, env: { ...process.env, ...w.env } });
    assert.equal(hook("builder-scope.mjs", ev("Demo.act_a"), w.env), null, "names compare without case");
    hook("before-write.mjs", ev("Demo.ACT_B"), w.env);
    out = hook("builder-scope.mjs", ev("Demo.ACT_B"), w.env);
    assert.equal(out.hookSpecificOutput.permissionDecision, "deny");
    assert.match(out.hookSpecificOutput.permissionDecisionReason, /not in your brief/);
    assert.equal(hook("error-gate.mjs", { hook_event_name: "SubagentStop", agent_id: "a1", cwd: w.ws }, w.env), null, "the refused write owes no error check");
    assert.equal(hook("builder-scope.mjs", ev("Demo.ACT_B", "general-purpose"), w.env), null, "other agents are not bound by the brief");
    assert.equal(hook("builder-scope.mjs", { ...ev("Demo.ACT_B"), agent_type: undefined }, w.env), null, "the main session is not bound");
    // a real write that was later refused again still owes its check
    hook("before-write.mjs", { ...ev("Demo.ACT_A"), tool_use_id: "real-1" }, w.env);
    const gate = hook("error-gate.mjs", { hook_event_name: "SubagentStop", agent_id: "a1", cwd: w.ws }, w.env);
    assert.equal(gate.decision, "block");
    // the builder can't widen its brief or reach Studio Pro from the shell
    const sh = (command) => ({ hook_event_name: "PreToolUse", agent_type: "mendix-agentic:model-builder", tool_name: "Bash", tool_input: { command }, cwd: w.ws });
    assert.equal(hook("builder-scope.mjs", sh("node ../developer/scripts/build-brief.mjs add Demo.ACT_B"), w.env).hookSpecificOutput.permissionDecision, "deny");
    assert.equal(hook("builder-scope.mjs", sh("node scripts/mcp-call.mjs 7796 ped_update_document x"), w.env).hookSpecificOutput.permissionDecision, "deny");
    assert.equal(hook("builder-scope.mjs", sh("curl -s http://localhost:7796/mcp"), w.env).hookSpecificOutput.permissionDecision, "deny");
    assert.equal(hook("builder-scope.mjs", sh("node scripts/read-unit.mjs --summary Demo.ACT_A"), w.env), null);
    assert.equal(hook("builder-scope.mjs", { ...sh("node build-brief.mjs add X"), agent_type: undefined }, w.env), null, "the parent may change the brief");
    // a brief left from an earlier build
    const bf = path.join(w.ws, ".claude", "state", "build-brief.json");
    fs.writeFileSync(bf, JSON.stringify({ at: new Date(Date.now() - 13 * 3600000).toISOString(), documents: ["Demo.ACT_A"] }));
    assert.match(hook("builder-scope.mjs", ev("Demo.ACT_A"), w.env).hookSpecificOutput.permissionDecisionReason, /older than 12 hours/);
  } finally {
    w.done();
  }
});

test("pre-write: one hook runs the brief check, the ledger and restore point, and the preflight", () => {
  const w = workspace();
  try {
    const ev = (id, name, extra = {}) => ({ hook_event_name: "PreToolUse", session_id: "s1", tool_use_id: id, tool_name: "mcp__mendix__ped_update_document", tool_input: { documentType: "Microflows$Microflow", documentName: name }, cwd: w.ws, ...extra });
    const ledgerFile = path.join(w.ws, ".claude", "state", "ledger.json");
    const pending = () => (fs.existsSync(ledgerFile) ? Object.keys(JSON.parse(fs.readFileSync(ledgerFile, "utf8")).pending) : []);
    // a builder with no brief: refused, and nothing recorded
    const refused = hook("pre-write.mjs", ev("p1", "Demo.ACT_A", { agent_type: "mendix-agentic:model-builder", agent_id: "b1" }), w.env);
    assert.equal(refused.hookSpecificOutput.permissionDecision, "deny");
    assert.deepEqual(pending(), []);
    // the main session on a current checkout: recorded, a restore point taken, no decision
    const out = hook("pre-write.mjs", ev("p2", "Demo.ACT_A"), w.env);
    assert.ok(!out || !out.hookSpecificOutput.permissionDecision, JSON.stringify(out));
    assert.deepEqual(pending(), ["demo.act_a"]);
    assert.ok(fs.existsSync(path.join(w.ws, ".claude", "state", "checkpoints.log")));
    // behind the server in a new session: the preflight refuses, and the refused write owes no check
    w.advanceServer();
    const behind = hook("pre-write.mjs", ev("p3", "Demo.ACT_B", { session_id: "s2" }), w.env);
    assert.equal(behind.hookSpecificOutput.permissionDecision, "deny");
    assert.match(behind.hookSpecificOutput.permissionDecisionReason, /BEHIND/);
    // a shell call outside a builder: nothing to say
    assert.equal(hook("pre-write.mjs", { hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "echo hi" }, cwd: w.ws }, w.env), null);
  } finally {
    w.done();
  }
});

// Page shapes as the connection returns them (11.12.6, read 2026-11-03).
const tpl = (text) => ({ $Type: "Pages$ClientTemplate", "t:template": { $Type: "Texts$Text", translations: [{ $Type: "Texts$Translation", languageCode: "en_US", text }] }, parameters: [] });
const ap = (dp = {}, cls = "") => ({ $Type: "Pages$Appearance", class: cls, style: "", dynamicClasses: "", designProperties: dp });
function page() {
  return { title: "Items", layout: "Atlas_Core.Atlas_Default", parameters: [], variables: [], widgets: [{ $Type: "Pages$Content", slot: "Main", widgets: [
    { $Type: "Pages$DivContainer", name: "cntHead", appearance: ap({ "option:Item gap": "Large" }), widgets: [
      { $Type: "Pages$DynamicText", name: "txtTitle", appearance: ap(), "ct:content": tpl("Items to review") },
      { $Type: "Pages$ActionButton", name: "btnNew", appearance: ap(), "ct:caption": tpl("New item"), action: { $Type: "Pages$MicroflowClientAction", microflowSettings: { $Type: "Pages$MicroflowSettings", microflow: "ZZ.ACT_Item_New" } } },
    ] },
    { $Type: "Pages$DivContainer", name: "cntBody", appearance: ap(), widgets: [
      { $Type: "CustomWidgets$CustomWidget", name: "dgItems", widgetId: "com.mendix.widget.web.datagrid.Datagrid", appearance: ap({ "toggle:Striped": true }), object: {
        datasource: { $Type: "CustomWidgets$CustomWidgetXPathSource", entityRef: { $Type: "DomainModels$DirectEntityRef", entity: "ZZ.Item" } },
        columns: [
          { $Type: "CustomWidgets$WidgetObject", showContentAs: "attribute", attribute: { $Type: "DomainModels$AttributeRef", attribute: "ZZ.Item.Name" }, content: [], "ct:header": tpl("Name") },
          { $Type: "CustomWidgets$WidgetObject", showContentAs: "customContent", content: [{ $Type: "Pages$DynamicText", name: "txtBadge", appearance: ap({ "option:Weight": "Bold", "compound:Spacing": { "option:margin-top": "M" } }), "ct:content": tpl("Open") }] },
        ] } },
    ] },
    { $Type: "Pages$DivContainer", name: "cntFoot", appearance: ap(), widgets: [] },
  ] }] };
}

test("page facts: each kind of loss is reported, additions and an identical page are quiet", async () => {
  const { extractFacts, compareFacts, gridStyling } = await lib("page-facts.mjs");
  const base = extractFacts(page());
  const kinds = (mutate) => { const p = page(); mutate(p.widgets[0].widgets); return compareFacts(base, extractFacts(p)).map((f) => f.kind).sort(); };
  assert.deepEqual(kinds(() => {}), []);
  assert.deepEqual(kinds((w) => w.push({ $Type: "Pages$DivContainer", name: "cntNew", appearance: ap(), widgets: [] })), [], "an addition is the edit itself");
  assert.deepEqual(kinds((w) => { w[0].widgets[0]["ct:content"]["t:template"].translations[0].text = ""; }), ["CAPTION"]);
  assert.deepEqual(kinds((w) => { w[0].widgets[1].action.microflowSettings.microflow = "ZZ.ACT_Other"; }), ["ACTION"]);
  assert.deepEqual(kinds((w) => { w.splice(2, 1); }), ["LOST"]);
  assert.deepEqual(kinds((w) => { [w[1], w[2]] = [w[2], w[1]]; }), ["ORDER"]);
  assert.deepEqual(kinds((w) => { w[1].widgets[0].object.columns[0].attribute.attribute = "ZZ.Item.Other"; }), ["BINDING"]);
  assert.deepEqual(kinds((w) => { w[0].appearance.designProperties = {}; }), ["STYLE"]);
  assert.deepEqual(kinds((w) => { w[1].widgets[0].object.columns[1].content[0].appearance.designProperties = {}; }), ["GRID-STYLE"]);
  assert.deepEqual(kinds((w) => { w[1].widgets.push(w[0].widgets.pop()); }), ["ORDER"], "a widget moved to another parent");
  assert.deepEqual(gridStyling(base).map((g) => g.widget), ["txtBadge"], "the grid's own styling is not inside its columns");
});

// a form as the connection returns it (11.12.6, ZZ_SPB105.Item_SPB130 read 2026-11-05).
const fi = { $Type: "Pages$FormattingInfo", decimalPrecision: 2, groupDigits: false, enumFormat: "Text", dateFormat: "Date" };
const mfa = (mf) => ({ $Type: "Pages$MicroflowClientAction", microflowSettings: { $Type: "Pages$MicroflowSettings", parameterMappings: [], outputMappings: [], microflow: mf, progressBar: "None", asynchronous: false, formValidations: "None" }, disabledDuringExecution: true });
function form() {
  return { title: "Item", layout: "Atlas_Core.Atlas_Default", parameters: [], variables: [], widgets: [{ $Type: "Pages$Content", slot: "Main", widgets: [
    { $Type: "Pages$DataView", name: "dvItem", appearance: ap(), editability: "Always", widgets: [
      { $Type: "Pages$DynamicText", name: "txtSummary", appearance: ap(), "ct:content": { ...tpl("Item {1} ({2})"), parameters: [
        { $Type: "Pages$ClientTemplateParameter", attributeRef: { $Type: "DomainModels$AttributeRef", attribute: "ZZ.Item.Name" }, formattingInfo: fi },
        { $Type: "Pages$ClientTemplateParameter", expression: "$currentObject/Code", formattingInfo: fi },
      ] } },
      { $Type: "Pages$TextBox", name: "inpName", appearance: ap(), "ct:labelTemplate": tpl("Name"), attributeRef: { $Type: "DomainModels$AttributeRef", attribute: "ZZ.Item.Name" },
        onChangeAction: mfa("ZZ.OCH_Item_Name"), onLeaveAction: mfa("ZZ.OLE_Item_Name"),
        editable: "Conditional", conditionalEditabilitySettings: { $Type: "Pages$ConditionalEditabilitySettings", conditions: [], expression: "$currentObject/Name != empty" } },
    ] },
  ] }] };
}

test("page facts: a text's {1}, a field's events and its editability are seen", async () => {
  const { extractFacts, compareFacts } = await lib("page-facts.mjs");
  const base = extractFacts(form());
  const found = (mutate) => { const p = form(); mutate(p.widgets[0].widgets[0].widgets); return compareFacts(base, extractFacts(p)); };
  const kinds = (mutate) => found(mutate).map((f) => f.kind).sort();
  assert.deepEqual(kinds(() => {}), []);
  assert.deepEqual(kinds((w) => { w[0]["ct:content"].parameters[0] = { $Type: "Pages$ClientTemplateParameter", expression: "'x'", formattingInfo: fi }; }), ["BINDING"], "the attribute a {1} showed is gone; a new expression is the edit");
  assert.deepEqual(kinds((w) => { w[0]["ct:content"].parameters[1].expression = "$currentObject/Other"; }), ["CAPTION"]);
  assert.match(found((w) => { w[0]["ct:content"].parameters[1].expression = "x"; })[0].text, /content\{2\}/);
  const sv = (pageParameter) => ({ $Type: "Pages$PageVariable", pageParameter, useAllPages: false });
  const withSource = () => { const p = form(); p.widgets[0].widgets[0].widgets[0]["ct:content"].parameters[0].sourceVariable = sv("Item"); return p; };
  const srcBase = extractFacts(withSource());
  const srcKinds = (name) => { const p = withSource(); p.widgets[0].widgets[0].widgets[0]["ct:content"].parameters[0].sourceVariable = name ? sv(name) : null; return compareFacts(srcBase, extractFacts(p)); };
  assert.deepEqual(srcKinds("Item").map((f) => f.kind), []);
  assert.match(srcKinds("Other")[0].text, /content\{1\} source was "pageParameter Item", now "pageParameter Other"/, "a {1} read from another source");
  assert.deepEqual(srcKinds(null).map((f) => f.kind), ["CAPTION"], "a {1} that lost its source");
  assert.deepEqual(kinds((w) => { delete w[1].onChangeAction; }), ["ACTION"]);
  assert.deepEqual(kinds((w) => { w[1].onLeaveAction = { $Type: "Pages$NoClientAction" }; }), ["ACTION"], "doing nothing is losing the action");
  assert.match(found((w) => { w[1].onChangeAction = mfa("ZZ.OCH_Other"); })[0].text, /on-change action changed \(was ZZ\.OCH_Item_Name, now ZZ\.OCH_Other\)/);
  assert.deepEqual(kinds((w) => { w[1].onEnterAction = mfa("ZZ.OEN_New"); }), [], "an added event is the edit itself");
  assert.deepEqual(kinds((w) => { w[1].conditionalEditabilitySettings.expression = "true"; }), ["EDITABLE"]);
  assert.match(found((w) => { w[1].editable = "Always"; })[0].text, /was "Conditional if \$currentObject\/Name != empty", now "Always"/, "a condition left behind once Always is set doesn't count");
  const dv = form(); dv.widgets[0].widgets[0].editability = "Never";
  assert.deepEqual(compareFacts(base, extractFacts(dv)).map((f) => f.kind), ["EDITABLE"], "a data view's editability");
});

test("page revert: only the changed parts, each at its own path; the page comes back exactly", async () => {
  const { revertPatches, applyPatches, stable, revertReport } = await lib("page-revert.mjs");
  // grid styling stripped and nothing else: no call to send, but the hand-set list is still printed
  const stripped = page(); stripped.widgets[0].widgets[1].widgets[0].object.columns[1].content[0].appearance.designProperties = {};
  const rep = revertReport({ page: "ZZ.Items", at: "t", before: page() }, stripped).join("\n");
  assert.match(rep, /nothing to put back over the connection/);
  assert.match(rep, /set by hand[\s\S]*txtBadge \(inside a data grid\): design properties lost: option:Weight=Bold/);
  const rep2 = revertReport({ page: "ZZ.Items", at: "t", before: page() }, (() => { const p = structuredClone(stripped); p.title = "X"; return p; })());
  assert.match(rep2.join("\n"), /#   txtBadge \(inside a data grid\)/);
  assert.deepEqual(JSON.parse(rep2.at(-1)).patches.map((o) => o.path), ["/title"]);
  const back = (mutate) => { const now = page(); mutate(now); const r = revertPatches(page(), now); return { r, same: stable(applyPatches(now, r.ops)) === stable(page()) }; };
  let { r, same } = back((p) => { p.widgets[0].widgets[0].widgets[0]["ct:content"]["t:template"].translations[0].text = "Changed"; });
  assert.ok(same && !r.root);
  assert.deepEqual(r.ops.map((o) => [o.op, o.path]), [["replace", "/widgets/0/widgets/0/widgets/0/ct:content/t:template/translations/0/text"]]);
  ({ r, same } = back((p) => { p.widgets[0].widgets[2].widgets.push({ $Type: "Pages$DivContainer", name: "a", appearance: ap(), widgets: [] }, { $Type: "Pages$DivContainer", name: "b", appearance: ap(), widgets: [] }); }));
  assert.ok(same);
  assert.deepEqual(r.ops.map((o) => [o.op, o.path]), [["replace", "/widgets/0/widgets/2"]],
    "two added to one list: never two removes on one list in one call (they take out the wrong elements); the owning object is replaced");
  ({ r, same } = back((p) => { p.widgets[0].widgets[2].widgets.push({ $Type: "Pages$DivContainer", name: "a", appearance: ap(), widgets: [] }); }));
  assert.ok(same);
  assert.deepEqual(r.ops.map((o) => [o.op, o.path]), [["remove", "/widgets/0/widgets/2/widgets/0"]], "one added widget: one remove");
  ({ r, same } = back((p) => { p.widgets[0].widgets.splice(0, 2); }));
  assert.ok(same && !r.root);
  assert.deepEqual(r.ops.map((o) => [o.op, o.path]), [["replace", "/widgets/0"]], "two removed from one list: several adds would land reversed, so the slot that owns it is replaced");
  ({ r, same } = back((p) => { p.widgets[0].widgets[0].widgets[0].$Type = "Pages$Text"; }));
  assert.ok(same);
  assert.deepEqual(r.ops.map((o) => [o.op, o.path]), [["replace", "/widgets/0/widgets/0/widgets/0"]], "another $Type: the whole object, never field by field");
  for (const o of revertPatches(page(), (() => { const p = page(); p.widgets[0].widgets[0].widgets = []; return p; })()).ops) assert.notEqual(o.path, "/widgets/0/widgets/0/widgets", "never a whole list");
  ({ r, same } = back((p) => { p.widgets[0].widgets.splice(0, 1); }));
  assert.ok(same);
  assert.deepEqual(r.ops.map((o) => [o.op, o.path]), [["add", "/widgets/0/widgets/0"]], "a removed widget comes back at its index");
  ({ r, same } = back((p) => { delete p.widgets[0].widgets[0].widgets[1].action; }));
  assert.ok(same);
  assert.deepEqual(r.ops.map((o) => [o.op, o.path]), [["replace", "/widgets/0/widgets/0/widgets/1"]], "a property that went: its widget is replaced");
  ({ r } = back((p) => { p.widgets[0].widgets[1].widgets[0].object.columns[1].content[0].appearance.designProperties = {}; }));
  assert.deepEqual(r.ops, [], "design properties inside a grid aren't sent: the connection can't write them");
  ({ r } = back((p) => { p.widgets[0].widgets[1].widgets[0].appearance.designProperties = {}; }));
  assert.deepEqual(r.ops.map((o) => o.path), ["/widgets/0/widgets/1/widgets/0/appearance/designProperties"], "the grid's own styling is outside it and is sent");
  ({ r, same } = back((p) => { p.layout = "Other.Layout"; p.extra = 1; }));
  assert.ok(r.root && same, "a change at the page's top that can't be narrowed is a root replace");
  ({ r } = back(() => {}));
  assert.deepEqual(r.ops, []);
});

test("page guard self-test passes", () => {
  const r = spawnSync("node", [path.join(SCRIPTS, "page-guard.mjs"), "self-test"], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.doesNotMatch(r.stdout, /FAIL/);
});

test("who sees what: compiled gates are read, compared and can go red", async () => {
  const { extractGates, compareGates, selfTest } = await lib("role-gates.mjs");
  const compiled = (roles, expr = "x") => `React.createElement(V, { $widgetId={"p.Mod.Page.btnA$visibility"}, visible={ "name": "_hasSomeRole", "parameters": [${roles.map((r) => `{"value": "${r}"}`).join(", ")}], "e": "${expr}" } }) React.createElement(V, { $widgetId={"p.Mod.Page.cntB$visibility"}, visible={ "e": "${expr}" } })`;
  const before = { "Mod.Page": extractGates(compiled(["HR", "Administrator"])) };
  assert.deepEqual(before["Mod.Page"]["p.Mod.Page.btnA"].roles, ["Administrator", "HR"]);
  assert.deepEqual(before["Mod.Page"]["p.Mod.Page.cntB"].roles, []);
  assert.equal(compareGates(before, { "Mod.Page": extractGates(compiled(["HR", "Administrator"])) }).findings.length, 0, "an unchanged build is quiet");
  assert.match(compareGates(before, { "Mod.Page": extractGates(compiled(["HR"])) }).findings[0], /^ROLES/);
  assert.match(compareGates(before, { "Mod.Page": extractGates(compiled(["HR", "Administrator"], "y")) }).findings[0], /^CONDITION/);
  const gone = compareGates(before, { "Mod.Page": {} }).findings;
  assert.equal(gone.length, 2);
  assert.match(gone[0], /^LOST/);
  assert.equal(compareGates(before, { "Mod.Page": null }).findings.length, 0, "a page with no build is noted, not read as every gate lost");
  assert.deepEqual(selfTest(before), []);
});

test("workspace doctor: strays inside the checkout, a connection on the wrong port, clashing ports", async () => {
  const w = workspace({ mcpPort: 7796, autonomous: { reviewPort: 7796, modelPort: 8080 } });
  try {
    const { doctor } = await import(path.join(SCRIPTS, "workspace-doctor.mjs").replace(/^([A-Za-z]):/, "file:///$1:").replace(/\\/g, "/"));
    const project = JSON.parse(fs.readFileSync(path.join(w.ws, ".claude", "mendix-project.json"), "utf8"));
    fs.writeFileSync(path.join(w.ws, ".mcp.json"), JSON.stringify({ mcpServers: { mendix: { url: "http://localhost:7782/mcp" } } }));
    fs.mkdirSync(path.join(w.app, ".claude"));
    // a file in it: a folder with no file in it is shown, not warned (SPB-218)
    fs.writeFileSync(path.join(w.app, ".claude", "settings.json"), "{}");
    fs.writeFileSync(path.join(w.app, "CLAUDE.md"), "x");
    const alone = NO_LIST;
    const r = doctor(w.ws, project, alone);
    const text = r.lines.join("\n");
    assert.match(text, /autonomous.reviewPort 7796 is the same port as mcpPort/);
    assert.match(text, /autonomous.modelPort 8080 is a reserved port/);
    assert.match(text, /mendix server is http:\/\/localhost:7782\/mcp, mcpPort says http:\/\/localhost:7796\/mcp/);
    assert.match(text, /inside the checkout: CLAUDE.md/);
    assert.match(text, /inside the checkout: \.claude/);
    // the local app's default address (http://localhost:8080, lib/settings.mjs) is a port too
    assert.match(text, /localAppUrl 8080 is the same port as autonomous.modelPort/);
    assert.equal(r.bad, 6);
    fs.rmSync(path.join(w.app, ".claude"), { recursive: true });
    fs.rmSync(path.join(w.app, "CLAUDE.md"));
    fs.writeFileSync(path.join(w.ws, ".mcp.json"), JSON.stringify({ mcpServers: { mendix: { url: "http://localhost:7796/mcp" } } }));
    assert.equal(doctor(w.ws, { ...project, autonomous: {} }, alone).bad, 0);
  } finally {
    w.done();
  }
});

// SPB-229: a new-app workspace whose starter stopped before the app existed
test("workspace doctor: no checkout folder and mpr empty says the app isn't created yet; a named mpr still says missing", async () => {
  const { doctor } = await import(new URL("../skills/studio-pro-authoring/scripts/workspace-doctor.mjs", import.meta.url));
  const box = tmp("mx-pf-new-");
  const ws = path.join(box, "Hubspot POC");
  try {
    fs.mkdirSync(path.join(ws, ".claude"), { recursive: true });
    fs.writeFileSync(path.join(ws, ".claude", "settings.json"), JSON.stringify({ permissions: { ask: ASK_RULES } }));
    fs.writeFileSync(path.join(ws, ".mcp.json"), JSON.stringify({ mcpServers: { mendix: { url: "http://localhost:7799/mcp" } } }));
    const project = { name: "Hubspot POC", checkout: "main", mpr: "", mcpPort: 7799 };
    const main = path.join(ws, "main");
    // no starter ledger: an empty mpr and no folder alone is still "missing"
    let r = doctor(ws, project, NO_LIST);
    let text = r.lines.join("\n");
    assert.match(text, /WARN  checkout .*main is missing/);
    assert.doesNotMatch(text, /not created yet/);
    fs.mkdirSync(path.join(ws, "work"));
    fs.writeFileSync(path.join(ws, "work", "setup.md"), "| 1 Workspace | **waiting for the checkout** |\n");
    r = doctor(ws, project, NO_LIST);
    text = r.lines.join("\n");
    assert.equal(r.bad, 1, text);
    assert.ok(r.lines.some((l) => /^  WARN  app not created yet: no checkout .*main and mpr is empty/.test(l)), text);
    assert.match(text, /then run \/new-mendix-project in this workspace: it resumes from its ledger \(work\/setup\.md\)/);
    assert.doesNotMatch(text, /step 2/);
    assert.ok(!text.includes(`checkout ${main} is missing`), text);
    // an mpr of only spaces is the same as ""
    text = doctor(ws, { ...project, mpr: "   " }, NO_LIST).lines.join("\n");
    assert.match(text, /WARN  app not created yet/);
    assert.doesNotMatch(text, /is missing/);
    // a project that names its app file: the checkout went missing, not "not created yet"
    r = doctor(ws, { ...project, mpr: "Hubspot.mpr" }, NO_LIST);
    text = r.lines.join("\n");
    assert.match(text, /WARN  checkout .*main is missing/);
    assert.doesNotMatch(text, /not created yet/);
    // mpr unset: the same
    const { mpr, ...unset } = project;
    assert.doesNotMatch(doctor(ws, unset, NO_LIST).lines.join("\n"), /not created yet/);
    // the folder there but still empty (Studio Pro's dialog not finished): the .mpr check speaks, not this one
    fs.mkdirSync(main);
    text = doctor(ws, project, NO_LIST).lines.join("\n");
    assert.doesNotMatch(text, /not created yet/);
    assert.match(text, /WARN  no \.mpr in /);
  } finally {
    fs.rmSync(box, { recursive: true, force: true });
  }
});

// SPB-140, SPB-148: review ports across workspaces
test("workspace doctor: a review port another known workspace uses warns, beside this one or listed elsewhere on the machine", async () => {
  const { doctor } = await import(new URL("../skills/studio-pro-authoring/scripts/workspace-doctor.mjs", import.meta.url));
  const ids = await import(new URL("../skills/autonomous/scripts/setup-ids.mjs", import.meta.url));
  const w = workspace({ name: "Talon", mcpPort: 7791, autonomous: { app: "talon", reviewPort: 8810, modelPort: 8791 } });
  const away = tmp("mx-pf-away-");
  const lad = path.join(away, "lad");
  try {
    const file = path.join(w.ws, ".claude", "mendix-project.json");
    const project = JSON.parse(fs.readFileSync(file, "utf8"));
    fs.writeFileSync(path.join(w.ws, ".mcp.json"), JSON.stringify({ mcpServers: { mendix: { url: "http://localhost:7791/mcp" } } }));
    const other = (dir, p) => { fs.mkdirSync(path.join(dir, ".claude"), { recursive: true }); fs.writeFileSync(path.join(dir, ".claude", "mendix-project.json"), typeof p === "string" ? p : JSON.stringify(p)); return dir; };
    const run = (p = project) => { const r = doctor(w.ws, p, { localAppData: lad, claudeConfig: NO_LIST.claudeConfig }); return { bad: r.bad, text: r.lines.join("\n") }; };
    assert.equal(run().bad, 0);
    // beside it, as Talon Scheduler and Ameristar were; a shared mcpPort or model port alone isn't this check's
    const beside = other(path.join(path.dirname(w.ws), "Ameristar"), { name: "Ameristar", mcpPort: 7791, autonomous: { app: "a", reviewPort: 8810, modelPort: 8791 } });
    let r = run();
    assert.equal(r.bad, 1, r.text);
    assert.match(r.text, /WARN  autonomous\.reviewPort 8810 is also Ameristar's autonomous\.reviewPort \(.*Ameristar\): the two can't run at the same time/);
    other(beside, { name: "Ameristar", mcpPort: 7790, autonomous: { app: "a", reviewPort: 8811, modelPort: 8790 } });
    assert.equal(run().bad, 0);
    // elsewhere: unseen until it is listed, then flagged; its review port on this one's MCP port is a clash as well
    const far = other(path.join(away, "far", "Far"), { name: "Far", mcpPort: 7799, autonomous: { app: "f", reviewPort: "8810" } });
    assert.equal(run().bad, 0);
    assert.equal(ids.listWorkspace(far, lad), null);
    ids.listWorkspace(w.ws, lad); // its own entry is never a clash
    r = run();
    assert.equal(r.bad, 1, r.text);
    assert.match(r.text, /8810 is also Far's autonomous\.reviewPort/);
    other(far, { name: "Far", mcpPort: 7799, autonomous: { app: "f", reviewPort: 7791 } });
    assert.match(run().text, /WARN  mcpPort 7791 is also Far's autonomous\.reviewPort/);
    // settings that don't read: by their text; a folder that is gone: nothing
    other(far, '{ "autonomous": { "reviewPort": 8810, ');
    assert.match(run().text, /WARN  autonomous\.reviewPort 8810 is also in the text of .*Far's settings, which don't read/);
    fs.rmSync(far, { recursive: true });
    assert.equal(run().bad, 0);
  } finally {
    fs.rmSync(away, { recursive: true, force: true });
    w.done();
  }
});

test("workspace doctor: agent files kept on purpose or ignored by the checkout's git are shown, a real stray still warns", async () => {
  const w = workspace({ mcpPort: 7796, keepInCheckout: ["CLAUDE.md", ".claude/"] });
  try {
    const { doctor } = await import(path.join(SCRIPTS, "workspace-doctor.mjs").replace(/^([A-Za-z]):/, "file:///$1:").replace(/\\/g, "/"));
    const project = JSON.parse(fs.readFileSync(path.join(w.ws, ".claude", "mendix-project.json"), "utf8"));
    fs.writeFileSync(path.join(w.ws, ".mcp.json"), JSON.stringify({ mcpServers: { mendix: { url: "http://localhost:7796/mcp" } } }));
    // Titan Time's shape: CLAUDE.md and .claude tracked on purpose; AGENTS.md, .mcp.json and .ai-context ignored
    fs.writeFileSync(path.join(w.app, ".gitignore"), "AGENTS.md\n.mcp.json\n.ai-context/\n");
    fs.writeFileSync(path.join(w.app, "CLAUDE.md"), "x");
    fs.mkdirSync(path.join(w.app, ".claude"));
    fs.writeFileSync(path.join(w.app, ".claude", "settings.json"), "{}");
    fs.writeFileSync(path.join(w.app, "AGENTS.md"), "x");
    fs.writeFileSync(path.join(w.app, ".mcp.json"), "{}");
    fs.mkdirSync(path.join(w.app, ".ai-context"));
    fs.writeFileSync(path.join(w.app, ".ai-context", "a.md"), "x");
    git(w.app, "add", "-A");
    git(w.app, "commit", "-q", "-m", "agent files");
    let r = doctor(w.ws, project, NO_LIST);
    let text = r.lines.join("\n");
    assert.equal(r.bad, 0, text);
    assert.match(text, /kept inside the checkout on purpose: CLAUDE\.md \(keepInCheckout\)/);
    assert.match(text, /kept inside the checkout on purpose: \.claude \(keepInCheckout\)/);
    for (const f of ["AGENTS.md", ".mcp.json", ".ai-context"]) assert.match(text, new RegExp(`ignored by its git so they don't ship: ${f.replace(".", "\\.")}`));
    assert.match(text, /ok    no stray agent settings inside the checkout/);
    // a real stray stands out: .cursorrules, neither kept nor ignored
    fs.writeFileSync(path.join(w.app, ".cursorrules"), "x");
    r = doctor(w.ws, project, NO_LIST);
    text = r.lines.join("\n");
    assert.equal(r.bad, 1, text);
    assert.match(text, /WARN  agent settings inside the checkout: \.cursorrules/);
    // without the setting, the tracked ones warn again
    fs.rmSync(path.join(w.app, ".cursorrules"));
    r = doctor(w.ws, { ...project, keepInCheckout: undefined }, NO_LIST);
    text = r.lines.join("\n");
    assert.equal(r.bad, 2, text);
    assert.match(text, /WARN  agent settings inside the checkout: CLAUDE\.md/);
    assert.match(text, /WARN  agent settings inside the checkout: \.claude /);
  } finally {
    w.done();
  }
});

// SPB-218: Claude Code makes .claude/agent-memory/<agent>/ in a checkout a session ran in; with no file in it, git can't
// commit it, so it is shown, not warned. A file written there warns again, and so does a folder holding a file.
test("workspace doctor: an agent settings folder with no file in it is shown, not warned; a file in it warns", async () => {
  const { doctor, holdsFiles } = await import(path.join(SCRIPTS, "workspace-doctor.mjs").replace(/^([A-Za-z]):/, "file:///$1:").replace(/\\/g, "/"));
  const w = workspace({ mcpPort: 7796 });
  try {
    fs.writeFileSync(path.join(w.ws, ".mcp.json"), JSON.stringify({ mcpServers: { mendix: { url: "http://localhost:7796/mcp" } } }));
    const project = JSON.parse(fs.readFileSync(path.join(w.ws, ".claude", "mendix-project.json"), "utf8"));
    const mem = path.join(w.app, ".claude", "agent-memory", "mendix-agentic-model-reviewer");
    fs.mkdirSync(mem, { recursive: true });
    fs.mkdirSync(path.join(w.app, ".cursor"));
    assert.equal(holdsFiles(path.join(w.app, ".claude")), false);
    let r = doctor(w.ws, project, NO_LIST);
    let text = r.lines.join("\n");
    assert.equal(r.bad, 0, text);
    assert.match(text, /--    empty agent settings folder inside the checkout: \.claude \(no file in it, so git ships nothing yet\. A file written there would ship: .*model reviewer's memory folder .*Run sessions from the workspace folder; the empty folder can be deleted\)/);
    assert.match(text, /--    empty agent settings folder inside the checkout: \.cursor /);
    assert.match(text, /ok    no stray agent settings inside the checkout/);
    fs.writeFileSync(path.join(mem, "MEMORY.md"), "x");
    assert.equal(holdsFiles(path.join(w.app, ".claude")), true);
    r = doctor(w.ws, project, NO_LIST);
    text = r.lines.join("\n");
    assert.equal(r.bad, 1, text);
    assert.match(text, /WARN  agent settings inside the checkout: \.claude /);
    assert.doesNotMatch(text, /empty agent settings folder inside the checkout: \.claude/);
    // a file, empty or not, is a file
    fs.writeFileSync(path.join(w.app, "AGENTS.md"), "");
    assert.equal(holdsFiles(path.join(w.app, "AGENTS.md")), true);
    assert.match(doctor(w.ws, project, NO_LIST).lines.join("\n"), /WARN  agent settings inside the checkout: AGENTS\.md/);
  } finally {
    w.done();
  }
});

// review of SPB-218: SVN versions empty folders, so the empty-folder rule holds only in a checkout that is its own git
// repo; a checkout with no repo of its own (SVN, or a folder of the workspace's repo) still warns
test("workspace doctor: an empty agent folder still warns in a checkout that isn't its own git repo", async () => {
  const { doctor, ownGitRepo } = await import(path.join(SCRIPTS, "workspace-doctor.mjs").replace(/^([A-Za-z]):/, "file:///$1:").replace(/\\/g, "/"));
  const w = workspace({ mcpPort: 7796 });
  try {
    fs.writeFileSync(path.join(w.ws, ".mcp.json"), JSON.stringify({ mcpServers: { mendix: { url: "http://localhost:7796/mcp" } } }));
    const project = JSON.parse(fs.readFileSync(path.join(w.ws, ".claude", "mendix-project.json"), "utf8"));
    fs.mkdirSync(path.join(w.app, ".claude", "agent-memory", "x"), { recursive: true });
    assert.equal(ownGitRepo(w.app), true);
    assert.equal(doctor(w.ws, project, NO_LIST).bad, 0);
    // the checkout's own repo gone (as in an SVN checkout): the empty folder would be versioned, so it warns
    fs.rmSync(path.join(w.app, ".git"), { recursive: true, force: true });
    fs.mkdirSync(path.join(w.app, ".svn"));
    assert.equal(ownGitRepo(w.app), false);
    const r = doctor(w.ws, project, NO_LIST);
    const text = r.lines.join("\n");
    assert.equal(r.bad, 1, text);
    assert.match(text, /WARN  agent settings inside the checkout: \.claude /);
    assert.doesNotMatch(text, /empty agent settings folder/);
  } finally {
    w.done();
  }
});

// review of SPB-218: a very deep empty tree is walked without recursion, so it can't overflow the stack
test("workspace doctor: holdsFiles walks a very deep empty tree without overflowing the stack", async () => {
  const { holdsFiles } = await import(path.join(SCRIPTS, "workspace-doctor.mjs").replace(/^([A-Za-z]):/, "file:///$1:").replace(/\\/g, "/"));
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "spb218-deep-"));
  try {
    // 3,000 levels overflowed the old recursive walk (Node makes paths past MAX_PATH itself)
    let p = root;
    for (let i = 0; i < 3000; i++) p = path.join(p, "d");
    fs.mkdirSync(p, { recursive: true });
    assert.equal(holdsFiles(root), false);
    fs.writeFileSync(path.join(p, "f"), "x");
    assert.equal(holdsFiles(root), true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("workspace doctor: a missing git ask rule warns, naming it; one still denied warns; a settings file it can't read warns", async () => {
  const w = workspace({ mcpPort: 7796 });
  try {
    const { doctor } = await import(path.join(SCRIPTS, "workspace-doctor.mjs").replace(/^([A-Za-z]):/, "file:///$1:").replace(/\\/g, "/"));
    const project = JSON.parse(fs.readFileSync(path.join(w.ws, ".claude", "mendix-project.json"), "utf8"));
    fs.writeFileSync(path.join(w.ws, ".mcp.json"), JSON.stringify({ mcpServers: { mendix: { url: "http://localhost:7796/mcp" } } }));
    const settings = path.join(w.ws, ".claude", "settings.json");
    let r = doctor(w.ws, project, NO_LIST);
    assert.equal(r.bad, 0, r.lines.join("\n"));
    assert.match(r.lines.join("\n"), /== git ask rules ==\n  ok    \.claude\/settings\.json asks before git reset, checkout, restore, clean, stash and switch/);
    // one rule taken out: one warning, naming exactly that rule
    fs.writeFileSync(settings, JSON.stringify({ permissions: { allow: ["Bash(npm *)"], ask: ASK_RULES.filter((x) => x !== "PowerShell(git stash:*)") } }));
    r = doctor(w.ws, project, NO_LIST);
    let text = r.lines.join("\n");
    assert.equal(r.bad, 1, text);
    assert.match(text, /WARN  \.claude\/settings\.json is missing 1 of the suite's 12 git ask rules \(permissions\.ask\): PowerShell\(git stash:\*\)\. Only this shared file counts.*settings\.local\.json or user settings don.t\. Run the upgrade/);
    assert.doesNotMatch(text, /still denies/);
    // 2.1.0's form: all twelve in deny, none in ask: two warnings, the leftover one naming only the suite's rules
    fs.writeFileSync(settings, JSON.stringify({ permissions: { deny: ["Bash(git push --force:*)", ...ASK_RULES] } }));
    r = doctor(w.ws, project, NO_LIST);
    text = r.lines.join("\n");
    assert.equal(r.bad, 2, text);
    assert.match(text, /missing 12 of the suite's 12 git ask rules/);
    assert.match(text, /WARN  \.claude\/settings\.json still denies 12 of the suite's git rules \(permissions\.deny\): Bash\(git reset:\*\), PowerShell\(git reset:\*\).*PowerShell\(git switch:\*\)\. A deny can't be approved at the prompt.*Run the upgrade \(upgrade-suite\) to move them to permissions\.ask; it takes out only these and keeps every other deny entry/);
    assert.doesNotMatch(text, /git push --force/);
    // asked for and one also still denied: only the leftover warns
    fs.writeFileSync(settings, JSON.stringify({ permissions: { ask: ASK_RULES, deny: ["Bash(git switch:*)"] } }));
    r = doctor(w.ws, project, NO_LIST);
    text = r.lines.join("\n");
    assert.equal(r.bad, 1, text);
    assert.match(text, /still denies 1 of the suite's git rules \(permissions\.deny\): Bash\(git switch:\*\)\./);
    assert.doesNotMatch(text, /own deny rules/, "the suite's own rule is the leftover warning, not the info line");
    // the project's own deny rules for a form of the six: shown as info, not warned; other git deny rules not shown
    fs.writeFileSync(settings, JSON.stringify({ permissions: { ask: ASK_RULES, deny: ["Bash(git reset --hard:*)", "PowerShell(git stash drop:*)", "Bash(git push --force:*)", "Bash(git resetx:*)", "Read(.env)"] } }));
    r = doctor(w.ws, project, NO_LIST);
    text = r.lines.join("\n");
    assert.equal(r.bad, 0, text);
    assert.match(text, /ok    \.claude\/settings\.json asks before git reset/);
    assert.match(text, /--    \.claude\/settings\.json's own deny rules still refuse these outright, with no prompt \(the project's rule, kept by the upgrade\): Bash\(git reset --hard:\*\), PowerShell\(git stash drop:\*\)$/m);
    // no settings file at all: all twelve missing
    fs.rmSync(settings);
    text = doctor(w.ws, project, NO_LIST).lines.join("\n");
    assert.match(text, /missing 12 of the suite's 12 git ask rules/);
    // a file that isn't JSON can't be checked, and says so
    fs.writeFileSync(settings, "{ not json");
    text = doctor(w.ws, project, NO_LIST).lines.join("\n");
    assert.match(text, /WARN  \.claude\/settings\.json isn't valid JSON .*so the git ask rules can't be checked/);
    // a permissions.ask that isn't a list can't be checked either
    fs.writeFileSync(settings, JSON.stringify({ permissions: { ask: "Bash(git reset:*)" } }));
    text = doctor(w.ws, project, NO_LIST).lines.join("\n");
    assert.match(text, /WARN  \.claude\/settings\.json "permissions\.ask" isn't a list, so the git ask rules can't be checked/);
  } finally {
    w.done();
  }
});

test("workspace doctor: only the checkout's own git counts as ignoring, and a tracked file under an ignored folder still warns", async () => {
  const { doctor, gitIgnored } = await import(path.join(SCRIPTS, "workspace-doctor.mjs").replace(/^([A-Za-z]):/, "file:///$1:").replace(/\\/g, "/"));
  // a checkout with no .git of its own, inside a workspace repo that ignores the whole checkout folder
  // in a parent folder of its own, so the doctor doesn't look at other tests' workspaces in the temp folder
  const box = tmp("mx-doc-parent-");
  const ws = path.join(box, "ws");
  fs.mkdirSync(ws);
  try {
    repo(ws);
    fs.writeFileSync(path.join(ws, ".gitignore"), "app/\n");
    const app = path.join(ws, "app");
    fs.mkdirSync(app);
    fs.writeFileSync(path.join(app, "Demo.mpr"), "index");
    fs.writeFileSync(path.join(app, "AGENTS.md"), "x");
    fs.writeFileSync(path.join(ws, ".mcp.json"), JSON.stringify({ mcpServers: { mendix: { url: "http://localhost:7796/mcp" } } }));
    assert.equal(gitIgnored(app, "AGENTS.md"), false, "the parent repo's ignore doesn't count");
    const r = doctor(ws, { name: "Demo", checkout: "app", mpr: "Demo.mpr", mcpPort: 7796 }, NO_LIST);
    assert.match(r.lines.join("\n"), /WARN  agent settings inside the checkout: AGENTS\.md/);
  } finally {
    fs.rmSync(box, { recursive: true, force: true });
  }
  // the checkout's own repo ignores .ai-context/, but a file inside it is force-added and tracked
  const w = workspace({ mcpPort: 7796 });
  try {
    fs.writeFileSync(path.join(w.app, ".gitignore"), ".ai-context/\nAGENTS.md\n");
    fs.mkdirSync(path.join(w.app, ".ai-context"));
    fs.writeFileSync(path.join(w.app, ".ai-context", "a.md"), "x");
    fs.writeFileSync(path.join(w.app, "AGENTS.md"), "x");
    git(w.app, "add", "-f", ".gitignore", ".ai-context/a.md");
    git(w.app, "commit", "-q", "-m", "force-added");
    assert.equal(gitIgnored(w.app, ".ai-context"), false, "a tracked file lives under it");
    assert.equal(gitIgnored(w.app, "AGENTS.md"), true);
    fs.writeFileSync(path.join(w.ws, ".mcp.json"), JSON.stringify({ mcpServers: { mendix: { url: "http://localhost:7796/mcp" } } }));
    const text = doctor(w.ws, JSON.parse(fs.readFileSync(path.join(w.ws, ".claude", "mendix-project.json"), "utf8")), NO_LIST).lines.join("\n");
    assert.match(text, /WARN  agent settings inside the checkout: \.ai-context/);
    assert.match(text, /ignored by its git so they don't ship: AGENTS\.md/);
  } finally {
    w.done();
  }
});

test("who sees what: a written page with no build before is NOT COMPARED, never a pass", () => {
  const w = workspace();
  try {
    const rec = path.join(w.ws, ".claude", "state", "pages", "M.P");
    fs.mkdirSync(rec, { recursive: true });
    fs.writeFileSync(path.join(rec, "2099-01-01T00-00-00-000Z.json"), JSON.stringify({ page: "M.P", at: new Date().toISOString(), before: {}, build: { at: null, gates: null } }));
    fs.mkdirSync(path.join(w.app, "deployment", "web", "pages"), { recursive: true });
    fs.mkdirSync(path.join(w.app, "deployment", "model"), { recursive: true });
    fs.writeFileSync(path.join(w.app, "deployment", "web", "pages", "M.P.js"), '$widgetId={"p.M.P.btnA$visibility"}, visible={ "name": "_hasSomeRole", "parameters": [{"value": "HR"}] }');
    fs.writeFileSync(path.join(w.app, "deployment", "model", "model.mdp"), "x");
    const r = spawnSync("node", [path.join(SCRIPTS, "role-visibility.mjs"), "check", "--since", "2000-01-01", "--allow-stale"], { cwd: w.ws, encoding: "utf8", env: { ...process.env, ...w.env } });
    assert.equal(r.status, 2, r.stdout + r.stderr);
    assert.match(r.stdout, /NOT COMPARED/);
  } finally {
    w.done();
  }
});

test("the connection port follows Claude Code's scopes: local, then .mcp.json, then user", async () => {
  const w = workspace();
  try {
    const { connectionPort } = await import(new URL("../hooks/lib.mjs", import.meta.url).href);
    const url = (p) => ({ mendix: { type: "http", url: `http://localhost:${p}/mcp` } });
    assert.equal(connectionPort(w.ws, w.cfg), null);
    fs.writeFileSync(path.join(w.cfg, ".claude.json"), JSON.stringify({ mcpServers: url(7001) }));
    assert.equal(connectionPort(w.ws, w.cfg), 7001, "user scope");
    fs.writeFileSync(path.join(w.ws, ".mcp.json"), JSON.stringify({ mcpServers: url(7002) }));
    assert.equal(connectionPort(w.ws, w.cfg), 7002, ".mcp.json beats user scope");
    fs.writeFileSync(path.join(w.cfg, ".claude.json"), JSON.stringify({ mcpServers: url(7001), projects: { [w.ws.replace(/\\/g, "/")]: { mcpServers: url(7003) } } }));
    assert.equal(connectionPort(w.ws, w.cfg), 7003, "local scope beats both");
  } finally {
    w.done();
  }
});

// SPB-282: the server can't be asked, so writes wait for the words Josh types
const unreachable = () => { const w = workspace(); git(w.app, "remote", "set-url", "origin", path.join(w.ws, "missing.git")); return w; };
const writeEv = (session, id, extra = {}) => ({ hook_event_name: "PreToolUse", session_id: session, tool_use_id: id, tool_name: "mcp__mendix__ped_update_document", tool_input: { documentType: "Microflows$Microflow", documentName: "Demo.ACT_A" }, ...extra });
const deniedFor = (out) => (out?.hookSpecificOutput.permissionDecision === "deny" ? out.hookSpecificOutput.permissionDecisionReason : null);

test("a typed yes covers the rest of that session, a builder's writes too, but no other session and no other Studio Pro", () => {
  const w = unreachable();
  try {
    execFileSync("node", [path.join(ROOT, "skills", "developer", "scripts", "build-brief.mjs"), "set", "Demo.ACT_A"], { cwd: w.ws, env: { ...process.env, ...w.env } });
    const pre = (session, id, extra, env) => hook("pre-write.mjs", { ...writeEv(session, id, extra), cwd: w.ws }, { ...w.env, ...env });
    const builder = { agent_id: "b1", agent_type: "mendix-agentic:model-builder" };
    const first = pre("session-1", "t1", builder);
    assert.match(deniedFor(first), /You are a subagent: stop and report this reason to your parent.*sends only the very write you were refused, unchanged/); assert.equal(wordOf(first), undefined, "no words in what it passes on");
    assert.doesNotMatch(deniedFor(first), /yes [0-9a-f]{6}/);
    const main = pre("session-1", "t2"), word = wordOf(main); assert.ok(word && first.systemMessage.includes(word) && main.systemMessage.includes(word)); assert.match(main.systemMessage, /To end it later, press Esc if Claude is working, then send only: no/); assert.doesNotMatch(deniedFor(main), /subagent/);
    w.says(word, "session-1", { promptSource: "suggestion_accepted", acceptedSuggestion: true });
    const accepted = pre("session-1", "t2b", builder); for (const t of [deniedFor(accepted), accepted.systemMessage]) assert.match(t, /was a suggestion that was accepted, not typed/);
    assert.match(w.says(word, "session-1"), /isn't proven current is noted.*a builder's too/);
    w.says("carry on with the build", "session-1");   // an ordinary message later doesn't end it
    assert.equal(deniedFor(pre("session-1", "t3", builder)), null); assert.equal(deniedFor(pre("session-1", "t4")), null);
    const other = pre("session-2", "t5"); assert.match(deniedFor(other), /WAITING FOR JOSH/); assert.notEqual(wordOf(other), word);
    w.says(word, "session-2"); assert.match(deniedFor(pre("session-2", "t6")), /WAITING/, "the words of another session");
    // back to the first session: its own no ends it, his words start it again
    assert.equal(deniedFor(pre("session-1", "t6a")), null); assert.match(w.says("no", "session-1"), /ended his yes.*refused again/);
    assert.match(deniedFor(pre("session-1", "t6b", builder)), /WAITING/); assert.equal(wordOf(pre("session-1", "t6c")), word);
    w.says(word, "session-1"); assert.equal(deniedFor(pre("session-1", "t6d")), null);
    // another Studio Pro holds the app now: asked for anew
    fs.writeFileSync(path.join(w.app, "Demo.mpr.lock"), JSON.stringify({ ProcessId: process.pid }));
    const again = pre("session-1", "t7"); assert.match(deniedFor(again), /WAITING FOR JOSH/); assert.notEqual(wordOf(again), word);
  } finally { w.done(); }
});

test("a check that finished too late, or didn't read the port, is made again; an answer to the old box doesn't carry over", async () => {
  const w = workspace(), was = { ...process.env }, file = path.join(w.ws, ".claude", "state", "preflight.json"), state = () => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return {}; } };
  try {
    Object.assign(process.env, w.env);
    const { preflight } = await import("../hooks/model-preflight.mjs"), ev = (id) => ({ ...writeEv("session-1", id), cwd: w.ws });
    assert.equal((await preflight(ev("t1"), { startedAt: Date.now() - 80000 })).decision, "deny"); await new Promise((r) => setTimeout(r, 3000));
    assert.equal(state().proven, undefined, "nothing saved");
    assert.match((await preflight(ev("t2"), { startedAt: Date.now() - 55000 })).context ?? "", /wasn't read/); assert.equal(state().session, "session-1"); assert.equal(state().proven, null);
    w.advanceServer(); assert.match((await preflight(ev("t3"))).reason, /BEHIND/, "checked again");
    // 3.4.0's state, after its box was answered
    git(w.app, "remote", "set-url", "origin", path.join(w.ws, "missing.git"));
    fs.writeFileSync(file, JSON.stringify({ session: "session-1", lockPid: null, proven: "unknown", current: "unreachable" }));
    assert.match((await preflight(ev("t4"))).reason, /WAITING FOR JOSH/);
    fs.writeFileSync(file, JSON.stringify({ session: "session-1", lockPid: null, proven: "unknown", current: "current" }));
    assert.notEqual((await preflight(ev("t5")))?.decision, "deny", "proven current stays so for the session");
  } finally { for (const k of Object.keys(w.env)) if (was[k] === undefined) delete process.env[k]; else process.env[k] = was[k]; w.done(); }
});

test("a slow port read isn't made again on the retry: kept a few minutes, for the same Studio Pro and port only", async () => {
  const w = workspace(), was = { ...process.env }, file = path.join(w.ws, ".claude", "state", "preflight.json"), server = net.createServer();
  try {
    Object.assign(process.env, w.env);
    const { keptPort, preflight } = await import("../hooks/model-preflight.mjs"), now = Date.now(), kept = { port: 7, pid: 42, at: now - 60000 };
    assert.equal(keptPort(kept, 7, 42, now), 42);
    for (const [k, port, pid] of [[kept, 8, 42], [kept, 7, 43], [kept, 7, null], [{ ...kept, at: now - 6 * 60000 }, 7, 42], [{ ...kept, at: now + 60000 }, 7, 42], [{ ...kept, at: undefined }, 7, 42], [undefined, 7, 42]]) assert.equal(keptPort(k, port, pid, now), null);
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const port = server.address().port, settings = path.join(w.ws, ".claude", "mendix-project.json");
    fs.writeFileSync(settings, JSON.stringify({ ...JSON.parse(fs.readFileSync(settings, "utf8")), mcpPort: port }));
    fs.writeFileSync(path.join(w.app, "Demo.mpr.lock"), JSON.stringify({ ProcessId: process.pid }));
    const ev = (id) => ({ ...writeEv("session-1", id), cwd: w.ws }), late = () => preflight(ev("t"), { startedAt: Date.now() - 55000 });
    assert.match((await late()).context, /wasn't read/);
    if (process.platform === "win32") {
      await preflight(ev("t1")); const s = JSON.parse(fs.readFileSync(file, "utf8")); assert.deepEqual([s.port.port, s.port.pid], [port, process.pid]);
      // with the read kept, a late start needs none; the checkout is still asked
      fs.writeFileSync(file, JSON.stringify({ port: s.port })); assert.doesNotMatch((await late()).context ?? "", /wasn't read/);
      fs.writeFileSync(file, JSON.stringify({ port: s.port })); w.advanceServer(); assert.match((await late()).reason, /BEHIND/);
      fs.writeFileSync(file, JSON.stringify({ port: s.port })); assert.equal((await preflight(ev("t2"), { startedAt: Date.now() - 80000 })).decision, "deny", "a kept read lets nothing through by itself");
    }
  } finally { server.close(); for (const k of Object.keys(w.env)) if (was[k] === undefined) delete process.env[k]; else process.env[k] = was[k]; w.done(); }
});

test("pre-write: an event that can't be read, and settings that can't be, refuse a model write", () => {
  const w = workspace(), settings = path.join(w.ws, ".claude", "mendix-project.json"), good = fs.readFileSync(settings);
  try {
    const raw = (input) => { const r = spawnSync("node", [path.join(HOOKS, "pre-write.mjs")], { input, encoding: "utf8", env: { ...process.env, ...w.env } }); assert.equal(r.status, 0, r.stderr); return r.stdout ? JSON.parse(r.stdout) : null; };
    for (const input of ["", "{", "null", "[]", "{}", '{"tool_name":7}']) assert.match(deniedFor(raw(input)) ?? "", /couldn't read which call this is.*nothing was written/, input);
    const write = (extra) => raw(JSON.stringify({ ...writeEv("session-1", "t1"), cwd: w.ws, ...extra }));
    const page = { tool_name: "mcp__mendix__pg_patch_page", tool_input: { moduleName: "Demo", pageName: "P" } }, bash = { tool_name: "Bash", tool_input: { command: "ls" } };
    const handler = (name) => ({ tool_name: "mcp__mendix__execute_handler", tool_input: { name } });
    const refuses = () => { for (const e of [{}, page, handler("install_marketplace_module"), handler("batch_translate"), handler("other")]) assert.match(deniedFor(write(e)) ?? "", /settings can't be read.*Nothing was written/); for (const e of [bash, handler("check_translation_status")]) assert.equal(write(e), null); };
    fs.writeFileSync(settings, "{ broken"); refuses();
    fs.rmSync(settings); fs.mkdirSync(settings); refuses();
    fs.rmSync(settings, { recursive: true }); assert.equal(write({}), null, "no settings: not a suite workspace");
    fs.writeFileSync(settings, good); assert.equal(deniedFor(write({})), null);
  } finally { w.done(); }
});

test("the connection's extra jobs: one that changes the app gets the pre-write checks on 11.15.0 and 11.17.0 too, one that only reads doesn't (SPB-308)", async () => {
  const { preflight } = await import("../hooks/model-preflight.mjs"), w = unreachable(), settings = path.join(w.ws, ".claude", "mendix-project.json"), was = Object.fromEntries(Object.keys(w.env).map((k) => [k, process.env[k]])); Object.assign(process.env, w.env);
  try {
    for (const v of ["11.15.0", "11.17.0", "11.18.0"]) {
      fs.writeFileSync(settings, JSON.stringify({ ...JSON.parse(fs.readFileSync(settings, "utf8")), studioProVersion: v }));
      const job = (name) => preflight({ ...writeEv("session-1", name), cwd: w.ws, tool_name: "mcp__mendix__execute_handler", tool_input: { name } });
      for (const name of ["reset_translations", "a_job_nobody_sorted"]) assert.equal((await job(name))?.decision, "deny", `${v} ${name}: the server can't be asked`);
      for (const name of ["check_translation_status", "find_text_usages"]) assert.equal(await job(name), null, `${v} ${name}`);
    }
  } finally { for (const k of Object.keys(w.env)) if (was[k] === undefined) delete process.env[k]; else process.env[k] = was[k]; w.done(); }
});

test("nobody to type it: a hands-off run, a session a program started and one without an id are refused with no words", () => {
  const w = unreachable();
  try {
    for (const [re, session, env] of [[/hands-off run nobody can say yes/, "session-1", { MENDIX_AUTONOMOUS_RUN: "T-1" }], [/started by a program/, "session-1", { CLAUDE_CODE_ENTRYPOINT: "sdk-cli" }], [/which session this is/, undefined, {}]]) {
      const out = hook("model-preflight.mjs", { ...writeEv(session, "t1"), cwd: w.ws }, { ...w.env, ...env });
      assert.match(deniedFor(out), re); assert.equal(wordOf(out), undefined);
    }
  } finally { w.done(); }
});

test("a page write that goes through after the yes has its before-record; a refused one leaves none", () => {
  const w = unreachable();
  try {
    const ev = (id) => ({ hook_event_name: "PreToolUse", session_id: "session-1", tool_use_id: id, tool_name: "mcp__mendix__pg_patch_page", tool_input: { moduleName: "Demo", pageName: "P", patches: [] }, cwd: w.ws });
    const pages = path.join(w.ws, ".claude", "state", "pages", "Demo.P"), out = hook("model-preflight.mjs", ev("p1"), w.env);
    assert.match(deniedFor(out), /WAITING/); assert.equal(fs.existsSync(pages), false);
    w.says(wordOf(out), "session-1");
    assert.equal(deniedFor(hook("model-preflight.mjs", ev("p2"), w.env)), null);
    const recs = fs.readdirSync(pages); assert.equal(recs.length, 1, "a record is kept (here with the read error, as nothing serves port 1)");
    assert.equal(JSON.parse(fs.readFileSync(path.join(pages, recs[0]), "utf8")).toolUseId, "p2");
  } finally { w.done(); }
});

test("a check that runs out of time, fails or can't be loaded refuses the write; nothing asks", async () => {
  const w = workspace(), was = { ...process.env };
  try {
    Object.assign(process.env, w.env);
    const { preflight } = await import("../hooks/model-preflight.mjs");
    const says = (r) => { assert.equal(r.decision, "deny"); assert.match(r.reason, /nothing was written.*Try the same write once more.*workspace-doctor\.mjs/); return r.reason; };
    assert.match(says(await preflight({ ...writeEv("session-1", "t1"), cwd: w.ws }, { startedAt: Date.now() - 80000 })), /in time|too long/);
    const bad = { get moduleName() { throw new Error("boom"); }, pageName: "P" };
    assert.match(says(await preflight({ ...writeEv("session-1", "t2"), tool_name: "mcp__mendix__pg_patch_page", tool_input: bad, cwd: w.ws })), /failed \(boom\)/);
    // a copy of the hooks with a part that can't be loaded
    const copy = path.join(w.ws, "suite");
    for (const d of ["hooks", "lib", path.join("skills", "studio-pro-authoring", "scripts")]) fs.cpSync(path.join(ROOT, d), path.join(copy, d), { recursive: true });
    const pre = (extra) => { const r = spawnSync("node", [path.join(copy, "hooks", "pre-write.mjs")], { input: JSON.stringify({ ...writeEv("session-1", "t3"), cwd: w.ws, ...extra }), encoding: "utf8", env: { ...process.env, ...w.env } }); return deniedFor(JSON.parse(r.stdout)); };
    for (const [part, re] of [["model-preflight.mjs", /pre-write check failed \(boom\)/], ["builder-scope.mjs", /builder-scope check failed \(boom\)/]]) {
      fs.writeFileSync(path.join(copy, "hooks", part), 'throw new Error("boom");');
      assert.match(pre({}), re); assert.match(pre({}), /nothing was written.*once more.*workspace-doctor/);
    }
    assert.match(pre({ tool_name: "Bash", tool_input: { command: "ls" } }), /builder-scope check failed/);
    for (const f of fs.readdirSync(HOOKS).filter((x) => x.endsWith(".mjs"))) assert.doesNotMatch(fs.readFileSync(path.join(HOOKS, f), "utf8"), /(?:permissionDecision|decision): "ask"|(?:out|decide)\("ask"/, f);
  } finally { for (const k of Object.keys(w.env)) if (was[k] === undefined) delete process.env[k]; else process.env[k] = was[k]; w.done(); }
});

test("builder shell guard: ordinary routes refused, reads allowed", () => {
  const w = workspace();
  try {
    const sh = (command) => hook("builder-scope.mjs", { hook_event_name: "PreToolUse", agent_type: "mendix-agentic:model-builder", tool_name: "PowerShell", tool_input: { command }, cwd: w.ws }, w.env);
    for (const c of ["curl http://[::1]:7796/mcp", "Invoke-RestMethod http://0.0.0.0:7796/mcp", "Set-Content .claude/state/build-brie?.json '{}'", "node -e \"import('./lib/mcp.mjs')\""]) {
      assert.equal(sh(c).hookSpecificOutput.permissionDecision, "deny", c);
    }
    for (const c of ["Get-Content .claude/state/build-brief.json", "node build-brief.mjs show", "node read-unit.mjs --list Demo"]) assert.equal(sh(c), null, c);
  } finally {
    w.done();
  }
});

test("who sees what: a page new in the change shows its gates as ADDED", () => {
  const w = workspace();
  try {
    const rec = path.join(w.ws, ".claude", "state", "pages", "M.New");
    fs.mkdirSync(rec, { recursive: true });
    fs.writeFileSync(path.join(rec, "2099-01-01T00-00-00-000Z.json"), JSON.stringify({ page: "M.New", at: new Date().toISOString(), before: null, build: { at: new Date().toISOString(), gates: null } }));
    fs.mkdirSync(path.join(w.app, "deployment", "web", "pages"), { recursive: true });
    fs.mkdirSync(path.join(w.app, "deployment", "model"), { recursive: true });
    fs.writeFileSync(path.join(w.app, "deployment", "web", "pages", "M.New.js"), '$widgetId={"p.M.New.btnA$visibility"}, visible={ "name": "_hasSomeRole", "parameters": [{"value": "HR"}] }');
    fs.writeFileSync(path.join(w.app, "deployment", "model", "model.mdp"), "x");
    const r = spawnSync("node", [path.join(SCRIPTS, "role-visibility.mjs"), "check", "--since", "2000-01-01", "--allow-stale"], { cwd: w.ws, encoding: "utf8", env: { ...process.env, ...w.env } });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout, /ADDED\s+M\.New :: btnA/);
  } finally {
    w.done();
  }
});

// SPB-096: netsh gets what the hook's hard deadline spares (not a flat 8 s), the checkout's git calls stop at that
// deadline, and the blocking steps' worst case stays at least 5 s under the hook's limit in hooks.json, for a read
// that starts at any point from 0 to the hook's whole budget.
test("pre-write hook: netsh and the checkout run against a hard deadline under the hook's limit, wherever the read starts", async () => {
  const pf = await import(new URL("../hooks/model-preflight.mjs", import.meta.url));
  const { NETSH_SLOW_MS } = await lib("app-identity.mjs");
  const hooks = JSON.parse(fs.readFileSync(path.join(HOOKS, "hooks.json"), "utf8"));
  const limitMs = hooks.hooks.PreToolUse.flatMap((m) => m.hooks).find((h) => /pre-write\.mjs/.test(h.command)).timeout * 1000;
  const budget = Number(fs.readFileSync(path.join(HOOKS, "model-preflight.mjs"), "utf8").match(/const BUDGET_MS = (\d+);/)[1]);
  assert.ok(pf.HARD_MS <= limitMs - 5000, `HARD_MS ${pf.HARD_MS} keeps 5 s under the hook's ${limitMs} ms`);
  assert.equal(pf.HARD_MS, limitMs - pf.HARD_MARGIN_MS);
  assert.equal(pf.CHECKOUT_WORST_MS, 60000, "the checkout's real worst case: 5 git calls at 8 s and ls-remote at 20 s");
  assert.equal(pf.netshLimit(0), 49000, "started at once: well over the 25 s netsh took on studio-box");
  assert.equal(pf.netshLimit(10000), 39000, "time spent before the read comes off it");
  assert.equal(pf.netshLimit(48500), 0, "under a second left: the table isn't read at all");
  assert.ok(pf.netshLimit(-1e6) <= NETSH_SLOW_MS);
  for (let e = 0; e <= budget; e += 250) {
    const w = pf.worstCaseMs(e);
    assert.ok(w <= limitMs - 5000, `a read starting ${e} ms in: worst ${w} ms`);
    const l = pf.netshLimit(e);
    if (l) assert.ok(e + l + pf.PORT_AFTER_MS + pf.CHECKOUT_MIN_MS <= pf.HARD_MS, `${e}: room is left for the checkout`);
  }
  // the owner gets the limit worked out when the read starts; with no time left it isn't called
  const seen = [];
  const fake = (r) => (port, run, ms) => { seen.push(ms); return r; };
  assert.equal(pf.ownerWithin(Date.now(), fake({ pid: 42, netshTimedOut: false }))(7796), 42);
  assert.ok(seen[0] > 48000 && seen[0] <= 49000, String(seen[0]));
  assert.equal(pf.ownerWithin(Date.now(), fake({ pid: null, netshTimedOut: false }))(7796), null, "read in time, nothing there");
  // review round 3: skipped or cut short is "not proven", never "nothing is listening"
  const skipped = pf.ownerWithin(Date.now() - 60000, fake({ pid: 1 }))(7796);
  assert.match(skipped.unread, /listener table wasn't read: the pre-write check had too little time left for it, so which process serves port 7796 isn't proven/);
  assert.equal(seen.length, 2, "not called with no time left");
  const cut = pf.ownerWithin(Date.now(), fake({ pid: null, netshTimedOut: true }))(7796);
  assert.match(cut.unread, /reading the listener table ran out of time \(49 s\), so which process serves port 7796 isn't proven/);
  const { proveApp } = await lib("app-identity.mjs");
  const proof = await proveApp({ mcpPort: 7796, checkoutDir: tmp("mx-unread-") }, { owner: () => cut, name: () => null });
  assert.equal(proof.status, "unknown");
  assert.ok(proof.lines.some((l) => /ran out of time .* isn't proven; the app on the connection isn't proven/.test(l)), proof.lines.join("\n"));
  assert.ok(!proof.lines.some((l) => /nothing is listening/.test(l)), proof.lines.join("\n"));
  const src = fs.readFileSync(path.join(HOOKS, "model-preflight.mjs"), "utf8");
  assert.match(src, /const readPort = ownerWithin\(started\);[^]*proveApp\(project, \{ mcp: conn, owner \}\)/);
  assert.match(src, /checkoutCurrent\(project\.checkoutDir, \{ timeout: 20000, branch: "main", deadline: started \+ HARD_MS \}\)/);
});

// review round 3: the deadline counts from the hook process's start, so what runs before preflight() (node's start-up,
// builder-scope, before-write's `git stash create` up to 20 s) comes off it rather than adding to it
test("pre-write hook: the deadline and the budget count from the process's start, time before preflight() included", async () => {
  const pf = await import(new URL("../hooks/model-preflight.mjs", import.meta.url));
  const hooks = JSON.parse(fs.readFileSync(path.join(HOOKS, "hooks.json"), "utf8"));
  const limitMs = hooks.hooks.PreToolUse.flatMap((m) => m.hooks).find((h) => /pre-write\.mjs/.test(h.command)).timeout * 1000;
  const startedAt = pf.processStartedAt();
  assert.ok(Math.abs(Date.now() - startedAt - process.uptime() * 1000) < 1000, "the process's own start");
  // the blocking steps' worst case for a read that starts e ms after the process started, whatever came before
  // preflight() (e covers it: stash 20 s + start-up, then an MCP connect and the lock's tasklist)
  for (const before of [0, 1000, 5000, 21000, 30000]) {
    for (let e = before; e <= 75000; e += 500) assert.ok(pf.worstCaseMs(e) <= limitMs - 5000, `${before} ms before preflight, read at ${e} ms`);
  }
  // a hook that already spent 60 s before the read doesn't read the table at all
  assert.ok(pf.ownerWithin(Date.now() - 60000)(7796).unread);
  const pre = fs.readFileSync(path.join(HOOKS, "pre-write.mjs"), "utf8");
  assert.match(pre, /await preflight\(event, \{ startedAt: processStartedAt\(\) \}\)/);
  const src = fs.readFileSync(path.join(HOOKS, "model-preflight.mjs"), "utf8");
  assert.match(src, /await preflight\(event, \{ startedAt: processStartedAt\(\) \}\)/, "run on its own too");
  assert.match(src, /setTimeout\([\s\S]*?\}, Math\.max\(0, BUDGET_MS - \(Date\.now\(\) - started\)\)\);/, "the budget timer counts from the same start");
});

test("checkoutCurrent: an ls-remote killed at its time limit reads as out of time, not as git's message", async () => {
  const { checkoutCurrent, OUT_OF_TIME } = await lib("checkout.mjs");
  const src = fs.readFileSync(path.join(SCRIPTS, "lib", "checkout.mjs"), "utf8");
  assert.match(src, /out\.detail = timedOut\(e\) \? OUT_OF_TIME : String\(e\.stderr/);
  assert.equal(typeof checkoutCurrent, "function");
  assert.equal(OUT_OF_TIME, "the check ran out of time before git answered");
});

test("checkoutCurrent with a deadline: none left means unreachable (asked), never behind, and no git call runs", async () => {
  const { checkoutCurrent, OUT_OF_TIME } = await lib("checkout.mjs");
  const dir = tmp("mx-deadline-");
  try {
    repo(dir);
    fs.writeFileSync(path.join(dir, "a.txt"), "a");
    git(dir, "add", "-A");
    git(dir, "commit", "-q", "-m", "a");
    const t = Date.now();
    const r = checkoutCurrent(dir, { branch: "main", deadline: Date.now() + 500 });
    assert.equal(r.status, "unreachable");
    assert.equal(r.detail, OUT_OF_TIME);
    assert.ok(Date.now() - t < 500, "returned without running git");
    // time left: the check runs as before (no remote here, so unreachable for that reason, not for time)
    const ok = checkoutCurrent(dir, { branch: "main", deadline: Date.now() + 60000 });
    assert.equal(ok.branch, "main");
    assert.notEqual(ok.detail, OUT_OF_TIME);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
