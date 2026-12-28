// guard-vc.mjs: vc.mjs runs a commit, push or pull with no ask, and a switch or new branch only when Josh's latest message asks for it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const HOOK = path.join(PLUGIN, "hooks", "guard-vc.mjs");
const VC = path.join(PLUGIN, "skills", "version-control", "scripts", "vc.mjs");
// the guard's one-use pass goes to a folder of the tests' own
const PASS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "vc-pass-"));
process.env.MENDIX_VC_PASS_DIR = PASS_DIR;
const { passFile, spend } = await import("../lib/vc-pass.mjs");
// the workspace the tests' commands run in (no settings file: vc.mjs then uses the folder itself); its pass file
const WS = fs.mkdtempSync(path.join(os.tmpdir(), "vc-run-"));
const PASS = passFile(WS);
const ENV = { ...process.env, MENDIX_VC_PASS_DIR: PASS_DIR, CLAUDE_PROJECT_DIR: "" };

function transcript(entries) {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "vc-tr-")), "t.jsonl");
  fs.writeFileSync(f, entries.map((e) => JSON.stringify(e)).join("\n") + "\n");
  return f;
}
// every message gets its own id, as in a real transcript (one message allows each step once)
const said = (text) => ({ type: "user", uuid: crypto.randomUUID(), message: { role: "user", content: text } });
const saidBlocks = (text) => ({ type: "user", uuid: crypto.randomUUID(), message: { role: "user", content: [{ type: "text", text }] } });
const toolResult = (text) => ({ type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: "x", content: text }] } });
const claude = (text) => ({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text }] } });

// each call stands for a run whose vc.mjs took the pass, so no pass is left waiting from the last one unless `keep`
function decide(command, entries, tool = "Bash", keep = false) {
  if (!keep) fs.rmSync(PASS, { force: true });
  const event = { tool_name: tool, tool_input: { command }, cwd: WS };
  if (entries) event.transcript_path = transcript(entries);
  const r = spawnSync("node", [HOOK], { input: JSON.stringify(event), encoding: "utf8", env: ENV });
  assert.equal(r.status, 0, r.stderr);
  if (!r.stdout) return null;
  const o = JSON.parse(r.stdout).hookSpecificOutput;
  return { decision: o.permissionDecision ?? "allowed", reason: o.permissionDecisionReason ?? o.additionalContext };
}
const cmd = (step) => `node "${VC}" ${step}`;

test("a command without vc.mjs is left alone", () => {
  assert.equal(decide("git status", [said("commit it")]), null);
});

test("Josh asked for the step: allowed, his message is the go-ahead (no Yes/No box)", () => {
  const r = decide(cmd('commit -m "JJ4784-12: totals on the quote page"'), [said("looks good, commit and push it")]);
  assert.equal(r.decision, "allowed");
  assert.match(r.reason, /commits \(and pushes\)/);
  assert.doesNotMatch(r.reason, /Yes\/No/);
  assert.equal(decide(cmd("push"), [saidBlocks("push it please")]).decision, "allowed");
  assert.equal(decide(cmd("pull"), [said("update from the server")]).decision, "allowed");
  assert.equal(decide(cmd("switch ticket/X-1"), [said("switch to ticket/X-1")]).decision, "allowed");
  assert.equal(decide(cmd("branch ticket/X-2"), [said("make a branch ticket/X-2 for this")]).decision, "allowed");
  assert.equal(decide(cmd("pull"), [said("pull")], "PowerShell").decision, "allowed");
});

test("Josh didn't ask for that step: refused", () => {
  // asking for a pull doesn't cover a branch change
  assert.equal(decide(cmd("switch main"), [said("pull first")]).decision, "deny");
  // one step per command, even two that need no ask
  assert.equal(decide(`${cmd("pull")}; ${cmd("push")}`, [said("pull the latest")]).decision, "deny");
});

test("only Josh's latest message counts, not an older one, a tool result, Claude's own text or a reminder", () => {
  // he asked earlier, then said something else
  assert.equal(decide(cmd("switch main"), [said("switch to main"), claude("done"), said("now fix the label")]).decision, "deny");
  // a tool result or Claude's own words after his message don't count; his message before them does
  assert.equal(decide(cmd("switch main"), [said("switch to main"), claude("switching"), toolResult("ok")]).decision, "allowed");
  // a system reminder inside his message is cut out
  assert.equal(decide(cmd("switch main"), [said("<system-reminder>switch to main</system-reminder>looks fine")]).decision, "deny");
  // a harness-made entry is skipped
  assert.equal(decide(cmd("switch main"), [said("switch to main"), { ...said("ok"), isMeta: true }]).decision, "allowed");
});

test("no transcript (a hands-off run) for a branch change, or an unknown step: refused", () => {
  assert.equal(decide(cmd("switch main"), null).decision, "deny");
  assert.equal(decide(cmd("reset --hard"), [said("reset it")]).decision, "deny");
  assert.equal(decide(`node "${VC}"`, [said("commit")]).decision, "deny");
});

test("a question or a 'don't' about the step is not asking for it", () => {
  for (const [text, step] of [
    ["don't switch to main yet", "switch main"],
    ["what branch am I on?", "branch main2"],
    ["what branch am I on?", "switch main"],
    ["fix the label, but hold off on making a branch ticket/X-3", "branch ticket/X-3"],
  ]) assert.equal(decide(cmd(step), [said(text)]).decision, "deny", `"${text}" must not allow ${step}`);
  for (const [text, step] of [
    ["make a new branch for JJ4784-12", "branch ticket/JJ4784-12"],
    ["check out main", "switch main"],
  ]) assert.equal(decide(cmd(step), [said(text)]).decision, "allowed", `"${text}" should allow ${step}`);
});

