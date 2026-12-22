// The project's failure log (lib/failures.mjs, hooks/failure-log.mjs, SPB-193), run as Claude Code runs the hooks: one
// JSON event on stdin. Each test has its own throwaway workspace.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { removeTemp } from "./temp-helpers.mjs";
import { shortError, failuresIn, loadLog, logFile, changeLog, recordFailures, recurringLines, workaroundFor, MAX_ENTRIES, MAX_SESSIONS, MAX_BYTES, MAX_ERROR } from "../lib/failures.mjs";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const HOOKS = path.join(PLUGIN, "hooks");
const CLI = path.join(PLUGIN, "lib", "failures.mjs");

function workspace(project = {}) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-fail-"));
  fs.mkdirSync(path.join(ws, ".claude"));
  fs.mkdirSync(path.join(ws, "app", ".git"), { recursive: true });
  fs.writeFileSync(path.join(ws, "app", "Demo.mpr"), "x");
  fs.writeFileSync(path.join(ws, "app", ".git", "HEAD"), "ref: refs/heads/ticket/TT-12-things\n");
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "Demo", checkout: "app", mpr: "Demo.mpr", studioProVersion: "11.12.6", ...project }));
  return { ws, env: { ...process.env, CLAUDE_PROJECT_DIR: ws, MENDIX_AUTONOMOUS_RUN: "" }, done: () => removeTemp(ws) };
}
const hook = (name, event, env) => spawnSync(process.execPath, [path.join(HOOKS, name)], { input: JSON.stringify(event), encoding: "utf8", env });
const cli = (w, ...args) => spawnSync(process.execPath, [CLI, ...args, "--workspace", w.ws], { encoding: "utf8" });
const failed = (tool, error, input = {}, more = {}) => ({ hook_event_name: "PostToolUseFailure", tool_name: `mcp__mendix__${tool}`, tool_input: input, error, session_id: "s1", ...more });
const answered = (tool, text, input = {}, more = {}) => ({ hook_event_name: "PostToolUse", tool_name: `mcp__mendix__${tool}`, tool_input: input, tool_response: [{ type: "text", text }], session_id: "s1", ...more });
const QUEUE = { documents: [{ moduleName: "Main", documentName: "Q_Send", documentType: "Queues$Queue" }] };

test("hooks.json: every connection call reaches the log, success and failure, and no call waits for it", () => {
  const cfg = JSON.parse(fs.readFileSync(path.join(HOOKS, "hooks.json"), "utf8"));
  for (const ev of ["PostToolUse", "PostToolUseFailure"]) {
    const g = cfg.hooks[ev].filter((x) => x.hooks.some((h) => h.command.includes("failure-log.mjs")));
    assert.equal(g.length, 1);
    assert.ok(new RegExp(g[0].matcher).test("mcp__mendix__ped_read_document"));
    assert.ok(!new RegExp(g[0].matcher).test("mcp__other__read"));
    assert.equal(g[0].hooks[0].async, true);
  }
});

test("a failed call, a repeat and a timeout: one entry each, with the count, versions, ticket and kind of document", () => {
  const w = workspace();
  try {
    const e = failed("ped_update_document", "Element type does not support renaming", { documentName: "Main.ACT_Secret", documentType: "Microflows$Microflow" });
    for (const s of ["s1", "s1", "s2"]) assert.equal(hook("failure-log.mjs", { ...e, session_id: s }, w.env).stdout, "");
    hook("failure-log.mjs", failed("ped_update_document", "MCP error -32001: Request timed out", { documentName: "Main.X", documentType: "Microflows$Microflow" }), w.env);
    const log = loadLog(w.ws).entries;
    assert.equal(log.length, 2);
    const [a, b] = [log.find((x) => x.kind === "failed"), log.find((x) => x.kind === "timeout")];
    assert.equal(a.count, 3);
    assert.equal(a.sessions, 2);
    assert.equal(a.docKind, "Microflows$Microflow");
    assert.equal(a.error, "Element type does not support renaming");
    assert.equal(a.studioPro, "11.12.6");
    assert.equal(a.suite, JSON.parse(fs.readFileSync(path.join(PLUGIN, ".claude-plugin", "plugin.json"), "utf8")).version);
    assert.equal(a.ticket, "TT-12");
    assert.ok(a.first <= a.last);
    assert.equal(b.count, 1);
    assert.doesNotMatch(fs.readFileSync(logFile(w.ws), "utf8"), /ACT_Secret|Main\.X/);
  } finally { w.done(); }
});

