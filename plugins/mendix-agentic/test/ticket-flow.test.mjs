// the outward-wording limits (hooks/outward.mjs, hooks/outward-wording.mjs) and the ticket-key
// check (skills/pre-commit-check/scripts/commit-keys.mjs). Each test builds its own temp folders.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { findForbidden, outwardRules, inputText } from "../hooks/outward.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const HOOK = path.join(ROOT, "hooks", "outward-wording.mjs");
const KEYS = path.join(ROOT, "skills", "pre-commit-check", "scripts", "commit-keys.mjs");
const WQ = { outward: { forbid: ["draft", "ui\\", "ported", "Claude", "agent"] } };

test("outward rules: defaults, and an empty or missing list limits nothing", () => {
  assert.deepEqual(outwardRules(null), { forbid: [], label: "AI Generated Summary" });
  // the label is fixed: a retired outward.label is ignored
  assert.deepEqual(outwardRules({ outward: { forbid: ["", " x "], label: "Bot note" } }), { forbid: ["x"], label: "AI Generated Summary" });
  assert.deepEqual(findForbidden("Claude ported the draft", outwardRules({})), []);
});

test("outward words: whole words with plurals and possessives; a trailing * opens the ending", () => {
  const ai = outwardRules({ outward: { forbid: ["AI", "port*", "draft"] } });
  assert.deepEqual(findForbidden("Air filter fixed; aid page updated", ai), []);
  assert.deepEqual(findForbidden("The AI's notes", ai), ["AI"]);
  assert.deepEqual(findForbidden("Portal page and porting", ai), ["port*"]);
  assert.deepEqual(findForbidden("The screen drafted the old one", ai), []);
  assert.deepEqual(findForbidden("Both drafts", ai), ["draft"]);
});

test("outward words: whole-word start, any ending, any case; the label line is exempt", () => {
  const r = outwardRules(WQ);
  assert.deepEqual(findForbidden("Built the screen in the model.", r), []);
  assert.deepEqual(findForbidden("Checked in the DRAFT first", r), ["draft"]);
  assert.deepEqual(findForbidden("Claude's change, ported from ui\\src", r), ["ui\\", "ported", "Claude"]);
  assert.deepEqual(findForbidden("This is supported now", r), []); // "ported" only at a word start
  assert.deepEqual(findForbidden("Reagent levels fixed", r), []); // "agent" only at a word start
  assert.deepEqual(findForbidden("Two agents reviewed it", r), ["agent"]);
  const label = outwardRules({ outward: { forbid: ["AI", "Claude"] } });
  assert.deepEqual(findForbidden("**AI Generated Summary**\n\nApprovers see who is waiting.", label), []);
  assert.deepEqual(findForbidden("AI Generated Summary\nAI wrote this", label), ["AI"]);
});

test("inputText gathers every string in a tool call's input", () => {
  assert.equal(inputText({ a: "x", b: [{ c: "y" }, 3], d: null }), "x\ny");
});

function hook(event, project) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-out-"));
  try {
    fs.mkdirSync(path.join(ws, ".claude"));
    if (project) fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify(project));
    const r = spawnSync("node", [HOOK], { input: JSON.stringify({ hook_event_name: "PreToolUse", cwd: ws, ...event }), encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: ws } });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput : null;
  } finally { fs.rmSync(ws, { recursive: true, force: true }); }
}

test("outward-wording hook: refuses a ticket comment with a forbidden word, on any server name", () => {
  const bad = { tool_name: "mcp__atlassian-webco__addCommentToJiraIssue", tool_input: { issueIdOrKey: "JJ4784-1", commentBody: "AI Generated Summary\n\nPorted from the draft." } };
  const out = hook(bad, WQ);
  assert.equal(out.permissionDecision, "deny");
  assert.match(out.permissionDecisionReason, /"draft", "ported"/);
  assert.equal(hook({ ...bad, tool_name: "mcp__atlassian__editJiraIssue", tool_input: { fields: { description: "the draft" } } }, WQ).permissionDecision, "deny");
});

