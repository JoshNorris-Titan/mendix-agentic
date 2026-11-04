// PreToolUse inside a model-builder subagent. Outside a builder (the main session, other
// agents) this does nothing.
//
// - A Studio Pro write to a document that is not in the build brief is refused. The brief is
//   .claude/state/build-brief.json, which Gate 4 writes with
//   skills/gate-4-build/scripts/build-brief.mjs before it launches builders. No brief, or one
//   older than BRIEF_MAX_HOURS (left behind by a build that ended early), is refused too.
// - A shell command that would change the brief or reach Studio Pro around the hooks is refused:
//   build-brief.mjs, mcp-call.mjs, the write probes, or a direct call to a localhost /mcp URL.
import fs from "node:fs";
import path from "node:path";
import { readEvent, projectDir, loadProject, stateDir, documentsWritten, docKey, reply, recordRefused } from "./lib.mjs";

const BRIEF_MAX_HOURS = 12;

const event = readEvent();
if (!event) process.exit(0);
const agentType = String(event.agent_type || "");
if (!/(^|:)model-builder$/.test(agentType)) process.exit(0);
const dir = projectDir(event);
if (!loadProject(dir)) process.exit(0);

const deny = (reason) => {
  recordRefused(dir, event.tool_use_id);
  reply({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason } });
  process.exit(0);
};

const toolName = String(event.tool_name || "");
if (toolName === "Bash" || toolName === "PowerShell") {
  const cmd = String((event.tool_input && event.tool_input.command) || "");
  if (/build-brief(\.mjs)?\b|mcp-call(\.mjs)?\b|probe-writes(\.mjs)?\b|probe-grid-styling(\.mjs)?\b|localhost:\d+\/mcp|127\.0\.0\.1:\d+\/mcp/i.test(cmd)) {
    deny("A builder may not change its brief or call Studio Pro from the shell: writes go through the mendix tools, inside the brief. If the segment needs more, report it to the parent.");
  }
  process.exit(0);
}

const docs = documentsWritten(toolName, event.tool_input);
if (!docs.length) process.exit(0); // write_file and other non-document writes: the other hooks cover them

let brief = null;
try { brief = JSON.parse(fs.readFileSync(path.join(stateDir(dir), "build-brief.json"), "utf8")); } catch {}
if (!brief || !Array.isArray(brief.documents)) {
  deny("No build brief: a builder may write only the documents its brief lists, and none is recorded (.claude/state/build-brief.json). Stop and report this to the parent.");
}
const age = Date.now() - Date.parse(brief.at || 0);
if (!(age >= 0 && age < BRIEF_MAX_HOURS * 3600000)) {
  deny(`The build brief is from ${brief.at || "an unknown time"}, older than ${BRIEF_MAX_HOURS} hours: probably left by an earlier build. Stop and report this to the parent, which sets a fresh one.`);
}
const allowed = new Set(brief.documents.map(docKey));
const outside = docs.filter((d) => !allowed.has(docKey(d.name)));
if (outside.length) {
  deny(`${outside.map((d) => d.name).join(", ")} ${outside.length > 1 ? "are" : "is"} not in your brief (${brief.documents.join(", ")}). Don't write it: report it as a deviation, with why the segment needs it, and let the parent decide.`);
}
process.exit(0);