test("a normal answer that says it failed is a failure; one that worked, or whose content mentions errors, is not", () => {
  const kinds = (e) => failuresIn(e).map((f) => `${f.kind}: ${f.error}`);
  assert.deepEqual(kinds(answered("ped_create_document", "Creating documents failed (1 of 1):\nERROR: 'Main.Q_Send': Document type 'Queues$Queue' cannot be created.", QUEUE)), ["failed: Document type 'Queues$Queue' cannot be created."]);
  assert.equal(failuresIn(answered("ped_create_document", "Creating documents failed (1 of 1):\nERROR: 'Main.Q_Send': no", QUEUE))[0].docKind, "Queues$Queue");
  assert.deepEqual(kinds(answered("ped_update_document", "ERROR: backend answered 500")), ["failed: backend answered N"]);
  assert.deepEqual(kinds(answered("ped_update_document", "ERROR: the request timed out")), ["timeout: the request timed out"]);
  assert.deepEqual(kinds(answered("execute_handler", '{"success":false,"errorCode":"MODULE_NAME_MISMATCH","message":"Expected \'Foo\' got \'Bar\'"}', { name: "install_marketplace_module" })), ["failed: MODULE_NAME_MISMATCH: Expected '…' got '…'"]);
  assert.deepEqual(kinds(answered("ped_read_document", '{"success":true,"name":"ErrorPage"}')), []);
  assert.deepEqual(kinds(answered("ped_create_document", "Created Main.ErrorFlow")), []);
  assert.deepEqual(kinds(answered("ped_check_errors", "Error CE0117 in Main.ACT")), [], "the check worked");
  assert.deepEqual(kinds(answered("read_file", "ERROR: a line of the app's log")), [], "a file's own content");
  assert.deepEqual(kinds({ ...failed("ped_read_document", "aborted"), is_interrupt: true }), [], "Josh interrupted it");
  assert.deepEqual(kinds({ ...failed("x", "no"), tool_name: "Bash" }), []);
});

test("an 11.17 script: the command that failed, not the ones that worked or were skipped", () => {
  const script = '(find-document "ACT") (create :type Microflows$Microflow :module Main :name "A") (check-errors)';
  const got = failuresIn(answered("lisp_run_script", '("found" "Error: unknown property" "(skipped)")', { script }));
  assert.equal(got.length, 1);
  assert.equal(got[0].error, "Error: unknown property");
});

test("nothing that was in a message is kept: secrets, app data, names, paths, addresses, ids, wherever they stand", () => {
  // each leak in every position a message puts a value: first, last, after punctuation, bracketed, quoted, bare
  const values = ["Jane Roe", "jane roe", "Salary", "salary", "125,000.50x", "Hunter2!x", "jane.roe@corp.example", "AK" + "IAIOSFODNN7EXAMPLE", "0f8fad5b-d9cb-469f-a165-70867728950e",
    "C:\\Users\\Jane\\My App\\x.mpr", "/home/jane/secret.txt", "https://corp.example/x?k=jane", "Main.ACT_Salary", "PayrollX", "feature/jane-roe-salary", "O'Brien", "Zoë", "李雷", "Jane$Roe", "janeRoe"];
  const shapes = [(v) => v, (v) => `${v} not found`, (v) => `Not found: ${v}`, (v) => `Duplicate value (${v})`, (v) => `user: ${v}`, (v) => `key=${v} rejected`, (v) => `Constraint violated. ${v} was high`,
    (v) => `value “${v}” is bad`, (v) => `value '${v}' is bad`, (v) => `value "${v}" is bad`, (v) => `value \`${v}\` is bad`, (v) => `value '${v} is bad`, (v) => `{"name":"${v}"} was refused`,
    (v) => `the password is ${v} today`, (v) => `BLOCKED: ${v} is not in your brief (Main.A, ${v})`, (v) => `BLOCKED: 'mxcli -c "UPDATE x Name = '${v}'"' writes`, (v) => `first line\n${v}`,
    (v) => `Invalid value for parameter '${v}'`, (v) => `The field '${v}' has a value`, (v) => `property '${v}' is missing`, (v) => `Invalid arguments: [{"code":"x","keys":["${v}"],"path":["${v}"]}]`, (v) => `Validation errors: {"/values/0/${v}":"Required"}`];
  for (const v of values) for (const shape of shapes) {
    const got = shortError(shape(v));
    assert.doesNotMatch(got, /jane|roe\b|salary|125|000|hunter|corp|AKIA|0f8f|My App|secret|payroll|brien|zo|李/i, `${shape(v)} -> ${got}`);
  }
  assert.equal(shortError("password=open"), "password: …");
  assert.equal(shortError("the password is change-new"), "the password: …");
  assert.doesNotMatch(shortError('Validation errors: {"/values/0/caption":"Expected string, got object","name":"Jane"}'), /Jane/);
  assert.ok(shortError("the value is ".repeat(500)).length <= MAX_ERROR);
  // and what makes a failure recognisable is kept
  for (const same of ["Document type 'JavaActions$JavaAction' cannot be created", "token expired", "authorization failed", "MODULE_NAME_MISMATCH", "CE1571 on the page", "Cannot set element-valued property 'range'"]) assert.equal(shortError(same), same);
  assert.match(shortError('MCP error -32602: Input validation error: Invalid arguments for tool ped_read_document: [\n { "code": "unrecognized_keys", "keys": [ "depth" ], "path": [] } ]'), /Input validation error: Invalid arguments for tool ped_read_document: unrecognized_keys, property 'depth'/);
  assert.match(shortError(`BLOCKED: 'mxcli -c "UPDATE x"' writes the Mendix model from the command line.`), /^'mxcli -c 'UPDATE …'' writes the Mendix model from the command line/);
});