test("outward-wording hook: clean text, reads, other tools and workspaces with no list all pass", () => {
  const clean = { tool_name: "mcp__atlassian__addCommentToJiraIssue", tool_input: { commentBody: "AI Generated Summary\n\nApprovers now see who is waiting on them." } };
  assert.equal(hook(clean, WQ), null);
  assert.equal(hook({ tool_name: "mcp__atlassian__getJiraIssue", tool_input: { issueIdOrKey: "the draft" } }, WQ), null);
  assert.equal(hook({ ...clean, tool_input: { commentBody: "the draft" } }, { name: "no list" }), null);
  assert.equal(hook({ ...clean, tool_input: { commentBody: "the draft" } }, null), null);
  // SPB-108 round 3: any Jira write gets the wording check, so a longer write name such as createJiraIssueLink does too
  assert.equal(hook({ tool_name: "mcp__atlassian__createJiraIssueLink", tool_input: { comment: "the draft" } }, WQ).permissionDecision, "deny");
  // a non-Jira, non-Atlassian-write tool still passes
  assert.equal(hook({ tool_name: "mcp__atlassian__getConfluencePage", tool_input: { q: "the draft" } }, WQ), null);
});

test("outward-wording hook: a project file that doesn't parse refuses the write", () => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-out-"));
  try {
    fs.mkdirSync(path.join(ws, ".claude"));
    fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), "{ \"outward\": { \"forbid\": [\"draft\"] }, }");
    const r = spawnSync("node", [HOOK], { input: JSON.stringify({ hook_event_name: "PreToolUse", cwd: ws, tool_name: "mcp__atlassian__addCommentToJiraIssue", tool_input: { commentBody: "fine" } }), encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: ws } });
    const out = JSON.parse(r.stdout).hookSpecificOutput;
    assert.equal(out.permissionDecision, "deny");
    assert.match(out.permissionDecisionReason, /doesn't parse/);
  } finally { fs.rmSync(ws, { recursive: true, force: true }); }
});

// SPB-108: jira.postComments false means Claude never comments on the board
const NO_POST = { jira: { site: "example.atlassian.net", project: "JJ", postComments: false } };
const comment = (server = "atlassian") => ({ tool_name: `mcp__${server}__addCommentToJiraIssue`, tool_input: { issueIdOrKey: "JJ-1", commentBody: "AI Generated Summary\n\nApprovers now see who is waiting." } });

test("jira.postComments: read by the settings reader, default true, a non-boolean is a problem", async () => {
  const S = await import("../lib/settings.mjs");
  assert.equal(S.normalize({}, null).jira.postComments, true);
  assert.equal(S.normalize(NO_POST, null).jira.postComments, false);
  const odd = S.normalize({ jira: { postComments: "false" } }, null);
  assert.match(odd.problems.join("\n"), /jira\.postComments .* must be true or false/);
  const readme = fs.readFileSync(path.join(ROOT, "README.md"), "utf8");
  assert.match(readme, /^\| `jira\.postComments` \| `true` \| `false`: Claude never comments on the board/m);
});

test("jira.postComments false: a Jira comment is refused by the hook, on any server name, even with clean text", () => {
  for (const server of ["atlassian", "atlassian-webco"]) {
    const out = hook(comment(server), NO_POST);
    assert.equal(out.permissionDecision, "deny", server);
    assert.match(out.permissionDecisionReason, /jira\.postComments is false/);
    assert.match(out.permissionDecisionReason, /fenced block to paste/);
  }
  // any value but true counts as false, so a mistyped one can't let a comment through
  for (const v of ["false", 0, "no"]) assert.equal(hook(comment(), { jira: { postComments: v } }).permissionDecision, "deny", JSON.stringify(v));
});

test("jira.postComments false: reads (next-task, the Project Manager) still pass; true, unset or null lets a clean comment through", () => {
  for (const t of ["getJiraIssue", "searchJiraIssuesUsingJql", "getAccessibleAtlassianResources", "getVisibleJiraProjects"])
    assert.equal(hook({ tool_name: `mcp__atlassian__${t}`, tool_input: { issueIdOrKey: "JJ-1", jql: "project = JJ" } }, NO_POST), null, t);
  assert.equal(hook(comment(), { jira: { postComments: true } }), null);
  assert.equal(hook(comment(), { jira: { site: "x" } }), null);
  assert.equal(hook(comment(), { jira: { postComments: null } }), null);
  assert.equal(hook(comment(), null), null); // not a suite workspace
  // with it true, outward.forbid still applies to the comment
  assert.equal(hook({ ...comment(), tool_input: { commentBody: "the draft" } }, { ...WQ, jira: { postComments: true } }).permissionDecision, "deny");
});

