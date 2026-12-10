// PreToolUse hook for the autonomous mode (skills/autonomous): refuses Gate 3 (build) work until Josh has approved the
// plan on the review page (skills/autonomous/scripts/approvals.mjs). Does nothing in a workspace that hasn't switched the
// mode on (no "autonomous" in .claude/mendix-project.json). The gate binds only a hands-off run's sessions, which
// kickoff.ps1 marks with MENDIX_AUTONOMOUS_RUN; a session Josh drives by hand keeps the project's own gates. Reads the
// hook's JSON on stdin; exit 2 with the reason on stderr blocks the tool call.
//   Gate 3 work: any tool on an MCP server whose name contains "mendix", except the read-only ones below. An unknown
//                tool on it counts as a write. Studio Pro 11.17's lisp_run_script is a read when every command in its
//                script only reads (lib/lisp.mjs).
//   Always:      any tool call whose input carries an approval line in its own shape, up to its hash (only the
//                review page writes those; text that only quotes the wording, with no hash, passes), any call that
//                could write a plan file and quotes the wording at all, and any Edit/Write of a plan file
//                (work/plans/*.md) that touches its "## Approvals" section, or a shell command naming work/plans that
//                does more than read while a plan there has one, in a hand session too
// Everything else passes. A command can still reach the app in ways this can't see (a script that writes there); it
// catches the ordinary route, so a slip is stopped. Registered in hooks.json for every tool.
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
// An approval line as approvals.mjs writes it (APPROVAL_LINE), up to its hash: matched anywhere in any string of the
// input, not anchored, so one inside a shell command (its backticks escaped) or with its browser part left off is
// still caught. Text that only quotes the wording (a bug report, a doc) has no hash and passes, unless the call could
// write a plan file (WORDING).
const APPROVAL = /\*\*plan\*\* approved \S+ on the review page · sha256 \W{0,3}[0-9a-f]{16}/;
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
const namesPlans = (cmd) => /work[\\/]+plans/i.test(cmd);

