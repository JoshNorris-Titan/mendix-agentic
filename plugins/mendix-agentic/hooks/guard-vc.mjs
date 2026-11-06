// PreToolUse guard for Bash and PowerShell (SPB-240): Claude commits, pushes, pulls or changes branch in a Mendix
// checkout only through skills/version-control/scripts/vc.mjs, and only when Josh asked for it.
//   * A command that runs vc.mjs is refused unless Josh's latest message (his own typed words: not a tool result, a
//     reminder, a skill's text, a notice, an interruption or a shell command's output) asks for that step. A question,
//     a "don't …" or "I'll … myself/later" about it is not asking; a switch or a new branch needs the branch named.
//   * When it does, Josh still confirms the call (permissionDecision "ask"), and the guard issues a one-use pass
//     (lib/vc-pass.mjs) that vc.mjs requires: a command this guard never recognised gets no pass and does nothing.
//   * A hands-off run (MENDIX_AUTONOMOUS_RUN) or a subagent is refused: nobody asked them.
//   * Running Studio Pro's own version-control scripts (sp-merge.ps1, sp-commit.ps1) is refused outside a hands-off
//     run: run directly they would skip these checks.
import fs from "node:fs";
import { readEvent, reply } from "./lib.mjs";
import { clearPass, issuePass } from "../lib/vc-pass.mjs";

// What asking for each step looks like, in one sentence of Josh's (after NOT_ASKS phrases are taken out)
const ASKS = {
  commit: /\b(commit|check\s*in)\b/i,
  push: /\bpush\b/i,
  pull: /\b(pull|update from (the )?(server|remote|team ?server|main))\b|\bget (the )?latest\b/i,
  switch: /\b(switch|check\s*out|checkout)\b/i,
  branch: /\b(new|create|make|start|open|cut)\b[^.!?\n]{0,30}\bbranch\b|\bbranch (off|from)\b/i,
};
// Phrases that use the word for something else
const NOT_ASKS = /\bpull[- ]requests?\b|\bpush(ed|ing)? back\b|\bcheck(ed|ing)? out (the|this|that|these|those|my|your|his|her|our|a|an) (?!branch\b)\w+/gi;
const NEGATION = /\b(don'?t|do not|never|not yet|no need|without|hold off|wait)\b/i;
const NOT_NOW = /\b(myself|later|i'?ll|i will|i'?m going to|let me)\b/i;
const WHAT = { commit: "commit and push", push: "push", pull: "pull", switch: "switch branch", branch: "create and publish a branch" };

function deny(reason) {
  clearPass();
  reply({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: `BLOCKED: ${reason}` } });
  process.exit(0);
}

// Josh's latest message. An entry carrying `origin` counts only when it says a person typed it; older transcripts
// without `origin` fall back to skipping harness entries by shape. A shell command he ran at the prompt (!cmd) is his
// latest entry but asks for nothing: its input and output are cut out.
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
    if (/^\s*\[Request interrupted/.test(text) || /^\s*<task-notification>/.test(text)) continue;
    return text
      .replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, "")
      .replace(/<(bash-input|bash-stdout|bash-stderr|local-command-stdout|local-command-stderr|command-name|command-message|command-args)>[\s\S]*?<\/\1>/g, "")
      .trim();
  }
  return null;
}

// Whether the message asks for the step: some sentence names it, isn't a question, doesn't negate it or put it off,
// and for a branch change names the branch
function asksFor(text, step, name) {
  const sentences = text.match(/[^.!?\n]+[.!?]*/g) || [];
  // the branch, or its last part ("for JJ4784-12" names ticket/JJ4784-12)
  const tail = String(name ?? "").split("/").pop();
  const named = (s) => !name || s.toLowerCase().includes(String(name).toLowerCase()) || (tail.length >= 3 && s.toLowerCase().includes(tail.toLowerCase()));
  return sentences.some((raw) => {
    const s = raw.replace(NOT_ASKS, " ");
    const m = ASKS[step].exec(s);
    if (!m || /\?\s*$/.test(s) || NOT_NOW.test(s)) return false;
    if (NEGATION.test(s.slice(0, m.index + m[0].length))) return false;
    return step === "switch" || step === "branch" ? named(raw) : true;
  });
}

const event = readEvent();
if (!event) process.exit(0);
const cmd = String(event.tool_input?.command ?? "");
const handsOff = !!process.env.MENDIX_AUTONOMOUS_RUN;
// running Studio Pro's scripts (not reading or searching them)
const RUNS_SP = /(?:\b(?:powershell|pwsh)(?:\.exe)?\b[^|;&\n]*|(?:^|[;&|\n]\s*)&\s*["']?[^|;&\n]*|(?:^|[;&|\n]\s*)\.?[\\/]?["']?[^\s|;&]*)sp-(?:merge|commit)\.ps1/i;
if (RUNS_SP.test(cmd) && !handsOff) deny("Studio Pro's version-control scripts run only inside vc.mjs (or a hands-off run). When Josh asks for a commit, push, pull or branch change, use mendix-agentic:version-control.");
// running vc.mjs with node; anything else that merely names it (cat, grep) is left alone, and gets no pass
if (!/\bnode(?:\.exe)?["']?\s[^|;&\n]*vc\.mjs/i.test(cmd)) process.exit(0);
if (handsOff) deny("a hands-off run doesn't use version-control; it commits through commit.mjs.");
if (event.agent_id || event.agent_type) deny("a subagent doesn't commit, push, pull or change branch; the main session does, when Josh asks.");
const calls = [...cmd.matchAll(/vc\.mjs["']?\s+(?:["']?--workspace["']?\s+(?:"[^"]*"|'[^']*'|\S+)\s+)?["']?(\w+)["']?(?:\s+("[^"]*"|'[^']*'|[^\s;&|]+))?/gi)]
  .map((m) => ({ step: m[1].toLowerCase(), name: m[2] && !/^["']?-/.test(m[2]) ? m[2].replace(/^["']|["']$/g, "") : null }));
if (calls.length !== 1 || !ASKS[calls[0].step]) deny("the guard can't tell which version-control step this runs; call vc.mjs <commit|push|pull|switch|branch> directly, one step per command.");
const { step } = calls[0];
const name = step === "switch" || step === "branch" ? calls[0].name : null;
if ((step === "switch" || step === "branch") && !name) deny(`vc.mjs ${step} needs the branch name right after it.`);
const said = event.transcript_path ? lastUserText(event.transcript_path) : null;
if (said == null) deny("version control in the Mendix checkout runs only when Josh asks for it, and there is no message from him to read.");
if (!asksFor(said, step, name)) deny(`Josh's latest message doesn't ask to ${WHAT[step]}${name ? ` (${name})` : ""}. Claude commits, pushes, pulls or changes branch in the Mendix checkout only when he says to; ask him.`);
issuePass(step, name);
reply({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "ask", permissionDecisionReason: `Josh asked for it: confirm to ${WHAT[step]}${name ? ` (${name})` : ""} in the Mendix checkout through version-control.` } });
process.exit(0);