// SPB-108 review round 2
test("jira.postComments: a value that isn't true or false is read as false and the problem says so; null is the default", async () => {
  const S = await import("../lib/settings.mjs");
  for (const v of ["false", "true", 0, "no", {}]) {
    const s = S.normalize({ jira: { postComments: v } }, null);
    assert.equal(s.jira.postComments, false, JSON.stringify(v));
    assert.ok(s.problems.some((p) => p.includes(`jira.postComments in .claude/mendix-project.json must be true or false; ${JSON.stringify(v)} is treated as false`)), s.problems.join("\n"));
    assert.equal(hook(comment(), { jira: { postComments: v } }).permissionDecision, "deny", JSON.stringify(v));
  }
  assert.equal(S.normalize({ jira: { postComments: null } }, null).jira.postComments, true);
});

test("jira.postComments false: any server's Jira comment tool is refused; a read-named one is not", () => {
  for (const t of ["mcp__jira__jira_add_comment", "mcp__jira__add_comment", "mcp__claude_ai_Atlassian__addCommentToJiraIssue", "mcp__x__postJIRAComment", "mcp__x__comment_on_jira_issue"])
    assert.equal(hook({ tool_name: t, tool_input: { issue: "JJ-1", body: "hi" } }, NO_POST)?.permissionDecision, "deny", t);
  for (const t of ["mcp__atlassian__getJiraIssueComments", "mcp__jira__jira_get_comments", "mcp__jira__list_comments", "mcp__jira__search_issues"])
    assert.equal(hook({ tool_name: t, tool_input: { issue: "JJ-1" } }, NO_POST), null, t);
  // not an MCP tool: left alone
  assert.equal(hook({ tool_name: "JiraComment", tool_input: {} }, NO_POST), null);
});

test("jira.postComments false: an edit or transition carrying a comment is refused; without one, and worklogs, pass", () => {
  const w = (name, input) => hook({ tool_name: `mcp__atlassian__${name}`, tool_input: { issueIdOrKey: "JJ-1", ...input } }, NO_POST);
  assert.equal(w("editJiraIssue", { fields: {}, update: { comment: [{ add: { body: "hi" } }] } }).permissionDecision, "deny");
  assert.equal(w("transitionJiraIssue", { transition: { id: "1" }, update: { comment: [{ add: { body: "hi" } }] } }).permissionDecision, "deny");
  assert.equal(w("transitionJiraIssue", { transition: { id: "1" }, fields: { comment: "hi" } }).permissionDecision, "deny");
  assert.equal(w("editJiraIssue", { comment: "hi" }).permissionDecision, "deny");
  assert.equal(w("editJiraIssue", { fields: { summary: "New title" } }), null);
  assert.equal(w("transitionJiraIssue", { transition: { id: "1" }, update: { comment: [] } }), null);
  assert.equal(w("addWorklogToJiraIssue", { timeSpent: "1h", comment: "work" }), null, "worklogs stay allowed");
  assert.equal(w("createJiraIssue", { fields: { summary: "x" } }), null);
});

test("with jira.postComments true, another server's Jira comment tool still gets the wording check", () => {
  const out = hook({ tool_name: "mcp__jira__jira_add_comment", tool_input: { body: "Ported from the draft" } }, { ...WQ, jira: { postComments: true } });
  assert.equal(out.permissionDecision, "deny");
  assert.match(out.permissionDecisionReason, /"draft", "ported"/);
  assert.equal(hook({ tool_name: "mcp__jira__jira_add_comment", tool_input: { body: "fine" } }, { ...WQ, jira: { postComments: true } }), null);
});

