// PreToolUse guard for Bash and PowerShell (SPB-240): Claude commits, pushes, pulls or changes branch in a Mendix
// checkout only through skills/version-control/scripts/vc.mjs, and only when Josh asked for it.
//   * A command that runs vc.mjs is refused unless Josh's latest message (his own typed words: not a tool result, a
//     reminder, a skill's text, a notice or an interruption) asks for that step. A question ("is it committed?") or a
//     "don't …" about the step is not asking.
//   * When it does, Josh still confirms the call (permissionDecision "ask"), every time. No setting loosens either.
//   * A hands-off run (MENDIX_AUTONOMOUS_RUN) or a subagent is refused: nobody asked them.
//   * Studio Pro's own version-control scripts (sp-merge.ps1, sp-commit.ps1) are refused outside a hands-off run:
//     run directly they would skip these checks.
import fs from "node:fs";
import { readEvent, reply } from "./lib.mjs";

// What asking for each step looks like, in one sentence of Josh's
const ASKS = {
  commit: /\b(commit|check\s*in)\b/i,
  push: /\bpush\b/i,
  pull: /\b(pull|update from (the )?(server|remote|team ?server|main))\b|\bget (the )?latest\b/i,
  switch: /\b(switch|check\s*out|checkout)\b/i,
  branch: /\b(new|create|make|start|open|cut)\b[^.!?\n]{0,30}\bbranch\b|\bbranch (off|from)\b/i,
};
const NEGATION = /\b(don'?t|do not|never|not yet|no need|without|hold off|wait)\b/i;
const WHAT = { commit: "commit and push", push: "push", pull: "pull", switch: "switch branch", branch: "create and publish a branch" };

function deny(reason) {
  reply({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: `BLOCKED: ${reason}` } });
  process.exit(0);
}

// Josh's latest message. An entry carrying `origin` counts only when it says a person typed it; older transcripts
// without `origin` fall back to skipping harness entries by shape.
function lastUserText(transcriptPath) {
  let lines;
  try { lines = fs.readFileSync(transcriptPath, "utf8").split("\n"); } catch { return null; }
  for (let i = lines.length - 1; i >= 0; i--) {
    let e;
    try { e = JSON.parse(lines[i]); } catch { continue; }
    if (e.type !== "user" || e.message?.role !== "user" || e.isSidechain) continue;
    if (e.origin ? e.origin.kind !== "human" : (e.isMeta || e.isCompactSummary || e.interruptedMessageId)) continue;
    const c = e.message.content;
    let text;
    if (typeof c === "string") text = c;
    else if (Array.isArray(c)) {
      if (c.some((b) => b && b.type === "tool_result")) continue;
      text = c.filter((b) => b && b.type === "text").map((b) => b.text).join("\n");
    } else continue;
    text = text.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, "").trim();
    if (!text || /^\[Request interrupted/.test(text) || /^<task-notification>/.test(text)) continue;
    return text;
  }
  return null;
}

// Whether the message asks for the step: some sentence names it, isn't a question, and doesn't negate it
function asksFor(text, step) {
  const sentences = text.match(/[^.!?\n]+[.!?]*/g) || [];
  return sentences.some((s) => {
    const m = ASKS[step].exec(s);
    if (!m) return false;
    if (/\?\s*$/.test(s)) return false;
    return !NEGATION.test(s.slice(0, m.index + m[0].length));
  });
}

const event = readEvent();
if (!event) process.exit(0);
const cmd = String(event.tool_input?.command ?? "");
const handsOff = !!process.env.MENDIX_AUTONOMOUS_RUN;
if (/sp-(merge|commit)\.ps1/i.test(cmd) && !handsOff) deny("Studio Pro's version-control scripts run only inside vc.mjs (or a hands-off run). When Josh asks for a commit, push, pull or branch change, use mendix-agentic:version-control.");
if (!/vc\.mjs/i.test(cmd)) process.exit(0);
if (handsOff) deny("a hands-off run doesn't use version-control; it commits through commit.mjs.");
if (event.agent_id || event.agent_type) deny("a subagent doesn't commit, push, pull or change branch; the main session does, when Josh asks.");
const steps = [...cmd.matchAll(/vc\.mjs["']?\s+(?:--workspace\s+(?:"[^"]*"|'[^']*'|\S+)\s+)?(\w+)/gi)].map((m) => m[1].toLowerCase());
if (!steps.length || steps.some((s) => !ASKS[s])) deny("the guard can't tell which version-control step this runs; call vc.mjs <commit|push|pull|switch|branch> directly, one step per command.");
const said = event.transcript_path ? lastUserText(event.transcript_path) : null;
if (said == null) deny("version control in the Mendix checkout runs only when Josh asks for it, and there is no message from him to read.");
const unasked = steps.filter((s) => !asksFor(said, s));
if (unasked.length) deny(`Josh's latest message doesn't ask to ${unasked.map((s) => WHAT[s]).join(" or ")}. Claude commits, pushes, pulls or changes branch in the Mendix checkout only when he says to; ask him.`);
reply({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "ask", permissionDecisionReason: `Josh asked for it: confirm to ${steps.map((s) => WHAT[s]).join(", then ")} in the Mendix checkout through version-control.` } });
process.exit(0);