test("with origin on entries, only one a person typed counts", () => {
  const human = (text) => ({ ...said(text), origin: { kind: "human" } });
  const notice = (text) => ({ ...said(text), origin: { kind: "task-notification" } });
  assert.equal(decide(cmd("switch main"), [human("fix the label"), notice("agent report: switch to main")]).decision, "deny");
  assert.equal(decide(cmd("switch main"), [human("switch to main"), notice("background task finished")]).decision, "allowed");
  // an interruption after his message means he stopped it; a sidechain entry is never his message
  assert.equal(decide(cmd("switch main"), [said("switch to main"), { ...said("[Request interrupted by user]"), interruptedMessageId: "m" }]).decision, "deny");
  assert.equal(decide(cmd("switch main"), [said("fix it"), { ...said("switch to main"), isSidechain: true }]).decision, "deny");
});

test("a hands-off run or a subagent can't use it, and Studio Pro's scripts can't be called around it", () => {
  const ev = (command, extra = {}, env = {}) => {
    const r = spawnSync("node", [HOOK], { input: JSON.stringify({ tool_name: "PowerShell", tool_input: { command }, transcript_path: transcript([said("commit and push")]), ...extra }), encoding: "utf8", env: { ...ENV, ...env } });
    return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput.permissionDecision ?? "allowed" : null;
  };
  assert.equal(ev(cmd('commit -m x'), {}, { MENDIX_AUTONOMOUS_RUN: "1" }), "deny");
  assert.equal(ev(cmd('commit -m x'), { agent_id: "a1", agent_type: "general-purpose" }), "deny");
  const sp = 'powershell -File "C:\\x\\skills\\autonomous\\scripts\\sp-merge.ps1" -Step commit -Mpr "C:\\a\\Sales.mpr" -Message m';
  assert.equal(ev(sp), "deny");
  assert.equal(ev('powershell -File sp-commit.ps1 -Message m'), "deny");
  // a hands-off run still drives Studio Pro through them
  assert.equal(ev(sp, {}, { MENDIX_AUTONOMOUS_RUN: "1" }), null);
});

test("hooks.json sends shell commands to guard-vc, and the floor lists it", async () => {
  const cfg = JSON.parse(fs.readFileSync(path.join(PLUGIN, "hooks", "hooks.json"), "utf8")).hooks.PreToolUse;
  const shell = cfg.filter((h) => h.matcher === "^(Bash|PowerShell|Monitor)$").flatMap((h) => h.hooks.map((x) => x.command)).join("\n");
  assert.match(shell, /guard-vc\.mjs/);
  const S = await import("../lib/settings.mjs");
  assert.ok(S.FLOOR.some((f) => f.id === "version-control" && f.hooks.includes("guard-vc.mjs") && !f.exceptions.length));
});

test("ordinary sentences that use the words for something else don't ask", () => {
  for (const [text, step] of [
    ["check out the logs", "switch main"],
    ["switch to the other tab", "switch main"],
  ]) assert.equal(decide(cmd(step), [said(text)]).decision, "deny", `"${text}" must not allow ${step}`);
  // a branch step needs the branch named in his message
  assert.equal(decide(cmd("switch release-2"), [said("switch branches please")]).decision, "deny");
  assert.equal(decide(cmd("switch release-2"), [said("switch to release-2")]).decision, "allowed");
});

test("an allowed call gets a one-use pass for that step; a refusal clears it", () => {
  fs.rmSync(PASS, { force: true });
  decide(cmd("switch release-2"), [said("switch to release-2")]);
  const p = JSON.parse(fs.readFileSync(PASS, "utf8"));
  assert.equal(p.step, "switch"); assert.equal(p.name, "release-2");
  decide(cmd("branch ticket/X-4"), [said("fix the label")], "Bash", true);
  assert.equal(fs.existsSync(PASS), false);
});

test("vc.mjs does nothing without the guard's pass, so a path the guard didn't recognise gets nowhere", () => {
  fs.rmSync(PASS, { force: true });
  // a wildcard spelling isn't recognised by the guard, so no pass is issued
  assert.equal(decide(`node ${path.dirname(VC)}/v?.mjs switch main`, [said("fix the label")]), null);
  const run = (...a) => spawnSync("node", [VC, ...a], { encoding: "utf8", env: ENV, cwd: WS });
  let r = run("switch", "main");
  assert.equal(r.status, 1); assert.match(r.stderr, /no pass from the version-control guard/);
  // a pass for another step or branch, or an old one, doesn't fit, and is used up either way
  fs.writeFileSync(PASS, JSON.stringify({ step: "pull", name: null, at: Date.now() }));
  r = run("push"); assert.match(r.stderr, /pass is for pull, not push/); assert.equal(fs.existsSync(PASS), false);
  fs.writeFileSync(PASS, JSON.stringify({ step: "switch", name: "a", at: Date.now() }));
  r = run("switch", "b"); assert.match(r.stderr, /pass is for branch a, not b/);
  fs.writeFileSync(PASS, JSON.stringify({ step: "pull", name: null, at: Date.now() - 120_000 }));
  r = run("pull"); assert.match(r.stderr, /expired/);
  // a pass for another workspace, or one naming none, doesn't fit
  fs.writeFileSync(PASS, JSON.stringify({ step: "pull", name: null, workspace: "c:\\mendix\\otherproject", at: Date.now() }));
  r = run("pull"); assert.match(r.stderr, /pass is for workspace c:\\mendix\\otherproject, not /); assert.equal(fs.existsSync(PASS), false);
  fs.writeFileSync(PASS, JSON.stringify({ step: "pull", name: null, at: Date.now() }));
  r = run("pull"); assert.match(r.stderr, /pass is for workspace \(none\)/);
});

