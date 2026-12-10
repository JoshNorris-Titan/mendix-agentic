// PreToolUse hook for the autonomous mode (skills/autonomous): refuses Gate 3 (build) work until Josh has approved the
// plan on the review page (skills/autonomous/scripts/approvals.mjs). Does nothing in a workspace that hasn't switched the
// mode on (no "autonomous" in .claude/mendix-project.json). The gate binds only a hands-off run's sessions, which
// kickoff.ps1 marks with MENDIX_AUTONOMOUS_RUN; a session Josh drives by hand keeps the project's own gates. Reads the
// hook's JSON on stdin; exit 2 with the reason on stderr blocks the tool call.
//   Gate 3 work: any tool on an MCP server whose name contains "mendix", except the read-only ones below. An unknown
//                tool on it counts as a write. Studio Pro 11.17's lisp_run_script is a read when every command in its
//                script only reads (lib/lisp.mjs).
//   Always (a hand session too), the plan's approval, which only the review page writes:
//                - any tool call whose input carries an approval line's shape as far as "· sha256", anywhere;
//                - the approval wording ("**plan** approved … on the review page") in any call except an Edit/Write
//                  of a file outside work/plans (so a bug report or doc can quote it);
//                - an Edit/MultiEdit of a plan file (work/plans/*.md) whose result changes its "## Approvals" section
//                  or any line that looks like part of an approval; a Write of a plan that has the section, or whose
//                  text has one; any NotebookEdit of a plan; any tool on a non-Mendix MCP server naming work/plans
//                  (even one that only reads: the hook can't tell);
//                - a shell command naming work/plans that does more than read (onlyReads below): in a hands-off run
//                  always, and naming "plans" anywhere is enough; in a hand session while a plan there has the section.
// Everything else passes. The hook reads text, so it stops slips and the ordinary routes, not a determined session.
// Known limits: a script or program the session wrote can write the app or a plan in ways this can't see (node x.mjs);
// a shell command can reach a plan without naming it (a variable, a script); the approval wording can be assembled
// from pieces (escapes, concatenation) in a file outside work/plans. Registered in hooks.json for every tool.
import fs from "node:fs";
import path from "node:path";
import { readSettings } from "../lib/settings.mjs";
import { readScript } from "../lib/lisp.mjs";

// mode off: pass everything, before loading settings that a workspace without the mode doesn't have
const here = path.resolve(process.env.CLAUDE_PROJECT_DIR || process.cwd());
const settings = readSettings(here);
if (!(settings && !settings.error && settings.autonomous)) process.exit(0);
// settings for this workspace, not one a MENDIX_WORKSPACE left in the environment names
process.env.MENDIX_WORKSPACE = here;
// a hand session never loads them, so settings that fail to load can't block Josh's own work
const run = !!process.env.MENDIX_AUTONOMOUS_RUN;
let checkGate, currentTicket;
if (run) {
  try { ({ checkGate, currentTicket } = await import("../skills/autonomous/scripts/approvals.mjs")); }
  catch (e) { block(`its settings didn't load (${e.message}); fix them before the run goes on`); }
}

const READS = new Set(["glob", "list_modules", "ped_check_errors", "ped_find_document", "ped_get_schema", "ped_list_folder",
  "ped_read_document", "pg_read_page", "read_file", "read_skill", "search_mendix_knowledge_base"]);