test("failures the second review found missed: commit and push, a reminder after the answer, auto-layout, an aborted wait", () => {
  const vc = (name, text) => failuresIn(answered("execute_handler", text, { name })).map((f) => `${f.kind}: ${f.error}`);
  assert.deepEqual(vc("vc_push", "Push failed: rejected by the remote"), ["failed: Push failed: rejected by the remote"]);
  assert.equal(vc("vc_commit", "Something else happened").length, 1);
  for (const [n, t] of [["vc_push", "Push succeeded"], ["vc_commit", "Committed successfully."], ["vc_commit", "Nothing to commit"]]) assert.deepEqual(vc(n, t), []);
  const script = '(create :type Microflows$Microflow :module Main :name "A") (check-errors)';
  assert.equal(failuresIn(answered("lisp_run_script", '("Error: unknown property" "(skipped)")\n<system-reminder>x</system-reminder>', { script })).length, 1);
  assert.equal(failuresIn(answered("lisp_run_script", '("LAYOUT FAILED: x")', { script })).length, 1);
  assert.equal(failuresIn(failed("ped_update_document", "The operation was aborted due to timeout"))[0].kind, "timeout");
});

test("the ticket is a ticket's key, not any word and number in a branch", () => {
  for (const [branch, want] of [["ticket/TT-12-things", "TT-12"], ["ticket/tt-12", "tt-12"], ["fix/WQ-7", "WQ-7"], ["feature/jane-2024-raise", null], ["main", null]]) {
    const w = workspace();
    try {
      fs.writeFileSync(path.join(w.ws, "app", ".git", "HEAD"), `ref: refs/heads/${branch}\n`);
      recordFailures(w.ws, { tool_name: "mcp__mendix__x" }, [{ kind: "failed", error: "one" }]);
      assert.equal(loadLog(w.ws).entries[0].ticket, want, branch);
    } finally { w.done(); }
  }
});

test("a very long message costs nothing", () => {
  for (const unit of ["a", "a.", "a-", "password ", "'", "\\", "[{", "… "]) {
    const t = Date.now();
    shortError(unit.repeat(200_000));
    failuresIn(failed("ped_read_document", unit.repeat(200_000)));
    assert.ok(Date.now() - t < 500, `${JSON.stringify(unit)}: ${Date.now() - t} ms`);
  }
});