test("hooks.json sends every MCP tool with jira in its name to outward-wording.mjs (reads exit there), and nothing else new", () => {
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, "hooks", "hooks.json"), "utf8"));
  const matcher = cfg.hooks.PreToolUse.find((e) => e.hooks.some((h) => h.command.includes("outward-wording.mjs"))).matcher;
  // whether Claude Code tests the matcher unanchored or anchored, the same tools reach the hook
  for (const re of [new RegExp(matcher), new RegExp(`^(?:${matcher})$`)]) {
    for (const t of ["mcp__jira__jira_add_comment", "mcp__jira__add_comment", "mcp__x__postJIRAComment", "mcp__x__comment_on_jira_issue",
      "mcp__mcp-atlassian__jira_transition_issue", "mcp__mcp-atlassian__jira_update_issue", "mcp__atlassian__getJiraIssue",
      "mcp__atlassian__addCommentToJiraIssue", "mcp__atlassian__updateConfluencePage"]) assert.ok(re.test(t), `${re}: ${t}`);
    for (const t of ["mcp__atlassian__getConfluencePage", "mcp__slack__post_comment", "mcp__mendix__pg_patch_page", "Bash"]) assert.ok(!re.test(t), `${re}: ${t}`);
  }
});

// SPB-108 review round 3
test("jira.postComments false: a comment anywhere in a Jira write's input is refused, JSON text and any case included", () => {
  const w = (tool, input) => hook({ tool_name: tool, tool_input: { issueIdOrKey: "JJ-1", ...input } }, NO_POST)?.permissionDecision ?? "allow";
  assert.equal(w("mcp__atlassian__editJiraIssue", { update: JSON.stringify({ comment: [{ add: { body: "hi" } }] }) }), "deny", "update as JSON text");
  assert.equal(w("mcp__atlassian__editJiraIssue", { fields: JSON.stringify({ comment: "hi" }) }), "deny", "fields as JSON text");
  assert.equal(w("mcp__atlassian__editJiraIssue", { fields: { Comment: "hi" } }), "deny", "fields.Comment");
  assert.equal(w("mcp__mcp-atlassian__jira_transition_issue", { transition_id: "31", comment: "hi" }), "deny", "sooperset transition");
  assert.equal(w("mcp__mcp-atlassian__jira_update_issue", { fields: { comment: "hi" } }), "deny", "sooperset update");
  assert.equal(w("mcp__mcp-atlassian__jira_update_issue", { additional_fields: "{\"a\": {\"b\": {\"commentBody\": \"hi\"}}}" }), "deny", "deep, in JSON text");
  // no comment: allowed; a worklog with a comment: allowed
  assert.equal(w("mcp__mcp-atlassian__jira_update_issue", { fields: { summary: "New title" } }), "allow");
  assert.equal(w("mcp__atlassian__editJiraIssue", { fields: "{\"summary\": \"x\"}" }), "allow");
  assert.equal(w("mcp__atlassian__editJiraIssue", { update: { comment: [] } }), "allow");
  assert.equal(w("mcp__atlassian__addWorklogToJiraIssue", { timeSpent: "1h", comment: "work" }), "allow");
  assert.equal(w("mcp__mcp-atlassian__jira_add_worklog", { time_spent: "1h", comment: "work" }), "allow");
});

test("Jira reads are told apart by their leading verb, and skip both checks", () => {
  for (const t of ["jira_view_comments", "jira_show_comment", "jira_retrieve_comments", "download_comment_attachments",
    "jira_get_comment_update_history", "getJiraIssueComments", "jira_get_issue", "searchJiraIssuesUsingJql"]) {
    // a read with a comment-looking input and a forbidden word passes, even with postComments false and a wording list
    const out = hook({ tool_name: `mcp__jira__${t}`, tool_input: { comment: "the draft", jql: "text ~ draft" } }, { ...WQ, ...NO_POST });
    assert.equal(out, null, t);
  }
  for (const t of ["jira_comments", "jira_add_comment", "jira_update_comment", "post_jira_comment"])
    assert.equal(hook({ tool_name: `mcp__jira__${t}`, tool_input: { body: "hi" } }, NO_POST)?.permissionDecision, "deny", t);
  // the wording check runs on a Jira write from any server
  assert.equal(hook({ tool_name: "mcp__mcp-atlassian__jira_create_issue", tool_input: { summary: "the draft" } }, WQ).permissionDecision, "deny");
});

