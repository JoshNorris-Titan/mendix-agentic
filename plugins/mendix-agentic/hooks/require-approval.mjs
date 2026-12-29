// PreToolUse hook for the autonomous mode (skills/autonomous): refuses the build until Josh has approved the
// plan on the review page (skills/autonomous/scripts/approvals.mjs). Does nothing in a workspace that hasn't switched the
// mode on (no "autonomous" in .claude/mendix-project.json). The gate binds only a hands-off run's sessions, which
// kickoff.ps1 marks with MENDIX_AUTONOMOUS_RUN; a session Josh drives by hand keeps its own approvals. Reads the
// hook's JSON on stdin; exit 2 with the reason on stderr blocks the tool call.
//   the build: any tool on an MCP server whose name contains "mendix", except the read-only ones below. An unknown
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
//                - a shell command naming the plans folder (namesPlans below; or run from inside it) that does more
//                  than read (onlyReads below): in a hands-off run always, except Phase A's own mkdir of the folder and
//                  copy of the plan template to a new plan (setupStep); in a hand session while a plan there has the
//                  section. In a run, a cd/pushd/Set-Location into the plans folder too.
// Plan paths are compared as Windows opens them (\\?\ prefixes, ::$DATA streams, trailing dots dropped; any case).
// Everything else passes. The hook reads text, so it stops slips and the ordinary routes, not a determined session.
// Known limits (the fix is a signed approval, not more text matching):
//   - a script or program can write the app or a plan in ways this can't see: node x.mjs, or the suite's own
//     approvals.mjs record() called through node; a request to the review page's /approve (curl to serve.mjs);
//   - a shell command can reach a plan without naming it: git apply/checkout/restore/merge/stash, tar, a script;
//   - a session can point the run at another ticket (rewriting .claude/state/autonomous/current-ticket), run gate.mjs
//     with MENDIX_AUTONOMOUS_RUN unset, or shadow a command on PATH;
//   - the approval wording can be assembled from pieces (escapes, concatenation, or across separate Edits/MultiEdits)
//     in a file outside work/plans.
// Registered in hooks.json for every tool.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readSettings } from "../lib/settings.mjs";
import { readScript } from "../lib/lisp.mjs";
import { recordRefusal } from "../lib/failures.mjs";
import { recordRefused } from "../lib/refused.mjs";