// An approval line as approvals.mjs writes it (APPROVAL_LINE), as far as "· sha256": matched anywhere in any string
// of the input, not anchored, so one inside a shell command or with its hash still to come is caught. The bare wording
// (WORDING) is refused everywhere but an Edit/Write of a file outside work/plans (SPB-059).
const APPROVAL = /\*\*plan\*\* approved \S+ on the review page\s*·\s*sha256/;
const WORDING = /\*\*plan\*\* approved \S+ on the review page/;
const HEADING = "## Approvals";
const FILE_EDITS = new Set(["Edit", "Write", "MultiEdit", "NotebookEdit"]);
const SHELLS = new Set(["Bash", "PowerShell"]);
const plansDir = path.join(here, "work", "plans");
const isPlanFile = (p) => {
  const abs = path.resolve(here, String(p || ""));
  return path.dirname(abs).toLowerCase() === plansDir.toLowerCase() && abs.toLowerCase().endsWith(".md");
};
// every string in a tool's input, at any depth
const strings = (v) => typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(strings) : [];
// whether a command names the plans folder: with quotes and backslashes taken out, so w"ork/pla"ns counts; in a run any
// "plans" counts, so cd work && … plans/T.md does too
const namesPlans = (cmd) => {
  const flat = cmd.replace(/["'`\\]/g, (c) => (c === "\\" ? "/" : ""));
  return run ? /plans/i.test(flat) : /work\/+plans/i.test(flat);
};

// A shell command that only reads (SPB-083). Conservative, an explicit list: the command is split into its simple
// commands (on ; && || | and new lines, outside quotes), and each must start with a reading command and use none of
// the options that make it write or run something. With nothing expanded, each word is exactly what the command gets.
// Anything this can't split plainly counts as more than a read: a $ outside single quotes (variables, $'…', $IFS, $_,
// command substitution), a backtick, a Bash backslash outside single quotes (PowerShell keeps them, as path
// separators), an unquoted Bash glob (* ? [), a subshell or block, a background &, a redirect to a file, a
// PowerShell splat (@args). It reads text, so it is a guard against slips, not a sandbox.
const READERS = /^(cat|ls|dir|head|tail|grep|rg|find|wc|stat|diff|type|less|echo|pwd|cd|sed|git|nl|cut|sort|test|\[|true|printf|gc|Get-Content|Get-ChildItem|Select-String|Select-Object|Measure-Object|Test-Path|Set-Location|Write-Output)$/i;
const WRITING_OPTS = {
  find: /^-(delete|exec|execdir|ok|okdir|fprint0?|fprintf|fls)$/i,
  rg: /^--pr/i, // --pre and --pre-glob, abbreviated or not
  git: /^(--ou|-o)/i, // --output (and any abbreviation), -o
  less: /^-/, // -o/--log-file write a file; any option counts
  printf: /^-v$|%n/,
};
// redirects that write no file: 2>&1, >&2, 2>/dev/null, 2>$null, >NUL (each a whole word)
const HARMLESS_REDIRECT = /(^|\s)(\d?>&\d|\d?>\s*(\/dev\/null|\$null|NUL))(?=$|[\s;&|])/gi;
function simpleCommands(cmd, shell) {
  const bash = shell !== "PowerShell";
  if (/`/.test(cmd)) return null;
  const s = cmd.replace(HARMLESS_REDIRECT, "$1 ");
  const out = [[]];
  let word = null, q = null;
  const end = () => { if (word !== null) out[out.length - 1].push(word); word = null; };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q === "'") { if (c === q) q = null; else word += c; continue; }
    if (c === "$") return null;
    if (c === "\\" && bash) return null;
    if (q) { if (c === q) q = null; else word += c; continue; }
    if (c === "'" || c === '"') { q = c; word ??= ""; continue; }
    if (/[(){}<>]/.test(c)) return null;
    if (bash && /[*?]/.test(c)) return null;
    if (bash && c === "[" && !(word === null && /^\[(\s|$)/.test(s.slice(i)))) return null;
    if (bash && c === "]" && !(word === null && /^\](\s|$|[;&|])/.test(s.slice(i)))) return null;
    if (!bash && c === "@" && word === null) return null;
    if (c === "\n" || c === ";" || c === "|" || c === "&") {
      if (c === "&" && s[i + 1] !== "&") return null;
      if ((c === "&" || c === "|") && s[i + 1] === c) i++;
      end(); out.push([]); continue;
    }
    if (/\s/.test(c)) { end(); continue; }
    word = (word ?? "") + c;
  }
  if (q) return null;
  end();
  return out.filter((w) => w.length);
}
// a sed script that only prints: commands like 1,200p, $p, /re/p or /a/,/b/p, joined by ;
const SED_ADDR = String.raw`(\d+|\$|/([^/\\\n]|\\[^\n])*/)`;
const SED_PRINT = new RegExp(String.raw`^${SED_ADDR}(,${SED_ADDR})?p(;${SED_ADDR}(,${SED_ADDR})?p)*$`);
function reads([name, ...args]) {
  if (!READERS.test(name)) return false;
  const n = name.toLowerCase();
  if (WRITING_OPTS[n] && args.some((a) => WRITING_OPTS[n].test(a))) return false;
  if (n === "git") {
    let i = 0;
    while (args[i] === "--no-pager" || args[i] === "-C") i += args[i] === "-C" ? 2 : 1;
    return /^(status|diff|log|show|ls-files)$/.test(args[i] ?? "");
  }
  // sed only prints (sed -n '1,200p', '/re/p', '1,5p;9p'): -i, -e, a w or e command and s/// count as more than a read
  if (n === "sed") {
    return args.filter((a) => a.startsWith("-")).every((o) => /^(-n|--quiet|--silent|-E|-r)$/.test(o))
      && SED_PRINT.test(args.find((a) => !a.startsWith("-")) ?? "");
  }
  // sort -o/--output writes, --compress-program runs one: only these options
  if (n === "sort") return args.filter((a) => a.startsWith("-")).every((o) => /^(-[bdfghiMnrRsuVz]+|-k\S+|-t.)$/.test(o));
  return true;
}
const onlyReads = (cmd, shell) => { const c = simpleCommands(cmd, shell); return !!c && c.length > 0 && c.every(reads); };
const read = (p) => { try { return fs.readFileSync(p, "utf8").replace(/\r\n/g, "\n"); } catch { return null; } };

// What in a plan's text belongs to the approval: the final Approvals section, and every line that looks like part of
// an approval line or the heading. An edit whose result changes either touches the approval, however it was split.
const MARK = /\*\*plan\*\*|on the review page|sha256|^\s*#+\s*approv/i;
function approvalMarks(text) {
  const t = text.replace(/\r\n/g, "\n");
  const at = t.lastIndexOf(`\n${HEADING}\n`);
  return JSON.stringify([at >= 0 ? t.slice(at) : null, t.split("\n").filter((l) => MARK.test(l))]);
}
// the file's text after the edits, as the Edit/MultiEdit tool would make it (an edit that doesn't apply is skipped)
function applyEdits(text, edits) {
  for (const e of edits) {
    const from = String(e.old_string ?? "").replace(/\r\n/g, "\n"), to = String(e.new_string ?? "").replace(/\r\n/g, "\n");
    if (from === "") { text = to; continue; }
    if (!text.includes(from)) continue;
    text = e.replace_all ? text.split(from).join(to) : text.replace(from, () => to);
  }
  return text;
}

// The Approvals section of a plan file is the review page's (serve.mjs) alone: a session never writes, edits or
// rewrites it, so what Josh approved can't be changed behind his approval (approvals.mjs keeps it out of the hash).
function touchesApprovals(tool, args) {
  if (FILE_EDITS.has(tool)) {
    const file = args.file_path ?? args.notebook_path;
    if (!isPlanFile(file)) return false;
    if (tool === "NotebookEdit") return true;
    const text = read(path.resolve(here, file)) ?? "";
    const at = text.lastIndexOf(`\n${HEADING}\n`);
    if (tool === "Write") return at >= 0 || approvalMarks(String(args.content ?? "")) !== approvalMarks("");
    const edits = tool === "MultiEdit" ? args.edits ?? [] : [args];
    if (approvalMarks(applyEdits(text, edits)) !== approvalMarks(text)) return true;
    return edits.some((e) => {
      const from = String(e.old_string ?? ""), to = String(e.new_string ?? "");
      if (from.includes(HEADING) || to.includes(HEADING) || /on the review page\s*·\s*sha256/.test(from + to)) return true;
      // an edit whose text sits in (or after) the Approvals section
      return at >= 0 && from !== "" && text.indexOf(from, at) >= 0;
    });
  }
  if (SHELLS.has(tool)) {
    const cmd = String(args.command ?? "");
    if (!namesPlans(cmd) || onlyReads(cmd, tool)) return false;
    if (run) return true;
    let files = [];
    try { files = fs.readdirSync(plansDir).filter((f) => f.endsWith(".md")); } catch {}
    return files.some((f) => (read(path.join(plansDir, f)) ?? "").includes(`\n${HEADING}\n`));
  }
  // a tool on another MCP server (a file server, say) that names the plans folder; not the Mendix server. Built-in
  // tools other than the edits and shells above (Read, Agent, TodoWrite…) write no file.
  const m = tool.match(/^mcp__(.+?)__/);
  if (!m || /mendix/i.test(m[1])) return false;
  return strings(args).some((t) => /work[\\/]+plans/i.test(t) || isPlanFile(t));
}

let input = "";
process.stdin.on("data", (c) => { input += c; });
process.stdin.on("end", () => {
  let call;
  try { call = JSON.parse(input); } catch { block("the approval hook couldn't read the tool call"); }
  const tool = call.tool_name ?? "", args = call.tool_input ?? {}, said = strings(args);
  const quoting = FILE_EDITS.has(tool) && !isPlanFile(args.file_path ?? args.notebook_path);
  if (said.some((t) => APPROVAL.test(t)) || (!quoting && said.some((t) => WORDING.test(t)))) block("approval lines are written only by the review page when Josh presses Approve");
  if (touchesApprovals(tool, args)) {
    block("a plan's Approvals section is written only by the review page (serve.mjs); no session edits, rewrites or adds to it, and a shell command may only read a plan (use Write or Edit for the plan's own text)");
  }
  if (!run) process.exit(0);
  const gate = gateFor(tool, args);
  if (!gate) process.exit(0);
  const ticket = currentTicket();
  const r = checkGate(ticket, gate);
  if (r.ok) process.exit(0);
  block(`${r.reason}${ticket ? ` (ticket ${ticket})` : ""}. Josh approves on the review page; wait for that, don't work around it.`);
});

function gateFor(tool, input) {
  const m = tool.match(/^mcp__(.+?)__(.+)$/);
  if (m && /mendix/i.test(m[1]) && m[2] === "lisp_run_script") return readScript(input.script).writes ? 3 : 0;
  if (m && /mendix/i.test(m[1])) return READS.has(m[2]) ? 0 : 3;
  return 0;
}

function block(reason) {
  process.stderr.write(`Blocked by the autonomous mode: ${reason}\n`);
  process.exit(2);
}
