// PreToolUse guard for Bash and PowerShell: Claude commits, pushes, pulls or changes branch in a Mendix
// checkout only through skills/version-control/scripts/vc.mjs.
//   * A commit (Studio Pro's Commit and Push), a push or a pull needs no ask: Claude does them when the work calls for
//     it, and Josh undoes one he didn't want (SPB-007 for commit, SPB-046 for push and pull). They still need the
//     guard's pass, so they run only through vc.mjs.
//   * A switch or new branch is refused unless Josh's latest message (his own typed words: not a tool
//     result, a reminder, a skill's text, a notice or a shell command's output) asks for that step: a request ("please
//     switch to main", "can you make a branch X?"), not a mention ("the switch failed"), a question about it, a "don't â€¦" or an "I'll â€¦
//     myself/later". A switch or new branch needs the branch named. A prompt he declined, or an interruption, since his
//     message means he hasn't asked.
//   * When it does, the guard issues a one-use pass (lib/vc-pass.mjs) that vc.mjs requires, so a command this guard
//     never recognised gets no pass and does nothing. Reading his words can't be exact, so: the pass belongs to the
//     workspace the command runs in; and one message allows each step once (lib/vc-pass.mjs). A commit, push or
//     pull's pass names no message, so it spends none of his asks. Text he pastes into his message reads as his own words.
//   * Combining: when the server has work the branch lacks and the branch has work the server lacks, Studio
//     Pro has to put them together. A commit or pull does that on its own (SPB-046); a commit pushes the result, a
//     pull never does (SPB-047). It's a
//     rebase (his work on top of the server's) unless his latest message is about version control and asks for
//     "merge", not "rebase" (a "don't", "not", "rather than" â€¦ before the word turns it down). vc.mjs prints the round and the
//     choice before it starts.
//   * A hands-off run (MENDIX_AUTONOMOUS_RUN) or a subagent is refused: a hands-off run commits through commit.mjs, and
//     a subagent leaves version control to the main session.
//   * Running Studio Pro's own version-control scripts (sp-merge.ps1, sp-commit.ps1) written into a command is refused
//     outside a hands-off run. A script file that runs them isn't seen here: that is a session set on getting round the
//     suite, which these checks don't claim to stop.
//   * The pass belongs to the workspace the command runs in, which must be the session's own workspace when
//     the session is in one, so Josh's ask in one project can't act in another. A workspace holds one pass at a
//     time (a second call's replaces it), and once vc.mjs takes it the message has had that step (lib/vc-pass.mjs).
//     Any refusal here clears the workspace's waiting pass: that fails safe (a run then finds none and does nothing).
import fs from "node:fs";
import { projectDir, readEvent, reply } from "./lib.mjs";
import { findWorkspace } from "../lib/settings.mjs";
import { clearPass, issuePass, samePlace, wasSpent } from "../lib/vc-pass.mjs";
import crypto from "node:crypto";
import os from "node:os";
import path from "node:path";