// mode off: pass everything, before loading settings that a workspace without the mode doesn't have
const here = path.resolve(process.env.CLAUDE_PROJECT_DIR || process.cwd());
const settings = readSettings(here);
if (!(settings && !settings.error && settings.autonomous)) process.exit(0);
// settings for this workspace, not one a MENDIX_WORKSPACE left in the environment names
process.env.MENDIX_WORKSPACE = here;
// a hand session never loads them, so settings that fail to load can't block Josh's own work
const run = !!process.env.MENDIX_AUTONOMOUS_RUN;
let asked = null; // the tool call, once read, for block() to log; set up here because block() can run before it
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
const SHELLS = new Set(["Bash", "PowerShell", "Monitor"]); // Monitor runs its command in Git Bash (SPB-296)
const plansDir = path.join(here, "work", "plans");
// A path as Windows opens it: no \\?\ or \\.\ prefix, no NTFS stream (T-1.md::$DATA), no trailing dots or spaces on
// a part (T-1.md. is T-1.md), Git Bash's /c/ as C:/, made absolute against the workspace.
function realPath(p) {
  let s = String(p || "").replace(/\//g, "\\").replace(/^\\\\[?.]\\/, "").replace(/^\\([a-z])\\/i, "$1:\\");
  const k = s.indexOf(":", /^[a-z]:/i.test(s) ? 2 : 0);
  if (k >= 0) s = s.slice(0, k);
  s = s.split("\\").map((part) => (part === "." || part === ".." ? part : part.replace(/[. ]+$/, ""))).join("\\");
  return path.resolve(here, s);
}
const samePath = (a, b) => a.toLowerCase() === b.toLowerCase();
const isPlanFile = (p) => { const abs = realPath(p); return samePath(path.dirname(abs), plansDir) && abs.toLowerCase().endsWith(".md"); };
const inPlansDir = (p) => { if (!p) return false; const abs = realPath(p).toLowerCase(), dir = plansDir.toLowerCase(); return abs === dir || abs.startsWith(dir + path.sep); };
// every string in a tool's input, at any depth
const strings = (v) => typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(strings) : [];
// A command's words, quotes taken out (a rough split for spotting names; simpleCommands is the strict one).
function words(cmd) {
  const out = [];
  let w = null, q = null;
  for (const c of cmd) {
    if (q) { if (c === q) q = null; else w += c; continue; }
    if (c === "'" || c === '"') { q = c; w ??= ""; continue; }
    if (/[\s;&|<>()]/.test(c)) { if (w !== null) out.push(w); w = null; continue; }
    w = (w ?? "") + c;
  }
  if (w !== null) out.push(w);
  return out;
}
// Whether a command names the plans folder. Checked on the text as written, with quotes and backslashes taken out, and
// with quotes out and backslashes as /, so w"ork/pla"ns and work/pl\ans count. In a hand session that means
// work/plans; in a run any path part "plans" (plans/T.md after a cd work) or a word that is just "plans", and any
// word with "work" in it that the shell could turn into another path (a $, glob, brace, backslash, %, PowerShell
// concatenation).
const PLANS_PART = /(^|[\\/\s'"=])plans[\\/]|[\\/]plans([\\/\s'"]|$)/i;
function namesPlans(cmd, shell) {
  const forms = [cmd, cmd.replace(/["']/g, "").replace(/\\/g, "/"), cmd.replace(/["'\\]/g, "")];
  if (!run) return forms.some((f) => /work\/+plans/i.test(f.replace(/\\/g, "/")));
  if (forms.some((f) => PLANS_PART.test(f))) return true;
  if (words(cmd).some((w) => /^plans[\\/]?$/i.test(w))) return true;
  const odd = shell === "PowerShell" ? /[$*?[\]{}()+%`'"]/ : /[$*?[\]{}()\\%`]/;
  return cmd.split(/\s+/).some((p) => /work/i.test(p) && odd.test(p.replace(/^['"]+|['"]+$/g, "")));
}
// cd, pushd or Set-Location into the plans folder: in a run a later command could then write a plan without naming it
const CDS = /^(cd|pushd|chdir|sl|Set-Location|Push-Location)$/i;
function cdIntoPlans(cmd, shell) {
  const w = words(cmd);
  return w.some((x, i) => {
    if (!CDS.test(x)) return false;
    const t = w.slice(i + 1).find((a) => !a.startsWith("-") || a.length === 1) ?? "";
    return /(^|[\\/])plans([\\/]|$)/i.test(t) || inPlansDir(t)
      || (/work/i.test(t) && /[$*?[\]{}%`\\]/.test(shell === "PowerShell" ? t.replace(/\\/g, "/") : t));
  });
}

// A shell command that only reads (SPB-083). Conservative, an explicit list: the command is split into its simple
// commands (on ; && || | and new lines, outside quotes), and each must start with a reading command and use none of
// the options that make it write or run something. With nothing expanded, each word is exactly what the command gets.
// Anything this can't split plainly counts as more than a read: a $ outside single quotes (variables, $'…', $IFS, $_,
// command substitution), a backtick, a Bash backslash outside quotes (PowerShell keeps them, as path separators; in
// double quotes only for grep's pattern), an unquoted Bash glob (* ? [) except in a line of cat/grep/ls/head/tail/wc/
// nl/cut, a comment (#), a subshell or block, a background &, a redirect to a file, a PowerShell splat (@args) or
// typographic quote or dash. It reads text, so it is a guard against slips, not a sandbox.
const READERS = /^(cat|ls|dir|head|tail|grep|rg|find|wc|stat|diff|type|less|echo|pwd|cd|sed|git|nl|cut|sort|test|\[|true|false|:|exit|sleep|break|continue|inotifywait|printf|gc|Get-Content|Get-ChildItem|Select-String|Select-Object|Measure-Object|Test-Path|Set-Location|Write-Output)$/i;
const WRITING_OPTS = {
  find: /^-(delete|exec|execdir|ok|okdir|fprint0?|fprintf|fls)$/i,
  rg: /^--pr/i, // --pre and --pre-glob, abbreviated or not
  git: /^(--ou|-o)/i, // --output (and any abbreviation), -o
  less: /^-/, // -o/--log-file write a file; any option counts
  printf: /^-v$|%n/,
  inotifywait: /^-[a-z]*[od]|^--[od]/i, // -o/--outfile, and -d/--daemon, which needs it
};
// redirects that write no file: 2>&1, >&2, 2>/dev/null, 2>$null, >NUL (each a whole word)
const HARMLESS_REDIRECT = /(^|\s)(\d?>&\d|\d?>\s*(\/dev\/null|\$null|NUL))(?=$|[\s;&|])/gi;
// Each simple command comes back as its words, with .glob set when an unquoted Bash glob (* ? [) is in it and .esc
// when a backslash escape sits in a double-quoted Bash word; null when the command can't be read plainly.
function simpleCommands(cmd, shell) {
  const bash = shell !== "PowerShell";
  if (/`/.test(cmd)) return null;
  // PowerShell takes typographic quotes as quotes and dashes as "-"; this split doesn't, so they make it unsure
  if (!bash && /[\u2013-\u2015\u2018-\u201E]/.test(cmd)) return null;
  const s = cmd.replace(HARMLESS_REDIRECT, "$1 ");
  const fresh = () => Object.assign([], { glob: false, esc: false, quoted: new Set() });
  const out = [fresh()];
  let word = null, q = null;
  const cur = () => out[out.length - 1];
  const end = () => { if (word !== null) cur().push(word); word = null; };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q === "'") { if (c === q) q = null; else word += c; continue; }
    if (c === "$") return null;
    // in a double-quoted Bash word a backslash escapes " \ $ ` and a new line, as Bash reads it
    if (c === "\\" && bash && q === '"') {
      cur().esc = true;
      if (/["\\$`\n]/.test(s[i + 1] ?? "")) { word += s[i + 1]; i++; } else word += c;
      continue;
    }
    if (c === "\\" && bash) return null;
    if (q) { if (c === q) q = null; else word += c; continue; }
    if (c === "'" || c === '"') { q = c; word ??= ""; cur().quoted.add(cur().length); continue; }
    // a comment: what follows it on the line isn't read by the shell, and could hold a quote this split would follow
    if (c === "#" && word === null) return null;
    if (/[(){}<>]/.test(c)) return null;
    if (bash && /[*?]/.test(c)) cur().glob = true;
    if (bash && c === "[" && !(word === null && /^\[(\s|$)/.test(s.slice(i)))) cur().glob = true;
    if (bash && c === "]" && !(word === null && /^\](\s|$|[;&|])/.test(s.slice(i)))) cur().glob = true;
    if (!bash && c === "@" && word === null) return null;
    if (c === "\n" || c === ";" || c === "|" || c === "&") {
      if (c === "&" && s[i + 1] !== "&") return null;
      if ((c === "&" || c === "|") && s[i + 1] === c) i++;
      end(); out.push(fresh()); continue;
    }
    if (/\s/.test(c)) { end(); continue; }
    word = (word ?? "") + c;
  }
  if (q) return null;
  end();
  return out.filter((w) => w.length);
}
// readers whose options can't write or run anything, so a Bash glob in their arguments (one that could expand to a
// file named like an option) is safe: only when every command in the line is one of these
const GLOB_OK = /^(cat|grep|ls|head|tail|wc|nl|cut)$/;
// what a watch loop has beside them: these read no file and take no option
const LOOP_ONLY = /^(sleep|true|false|:|break|continue|exit)$/;
// a sed script that only prints: commands like 1,200p, $p, /re/p or /a/,/b/p, joined by ;
const SED_ADDR = String.raw`(\d+|\$|/([^/\\\n]|\\[^\n])*/)`;
const SED_PRINT = new RegExp(String.raw`^${SED_ADDR}(,${SED_ADDR})?p(;${SED_ADDR}(,${SED_ADDR})?p)*$`);
function reads(words) {
  const [name, ...args] = words;
  if (!READERS.test(name)) return false;
  // a backslash in a double-quoted word only for grep, whose pattern it is ("A\|B"); it can't change grep's options
  if (words.esc && name !== "grep") return false;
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
// A watch that polls (while/until ... do ... done, if ... then ... fi; SPB-296) is its simple commands and nothing more, since nothing in
// it is expanded: so the words that only shape it are taken off the front, and what is left must read. Bash only, and unquoted
// (a quoted "do" is a program's name). No `for`: it is of use only with a variable.
const SHAPE = /^(while|until|do|done|if|then|elif|else|fi|!)$/;
function unshaped(words) {
  let i = 0;
  while (i < words.length && SHAPE.test(words[i]) && !words.quoted.has(i)) i++;
  return i ? Object.assign(words.slice(i), { glob: words.glob, esc: words.esc }) : words;
}
const onlyReads = (cmd, shell) => {
  let c = simpleCommands(cmd, shell);
  if (c && shell !== "PowerShell") c = c.map(unshaped).filter((w) => w.length);
  if (!c || !c.length || !c.every(reads)) return false;
  return !c.some((w) => w.glob) || c.every((w) => GLOB_OK.test(w[0]) || LOOP_ONLY.test(w[0]));
};

// Phase A's own setup of a new plan (solution-architect): mkdir of the plans folder, and a copy of the suite's plan template to
// a plan that doesn't exist yet. Plain literal paths only; anything else in the line must be a read.
const TEMPLATE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "solution-architect", "templates", "plan.md");
function setupStep(cmd, shell) {
  const c = simpleCommands(cmd, shell);
  if (!c || !c.length || c.some((w) => w.glob || w.esc)) return false;
  let did = false;
  const ok = c.every((w) => {
    const [name, ...args] = w;
    const n = name.toLowerCase();
    if (n === "mkdir" || n === "md" || (n === "new-item" && args.some((a) => /^-ItemType$/i.test(a)))) {
      const paths = args.filter((a, i) => !/^-/.test(a) && !/^-ItemType$/i.test(args[i - 1] ?? "") && !/^directory$/i.test(a));
      const opts = args.filter((a) => /^-/.test(a));
      if (!paths.length || !opts.every((o) => /^(-p|--parents|-ItemType|-Force|-Path)$/i.test(o))) return false;
      if (!paths.every((p) => { const abs = realPath(p); return samePath(abs, plansDir) || samePath(abs, path.dirname(plansDir)); })) return false;
      return (did = true);
    }
    if (n === "cp" || n === "copy" || n === "copy-item") {
      const pos = args.filter((a, i) => !/^-(Path|LiteralPath|Destination)$/i.test(a));
      if (pos.some((a) => a.startsWith("-")) || pos.length !== 2) return false;
      const [src, dst] = pos;
      if (!samePath(realPath(src), TEMPLATE) || !isPlanFile(dst) || fs.existsSync(realPath(dst))) return false;
      return (did = true);
    }
    return reads(w) && !w.glob;
  });
  return ok && did;
}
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
function touchesApprovals(tool, args, cwd) {
  if (FILE_EDITS.has(tool)) {
    const file = args.file_path ?? args.notebook_path;
    if (!isPlanFile(file)) return false;
    if (tool === "NotebookEdit") return true;
    const text = read(realPath(file)) ?? "";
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
    if (run && cdIntoPlans(cmd, tool)) return true;
    // a session whose shell already sits in the plans folder names it with every command
    const named = namesPlans(cmd, tool) || inPlansDir(cwd) || inPlansDir(process.cwd());
    if (!named || onlyReads(cmd, tool) || setupStep(cmd, tool)) return false;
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
  try { call = asked = JSON.parse(input); } catch { block("the approval hook couldn't read the tool call"); }
  const tool = call.tool_name ?? "", args = call.tool_input ?? {}, said = strings(args);
  const quoting = FILE_EDITS.has(tool) && !isPlanFile(args.file_path ?? args.notebook_path);
  if (said.some((t) => APPROVAL.test(t)) || (!quoting && said.some((t) => WORDING.test(t)))) block("approval lines are written only by the review page when Approve is pressed");
  if (touchesApprovals(tool, args, call.cwd)) {
    block("a plan's Approvals section is written only by the review page (serve.mjs); no session edits, rewrites or adds to it, and a shell command may only read a plan (use Write or Edit for the plan's own text; to watch one: tail -f <plan> | grep --line-buffered <text>, or a while/until loop of plain reads and sleep, with no variables)");
  }
  if (!run) process.exit(0);
  const gate = gateFor(tool, args);
  if (!gate) process.exit(0);
  const ticket = currentTicket();
  const r = checkGate(ticket, gate);
  if (r.ok) process.exit(0);
  block(`${r.reason}${ticket ? ` (ticket ${ticket})` : ""}. The plan is approved on the review page; wait for that, don't work around it.`);
});

function gateFor(tool, input) {
  const m = tool.match(/^mcp__(.+?)__(.+)$/);
  if (m && /mendix/i.test(m[1]) && m[2] === "lisp_run_script") return readScript(input.script).writes ? "developer" : null;
  if (m && /mendix/i.test(m[1])) return READS.has(m[2]) ? null : "developer";
  return null;
}

function block(reason) {
  process.stderr.write(`Blocked by the autonomous mode: ${reason}\n`);
  if (asked) recordRefusal(here, asked, reason); // the project's failure log (SPB-193); never throws
  // a write refused here never went out, so it owes no error check and holds none up (SPB-323)
  const tool = String(asked?.tool_name ?? "").replace(/^mcp__mendix__/, "");
  if (/^(ped_(create|update)_document|ped_create_module|pg_patch_page|execute_handler)$/.test(tool) || (tool === "lisp_run_script" && readScript(asked.tool_input?.script).writes)) recordRefused(here, asked.tool_use_id);
  process.exit(2);
}