test("one message allows each branch step once: spent when vc.mjs takes the pass, given back if it refuses first", () => {
  const msg = { ...said("switch to main and make a branch ticket/X-9"), uuid: "m-1" };
  assert.equal(decide(cmd("switch main"), [msg]).decision, "allowed");
  assert.equal(JSON.parse(fs.readFileSync(PASS, "utf8")).message, "m-1");
  // a pass nobody took (a wrong path, a declined prompt) doesn't block a retry: the retry's pass replaces it
  assert.equal(decide(cmd("switch main"), [msg], "Bash", true).decision, "allowed");
  // vc.mjs takes it and spends the message; refusing before it acts (here: no settings file) gives it back
  const r = spawnSync("node", [VC, "switch", "main"], { encoding: "utf8", env: ENV, cwd: WS });
  assert.equal(r.status, 1); assert.match(r.stderr, /mendix-project\.json/);
  assert.equal(decide(cmd("switch main"), [msg]).decision, "allowed");
  spend("m-1", "switch");
  // another session's message in between doesn't wipe the record
  spend("other-session", "branch");
  const again = decide(cmd("switch main"), [msg, claude("switched")]);
  assert.equal(again.decision, "deny"); assert.match(again.reason, /already had its switch branch/);
  // a new message from him is a new ask
  assert.equal(decide(cmd("switch main"), [msg, claude("switched"), { ...said("switch to main again"), uuid: "m-2" }]).decision, "allowed");
  // a different step on the same message is still allowed
  assert.equal(decide(cmd("branch ticket/X-9"), [msg, claude("switched")]).decision, "allowed");
  // a push or pull spends nothing, so it never runs out
  spend("m-1", "push"); spend("m-1", "pull");
  for (const step of ["push", "pull"]) {
    assert.equal(decide(cmd(step), [msg, claude("done")]).decision, "allowed", step);
    assert.equal(JSON.parse(fs.readFileSync(PASS, "utf8")).message, null, `${step} names no message`);
  }
});

test("\"commit to\" a branch, and ordinary requests, are asks", () => {
  for (const [text, step] of [
    ["pull from the server", "pull"], ["pull the latest into my branch", "pull"], ["commit it to the server and push", "commit -m x"],
    ["Commit to main and push.", "commit -m x"], ["commit to the branch please", "commit -m x"],
    ["commit to this branch and push", "commit -m x"], ["commit to that branch and push", "commit -m x"],
    ["commit to it and push", "commit -m x"], ["check in to this branch", "commit -m x"],
    ["pull and push, then load the rows from the API into the grid", "pull"], ["pull and push, then load the rows from the API into the grid", "push"],
    ["pull the latest changes from GitHub", "pull"], ["Pull, then rebuild the page from the template.", "pull"],
  ])
    assert.equal(decide(cmd(step), [{ ...said(text), uuid: text }]).decision, "allowed", `"${text}" should allow ${step}`);
});

test("the pass goes to the command's workspace: a leading cd counts, Git Bash spelling too", () => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "vc-ws-"));
  fs.mkdirSync(path.join(ws, ".claude"));
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), "{}");
  const gitBash = path.resolve(ws).replace(/\\/g, "/").replace(/^([A-Za-z]):/, (_, d) => "/" + d.toLowerCase());
  for (const command of [`cd "${ws}" && ${cmd("pull")}`, `cd ${gitBash} && ${cmd("pull")}`, `Push-Location "${ws}"; ${cmd("pull")}`]) {
    const where = command;
    fs.rmSync(passFile(ws), { force: true });
    const event = { tool_name: "Bash", tool_input: { command }, cwd: os.tmpdir(), transcript_path: transcript([said("pull")]) };
    const r = spawnSync("node", [HOOK], { input: JSON.stringify(event), encoding: "utf8", env: { ...ENV, CLAUDE_PROJECT_DIR: os.tmpdir() } });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(fs.readFileSync(passFile(ws), "utf8")).workspace, path.resolve(ws).toLowerCase(), where);
  }
});

test("the pass goes to the workspace above the shell's folder", () => {
  fs.rmSync(PASS, { force: true });
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "vc-ws-"));
  fs.mkdirSync(path.join(ws, ".claude"));
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), "{}");
  fs.mkdirSync(path.join(ws, "sub"));
  const event = { tool_name: "Bash", tool_input: { command: cmd("push") }, cwd: path.join(ws, "sub"), transcript_path: transcript([said("push it")]) };
  const r = spawnSync("node", [HOOK], { input: JSON.stringify(event), encoding: "utf8", env: { ...ENV, CLAUDE_PROJECT_DIR: "" } });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(fs.readFileSync(passFile(ws), "utf8")).workspace, path.resolve(ws).toLowerCase());
  // and not to the tests' own workspace
  assert.equal(fs.existsSync(PASS), false);
});