test("a refused update on 11.12, and the other plain answers that say no", () => {
  const got = (text) => failuresIn(answered("ped_update_document", text, { documentName: "Main.ACT", documentType: "Microflows$Microflow" })).map((f) => `${f.kind}: ${f.error}`);
  assert.deepEqual(got("Applying operations failed (1 of 1):\nERROR: '[0]/objectCollection/range': Cannot set element-valued property 'range': use add"), ["failed: Cannot set element-valued property 'range': use …"]);
  assert.equal(got("Applying operations partially succeeded (1 of 2):\nERROR: '[1]/x': Unknown property 'timeout' on element").join(), "failed: Unknown property 'timeout' on element", "a property called timeout is no timeout");
  for (const t of ["Cannot run the app: the project has 1 unresolved model error(s)", "Could not find 'Main.X'", "Unknown document type", "Backend failed: 400"]) assert.equal(got(t).length, 1, t);
  assert.deepEqual(got("Applying operations succeeded (1 of 1)"), []);
  // as 11.12.6 answered it on the throwaway (2026-12-22)
  const real = (why) => `ERROR: Update operation failed with errors (in format [<operation index>]<operationPath>: <output>):\n'[0]/zzNoSuchProperty': ${why}`;
  assert.deepEqual(got(real('Validation errors in form {path: message}: {"":"Unknown schema type."}. Set operations require the value to conform')), ["failed: Validation errors in form path: message: Unknown schema type."]);
  assert.notDeepEqual(got(real("Cannot set property 'range'")), got(real("Unknown schema type")), "two reasons are two failures");
  const w = workspace();
  try {
    hook("failure-log.mjs", answered("ped_update_document", "Applying operations failed (1 of 1):\nERROR: '[0]/x': Cannot set property 'range'", { documentName: "Main.ACT", documentType: "Microflows$Microflow" }), w.env);
    assert.equal(loadLog(w.ws).entries[0].docKind, "Microflows$Microflow");
  } finally { w.done(); }
});

test("sessions are never counted twice, and a log that can't be read just now isn't saved over", () => {
  const w = workspace();
  try {
    for (let r = 0; r < 3; r++) for (let i = 0; i < 12; i++) recordFailures(w.ws, { tool_name: "mcp__mendix__x", session_id: `s${i}` }, [{ kind: "failed", error: "one" }], { waitMs: 3000 });
    assert.deepEqual([loadLog(w.ws).entries[0].count, loadLog(w.ws).entries[0].sessions], [36, 12]);
    for (let i = 0; i < 40; i++) recordFailures(w.ws, { tool_name: "mcp__mendix__x", session_id: `t${i % 40}` }, [{ kind: "failed", error: "one" }], { waitMs: 3000 });
    assert.equal(loadLog(w.ws).entries[0].sessions, MAX_SESSIONS);
    const read = fs.readFileSync;
    const before = read(logFile(w.ws), "utf8");
    fs.readFileSync = (f, ...a) => { if (String(f) === logFile(w.ws)) throw Object.assign(new Error("busy"), { code: "EBUSY" }); return read(f, ...a); };
    try { assert.equal(changeLog(w.ws, (l) => { l.entries = []; }), false); } finally { fs.readFileSync = read; }
    assert.equal(read(logFile(w.ws), "utf8"), before);
    // a reader holding the file for a moment: tried again
    const rename = fs.renameSync; let n = 0;
    fs.renameSync = (...a) => { if (n++ < 2) throw Object.assign(new Error("in use"), { code: "EPERM" }); return rename(...a); };
    try { assert.equal(changeLog(w.ws, (l) => { l.entries = []; }), true); } finally { fs.renameSync = rename; }
    assert.equal(loadLog(w.ws).entries.length, 0);
  } finally { w.done(); }
});

test("a whole call's input and answer never reach the file", () => {
  const w = workspace();
  try {
    hook("failure-log.mjs", failed("ped_update_document", "value 'Jane Roe' refused, pass" + "word=Hunter2", { documentName: "Main.Payroll", operations: [{ value: "Jane Roe 125000" }] }), w.env);
    assert.equal(loadLog(w.ws).entries.length, 1);
    assert.doesNotMatch(fs.readFileSync(logFile(w.ws), "utf8"), /Jane|Hunter|Payroll|125000/);
  } finally { w.done(); }
});

