// PreToolUse on Studio Pro write tools. Inside a model-builder subagent, a write to a document
// that is not in the build brief is refused. The brief is .claude/state/build-brief.json, which
// Gate 4 writes with skills/gate-4-build/scripts/build-brief.mjs before it launches builders.
// Outside a builder (the main session, other agents) this does nothing.
// No brief file while a builder runs: refused too, so a builder can't run unbounded.
import fs from "node:fs";
import path from "node:path";
import { readEvent, projectDir, loadProject, stateDir, documentsWritten, docKey, reply, recordRefused } from "./lib.mjs";

const event = readEvent();
if (!event) process.exit(0);
const agentType = String(event.agent_type || "");
if (!/(^|:)model-builder$/.test(agentType)) process.exit(0);
const dir = projectDir(event);
if (!loadProject(dir)) process.exit(0);

const deny = (reason) => {
  recordRefused(dir, event.tool_use_id);
  reply({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason } });
};

const docs = documentsWritten(String(event.tool_name || ""), event.tool_input);
if (!docs.length) process.exit(0); // write_file and other non-document writes: the other hooks cover them

let brief = null;
try { brief = JSON.parse(fs.readFileSync(path.join(stateDir(dir), "build-brief.json"), "utf8")); } catch {}
if (!brief || !Array.isArray(brief.documents)) {
  deny("No build brief: a builder may write only the documents its brief lists, and none is recorded (.claude/state/build-brief.json). Stop and report this to the parent.");
  process.exit(0);
}
const allowed = new Set(brief.documents.map(docKey));
const outside = docs.filter((d) => !allowed.has(docKey(d.name)));
if (outside.length) {
  deny(`${outside.map((d) => d.name).join(", ")} ${outside.length > 1 ? "are" : "is"} not in your brief (${brief.documents.join(", ")}). Don't write it: report it as a deviation, with why the segment needs it, and let the parent decide.`);
}
process.exit(0);