test("reading or searching the scripts isn't running them", () => {
  assert.equal(decide(`cat "${VC}"`, [said("fix the label")]), null);
  assert.equal(decide("grep -n Fail skills/autonomous/scripts/sp-merge.ps1", [said("fix the label")]), null);
  assert.equal(decide(".\skills\autonomous\scripts\sp-merge.ps1 -Step push -Mpr x", [said("push")], "PowerShell").decision, "deny");
});

test("a mention, a near-miss branch name, another project, or a declined prompt isn't asking", () => {
  for (const [text, step] of [
    ["the switch to main failed earlier", "switch main"],
    ["switch to TT-12-old-ui", "switch TT-12"],
  ]) assert.equal(decide(cmd(step), [said(text)]).decision, "deny", `"${text}" must not allow ${step}`);
  assert.equal(decide(cmd("switch main"), [said("can you switch to main?")]).decision, "allowed");
  assert.equal(decide(`node "${VC}" switch main --workspace C:/other`, [said("switch to main")]).decision, "deny");
  // he asked, Claude tried, he said No to the prompt: the next try isn't asked for
  const declined = { type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: "t", content: "The user doesn't want to proceed with this tool use. The tool use was rejected." }] } };
  assert.equal(decide(cmd("switch main"), [said("switch to main"), claude("switching"), declined]).decision, "deny");
  const interrupted = { ...said("[Request interrupted by user for tool use]"), interruptedMessageId: "m" };
  assert.equal(decide(cmd("switch main"), [said("switch to main"), interrupted]).decision, "deny");
});

test("a report word inside an ask to fix something doesn't make the sentence a report (SPB-072)", () => {
  for (const text of [
    "Make a branch AOX-1117-order-args and fix the 14 Order errors on it, then run the app, commit and push.",
    "make a branch AOX-1117-order-args, then fix what failed",
    "Fix the 14 Order errors, then make a branch AOX-1117-order-args and commit.",
  ]) assert.equal(decide(cmd("branch AOX-1117-order-args"), [said(text)]).decision, "allowed", text);
  for (const text of [
    "creating the branch AOX-1117-order-args failed with errors",
    "make a branch AOX-1117-order-args failed earlier",
    "why make a branch AOX-1117-order-args",
    "it failed, make a branch AOX-1117-order-args",
    "I asked: make a branch AOX-1117-order-args; why did that fail",
    "the fix failed, make a branch AOX-1117-order-args",
  ]) assert.equal(decide(cmd("branch AOX-1117-order-args"), [said(text)]).decision, "deny", text);
  // a report placed after the step, in a clause of its own, is still a report (review round 3)
  for (const text of [
    "The last step, switch to main, failed",
    "Earlier, switch to main and it broke everything",
    "Yesterday: checkout main, then everything failed with errors",
  ]) assert.equal(decide(cmd("switch main"), [said(text)]).decision, "deny", text);
  // a fix clause ends at a colon too, and a noun "fix" followed by what happened to it isn't an ask (review round 4)
  for (const text of [
    "Please fix: switch to main failed",
    "Fix this: checkout main fails with errors",
    "switch to main, resolve failed with errors",
    "Switch to main and fix failed",
  ]) assert.equal(decide(cmd("switch main"), [said(text)]).decision, "deny", text);
  assert.equal(decide(cmd("branch X-1"), [said("fix the build: make a branch X-1 broke it")]).decision, "deny");
  // the branch name's own words don't count either way, and it is blanked only as a whole word
  assert.equal(decide(cmd("branch feature/and-fix"), [said("make a branch feature/and-fix failed")]).decision, "deny");
  assert.equal(decide(cmd("branch fix-errors"), [said("make a branch fix-errors")]).decision, "allowed");
  assert.equal(decide(cmd("branch ticket/fix-errors"), [said("make a branch fix-errors")]).decision, "allowed");
  assert.equal(decide(cmd("branch ai"), [said("make a branch ai, it failed")]).decision, "deny");
  assert.equal(decide(cmd("switch ai"), [said("switch to ai; that failed")]).decision, "deny");
  assert.equal(decide(cmd("switch bugfix/errors"), [said("switch to bugfix/errors, errors everywhere")]).decision, "deny");
  // only the errors being fixed are set aside, never the rest of the clause (review round 5)
  for (const text of [
    "Fix the errors so switch to main stops failing",
    "Fix it so I can just switch to main without errors",
    "Switch to main, fix still failing",
    "Ok switch to main; fix keeps failing on this branch",
    "switch to main, fix also failed",
    // a noun "fix" whose errors are the subject of what follows (review round 6)
    "Switch to main, fix errors keep showing up",
    "Switch to main; resolve errors are back again",
  ]) assert.equal(decide(cmd("switch main"), [said(text)]).decision, "deny", text);
  assert.equal(decide(cmd("switch main"), [said("switch to main and also fix the remaining errors")]).decision, "allowed");
});