// A shell command that only reads (SPB-083). Conservative, an explicit list: the command is split into its simple
// commands (on ; && || | and new lines, outside quotes), and each must start with a reading command and use none of
// the options that make it write or run something. Anything this can't split plainly counts as more than a read:
// command or process substitution, a subshell or block, a background &, a redirect to a file, or a backslash that
// could escape a quote or separator. It reads text, so it is a guard against slips, not a sandbox.
const READERS = /^(cat|ls|dir|head|tail|grep|rg|find|wc|stat|diff|type|less|echo|pwd|cd|sed|git|Get-Content|Get-ChildItem|Select-String|Test-Path|Set-Location|Write-Output)$/i;
const WRITING_OPTS = {
  find: /^-(delete|exec|execdir|ok|okdir|fprint0?|fprintf|fls)$/i,
  rg: /^--pre(-glob)?(=|$)/i,
  git: /^(--output(=|$)|-o$)/i,
  less: /^(-o|-O|--log-file|--LOG-FILE)/,
};
// redirects that write no file: 2>&1, >&2, 2>/dev/null, 2>$null, >NUL
const HARMLESS_REDIRECT = /(^|\s)(\d?>&\d|\d?>\s*(\/dev\/null|\$null|NUL)(?=$|[\s;&|]))/gi;
function simpleCommands(cmd) {
  if (/`|\$\(/.test(cmd)) return null;
  const s = cmd.replace(HARMLESS_REDIRECT, "$1 ");
  const out = [[]];
  let word = null, q = null;
  const end = () => { if (word !== null) out[out.length - 1].push(word); word = null; };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    // a backslash that could escape a quote or a separator (bash) makes the split unsure; one in a path is kept
    if (c === "\\" && (q === '"' ? /["\\$]/.test(s[i + 1] ?? "") : !q && !/[\w./:-]/.test(s[i + 1] ?? ""))) return null;
    if (q) { if (c === q) q = null; else word += c; continue; }
    if (c === "'" || c === '"') { q = c; word ??= ""; continue; }
    if (/[(){}<>]/.test(c)) return null;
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
function reads([name, ...args]) {
  if (!READERS.test(name)) return false;
  const n = name.toLowerCase();
  if (WRITING_OPTS[n] && args.some((a) => WRITING_OPTS[n].test(a))) return false;
  if (n === "git") return /^(status|diff|log|show|ls-files)$/.test(args[args[0] === "-C" ? 2 : 0] ?? "");
  // sed only prints lines by number (sed -n '1,200p'): -i, a w or e command and s/// all count as more than a read
  if (n === "sed") {
    return args.filter((a) => a.startsWith("-")).every((o) => /^(-n|--quiet|--silent)$/.test(o))
      && /^(\d+|\$)(,(\d+|\$))?p$/.test(args.find((a) => !a.startsWith("-")) ?? "");
  }
  return true;
}
const onlyReads = (cmd) => { const c = simpleCommands(cmd); return !!c && c.length > 0 && c.every(reads); };
// a call that could write a plan file: an edit of one, or a shell command naming work/plans that does more than read
const atPlan = (tool, args) => FILE_EDITS.has(tool) ? isPlanFile(args.file_path ?? args.notebook_path)
  : SHELLS.has(tool) && namesPlans(String(args.command ?? "")) && !onlyReads(String(args.command ?? ""));
const read = (p) => { try { return fs.readFileSync(p, "utf8").replace(/\r\n/g, "\n"); } catch { return null; } };

// The Approvals section of a plan file is the review page's (serve.mjs) alone: a session never writes, edits or
// rewrites it, so what Josh approved can't be changed behind his approval (approvals.mjs keeps it out of the hash).
function touchesApprovals(tool, args) {
  if (FILE_EDITS.has(tool)) {
    const file = args.file_path ?? args.notebook_path;
    if (!isPlanFile(file)) return false;
    const text = read(path.resolve(here, file)) ?? "";
    const at = text.lastIndexOf(`\n${HEADING}\n`);
    if (tool === "Write") return at >= 0 || String(args.content ?? "").includes(HEADING);
    const edits = tool === "MultiEdit" ? args.edits ?? [] : [args];
    return edits.some((e) => {
      const from = String(e.old_string ?? ""), to = String(e.new_string ?? "");
      if (from.includes(HEADING) || to.includes(HEADING) || /on the review page · sha256/.test(from + to)) return true;
      // an edit whose text sits in (or after) the Approvals section
      return at >= 0 && from !== "" && text.indexOf(from, at) >= 0;
    });
  }
  if (SHELLS.has(tool)) {
    const cmd = String(args.command ?? "");
    if (!namesPlans(cmd) || onlyReads(cmd)) return false;
    let files = [];
    try { files = fs.readdirSync(plansDir).filter((f) => f.endsWith(".md")); } catch {}
    return files.some((f) => (read(path.join(plansDir, f)) ?? "").includes(`\n${HEADING}\n`));
  }
  return false;
}

let input = "";
process.stdin.on("data", (c) => { input += c; });
process.stdin.on("end", () => {
  let call;
  try { call = JSON.parse(input); } catch { block("the approval hook couldn't read the tool call"); }
  const args = call.tool_input ?? {}, said = strings(args);
  if (said.some((t) => APPROVAL.test(t)) || (atPlan(call.tool_name ?? "", args) && said.some((t) => WORDING.test(t)))) block("approval lines are written only by the review page when Josh presses Approve");
  if (touchesApprovals(call.tool_name ?? "", call.tool_input ?? {})) {
    block("a plan's Approvals section is written only by the review page (serve.mjs); no session edits, rewrites or adds to it, and a shell command may only read a plan that has one");
  }
  if (!run) process.exit(0);
  const gate = gateFor(call.tool_name ?? "", call.tool_input ?? {});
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
