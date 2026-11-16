// PreToolUse guard for Bash and PowerShell (SPB-240): Claude commits, pushes, pulls or changes branch in a Mendix
// checkout only through skills/version-control/scripts/vc.mjs, and only when Josh asked for it.
//   * A command that runs vc.mjs is refused unless Josh's latest message (his own typed words: not a tool result, a
//     reminder, a skill's text, a notice or a shell command's output) asks for that step: a request ("commit it",
//     "please push", "can you pull?"), not a mention ("the push failed"), a question about it, a "don't …" or an
//     "I'll … myself/later". A commit pushes too, so a message that holds off the push doesn't ask for a commit. A
//     switch or new branch needs the branch named. A prompt he declined, or an interruption, since his message means
//     he hasn't asked.
//   * When it does, the guard issues a one-use pass (lib/vc-pass.mjs) that vc.mjs requires, so a command this guard
//     never recognised gets no pass and does nothing. His message is the confirmation: SPB-245 took out the Yes/No
//     box vc.mjs used to show (it often never reached his screen). Reading his words can't be exact and is now the only
//     check, so: "commit to option B" and the like isn't a commit; the pass belongs to the workspace the command runs
//     in; and one message allows each step once (lib/vc-pass.mjs). Text he pastes into his message reads as his own
//     words: the transcript doesn't mark it.
//   * Combining (SPB-243): when the server has work the branch lacks and the branch has work the server lacks, Studio
//     Pro has to put them together. The pass allows that only when his message covers the whole round: a commit
//     when it also asks to pull ("commit, pull and push"), a pull when it also asks to push. It's a rebase (his work
//     on top of the server's) unless his message asks for "merge" and doesn't ask for "rebase" (a "don't", "not",
//     "rather than" … before the word turns it down). vc.mjs prints the
//     round and the choice before it starts.
//   * "Commit as you go" (SPB-292): once Josh has typed it in the session, a commit (with its push) goes ahead without
//     a fresh ask. Only a plain request grants it (not a question, a mention, a quote or one with a catch), and any
//     later message of his holding off a commit or push ends it; "hold this one", "wait" … in his latest message hold
//     that turn. Commit only, never combining (the pass carries no combine), and its pass names no message, so it
//     spends none of his asks.
//   * A hands-off run (MENDIX_AUTONOMOUS_RUN) or a subagent is refused: nobody asked them.
//   * Running Studio Pro's own version-control scripts (sp-merge.ps1, sp-commit.ps1) written into a command is refused
//     outside a hands-off run. A script file that runs them isn't seen here: that is a session set on getting round the
//     suite, which these checks don't claim to stop.
//   * The pass belongs to the workspace the command runs in (SPB-245), which must be the session's own workspace when
//     the session is in one, so Josh's ask in one project can't commit in another. A workspace holds one pass at a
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
  // the same clause also asks to push ("commit to it and push"). Any other "commit to …" (a branch) is a commit.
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
// holding off the push: a commit pushes too, so any of these near "push" rules a commit out
const PUSH_HELD = /\b(don'?t|do not|never|not|no|without|hold off|wait|skip|later|only after|until|after i|once i|myself)\b/i;
const NEGATION = /\b(don'?t|do not|never|not yet|no need|without|hold off|wait|skip)\b/i;
const NOT_NOW = /\b(myself|later|i'?ll|i will|i'?m going to|let me)\b/i;
const POLITE_QUESTION = /\b(can|could|would|will) you\b/i;
// "merge" as the way to combine: the word on its own ("merge request", "merge-dialog", "merge commit" are about
// something else), with no "don't", "not", "instead of" … before it in its sentence. Anything else is a rebase.
const MERGE_WORD = /\bmerg(e|ing)\b(?![-\w]|\s+(requests?|commits?|conflicts?|bar|window|dialog)\b)/i;
const MERGE_NOT = /\b(don'?t|do not|not|no|never|without|instead of|rather than|avoid|skip)\b/i;
const REBASE_WORD = /\breb(a|i)s(e|ing)\b/i;
// a word asked for: in some clause (split at . ! ? , ; and new lines) with no negation before it in that clause, so
// "merge rather than rebase" and "no rebase please, merge it" ask for a merge and not a rebase
function asksWord(text, re) {
  return (text.match(/[^.!?\n,;]+/g) || []).some((s) => { const m = re.exec(s); return m && !MERGE_NOT.test(s.slice(0, m.index)); });
}
// how a step that has to combine may do it, or null when his message doesn't cover combining. A commit pushes anyway,
// so it needs the pull asked for; a pull needs the push asked for.
function combineFor(text, step) {
  const round = step === "commit" ? asksFor(text, "pull") : step === "pull" ? asksFor(text, "push") : false;
  if (!round) return null;
  // a merge only when he asks for one and not also for a rebase; anything unclear is the default rebase
  return asksWord(text, MERGE_WORD) && !asksWord(text, REBASE_WORD) ? "merge" : "rebase";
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

// SPB-292: "commit as you go", said once in a session, lets Claude commit (and push) for the rest of that session
// without his asking each time. Any later message of his holding off a commit or push ("stop committing", "ask before
// you commit", "don't push") takes it back. Every message he typed in this session's transcript counts (a compaction
// keeps them in the file; its summary, a reminder or another agent's message doesn't). It covers commit only: push,
// pull and branch steps, and a commit that has to combine with newer server work, still need his ask.
const GRANT = /\b(?:commit(?:\s+and\s+push)?|check\s*in)(?:\s+(?:it|them|things|each(?:\s+one|\s+ticket)?|everything))?\s+as\s+you\s+go\b/i;
// as a request: LEAD without the colon, so "last time I said: commit as you go" is a report, not a grant
const GRANT_ASKS = new RegExp(LEAD.replace("[,;:]", "[,;]") + GRANT.source, "i");
const REVOKE = /\b(?:stop|no more|quit|pause)\s+(?:auto[- ]?)?(?:committing|commits?|pushing|push(?:es)?)\b|\b(?:ask|check with)(?:\s+me)?\s+(?:first\s+)?before\s+(?:you\s+)?(?:commit|push)/i;
// anything after the phrase that qualifies or describes it ("… but not this one", "… is off here", "… means") makes the
// sentence something other than a plain grant
// and so does a hold on the push after it ("commit as you go, don't push", "… without pushing", "… never push")
const GRANT_TAIL = /\b(?:is|was|isn'?t|wasn'?t|means?|off|except|but|unless|not|other than|apart from|instead|don'?t|do not|never|without|hold|wait|skip|later|until|only after)\b/i;
// his words, without lines he quoted ("> …")
const sentencesOf = (text) => (text.replace(/^\s*>.*$/gm, "").match(/[^.!?\n]+[.!?]*/g) || []);
// a sentence that is a plain request for the grant: the phrase as a request (at the start of a clause, or after
// "please", "ok", "you can" …), not a question, a report, or with a negation before it or a qualifier after it
function grants(s) {
  const m = GRANT_ASKS.exec(s);
  if (!m) return false;
  if (/\?\s*$/.test(s) && !POLITE_QUESTION.test(s)) return false;
  if (REPORT.test(s) || REVOKE.test(s)) return false;
  const before = s.slice(0, m.index + m[0].length), after = s.slice(m.index + m[0].length);
  return !(NEGATION.test(before) || /\b(?:not|no longer|stop|said|told|says)\b/i.test(before) || NOT_NOW.test(before) || GRANT_TAIL.test(after));
}
// a sentence about a commit or push that holds it off ("don't commit yet", "leave it uncommitted", "I'll push it
// myself", "stop pushing"); a plain grant isn't one
// ("commit message", "push button" … are cut out first: they aren't about a commit)
const holdsSentence = (s) => !grants(s) && (REVOKE.test(s) || ((s = s.replace(NOT_ASKS, " ")), /commit|\bpush|check\s*in/i.test(s) && (PUSH_HELD.test(s) || NOT_NOW.test(s) || NEGATION.test(s) || /\bun(?:committed|pushed)\b|\b(?:leave|hold)\b/i.test(s))));
function holdsCommit(text) { return sentencesOf(text).some(holdsSentence); }
// The grant for this session: the last of his messages that grants it or holds off a commit or push wins, so any hold
// ends it (he grants it again to carry on). Only entries of this session count when the transcript says which.
function grantInSession(transcriptPath, sessionId) {
  const lines = readLines(transcriptPath);
  if (!lines) return false;
  let granted = false;
  lines.forEach((line, i) => {
    if (sessionId) { try { const sid = JSON.parse(line).sessionId; if (sid && sid !== sessionId) return; } catch { return; } }
    const m = asJosh(line, i);
    if (!m || m.stop) return;
    if (holdsCommit(m.text)) granted = false;
    else if (sentencesOf(m.text).some(grants)) granted = true;
  });
  return granted;
}
// in his latest message under a grant, a hold needn't name the commit: "hold this one", "leave it for now", "wait",
// "stop", "hang on", "not now", "don't do anything yet"
const HOLD_ANY = /\b(?:hold(?:\s+(?:this|that|it|off|on|up))|leave\s+(?:it|this|that)|wait|hang\s+on|not\s+(?:yet|now|this\s+one)|don'?t\s+do\s+anything)\b|^\W*stop\b/i;

// Whether the message asks for the step, and for a branch change names the branch (or its last part) as a whole word
function asksFor(text, step, name) {
  const sentences = (text.match(/[^.!?\n]+[.!?]*/g) || []).map((s) => s.replace(NOT_ASKS, " "));
  // a commit pushes too: any sentence holding off a push rules it out
  if (step === "commit" && sentences.some((s) => /\bpush/i.test(s) && PUSH_HELD.test(s))) return false;
  const word = (s, w) => new RegExp(String.raw`(^|[^\w./-])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\w/-])`, "i").test(s);
  const tail = String(name ?? "").split("/").pop();
  const named = (s) => !name || word(s, String(name)) || (tail.length >= 3 && word(s, tail));
  return sentences.some((s) => {
    const m = ASKS[step].exec(s);
    if (!m) return false;
    if (/\?\s*$/.test(s) && !POLITE_QUESTION.test(s)) return false;
    if (REPORT.test(s)) return false;
    if (NOT_NOW.test(s) || NEGATION.test(s.slice(0, m.index + m[0].length))) return false;
    return step === "switch" || step === "branch" ? named(s) : true;
  });
}

const event = readEvent();
if (!event) process.exit(0);
const cmd = String(event.tool_input?.command ?? "");
const handsOff = !!process.env.MENDIX_AUTONOMOUS_RUN;
// the pass belongs to the workspace the command runs in (SPB-245): from a leading cd / Set-Location / Push-Location
// (Git Bash /c/… and ~ spelt out; one with a variable in it isn't followed), else the shell's folder; then up to the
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
if (RUNS_SP.test(cmd) && !handsOff) deny("Studio Pro's version-control scripts run only inside vc.mjs (or a hands-off run). When Josh asks for a commit, push, pull or branch change, use mendix-agentic:version-control.");
// running vc.mjs with node; anything else that merely names it (cat, grep) is left alone, and gets no pass
if (!/\bnode(?:\.exe)?["']?\s[^|;&\n]*vc\.mjs/i.test(cmd)) process.exit(0);
if (handsOff) deny("a hands-off run doesn't use version-control; it commits through commit.mjs.");
if (event.agent_id || event.agent_type) deny("a subagent doesn't commit, push, pull or change branch; the main session does, when Josh asks.");
if (/--workspace\b/i.test(cmd)) deny("vc.mjs acts on the workspace it is run in; cd there instead of passing --workspace.");
// a session in a workspace runs version control only there
const sessionWs = findWorkspace(process.env.CLAUDE_PROJECT_DIR || event.cwd || process.cwd());
if (sessionWs && samePlace(sessionWs) !== samePlace(passWs)) deny(`this session is in ${sessionWs}, and the command runs version control in ${passWs}. Josh's ask covers his session's own project; run vc.mjs there (cd "${sessionWs}" && node …).`);
const calls = [...cmd.matchAll(/vc\.mjs["']?\s+["']?(\w+)["']?(?:\s+("[^"]*"|'[^']*'|[^\s;&|]+))?/gi)]
  .map((m) => ({ step: m[1].toLowerCase(), name: m[2] && !/^["']?-/.test(m[2]) ? m[2].replace(/^["']|["']$/g, "") : null }));
if (calls.length !== 1 || !ASKS[calls[0].step]) deny("the guard can't tell which version-control step this runs; call vc.mjs <commit|push|pull|switch|branch> directly, one step per command.");
const { step } = calls[0];
const name = step === "switch" || step === "branch" ? calls[0].name : null;
if ((step === "switch" || step === "branch") && !name) deny(`vc.mjs ${step} needs the branch name right after it.`);
const said = event.transcript_path ? lastUserText(event.transcript_path) : null;
if (said == null) deny("version control in the Mendix checkout runs only when Josh asks for it, and there is no message from him to read.");
// a grant phrase with a catch ("commit as you go but not this one") isn't an ask to commit either; otherwise the
// per-message ask reads as it always has
const asked = asksFor(said, step, name) && !(step === "commit" && sentencesOf(said).some((x) => GRANT_ASKS.test(x) && !grants(x)));
// "commit as you go" earlier in the session covers a commit his latest message neither asks for (or has spent) nor holds off
const byGrant = step === "commit" && !(asked && !wasSpent(messageKey, step)) && said !== "" && !holdsCommit(said) && !(HOLD_ANY.test(said) && !sentencesOf(said).some(grants)) && grantInSession(event.transcript_path, event.session_id);
if (!asked && !byGrant) deny(`Josh's latest message doesn't ask to ${WHAT[step]}${name ? ` (${name})` : ""}. Claude commits, pushes, pulls or changes branch in the Mendix checkout only when he says to (or, for commits, after he has said "commit as you go" in this session); ask him.`);
if (!byGrant && wasSpent(messageKey, step)) deny(`Josh's latest message has already had its ${WHAT[step]}; one message allows each step once. Tell him what was done and ask him before doing it again.`);
const combine = byGrant ? null : combineFor(said, step);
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
// vc.mjs acts only on the branch checked out, so it refuses when that isn't the one he named (SPB-245)
const target = (step === "commit" || step === "push" || step === "pull")
  ? branchNamedFor(said, step)
  : null;
// a commit under the session's grant names no message, so it spends none of his asks
issuePass(step, name, combine, passWs, byGrant ? null : messageKey, target);
if (byGrant) {
  reply({ hookSpecificOutput: { hookEventName: "PreToolUse", additionalContext: `guard-vc: Josh said "commit as you go" in this session, so this commit and push goes ahead without a fresh ask. If the server has newer work, vc.mjs refuses: ask him. vc.mjs prints what it is doing; tell him that and how it ended.` } });
  process.exit(0);
}
const round = combine ? ` If the server has newer work, his message covers combining it with his by ${combine} and pushing the result.` : "";
reply({ hookSpecificOutput: { hookEventName: "PreToolUse", additionalContext: `guard-vc: Josh asked to ${WHAT[step]}${name ? ` (${name})` : ""}.${round} His message is the go-ahead; vc.mjs prints what it is doing, so tell him that and how it ended.` } });
process.exit(0);