test("SPB-046: a push or pull goes ahead whatever Josh's latest message says, and spends none of his asks", () => {
  for (const [text, step] of [
    ["The commit and push failed.", "push"], ["don't push anything yet", "push"], ["fix the label", "push"],
    ["Push notifications are broken on the quote page.", "push"], ["Pull up the logs for me.", "pull"],
    ["review the pull request", "pull"], ["update the ticket description", "pull"], ["next ticket", "pull"],
  ]) {
    const r = decide(cmd(step), [said(text)]);
    assert.equal(r.decision, "allowed", `"${text}" → ${step}`);
    assert.match(r.reason, step === "push" ? /Claude pushes without needing an ask/ : /Claude pulls without needing an ask/);
    assert.equal(JSON.parse(fs.readFileSync(PASS, "utf8")).message, null, "names no message");
  }
  // no message to read at all (outside a hands-off run) still pushes or pulls
  assert.equal(decide(cmd("push"), null).decision, "allowed");
  assert.equal(decide(cmd("pull"), null).decision, "allowed");
  // a declined prompt or an interruption doesn't stop the next one either: Josh undoes what he didn't want
  const interrupted = { ...said("[Request interrupted by user for tool use]"), interruptedMessageId: "m" };
  assert.equal(decide(cmd("push"), [said("push it"), interrupted]).decision, "allowed");
  // still only through vc.mjs in the main session, outside a hands-off run (tested above), one step per command
  assert.equal(decide(`${cmd("push")} && ${cmd("pull")}`, [said("x")]).decision, "deny");
});

// combining with newer server work needs no ask: rebase, unless his latest message asks for a merge
test("the pass always carries a way to combine for commit and pull: rebase unless he says merge", () => {
  const combineOf = (step, text) => {
    fs.rmSync(PASS, { force: true });
    const r = decide(cmd(step), [said(text)]);
    assert.equal(r.decision, "allowed", `"${text}" should allow ${step}`);
    return JSON.parse(fs.readFileSync(PASS, "utf8")).combine;
  };
  // Josh's own words from the WebCoQuote session
  assert.equal(combineOf('commit -m "x"', "go ahead and commit my current cahnges, pull in the ones I'm behind on and push it all"), "rebase");
  assert.equal(combineOf('commit -m "x"', "commit, pull and push"), "rebase");
  assert.equal(combineOf('commit -m "x"', "commit, pull and merge, then push"), "merge");
  assert.equal(combineOf('commit -m "x"', "commit, pull and push. rebase, don't merge"), "rebase");
  assert.equal(combineOf('commit -m "x"', "I read the merge request. Now commit, pull and push"), "rebase");
  assert.equal(combineOf("pull", "pull and push"), "rebase");
  assert.equal(combineOf("pull", "pull, merge it and push"), "merge");
  // no round asked for: still combines, by the default rebase; a push never combines
  assert.equal(combineOf('commit -m "x"', "commit and push"), "rebase");
  assert.equal(combineOf("pull", "pull the latest"), "rebase");
  assert.equal(combineOf('commit -m "x"', "fix the label"), "rebase");
  assert.equal(combineOf("pull", "next ticket"), "rebase");
  assert.equal(combineOf("push", "pull and push"), null);
  assert.equal(combineOf("push", "push, and merge it"), null);
  // "merge" picks a merge only in a message about version control (review finding)
  assert.equal(combineOf("pull", "pull, and merge this time"), "merge");
  assert.equal(combineOf('commit -m "x"', "merge with the server's work this time"), "merge");
  assert.equal(combineOf('commit -m "x"', "merge the two Customer overview pages into one"), "rebase");
  assert.equal(combineOf("pull", "merge PR 12 when you get a chance"), "rebase");
  assert.equal(combineOf("pull", "merge the pull request"), "rebase");
  // review findings: a "don't merge" or another use of the word isn't asking for a merge; a pull's round needs the push
  assert.equal(combineOf("pull", "pull and push, don't merge"), "rebase");
  assert.equal(combineOf('commit -m "x"', "commit, pull and push. Don't merge."), "rebase");
  assert.equal(combineOf('commit -m "x"', "commit the merge-dialog fix, pull and push"), "rebase");
  assert.equal(combineOf('commit -m "x"', "commit, pull and push, merge rather than rebase"), "merge");
  assert.equal(combineOf("pull", "pull and push. merge, don't rebase"), "merge");
  assert.equal(combineOf("pull", "pull and push. no rebase please, merge it"), "merge");
  assert.equal(combineOf("pull", "pull and push. rebase, not merge"), "rebase");
  // both asked for: unclear, so the default
  assert.equal(combineOf("pull", "pull and push. merge or rebase, whichever"), "rebase");
  assert.equal(combineOf("pull", "pull, then commit"), "rebase");
  // the guard says so to Claude
  assert.match(decide(cmd("pull"), [said("pull and push")]).reason, /combines them by rebase; a pull pushes nothing/);
  assert.match(decide(cmd("pull"), null).reason, /combines them by rebase/);
  assert.doesNotMatch(decide(cmd("push"), null).reason, /combines/);
});

test("vc.mjs takes the rebase or merge from the pass, never from a flag", () => {
  fs.writeFileSync(PASS, JSON.stringify({ step: "pull", name: null, combine: null, at: Date.now() }));
  const r = spawnSync("node", [VC, "pull", "--combine", "merge"], { encoding: "utf8", env: ENV, cwd: WS });
  assert.equal(r.status, 1); assert.match(r.stderr, /comes from the guard's pass .*not from a flag/);
});

test("a session in a workspace runs version control only there", () => {
  const mk = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "vc-ws-")); fs.mkdirSync(path.join(d, ".claude")); fs.writeFileSync(path.join(d, ".claude", "mendix-project.json"), "{}"); return d; };
  const mine = mk(), other = mk();
  const run = (command) => {
    const event = { tool_name: "Bash", tool_input: { command }, cwd: mine, transcript_path: transcript([said("commit and push")]) };
    const r = spawnSync("node", [HOOK], { input: JSON.stringify(event), encoding: "utf8", env: { ...ENV, CLAUDE_PROJECT_DIR: mine } });
    const o = JSON.parse(r.stdout).hookSpecificOutput;
    return { decision: o.permissionDecision ?? "allowed", reason: o.permissionDecisionReason ?? o.additionalContext };
  };
  const away = run(`cd "${other}" && ${cmd('commit -m "x"')}`);
  assert.equal(away.decision, "deny"); assert.match(away.reason, /this session is in/);
  assert.equal(fs.existsSync(passFile(other)), false);
  assert.equal(run(`cd "${mine}" && ${cmd('commit -m "x"')}`).decision, "allowed");
});

