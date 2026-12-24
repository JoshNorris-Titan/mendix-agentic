// PreToolUse guard for Bash, PowerShell and Monitor (its `command`): Claude commits, pushes, pulls or changes branch in a Mendix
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
import { projectDir, readEvent, reply } from "./lib.mjs";
import { findWorkspace } from "../lib/settings.mjs";
import { clearPass, issuePass, samePlace, wasSpent } from "../lib/vc-pass.mjs";
// Reading Josh's message (his latest words, whether they ask for a step, a branch they name): lib/vc-words.mjs
import { ASKS, WHAT, asksFor, branchNamedFor, combineFor, latestWords } from "../lib/vc-words.mjs";
import os from "node:os";
import path from "node:path";

let passWs = null;
function deny(reason) {
  clearPass(passWs);
  reply({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: `BLOCKED: ${reason}` } });
  process.exit(0);
}
let messageKey = null;
function lastUserText(transcriptPath) {
  const w = latestWords(transcriptPath);
  if (!w) return null;
  messageKey = w.key;
  return w.text;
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
const viaMonitor = event.tool_name === "Monitor";   // it ends its command at its time limit: 5 minutes unless told, 30 at most
const USE_BASH = "Monitor stops its command at a time limit, which could cut this off half way. Nothing was run. Run it with Bash, in the background if it is long.";
// a part of the command that only reads or prints (it may name a script, or say "git push") launches nothing; what $( ), ` ` or <( ) in it runs stays
// ... unless what it prints could be run: piped into anything but another reader, written to a file, or handed over by rg's --pre
const RUNS_OUTPUT = /(?<!\|)\|&?(?!\|)(?!\s*(?:grep|rg|head|tail|wc|cat|less|sls|Select-String)\b)|>(?!\s*(?:&\d|\/dev\/null|\$null))|--pre\b/i;
const launched = RUNS_OUTPUT.test(cmd) ? cmd : cmd.replace(/(^|&&|\|\|?|[;\n]|\bdo\b|\bthen\b|\s-c(?:ommand)?\s+["']?)\s*(?:grep|rg|cat|tail|head|less|wc|ls|echo|type|gc|sls|Get-Content|Select-String|git\s+(?:log|diff|show|status|blame|grep))\s[^|;&\n$`(<]*/gi, "$1 ");
// the suite's scripts that drive Studio Pro, by name: the hands-off run's own commit, and the conversions
const RUNS_SUITE = /\bnode(?:\.exe)?["']?\s+(?:--?[\w-]+(?:=\S+)?\s+)*(?:"(?:[^"\n]*[\\/])?|'(?:[^'\n]*[\\/])?|(?:[^\s|;&]*[\\/])?)(?:commit|convert|convert-flow)\.mjs\b|\b(?:powershell|pwsh)(?:\.exe)?\b[^|;&\n]*(?:convert-ui|save-app)\.ps1/i;
const GIT_SENDS = /\bgit(?:\.exe)?["']?(?:\s+(?:-[Cc]\s+(?:"[^"]*"|'[^']*'|\S+)|--?[\w-]+(?:=\S+)?))*\s+(?:push|commit)(?![\w-])/i;
if (viaMonitor && ((handsOff && RUNS_SP.test(launched)) || RUNS_SUITE.test(launched) || GIT_SENDS.test(launched))) deny(USE_BASH);
if (RUNS_SP.test(launched) && !handsOff) deny("Studio Pro's version-control scripts run only inside vc.mjs (or a hands-off run). For a commit, push, pull or branch change, use mendix-agentic:version-control.");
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
if (viaMonitor) deny(USE_BASH);
const name = step === "switch" || step === "branch" ? calls[0].name : null;
if ((step === "switch" || step === "branch") && !name) deny(`vc.mjs ${step} needs the branch name right after it.`);
const said = event.transcript_path ? lastUserText(event.transcript_path) : null;
// commit, push and pull need no ask; a branch change does
const free = step === "commit" || step === "push" || step === "pull";
if (!free && said == null) deny("a branch change in the Mendix checkout runs only when Josh asks for it, and there is no message from him to read.");
if (!free && !asksFor(said, step, name)) deny(`Josh's latest message doesn't ask to ${WHAT[step]}${name ? ` (${name})` : ""}. Claude switches or creates a branch in the Mendix checkout only when he says to; ask him.`);
if (!free && wasSpent(messageKey, step)) deny(`Josh's latest message has already had its ${WHAT[step]}; one message allows each step once. Tell him what was done and ask him before doing it again.`);
const combine = step === "commit" || step === "pull" ? combineFor(said) : null;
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
