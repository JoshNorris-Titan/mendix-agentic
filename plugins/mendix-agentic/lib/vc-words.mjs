// Reading Josh's words for version control: his latest typed message in a session's transcript, whether it asks for a
// commit, push, pull, switch or new branch, how a combine should go, and a branch it names as where a step goes.
// Shared by hooks/guard-vc.mjs (vc.mjs) and hooks/guard-handlers.mjs (Studio Pro's own commit and push, 11.17 on).
import fs from "node:fs";
import crypto from "node:crypto";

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
export const ASKS = Object.fromEntries(Object.entries(VERB).map(([k, v]) => [k, new RegExp(LEAD + v, "i")]));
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
export function combineFor(text) {
  return text && ABOUT_VC.test(text.replace(NOT_ASKS, " ")) && asksWord(text, MERGE_WORD) && !asksWord(text, REBASE_WORD) ? "merge" : "rebase";
}
export const WHAT = { commit: "commit and push", push: "push", pull: "pull", switch: "switch branch", branch: "create and publish a branch" };


// Josh's latest word. An entry carrying `origin` counts only when it says a person typed it; older transcripts without
// `origin` fall back to skipping harness entries by shape. A prompt he declined or an interruption after his message
// is newer than it: then he hasn't asked (""). A shell command he ran at the prompt (!cmd) asks for nothing.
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
// { text, key } for his latest message; { text: "", key: null } when a prompt he declined or an interruption is newer;
// null when there is no transcript or no message from him
export function latestWords(transcriptPath) {
  const lines = readLines(transcriptPath);
  if (!lines) return null;
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = asJosh(lines[i], i);
    if (!m) continue;
    if (m.stop) return { text: "", key: null };
    return { text: m.text, key: m.key };
  }
  return null;
}


// Whether the message asks for the step, and for a branch change names the branch (or its last part) as a whole word
export function asksFor(text, step, name) {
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

// Only in the clause that asks for the step ("commit and push, then switch to develop" names no branch for the commit),
// and only as main / master / develop, "branch <name>" or "origin/<name>": a path or a date isn't a branch.
export function branchNamedFor(text, step) {
  const clauses = text.split(/[.!?\n,;]|\b(?:and\s+)?then\b/i);
  const verb = step === "pull" ? ASKS.pull : step === "push" ? /\bpush\b/i : /\b(?:commit|check\s*in)\b/i;
  for (const c of clauses.filter((c) => verb.test(c))) {
    const m = c.match(/\b(?:to|from|into|onto)\s+(?:the\s+)?(?:branch\s+([\w./-]+)|origin\/([\w./-]+)|(main|master|develop|development)\b)/i);
    if (m) return m[1] ?? m[2] ?? m[3];
  }
  return null;
}