test("sixth review: \"commit to\" a branch", () => {
  for (const [text, step] of [["commit to the feature branch", "commit -m x"], ["commit to develop", "commit -m x"]])
    assert.equal(decide(cmd(step), [said(text)]).decision, "allowed", `"${text}" should allow ${step}`);
});

test("a branch his message names goes in the pass, for vc.mjs to check against the one checked out", () => {
  const targetOf = (step, text) => { decide(cmd(step), [said(text)]); return JSON.parse(fs.readFileSync(PASS, "utf8")).target; };
  assert.equal(targetOf('commit -m "x"', "commit to main"), "main");
  assert.equal(targetOf("pull", "update from main"), "main");
  assert.equal(targetOf("push", "push to origin/ticket/X-1"), "ticket/X-1");
  assert.equal(targetOf("push", "push it to the server"), null);
  assert.equal(targetOf('commit -m "x"', "commit and push"), null);
  // a branch named in a message that doesn't ask for the step isn't a target (review finding)
  assert.equal(targetOf("push", "the push to main failed yesterday"), null);
  assert.equal(targetOf("push", "push notifications go to the main screen"), null);
  assert.equal(targetOf("pull", "why did the pull from develop fail?"), null);
});

test("seventh review: a branch counts only in the step's own clause; commit with a message; version control", () => {
  const targetOf = (step, text) => { decide(cmd(step), [said(text)]); return JSON.parse(fs.readFileSync(PASS, "utf8")).target; };
  assert.equal(targetOf('commit -m "x"', "commit and push, then switch to develop"), null);
  assert.equal(targetOf('commit -m "x"', "commit and push, and then we'll merge it to main"), null);
  assert.equal(targetOf("push", "push it, then switch to main"), null);
  assert.equal(targetOf('commit -m "x"', "commit the changes to Admin/Users and push"), null);
  assert.equal(targetOf('commit -m "x"', "commit and push the fix from 11/06"), null);
  assert.equal(targetOf('commit -m "x"', "commit to branch ticket/TT-1 and push"), "ticket/TT-1");
  for (const text of ["commit with the message 'TT-12 fix totals'", "commit with message TT-12", "commit to version control"])
    assert.equal(decide(cmd('commit -m "x"'), [said(text)]).decision, "allowed", `"${text}" should allow commit`);
});


// a Studio Pro step that failed having changed nothing gives Josh's ask back
test("untouched: only a step that left everything where it was gives the ask back", async () => {
  const { untouched } = await import("../lib/vc-pass.mjs");
  assert.equal(untouched({ before: "abc", after: "abc" }), true);
  assert.equal(untouched({ before: "abc", after: "def" }), false, "a commit or push was made");
  assert.equal(untouched({ before: "abc", after: "abc", open: true }), false, "a rebase or merge left open");
  assert.equal(untouched({ before: "abc", after: "abc", clash: true }), false, "a clash Studio Pro backed out");
  assert.equal(untouched({ before: null, after: null }), false, "position unknown counts as changed");
  assert.equal(untouched({ before: "", after: "" }), false);
  // a failure that may not be over keeps the ask spent: Studio Pro could still commit, or Josh is in its window
  for (const failed of [
    "FAILED: the Commit window was still open after 3 minutes",
    "FAILED: none of 'Commit', 'Error' within 90 s",
    "FAILED: the rebase didn't finish in time; look at Studio Pro.",
    "FAILED: no result from the pull within 180 s",
    "FAILED: the Commit window has 2 text boxes, not one message box",
  ]) assert.equal(untouched({ before: "abc", after: "abc", failed }), false, failed);
  assert.equal(untouched({ before: "abc", after: "abc", failed: "FAILED: Version Control > Commit* not found" }), true);
});

test("vc.mjs gives the ask back on every Studio Pro failure that changed nothing", () => {
  const src = fs.readFileSync(VC, "utf8");
  const has = (t, why) => assert.ok(src.includes(t), why);
  // commit: HEAD and the server's branch unchanged, nothing open, no clash, failure settled
  has("if (failed && untouched({ ...settled, open: !!open, clash: /CLASH:/.test(failed) }) && untouched({ before: c.server, after: f.server.tip })) {\n    acting = false;", "commit gives back");
  // a Commit window that closed with no commit looks like Josh's Cancel: the ask stays spent
  has("if (!failed) refuse(\"Studio Pro's Commit window closed but no commit was made", "cancel keeps it spent");
  assert.ok(!src.includes("if (!failed) { acting = false"), "cancel keeps it spent");
  // push: the server's branch where it was, nothing open, failure settled
  has("if (untouched({ before: remoteBefore, after: serverAt(), open, failed })) acting = false;", "push gives back");
  has("if (r.failed) { const open = stillOpen(r.failed); giveBack(!!open, r.failed);", "push passes open and the failure");
  // pull: HEAD where it was, nothing open, no clash, failure settled
  has("open: !!stillOpen(r.failed), clash: /CLASH:/.test(r.failed), failed: r.failed })) acting = false;", "pull gives back");
});