// The step's words, as a request: at the start of a sentence or clause, or after a word that makes it one
const LEAD = String.raw`(?:^\s*|[,;:]\s*|\b(?:please|pls|go ahead and|ok(?:ay)?|yes|yep|now|then|and|so|just|lgtm|you can|can you|could you|would you|will you)\s+(?:please\s+)?)`;
const VERB = {
  // "commit to option B", "Yes, commit to that.", "commit to the blue layout": a decision, not version control, unless
  // the same clause also asks to push ("commit to it and push"). Any other "commit to â€¦" (a branch) is a commit.
  commit: String.raw`(?:commit|check\s*in)\b(?!\s+to\s+(?:(?:(?:this|that|the|an?)\s+)?(?:\w+\s+)?(?:option|idea|plan|approach|design|layout|choice)\b|(?:that|it|this)\s*(?:[.!?,;]|$|and\b|then\b)|[a-z]\s*(?:[.!?,;]|$))(?![^.!?\n,;]*\bpush))`,
  push: String.raw`push\b`,
  pull: String.raw`(?:pull\b|update from (?:the )?(?:server|remote|team ?server|main)\b|get (?:the )?latest\b)`,
  switch: String.raw`(?:switch|check\s*out|checkout)\b`,
  branch: String.raw`(?:(?:make|create|start|open|cut)\b[^.!?\n]{0,30}\bbranch\b|branch (?:off|from)\b)`,
};
const ASKS = Object.fromEntries(Object.entries(VERB).map(([k, v]) => [k, new RegExp(LEAD + v, "i")]));
const NOT_ASKS = /\bpush(?:es|ed|ing)? (?:the |a |that |this )?buttons?\b|\bcheck(?:ed|ing)? in with\b|\bpull[- ]requests?\b|\bpull(ed|ing)? up\b|\bpush(ed|ing)? back\b|\bpush notifications?\b|\bcommit messages?\b/gi;
// a sentence about something going wrong, or asking why, is a report, not a request
const REPORT = /\b(fail(ed|s|ing)?|broke|broken|errors?|why|what|how come)\b/i;
// the errors an ask is about fixing, and only them: "fix the 14 Order errors", "resolve those errors", "fix what
// failed". The fix verb opens its clause (start, after , ; : or and/then/also/please) and the errors are its object,
// at most three words on; nothing else around it is set aside, so any other report word still counts
const FIX_ASK = /(?:^|[,;:]|\b(?:and|then|also|please)\b)\s*(?:fix|resolve|repair|clear up|sort out)\s+(?:(?:(?!(?:fail(?:ed|s|ing)?|broke|broken|why|what|errors?)\b)[\w'-]+\s+){0,3}errors?|what\s+(?:failed|broke))\b(?=\s*(?:$|[,;:.!)â€”]|\b(?:on|in|at|from|for|with|and|then|first|before|after|so|now|too|please|there|here|it|them|today)\b))/gi;
const NEGATION = /\b(don'?t|do not|never|not yet|no need|without|hold off|wait|skip)\b/i;
const NOT_NOW = /\b(myself|later|i'?ll|i will|i'?m going to|let me)\b/i;
const POLITE_QUESTION = /\b(can|could|would|will) you\b/i;
// "merge" as the way to combine: the word on its own ("merge request", "merge-dialog", "merge commit" are about
// something else), with no "don't", "not", "instead of" â€¦ before it in its sentence. Anything else is a rebase.
const MERGE_WORD = /\bmerg(e|ing)\b(?![-\w]|\s+(requests?|commits?|conflicts?|bar|window|dialog)\b)/i;
const MERGE_NOT = /\b(don'?t|do not|not|no|never|without|instead of|rather than|avoid|skip)\b/i;
const REBASE_WORD = /\breb(a|i)s(e|ing)\b/i;
// a word asked for: in some clause (split at . ! ? , ; and new lines) with no negation before it in that clause, so
// "merge rather than rebase" and "no rebase please, merge it" ask for a merge and not a rebase
function asksWord(text, re) {
  return (text.match(/[^.!?\n,;]+/g) || []).some((s) => { const m = re.exec(s); return m && !MERGE_NOT.test(s.slice(0, m.index)); });
}
// how a commit or pull that has to combine does it: a merge only when his latest message asks for one, not also for a
// rebase, and is about version control ("merge the two pages" isn't); anything else (no message, unclear) is the
// default rebase
const ABOUT_VC = /\b(commit|check\s*in|push|pull|rebase|combine|server|upstream|origin)\b/i;
function combineFor(text) {
  return text && ABOUT_VC.test(text.replace(NOT_ASKS, " ")) && asksWord(text, MERGE_WORD) && !asksWord(text, REBASE_WORD) ? "merge" : "rebase";
}
const WHAT = { commit: "commit and push", push: "push", pull: "pull", switch: "switch branch", branch: "create and publish a branch" };

let passWs = null;
function deny(reason) {
  clearPass(passWs);
  reply({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: `BLOCKED: ${reason}` } });
  process.exit(0);
}

// Josh's latest word. An entry carrying `origin` counts only when it says a person typed it; older transcripts without
// `origin` fall back to skipping harness entries by shape. A prompt he declined or an interruption after his message
// is newer than it: then he hasn't asked (""). A shell command he ran at the prompt (!cmd) asks for nothing.
let messageKey = null;
const readLines = (transcriptPath) => { try { return fs.readFileSync(transcriptPath, "utf8").split("\n"); } catch { return null; } };
// One transcript line read as Josh's: { text, key } for words he typed, { stop: true } for a prompt he declined or an
// interruption, else null (a tool result, a reminder, a skill's text, another agent's message, a compaction summary).
function asJosh(line, i) {
  let e;
  try { e = JSON.parse(line); } catch { return null; }
  if (e.type !== "user" || e.message?.role !== "user" || e.isSidechain) return null;
  const c = e.message.content;
  const results = Array.isArray(c) ? c.filter((b) => b && b.type === "tool_result") : [];
  if (results.length) return /doesn't want to proceed|tool use was rejected/i.test(JSON.stringify(results.map((b) => b.content))) ? { stop: true } : null;
  const raw = typeof c === "string" ? c : Array.isArray(c) ? c.filter((b) => b && b.type === "text").map((b) => b.text).join("\n") : null;
  if (raw == null) return null;
  if (e.interruptedMessageId || /^\s*\[Request interrupted/.test(raw)) return { stop: true };
  if (e.origin ? e.origin.kind !== "human" : (e.isMeta || e.isCompactSummary)) return null;
  if (/^\s*<task-notification>/.test(raw)) return null;
  // an entry without a uuid: its line number keeps two identical messages apart (the transcript only grows)
  const key = e.uuid || crypto.createHash("sha256").update(`${i}\n${e.timestamp ?? ""}\n${raw}`).digest("hex");
  const text = raw
    .replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, "")
    .replace(/<(bash-input|bash-stdout|bash-stderr|local-command-stdout|local-command-stderr|command-name|command-message|command-args)>[\s\S]*?<\/\1>/g, "")
    .trim();
  return { text, key };
}
function lastUserText(transcriptPath) {
  const lines = readLines(transcriptPath);
  if (!lines) return null;
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = asJosh(lines[i], i);
    if (!m) continue;
    if (m.stop) return "";
    messageKey = m.key;
    return m.text;
  }
  return null;
}


// Whether the message asks for the step, and for a branch change names the branch (or its last part) as a whole word
function asksFor(text, step, name) {
  const sentences = (text.match(/[^.!?\n]+[.!?]*/g) || []).map((s) => s.replace(NOT_ASKS, " "));
  const word = (s, w) => new RegExp(String.raw`(^|[^\w./-])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\w/-])`, "i").test(s);
  const tail = String(name ?? "").split("/").pop();
  const named = (s) => !name || word(s, String(name)) || (tail.length >= 3 && word(s, tail));
  return sentences.some((s) => {
    const m = ASKS[step].exec(s);
    if (!m) return false;
    if (/\?\s*$/.test(s) && !POLITE_QUESTION.test(s)) return false;
    // a report word anywhere in the sentence makes it a report, except inside a clause that itself asks to fix
    // something ("make a branch X and fix the 14 errors", "fix what failed, then make a branch X"): that clause is
    // set aside first, and so is the branch name, whose words ("and-fix", "errors") say nothing (SPB-072)
    let rest = s;
    // the name (and its last part, as named() accepts it) only as a whole word, the way word() finds it
    const blank = (t, w) => t.replace(new RegExp(String.raw`(^|[^\w./-])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=$|[^\w/-])`, "gi"), "$1 X ");
    // the last part only when the message gives no full name (a copy of it elsewhere is a word of the sentence)
    if (name) { const whole = blank(rest, String(name)); rest = whole !== rest || tail.length < 3 ? whole : blank(rest, tail); }
    rest = rest.replace(FIX_ASK, " ");
    if (REPORT.test(rest)) return false;
    if (NOT_NOW.test(s) || NEGATION.test(s.slice(0, m.index + m[0].length))) return false;
    return step === "switch" || step === "branch" ? named(s) : true;
  });
}

const event = readEvent();
if (!event) process.exit(0);
const cmd = String(event.tool_input?.command ?? "");
const handsOff = !!process.env.MENDIX_AUTONOMOUS_RUN;
// the pass belongs to the workspace the command runs in: from a leading cd / Set-Location / Push-Location
// (Git Bash /c/â€¦ and ~ spelt out; one with a variable in it isn't followed), else the shell's folder; then up to the
// nearest .claude/mendix-project.json, as vc.mjs finds it. A refusal clears that workspace's waiting pass.
{
  const home = os.homedir();
  let cdTo = cmd.match(/^\s*(?:cd|chdir|Set-Location|sl|pushd|Push-Location)\s+(?:-LiteralPath\s+|-Path\s+)?("[^"]+"|'[^']+'|[^\s;&|]+)\s*(?:&&|;|\n)/i)?.[1]?.replace(/^["']|["']$/g, "");
  if (cdTo && /[$%`]/.test(cdTo)) cdTo = null;
  if (cdTo) cdTo = cdTo.replace(/^\/([a-z])(?=\/|$)/i, "$1:").replace(/^~(?=[\\/]|$)/, home);
  const base = event.cwd || projectDir(event);
  const start = cdTo ? path.resolve(base, cdTo) : base;
  passWs = findWorkspace(start) ?? start;
}
// running Studio Pro's scripts (not reading or searching them)
const RUNS_SP = /(?:\b(?:powershell|pwsh)(?:\.exe)?\b[^|;&\n]*|(?:^|[;&|\n]\s*)&\s*["']?[^|;&\n]*|(?:^|[;&|\n]\s*)\.?[\\/]?["']?[^\s|;&]*)sp-(?:merge|commit)\.ps1/i;
if (RUNS_SP.test(cmd) && !handsOff) deny("Studio Pro's version-control scripts run only inside vc.mjs (or a hands-off run). For a commit, push, pull or branch change, use mendix-agentic:version-control.");
// running vc.mjs with node; anything else that merely names it (cat, grep) is left alone, and gets no pass
if (!/\bnode(?:\.exe)?["']?\s[^|;&\n]*vc\.mjs/i.test(cmd)) process.exit(0);
if (handsOff) deny("a hands-off run doesn't use version-control; it commits through commit.mjs.");
if (event.agent_id || event.agent_type) deny("a subagent doesn't commit, push, pull or change branch; the main session does.");
if (/--workspace\b/i.test(cmd)) deny("vc.mjs acts on the workspace it is run in; cd there instead of passing --workspace.");
// a session in a workspace runs version control only there
const sessionWs = findWorkspace(process.env.CLAUDE_PROJECT_DIR || event.cwd || process.cwd());
if (sessionWs && samePlace(sessionWs) !== samePlace(passWs)) deny(`this session is in ${sessionWs}, and the command runs version control in ${passWs}. Josh's ask covers his session's own project; run vc.mjs there (cd "${sessionWs}" && node â€¦).`);
const calls = [...cmd.matchAll(/vc\.mjs["']?\s+["']?(\w+)["']?(?:\s+("[^"]*"|'[^']*'|[^\s;&|]+))?/gi)]
  .map((m) => ({ step: m[1].toLowerCase(), name: m[2] && !/^["']?-/.test(m[2]) ? m[2].replace(/^["']|["']$/g, "") : null }));
if (calls.length !== 1 || !ASKS[calls[0].step]) deny("the guard can't tell which version-control step this runs; call vc.mjs <commit|push|pull|switch|branch> directly, one step per command.");
const { step } = calls[0];
const name = step === "switch" || step === "branch" ? calls[0].name : null;
if ((step === "switch" || step === "branch") && !name) deny(`vc.mjs ${step} needs the branch name right after it.`);
const said = event.transcript_path ? lastUserText(event.transcript_path) : null;
// commit, push and pull need no ask; a branch change does
const free = step === "commit" || step === "push" || step === "pull";
if (!free && said == null) deny("a branch change in the Mendix checkout runs only when Josh asks for it, and there is no message from him to read.");
if (!free && !asksFor(said, step, name)) deny(`Josh's latest message doesn't ask to ${WHAT[step]}${name ? ` (${name})` : ""}. Claude switches or creates a branch in the Mendix checkout only when he says to; ask him.`);
if (!free && wasSpent(messageKey, step)) deny(`Josh's latest message has already had its ${WHAT[step]}; one message allows each step once. Tell him what was done and ask him before doing it again.`);
const combine = step === "commit" || step === "pull" ? combineFor(said) : null;
// Only in the clause that asks for the step ("commit and push, then switch to develop" names no branch for the commit),
// and only as main / master / develop, "branch <name>" or "origin/<name>": a path or a date isn't a branch.
function branchNamedFor(text, step) {
  const clauses = text.split(/[.!?\n,;]|\b(?:and\s+)?then\b/i);
  const verb = step === "pull" ? ASKS.pull : step === "push" ? /\bpush\b/i : /\b(?:commit|check\s*in)\b/i;
  for (const c of clauses.filter((c) => verb.test(c))) {
    const m = c.match(/\b(?:to|from|into|onto)\s+(?:the\s+)?(?:branch\s+([\w./-]+)|origin\/([\w./-]+)|(main|master|develop|development)\b)/i);
    if (m) return m[1] ?? m[2] ?? m[3];
  }
  return null;
}
// a branch his message names as where a commit, push or pull goes ("commit to main", "update from ticket/X-1"):
// vc.mjs acts only on the branch checked out, so it refuses when that isn't the one he named. Only when his message
// asks for the step: "the push to main failed" names no branch for a push that needs no ask.
const target = said && free && asksFor(said, step)
  ? branchNamedFor(said, step)
  : null;
// a commit, push or pull names no message, so it spends none of his asks
issuePass(step, name, combine, passWs, free ? null : messageKey, target);
const round = combine ? ` If the server and the branch both have new work, vc.mjs combines them by ${combine}${step === "pull" ? "; a pull pushes nothing (uncommitted changes are committed locally first)" : " and pushes the result"}.` : "";
const DOES = { commit: "commits (and pushes)", push: "pushes", pull: "pulls" };
const why = free ? `Claude ${DOES[step]} without needing an ask` : `Josh asked to ${WHAT[step]}${name ? ` (${name})` : ""}`;
reply({ hookSpecificOutput: { hookEventName: "PreToolUse", additionalContext: `guard-vc: ${why}.${round} vc.mjs prints what it is doing, so tell him that and how it ended.` } });
process.exit(0);