test("a suite hook's refusal is logged by the hook itself, and its answer is unchanged", () => {
  const w = workspace({ outward: { forbid: ["codeword"] }, autonomous: { app: "demo" } });
  try {
    const sh = { hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "mxcli rename x y" }, session_id: "s1" };
    for (let i = 0; i < 2; i++) assert.equal(JSON.parse(hook("guard-exec.mjs", sh, w.env).stdout).hookSpecificOutput.permissionDecision, "deny");
    const jira = hook("outward-wording.mjs", { hook_event_name: "PreToolUse", tool_name: "mcp__atlassian__addCommentToJiraIssue", tool_input: { commentBody: "a codeword" }, session_id: "s1" }, w.env);
    assert.equal(JSON.parse(jira.stdout).hookSpecificOutput.permissionDecision, "deny");
    const gate = hook("require-approval.mjs", { hook_event_name: "PreToolUse", tool_name: "Write", tool_input: { file_path: path.join(w.ws, "work", "plans", "a.md"), content: "- **plan** approved 2026-12-22 on the review page" }, session_id: "s1" }, w.env);
    assert.equal(gate.status, 2, gate.stderr);
    // refused while its settings still load, before the call is read: still exit 2, nothing to log
    fs.rmSync(path.join(w.ws, "app", "Demo.mpr"));
    fs.writeFileSync(path.join(w.ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "Demo", checkout: "app", autonomous: { app: "demo" } }));
    const early = hook("require-approval.mjs", { tool_name: "Write", tool_input: {} }, { ...w.env, MENDIX_AUTONOMOUS_RUN: "1" });
    assert.equal(early.status, 2, early.stderr);
    assert.doesNotMatch(early.stderr, /ReferenceError|\n\s+at /);
    const log = loadLog(w.ws).entries;
    assert.ok(log.every((e) => e.kind === "refused"));
    assert.deepEqual(log.map((e) => e.hook).sort(), ["guard-exec", "outward-wording", "require-approval"]);
    assert.equal(log.find((e) => e.hook === "guard-exec").count, 2);
    assert.match(log.find((e) => e.hook === "guard-exec").error, /'mxcli rename' writes the Mendix model/);
    assert.doesNotMatch(fs.readFileSync(logFile(w.ws), "utf8"), /codeword/);
  } finally { w.done(); }
});

test("a problem with the log never changes or holds up a refusal, and leaves no wreck", () => {
  const w = workspace();
  try {
    const sh = { hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "mxcli rename x y" }, session_id: "s1" };
    const denied = () => JSON.parse(hook("guard-exec.mjs", sh, w.env).stdout).hookSpecificOutput.permissionDecision === "deny";
    fs.mkdirSync(path.join(w.ws, ".claude", "state"), { recursive: true });
    fs.writeFileSync(logFile(w.ws), "{ not json");
    assert.ok(denied());
    assert.equal(loadLog(w.ws).entries.length, 1, "an unreadable log starts again");
    fs.writeFileSync(`${logFile(w.ws)}.lock`, "");
    const t = Date.now();
    assert.equal(changeLog(w.ws, () => {}), false);
    assert.ok(Date.now() - t < 1000, "gives up on a held lock at once");
    assert.ok(denied());
    const old = new Date(Date.now() - 60_000);
    fs.utimesSync(`${logFile(w.ws)}.lock`, old, old);
    assert.equal(changeLog(w.ws, () => {}), true, "a lock a crash left is taken over");
    fs.rmSync(logFile(w.ws)); fs.mkdirSync(logFile(w.ws));
    assert.ok(denied());
    assert.deepEqual(recurringLines(w.ws), []);
    assert.deepEqual(fs.readdirSync(path.join(w.ws, ".claude", "state")).filter((f) => /\.tmp$|\.lock$/.test(f)), []);
  } finally { w.done(); }
  const bare = fs.mkdtempSync(path.join(os.tmpdir(), "mx-fail-bare-"));
  try {
    hook("failure-log.mjs", failed("ped_read_document", "no"), { ...process.env, CLAUDE_PROJECT_DIR: bare });
    assert.deepEqual(fs.readdirSync(bare), [], "not a suite workspace: nothing is written");
  } finally { removeTemp(bare); }
});

test("calls failing at the same moment all count", async () => {
  const w = workspace();
  try {
    await Promise.all(Array.from({ length: 8 }, (_, i) => new Promise((done) => {
      const p = spawn(process.execPath, [path.join(HOOKS, "failure-log.mjs")], { env: w.env, stdio: ["pipe", "ignore", "ignore"] });
      p.on("exit", done);
      p.stdin.end(JSON.stringify(failed("ped_read_document", "backend answered 500", {}, { session_id: `s${i}` })));
    })));
    const [e] = loadLog(w.ws).entries;
    assert.equal(e.count, 8);
    assert.equal(e.sessions, 8);
  } finally { w.done(); }
});