// SPB-047: a pull commits uncommitted changes locally first and never pushes
test("a pull commits local changes locally first, with the same checks as a commit, and never pushes", () => {
  const src = fs.readFileSync(VC, "utf8");
  const pull = src.slice(src.indexOf('} else if (step === "pull") {'), src.indexOf("} else {", src.indexOf('} else if (step === "pull") {')));
  const has = (t, why) => assert.ok(pull.includes(t), why);
  // nothing new on the server: no commit, no Studio Pro step
  assert.ok(pull.indexOf("if (!(theirs > 0)) {") < pull.indexOf("changedFiles()"), "an up-to-date pull commits nothing");
  // tracked changes start the commit (untracked files alone don't, as before); then every change on disk is checked,
  // since Studio Pro's commit takes them all (review finding)
  has('const changed = git("status", "--porcelain", "--untracked-files=no") ? changedFiles() : [];', "tracked changes start it");
  // a branch with no server branch is refused, not reported as up to date (review finding)
  assert.ok(pull.indexOf('"@{u}") == null) refuse(') < pull.indexOf("if (!(theirs > 0))"), "no upstream refused first");
  has("agentFiles(changed)", "agent files refused before committing");
  has("forbidden(saveMsg)", "the message held to outward.forbid");
  has("local changes saved before pull", "the message Josh chose");
  has('windowCommit(start.windows, "-Message", saveMsg, "-Local")', "Studio Pro's Commit locally");
  has("/NO-LOCAL:/.test(c.failed)", "no Commit locally: stop and tell Josh, nothing committed");
  // a local commit means both sides have work: the combine runs
  has("const both = mine0 > 0 || changed.length > 0;", "the local commit makes a combine");
  // the pull never checks for (or claims) a push
  assert.ok(!pull.includes("concludeCommit("), "a pull never pushes");
  has("checkPulled(", "a pull checks it pulled, not pushed");
  const ps = fs.readFileSync(path.join(PLUGIN, "skills", "autonomous", "scripts", "sp-merge.ps1"), "utf8");
  assert.ok(ps.includes("Finish-Combine $how -local:(-not $push); return") && ps.includes("'pull' { Pull-Here $Combine }"), "sp-merge's pull combines without pushing");
  assert.equal(ps.match(/Pull-Here [^\n]*-push/g)?.length, 1, "only the rest of a commit's own combine is pushed (Pull-Instead, SPB-312)");
  assert.ok(ps.includes("'Commit locally'"), "sp-merge presses Commit locally");
  assert.ok(ps.includes("if ($Local -and -not $Mpr) { Fail"), "-Local only on vc.mjs's route");
  // the guard's own words for a pull don't say it pushes (review finding)
  const round = decide(cmd("pull"), [said("pull")]).reason;
  assert.match(round, /a pull pushes nothing/); assert.doesNotMatch(round, /pushes the result/);
});

// SPB-007: a commit needs no ask (SPB-046: nor do push and pull); branch changes still do
test("a commit goes ahead whatever Josh's latest message says, and spends none of his asks", () => {
  for (const text of ["looks good, carry on", "fix the label", "is the change committed?", "no need to commit, just fix it",
    "Commit to option B for the layout.", "Commit this but don't push it yet.", "I'll commit it myself later", "next ticket"]) {
    const r = decide(cmd('commit -m "x"'), [said(text)]);
    assert.equal(r.decision, "allowed", `"${text}"`);
    assert.match(r.reason, /without needing an ask/);
    assert.equal(JSON.parse(fs.readFileSync(PASS, "utf8")).message, null, "a commit names no message");
  }
  // no message to read at all (outside a hands-off run) still commits
  assert.equal(decide(cmd('commit -m "x"'), null).decision, "allowed");
  assert.equal(decide(cmd('commit -m "x"'), [said("commit it"), claude("committed"), said("commit it")]).decision, "allowed");
  // combining needs no ask either (SPB-046): the default rebase
  assert.equal(JSON.parse(fs.readFileSync(PASS, "utf8")).combine, "rebase");
  // a hands-off run or a subagent is still refused (tested above)
});

