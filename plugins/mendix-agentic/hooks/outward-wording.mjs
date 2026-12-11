// PreToolUse: refuses a write to the ticket system (a Jira comment, issue or worklog; a Confluence page or
// comment) whose text holds a word the project forbids in outward-facing text (outward.forbid in
// .claude/mendix-project.json; hooks/outward.mjs). Reads go through untouched, and a workspace with no list
// passes everything. Registered in hooks.json on Atlassian write tools and on any MCP tool with "jira" in its name,
// whatever the server is named; a Jira read (by its leading verb, below) exits at once, wording check included.
// It also refuses every Jira comment write in a project that sets jira.postComments to false (SPB-108): Gate 6 then
// hands over its summary to paste. A comment write is a Jira write (a "jira" tool that isn't a read) whose name has
// "comment" in it, or whose input carries a comment anywhere (any key matching /comment/i, at any depth, JSON text
// included), so an issue edit or transition that adds a comment is refused too. Worklogs are not refused.
// settings.mjs reads a value that isn't true or false as false, so a mistyped "false" can't let a comment
// through. Worklogs and other writes are left to the wording check.
import fs from "node:fs";
import path from "node:path";
import { readEvent, projectDir, loadProject } from "./lib.mjs";
import { outwardRules, findForbidden, inputText } from "./outward.mjs";

// The write tools of the Atlassian connector (the hooks.json matcher sends only these, this re-checks).
const WRITES = /__(addCommentToJiraIssue|createJiraIssue|editJiraIssue|addWorklogToJiraIssue|transitionJiraIssue|createConfluencePage|updateConfluencePage|createConfluenceFooterComment|createConfluenceInlineComment)$/;

const deny = (reason) => {
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason } }));
  process.exit(0);
};
// A Jira tool is an MCP tool with "jira" in its name, server name included (any case). It is a read when the
// leading verb of its own name, after a product word (jira, atlassian, confluence), is a read verb, as words in
// camelCase or snake_case: getJiraIssueComments, jira_get_comments, jira_get_comment_update_history and
// download_comment_attachments are reads; jira_add_comment and jira_comments are not.
const READS = new Set(["get", "list", "search", "read", "fetch", "find", "lookup", "query", "view", "show", "retrieve", "download"]);
const PRODUCT = new Set(["jira", "atlassian", "confluence"]);
const words = (name) => name.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const isRead = (name) => READS.has(words(name).find((w) => !PRODUCT.has(w)));
const present = (v) => v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && !v.length);
// whether the input carries a comment anywhere: a key matching /comment/i with a value, at any depth, including in
// string values that parse as JSON (an update or fields block passed as text)
function carriesComment(v, depth = 0) {
  if (depth > 32 || v === null || v === undefined) return false;
  if (typeof v === "string") {
    const t = v.trim();
    if (!/^[[{]/.test(t)) return false;
    try { return carriesComment(JSON.parse(t), depth + 1); } catch { return false; }
  }
  if (Array.isArray(v)) return v.some((x) => carriesComment(x, depth + 1));
  if (typeof v === "object") return Object.entries(v).some(([k, x]) => (/comment/i.test(k) && present(x)) || carriesComment(x, depth + 1));
  return false;
}

const event = readEvent();
const tool = String(event?.tool_name || "");
const name = tool.split("__").pop();
const jiraWrite = tool.startsWith("mcp__") && /jira/i.test(tool.slice(5)) && !isRead(name);
// a Jira comment write: by its name, or any Jira write whose input carries a comment. Worklogs are left alone, even
// with a comment on the worklog.
const commentWrite = jiraWrite && !/worklog/i.test(name) && (/comment/i.test(name) || carriesComment(event?.tool_input));
// reads, and every other tool, go through without the wording check
if (!event || !(WRITES.test(tool) || jiraWrite)) process.exit(0);
const dir = projectDir(event);
const project = loadProject(dir);
// a project file that is there but doesn't parse could hold limits: refuse rather than post unchecked
if (!project && fs.existsSync(path.join(dir, ".claude", "mendix-project.json")))
  deny("BLOCKED: .claude/mendix-project.json doesn't parse, so this project's outward-wording limits can't be checked. Fix the file, then post.");
if (project && project.jira?.postComments === false && commentWrite)
  deny("BLOCKED: this project doesn't let Claude comment on its Jira board (jira.postComments is false in .claude/mendix-project.json). " +
    "Give Josh the approved text in a fenced block to paste himself instead; don't post it another way.");
const rules = outwardRules(project);
if (!rules.forbid.length) process.exit(0);
const found = findForbidden(inputText(event.tool_input || {}), rules);
if (!found.length) process.exit(0);
process.stdout.write(JSON.stringify({
  hookSpecificOutput: {
    hookEventName: "PreToolUse",
    permissionDecision: "deny",
    permissionDecisionReason:
      `BLOCKED: this would go outside the workspace with ${found.map((w) => `"${w}"`).join(", ")} in it, which this project's ` +
      `outward-wording limits forbid (outward.forbid in .claude/mendix-project.json). Rewrite the text without ` +
      `${found.length > 1 ? "them" : "it"}, describing changes as made in the app, and show Josh the new text before posting. ` +
      `Only the required "${rules.label}" line is exempt.`,
  },
}));
process.exit(0);
