// Part of pre-write.mjs; runs on its own too, for the tests. Applies inside a model-builder subagent only:
// outside a builder (the main session, other agents) it says nothing.
//
// - A Studio Pro write to a document that is not in the build brief is refused. The brief is
//   .claude/state/build-brief.json, which the Developer writes with
//   skills/developer/scripts/build-brief.mjs before it launches builders. No brief, or one
//   older than BRIEF_MAX_HOURS (left behind by a build that ended early), is refused too.
// - A shell command that would change the brief or reach Studio Pro around the hooks is refused
//   in its ordinary forms: build-brief.mjs set/add/clear, writing build-brief.json, mcp-call.mjs,
//   the write probes, the suite's MCP client, or a direct call to an /mcp URL. This stops a
//   builder that means well from widening its own scope; it is not a sandbox.
//
// scope(event) → { decision: "deny", reason } or null.
import fs from "node:fs";
import path from "node:path";
import { readEvent, projectDir, loadProject, stateDir, documentsWritten, docKey, answer, isMain, handlerWrites, SHELL_TOOLS, MCP_PREFIX } from "./lib.mjs";

const BRIEF_MAX_HOURS = 12;

export function scope(event) {
  const agentType = String(event.agent_type || "");
  if (!/(^|:)model-builder$/.test(agentType)) return null;
  const dir = projectDir(event);
  const project = loadProject(dir);
  if (!project) return null;
  const deny = (reason) => ({ decision: "deny", reason });

  const toolName = String(event.tool_name || "");
  if (SHELL_TOOLS.has(toolName)) {
    const cmd = String((event.tool_input && event.tool_input.command) || "");
    const changesBrief = /build-brief(\.mjs)?["']?\s+(set|add|clear)\b/i.test(cmd) ||
      (/build-brie/i.test(cmd) && /(>|\b(Set-Content|Out-File|Add-Content|Copy-Item|Move-Item|Remove-Item|cp|mv|rm|del|tee|sed\s+-i|writeFileSync|unlinkSync)\b)/i.test(cmd));
    const callsStudioPro = /mcp-call|probe-writes|probe-grid-styling|lib[\/\\]mcp(\.mjs)?|https?:\/\/[^\s"'/]+\/mcp\b/i.test(cmd);
    if (changesBrief || callsStudioPro) {
      return deny("A builder may not change its brief or call Studio Pro from the shell: writes go through the mendix tools, inside the brief. If the segment needs more, report it to the parent.");
    }
    return null;
  }

  // a job behind execute_handler that doesn't count as a change on this version (lib/handlers.mjs) needs no brief
  if (toolName === `${MCP_PREFIX}execute_handler` && !handlerWrites(event.tool_input && event.tool_input.name, project.studioProVersion)) return null;
  const docs = documentsWritten(toolName, event.tool_input);
  if (!docs.length) return null; // write_file and other non-document writes: the other parts cover them

  let brief = null;
  try { brief = JSON.parse(fs.readFileSync(path.join(stateDir(dir), "build-brief.json"), "utf8")); } catch {}
  if (!brief || !Array.isArray(brief.documents)) {
    return deny("No build brief: a builder may write only the documents its brief lists, and none is recorded (.claude/state/build-brief.json). Stop and report this to the parent.");
  }
  const age = Date.now() - Date.parse(brief.at || 0);
  if (!(age >= 0 && age < BRIEF_MAX_HOURS * 3600000)) {
    return deny(`The build brief is from ${brief.at || "an unknown time"}, older than ${BRIEF_MAX_HOURS} hours: probably left by an earlier build. Stop and report this to the parent, which sets a fresh one.`);
  }
  const allowed = new Set(brief.documents.map(docKey));
  const outside = docs.filter((d) => !allowed.has(docKey(d.name)));
  if (outside.length) {
    return deny(`${outside.map((d) => d.name).join(", ")} ${outside.length > 1 ? "are" : "is"} not in your brief (${brief.documents.join(", ")}). Don't write it: report it as a deviation, with why the segment needs it, and let the parent decide.`);
  }
  return null;
}

if (isMain(import.meta.url)) {
  const event = readEvent();
  if (event) answer(projectDir(event), event, scope(event));
  process.exit(0);
}