test("release-manager hands over the text to paste and makes no Jira write when jira.postComments is false", () => {
  const md = fs.readFileSync(path.join(ROOT, "skills", "release-manager", "SKILL.md"), "utf8").replace(/\s+/g, " ");
  assert.match(md, /and `jira\.postComments` not `false`: add it as a comment/);
  assert.match(md, /Without one, or with `jira\.postComments: false`: give him the approved text in a fenced block to paste/);
  assert.match(md, /Make no Jira write at all/);
});

test("hooks.json sends the Atlassian write tools to outward-wording.mjs", () => {
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, "hooks", "hooks.json"), "utf8"));
  const entry = cfg.hooks.PreToolUse.find((e) => e.hooks.some((h) => h.command.includes("outward-wording.mjs")));
  assert.ok(entry);
  const re = new RegExp(entry.matcher); // Claude Code tests a regex matcher unanchored
  for (const t of ["mcp__atlassian__addCommentToJiraIssue", "mcp__atlassian-webco__createJiraIssue", "mcp__atlassian__updateConfluencePage"]) assert.ok(re.test(t), t);
  for (const t of ["mcp__atlassian__getConfluencePage", "mcp__mendix__pg_patch_page", "Bash"]) assert.ok(!re.test(t), t);
});

function repo() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "mx-keys-"));
  const git = (...a) => execFileSync("git", ["-C", d, ...a], { encoding: "utf8" }).trim();
  git("init", "-q", "-b", "main");
  git("config", "user.email", "t@example.com");
  git("config", "user.name", "Test");
  let n = 0;
  const commit = (msg) => { fs.writeFileSync(path.join(d, `f${n++}.txt`), msg); git("add", "-A"); git("commit", "-q", "-m", msg); };
  commit("init");
  return { d, git, commit, done: () => fs.rmSync(d, { recursive: true, force: true }) };
}
const keys = (d, ...a) => spawnSync("node", [KEYS, "--checkout", d, ...a], { encoding: "utf8" });

test("commit-keys: every commit on the ticket branch carries the key", () => {
  const r = repo();
  try {
    r.git("switch", "-q", "-c", "ticket/TT-671");
    r.commit("TT-671 Approvers see who is waiting");
    r.commit("Changes\n\nfor TT-671");
    const out = keys(r.d, "--key", "TT-671");
    assert.equal(out.status, 0, out.stdout + out.stderr);
    assert.match(out.stdout, /all 2 commit\(s\) .* carry TT-671/);
    assert.match(out.stdout, /key not at the start/);
  } finally { r.done(); }
});

test("commit-keys: a commit missing the key is listed and exits 1; TT-6710 doesn't count as TT-671", () => {
  const r = repo();
  try {
    r.git("switch", "-q", "-c", "ticket/TT-671");
    r.commit("TT-671 first");
    r.commit("fix");
    r.commit("TT-6710 other ticket");
    const out = keys(r.d, "--key", "TT-671");
    assert.equal(out.status, 1, out.stdout);
    assert.match(out.stdout, /MISSING \w+ fix/);
    assert.match(out.stdout, /MISSING \w+ TT-6710 other ticket/);
    assert.match(out.stdout, /2 of 3 commit\(s\)/);
  } finally { r.done(); }
});

test("commit-keys: no commits yet passes; on the base branch or outside git it can't tell", () => {
  const r = repo();
  try {
    assert.equal(keys(r.d, "--key", "TT-1").status, 2); // on main itself
    r.git("switch", "-q", "-c", "ticket/TT-1");
    const none = keys(r.d, "--key", "TT-1");
    assert.equal(none.status, 0);
    assert.match(none.stdout, /no commits/);
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "mx-nogit-"));
    try { assert.equal(keys(outside, "--key", "TT-1").status, 2); } finally { fs.rmSync(outside, { recursive: true, force: true }); }
    assert.equal(spawnSync("node", [KEYS], { encoding: "utf8" }).status, 2);
  } finally { r.done(); }
});
