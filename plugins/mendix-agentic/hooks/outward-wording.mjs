// PreToolUse: refuses a write to the ticket system (a Jira comment, issue or worklog; a Confluence page or
// comment) whose text holds a word the project forbids in outward-facing text (outward.forbid in
// .claude/mendix-project.json; hooks/outward.mjs). Reads go through untouched, and a workspace with no list
// passes everything. Registered in hooks.json on Atlassian write tools, whatever the server is named.
// It also refuses every Jira comment (addCommentToJiraIssue) in a project that sets jira.postComments to false
// (SPB-108): Gate 6 then hands over its summary to paste. Any value there other than true counts as false, so a
// mistyped "false" can't let a comment through. Other writes and every read are left to the checks above.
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
const event = readEvent();
if (!event || !WRITES.test(String(event.tool_name || ""))) process.exit(0);
const dir = projectDir(event);
const project = loadProject(dir);
// a project file that is there but doesn't parse could hold limits: refuse rather than post unchecked
if (!project && fs.existsSync(path.join(dir, ".claude", "mendix-project.json")))
  deny("BLOCKED: .claude/mendix-project.json doesn't parse, so this project's outward-wording limits can't be checked. Fix the file, then post.");
const postComments = project ? project.raw?.jira?.postComments : undefined;
if (/__addCommentToJiraIssue$/.test(String(event.tool_name)) && postComments !== undefined && postComments !== null && postComments !== true)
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