// SPB-050: Studio Pro asks "The project contains errors. Do you still want to commit?" when the app has errors (11.15),
// before its Commit window or after. ui.ps1's Get-CommitWarningRefusal answers No (never Yes) for sp-merge.ps1 (vc.mjs)
// and sp-commit.ps1 (commit.mjs); vc.mjs gives the ask back only when it closed after the No.
const SCRIPTS = path.join(PLUGIN, "skills", "autonomous", "scripts");
const src = (f) => fs.readFileSync(path.join(SCRIPTS, f), "utf8");
test("every Studio Pro commit wait refuses the errors Warning through the one shared answer", () => {
  const ui = src("ui.ps1"), merge = src("sp-merge.ps1"), commit = src("sp-commit.ps1");
  const fn = ui.slice(ui.indexOf("function Get-CommitWarningRefusal"));
  assert.ok(fn.includes("Find-Button $w 'No'"), "answers No");
  assert.ok(!/'Yes'/.test(fn.slice(0, fn.indexOf("\n}"))), "never answers Yes");
  // one copy: the function and Find-Button live in ui.ps1, which both scripts load
  for (const [name, s] of [["sp-merge.ps1", merge], ["sp-commit.ps1", commit]]) {
    assert.ok(s.includes(". (Join-Path $PSScriptRoot 'ui.ps1')"), `${name} loads ui.ps1`);
    assert.ok(!/function (Get-CommitWarningRefusal|Find-Button)\b/.test(s), `${name} has no copy of its own`);
  }
  // sp-merge: before the Commit window, after its button (Wait-CommitClosed: commit, commit locally, the merge bar's
  // Commit), and during a commit-and-combine
  const cw = merge.slice(merge.indexOf("function Commit-Window"));
  assert.match(cw, /\$d = Expect @\('Commit', 'Warning', 'Question'\) 90\r?\n(?:\s+#[^\n]*\n)?\s+\$dName = try \{ Read-Uia \$d Name 'the commit dialog''s name' \} catch \{[^\n]*\}\r?\n\s+if \(\$dName -eq 'Warning'\) \{ Refuse-CommitWarning \$d \}/);
  const wc = merge.slice(merge.indexOf("function Wait-CommitClosed"), merge.indexOf("function Find-CommitLocally"));
  assert.ok(wc.includes("if ($warn) { Refuse-CommitWarning $warn }"), "a Warning after the button");
  const fc = merge.slice(merge.indexOf("function Finish-Combine"));
  assert.ok(fc.includes("-match 'contains errors|updating the app has failed'") && fc.includes("if ($ew) { Refuse-CommitWarning $ew }"), "during a combine");
  assert.ok(merge.includes("function Refuse-CommitWarning($w) { Fail (Get-CommitWarningRefusal $p $w) }"));
  // sp-commit (the hands-off commit.mjs route): before the window and while it closes
  assert.ok(commit.includes("{ (Read-Uia $_ Name) -in 'Commit', 'Error', 'Sign In', 'Warning', 'Question' } 90"));
  assert.ok(commit.includes("if ($dlgName -eq 'Warning') { $as = Get-CommitWarningRefusal $p $dlg; throw $as }"));
  // SPB-095: the new code reads names with Read-Uia (a .Current getter that times out is $null in PowerShell 5.1)
  for (const s of [fn.slice(0, fn.indexOf("\n}")), ui.slice(ui.indexOf("function Find-Button"), ui.indexOf("function Get-CommitWarningRefusal"))]) {
    assert.doesNotMatch(s, /\.Current\./, "no .Current read in the SPB-050 code");
    assert.doesNotMatch(s, /\.Find(All|First)\(/, "queries through Find-Uia");
  }
  assert.ok(commit.includes("if ($warn) { throw (Get-CommitWarningRefusal $p $warn) }"));
});

test("the errors Warning, run on fake windows: No pressed, never Yes, and the ask kept unless it closed", { skip: process.platform !== "win32" }, async () => {
  const { untouched } = await import("../lib/vc-pass.mjs");
  const r = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(PLUGIN, "test", "fixtures", "commit-warning-harness.ps1"), "-Scripts", SCRIPTS], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const cases = Object.fromEntries(JSON.parse(r.stdout.trim()).map((c) => [c.name, c]));
  const given = (c) => untouched({ before: "abc", after: "abc", failed: c.failed });
  for (const c of Object.values(cases)) {
    assert.ok(c.failed?.startsWith("FAILED: "), `${c.name} fails: ${c.failed}`);
    assert.ok(!c.pressed.includes("Yes"), `${c.name} never presses Yes`);
  }
  const SETTLED = "FAILED: ERRORS: the app has errors, so nothing was committed (Studio Pro asked whether to commit anyway and was answered No). Fix them (check-all.mjs, mx check), then commit again.";
  for (const n of ["text-buttons", "named-buttons", "commit-window-first", "after-commit-button"]) {
    assert.deepEqual(cases[n].pressed, ["No"], n); assert.equal(cases[n].failed, SETTLED, n); assert.equal(given(cases[n]), true, `${n}: ask given back`);
  }
  assert.deepEqual(cases["other-warning"].pressed, ["Cancel"]);
  assert.equal(cases["other-warning"].failed, "FAILED: Studio Pro asked before committing: 'Something else?'. Answered No; nothing was committed.", "button texts stripped");
  // nothing answered, or still open, or gone unread: said so, never "answered No", and the ask stays spent
  assert.match(cases["read-timed-out"].failed, /didn't finish: .*didn't answer UI Automation/);
  assert.deepEqual(cases["read-timed-out"].pressed, [], "nothing pressed on a Warning it couldn't read");
  for (const n of ["yes-only", "no-disabled", "press-throws", "stays-open", "gone-before-read", "closed-unanswered", "read-timed-out"]) {
    assert.doesNotMatch(cases[n].failed, /was answered No|Answered No/, n);
    assert.equal(given(cases[n]), false, `${n}: ask kept`);
  }
  assert.match(cases["yes-only"].failed, /NOT answered .* still open/);
  assert.match(cases["stays-open"].failed, /No was pressed but the Warning is still open/);
  assert.match(cases["gone-before-read"].failed, /didn't finish: .*closed before it could be read/);
});

test("sp-merge.ps1, sp-commit.ps1 and ui.ps1 parse", { skip: process.platform !== "win32" }, () => {
  for (const f of ["sp-merge.ps1", "sp-commit.ps1", "ui.ps1"]) {
    const file = path.join(SCRIPTS, f).replace(/'/g, "''");
    const r = spawnSync("powershell", ["-NoProfile", "-Command", `$e = $null; [void][System.Management.Automation.Language.Parser]::ParseFile('${file}', [ref]$null, [ref]$e); $e.Count`], { encoding: "utf8" });
    assert.equal(r.stdout.trim(), "0", `${f}: ${r.stderr}`);
  }
});