test("the log stays under its size, and keeps the newest and the ones that come back", () => {
  const w = workspace();
  try {
    const say = (error, session, day) => recordFailures(w.ws, { tool_name: "mcp__mendix__ped_read_document", session_id: session }, [{ kind: "failed", error }], { now: new Date(Date.UTC(2026, 0, day)), waitMs: 3000 });
    say("comes back", "a", 1); say("comes back", "b", 1);
    changeLog(w.ws, (log) => { for (let i = 0; i < MAX_ENTRIES + 50; i++) log.entries.push({ id: `x${i}`, tool: "t", docKind: "", kind: "failed", error: `${i} ${"y".repeat(170)}`, count: 1, sessions: 1, first: "2026-01-02", last: "2026-01-02" }); });
    say("newest", "c", 3);
    const log = loadLog(w.ws).entries;
    assert.ok(log.length <= MAX_ENTRIES);
    assert.ok(fs.statSync(logFile(w.ws)).size <= MAX_BYTES);
    assert.ok(log.some((e) => e.error === "comes back") && log.some((e) => e.error === "newest"));
  } finally { w.done(); }
});

test("session start: at most three failures that come back, with the workaround; one-offs, one-session and old ones stay out", () => {
  const w = workspace();
  try {
    const now = Date.now();
    const say = (error, n, sessions, daysAgo = 0) => { for (let i = 0; i < n; i++) recordFailures(w.ws, { tool_name: "mcp__mendix__ped_update_document", session_id: `s${i % sessions}` }, [{ kind: "failed", error }], { now: new Date(now - daysAgo * 86_400_000), waitMs: 3000 }); };
    say("only once", 1, 1); say("one session", 5, 1); say("long ago", 5, 3, 40);
    assert.deepEqual(recurringLines(w.ws), []);
    for (const [i, e] of ["alpha", "beta", "gamma", "delta"].entries()) say(e, 3 + i, 2);
    const id = loadLog(w.ws).entries.find((e) => e.error === "delta").id;
    assert.equal(cli(w, "note", id, "set the shell first, then the value").status, 0);
    const lines = recurringLines(w.ws);
    assert.equal(lines.length, 4);
    assert.match(lines[1], /ped_update_document failed, 6 times in 2 sessions: delta Workaround: set the shell first, then the value\./);
    const out = spawnSync(process.execPath, [path.join(HOOKS, "session-start.mjs")], { input: JSON.stringify({ source: "startup" }), encoding: "utf8", env: w.env }).stdout;
    assert.match(out, /Keeps failing in this project/);
    assert.doesNotMatch(out, /only once|one session|long ago/);
  } finally { w.done(); }
});

test("a timed-out write is said to have perhaps landed; a timed-out read isn't", () => {
  const e = (tool) => ({ tool, kind: "timeout", error: "timed out", docKind: "" });
  for (const t of ["ped_update_document", "lisp_run_script", "execute_handler:install_marketplace_module"]) assert.match(workaroundFor(e(t)), /may have landed/);
  for (const t of ["list_modules", "ped_read_document", "query_handlers", "pg_read_page"]) assert.equal(workaroundFor(e(t)), null);
  assert.equal(shortError('MCP server "mendix" tool "list_modules" timed out after 2s'), "MCP server 'mendix' tool 'list_modules' timed out after N");
});

test("the command: most frequent first, --json, forget, and plain refusals", () => {
  const w = workspace();
  try {
    assert.match(cli(w).stdout, /No failures recorded/);
    for (let i = 0; i < 3; i++) hook("failure-log.mjs", failed("ped_read_document", "often"), w.env);
    hook("failure-log.mjs", failed("ped_read_document", "MCP error -32001: Request timed out"), w.env);
    const text = cli(w).stdout;
    assert.ok(text.indexOf("often") < text.indexOf("timed out") && /3x/.test(text), text);
    const j = JSON.parse(cli(w, "--json", "--top", "1").stdout);
    assert.equal(j.total, 2);
    assert.equal(j.failures.length, 1);
    assert.equal(cli(w, "forget", j.failures[0].id).status, 0);
    assert.equal(loadLog(w.ws).entries.length, 1);
    for (const bad of [["forget", "nope"], ["note", "nope"], ["what"], ["--nope"]]) { const r = cli(w, ...bad); assert.equal(r.status, 2); assert.doesNotMatch(r.stderr, /\n\s+at /); }
  } finally { w.done(); }
});
