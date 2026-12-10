// PreToolUse: refuses a write to the ticket system (a Jira comment, issue or worklog; a Confluence page or
// comment) whose text holds a word the project forbids in outward-facing text (outward.forbid in
// .claude/mendix-project.json; hooks/outward.mjs). Reads go through untouched, and a workspace with no list
// passes everything. Registered in hooks.json on Atlassian write tools, whatever the server is named.
// It also refuses every Jira comment write in a project that sets jira.postComments to false (SPB-108): Gate 6 then
// hands over its summary to paste. A comment write is addCommentToJiraIssue; any tool whose name, server name
// included, has both "jira" and "comment" in it (any case) and isn't a read (get, list, search, read, fetch, find,
// lookup, query); and editJiraIssue or transitionJiraIssue whose input carries a comment (update.comment, fields.comment or comment).
// settings.mjs reads a value that isn't true or false as false, so a mistyped "false" can't let a comment
// through. Worklogs, other writes and every read are left to the wording check.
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
// Any server's Jira comment tool, by name; a read is one whose name has a read verb and no write verb, as words
// (camelCase or snake_case): getJiraIssueComments and jira_get_comments are reads, jira_add_comment is not.
const JIRA_COMMENT = /jira.*comment|comment.*jira/i;
const READS = new Set(["get", "list", "search", "read", "fetch", "find", "lookup", "query"]);
const WRITE_VERBS = new Set(["add", "create", "post", "update", "edit", "delete", "remove", "set", "put", "reply"]);
const words = (name) => name.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const isRead = (name) => { const w = words(name); return w.some((x) => READS.has(x)) && !w.some((x) => WRITE_VERBS.has(x)); };
function isCommentWrite(tool, input) {
  const name = String(tool || "").split("__").pop();
  if (!String(tool || "").startsWith("mcp__")) return false;
  if (name === "addCommentToJiraIssue") return true;
  // the server's name counts too: a server called jira with an add_comment tool is a Jira comment tool
  if (JIRA_COMMENT.test(String(tool).slice(5)) && !isRead(name)) return true;
  if (name === "editJiraIssue" || name === "transitionJiraIssue") {
    const i = input && typeof input === "object" ? input : {};
    const has = (v) => v !== undefined && v !== null && !(Array.isArray(v) && !v.length) && v !== "";
    return has(i.update?.comment) || has(i.fields?.comment) || has(i.comment);
  }
  return false;
}

const event = readEvent();
const tool = String(event?.tool_name || "");
if (!event || !(WRITES.test(tool) || isCommentWrite(tool, event.tool_input))) process.exit(0);
const dir = projectDir(event);
const project = loadProject(dir);
// a project file that is there but doesn't parse could hold limits: refuse rather than post unchecked
if (!project && fs.existsSync(path.join(dir, ".claude", "mendix-project.json")))
  deny("BLOCKED: .claude/mendix-project.json doesn't parse, so this project's outward-wording limits can't be checked. Fix the file, then post.");
if (project && project.jira?.postComments === false && isCommentWrite(tool, event.tool_input))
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
