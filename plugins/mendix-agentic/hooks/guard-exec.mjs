// PreToolUse guard for Bash, PowerShell and Monitor (its `command`): model writes from the command line.
// It replaces the projects' own guard-exec.sh (Titan Time's and WebCoQuote's), which knew only the mxcli forms.
//
//   * mxcli only reads. Refused: exec, rename, init, new, add-tool, test, widget init, diag --fix, tui, docker, the REPL (mxcli with no
//     command), and -c / --command with any MDL statement that isn't a read it knows (SHOW, DESCRIBE, SELECT, SEARCH,
//     REFRESH CATALOG ...). Its writes go round Studio Pro and skip the restore point and the error check, and mxcli
//     0.12's writes give a model Studio Pro 11.12 refuses to open (`mxcli check` doesn't catch it). --help is fine.
//   * Mendix's own mx.exe may write the model too (Josh, 2026-12-22): convert, update-widgets, module-import, merge ...
//     Two basics are kept for anything but its looking commands (check, show-*, dump-mpr, analyze-mpr, diff, export-*,
//     create-*-package): the app it names (else the workspace's) must be closed in Studio Pro, and a restore point of its
//     folder is taken first where it is in git (.claude/state/checkpoints.log). The read-only reviewers may not write.
//   * sh -c, bash -c, powershell -Command, cmd /c, eval, Invoke-Expression and a shell fed a here-document or a literal
//     script on stdin are read inside; text other programs run (node -e, python -c, Start-Process) is checked for mxcli
//     writes only. Environment variables and literal assignments in the same command are expanded.
//   * Shell writes to files, in or out of a checkout, are not this hook's: SPB-038 removed that check (2026-11-17).
//   * It stops the ordinary forms of an honest mistake; it is NOT a sandbox. Known gaps: powershell -EncodedCommand;
//     a script file's own commands (node x.mjs, python x.py, powershell -File, bash x.sh, cat x.sh | bash, bash < x.sh). Git commands are not this
//     hook's: guard-discard.mjs refuses the ones that throw away work until Josh types a yes. It reads commands with this
//     file's walk (visitCommand), so what is a command and what only mentions one is decided in one place.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readEvent, reply, projectDir, loadProject, stateDir, SHELL_TOOLS } from "./lib.mjs";
import { OPEN, CLOSE, JOIN, BODY, XBODY, splitStatements, subCommands, skipSubst, skipBacktick, skipDouble, skipSingle } from "./shell-read.mjs";

const MARK = "\u0001"; // stands for text the shell builds at run time ($X it can't resolve, $( ))
const GLOB = "\u0002"; // stands for a pattern the shell matches against the disk (*, ?, [ab], {a,b})
const BUILT = /[\u0001\u0002]/;
const WIN = process.platform === "win32";

export class Refusal extends Error {}
const refuse = (msg) => { throw new Refusal(msg); };

// ---------- reading one statement into words ----------

// The words of one statement, quoting taken out and known variables expanded: { v (MARK where the shell builds text),
// parts (PowerShell: the value split at unquoted commas), dyn, first (its first character as written), flagLike (an unquoted -word) }. Redirections come back
// apart as { op, target } for every > and >> form; < forms, here-documents and stream copies (2>&1) are dropped.
export function tokenize(s, ps, vars = new Map()) {
  const words = [], redirs = [], stdin = { herestring: null, heredoc: false, file: false };
  let cur = "", has = false, dyn = false, quoted = false, parts = [], redirOp = null, drop = false, first = "";
  const finish = () => {
    if (!has) return;
    const w = { v: cur, parts: [...parts, cur].filter((p) => p !== ""), dyn, quoted, first, flagLike: !quoted && cur.startsWith("-") };
    if (drop) {
      if (drop === "<<<") stdin.herestring = w.v; else if (drop === "<<") stdin.heredoc = true; else stdin.file = true;
      drop = false;
    }
    else if (redirOp) { redirs.push({ op: redirOp, target: w }); redirOp = null; }
    else words.push(w);
    cur = ""; has = false; dyn = false; quoted = false; parts = [];
  };
  const expand = (name, env) => {
    const k = name.toLowerCase();
    const v = vars.has(k) ? vars.get(k) : scopedValue(name, env, ps);
    if (v == null) { dyn = true; return MARK; }
    if (BUILT.test(v)) dyn = true;
    return v;
  };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if ((ps ? /\s/ : /[ \t\n]/).test(c)) { finish(); continue; }
    if (!has) first = c;   // the character the word starts with, as written
    if (ps && c === "&" && !has) { cur = "&"; has = true; finish(); continue; }   // &git: a call, with or without a space
    if (!ps && c === "\\") { cur += s[i + 1] ?? ""; i++; has = true; continue; }
    if (ps && c === "`") { cur += s[i + 1] ?? ""; i++; has = true; continue; }
    // PowerShell here-strings: one word
    if (ps && c === "@" && (s[i + 1] === "'" || s[i + 1] === '"') && /^[ \t]*\r?\n/.test(s.slice(i + 2))) {
      const end = s.indexOf("\n" + s[i + 1] + "@", i + 2);
      const stop = end < 0 ? s.length : end;
      cur += s.slice(s.indexOf("\n", i) + 1, stop); has = true; quoted = true;
      if (s[i + 1] === '"') dyn = true;
      i = end < 0 ? s.length : end + 2; continue;
    }
    if (c === "'") {
      let j = i + 1;
      for (; j < s.length; j++) {
        if (s[j] === "'") { if (ps && s[j + 1] === "'") { cur += "'"; j++; continue; } break; }
        cur += s[j];
      }
      has = true; quoted = true; i = j; continue;
    }
    if (!ps && c === "$" && s[i + 1] === "'") {
      let j = i + 2, body = "";
      for (; j < s.length && s[j] !== "'"; j++) { if (s[j] === "\\") body += s[j++]; body += s[j] ?? ""; }
      cur += body.replace(/\\(.)/g, "$1"); has = true; quoted = true; i = j; continue;
    }
    if (c === '"') {
      let j = i + 1;
      for (; j < s.length; j++) {
        const d = s[j];
        if (d === '"') { if (ps && s[j + 1] === '"') { cur += '"'; j++; continue; } break; }
        if (!ps && d === "\\" && '"\\$`'.includes(s[j + 1] ?? "")) { cur += s[++j]; continue; }
        if (ps && d === "`") { cur += s[++j] ?? ""; continue; }
        if (!ps && d === "`") { const e = skipBacktick(s, j); cur += MARK; dyn = true; j = (e < 0 ? s.length : e) - 1; continue; }
        const v = variableAt(s, j, ps);
        if (v) { cur += v.name == null ? ((dyn = true), MARK) : expand(v.name, v.env); j = v.end - 1; continue; }
        cur += d;
      }
      has = true; quoted = true; i = j; continue;
    }
    if (c === "$") {
      const v = variableAt(s, i, ps);
      if (v) { cur += v.name == null ? ((dyn = true), MARK) : expand(v.name, v.env); i = v.end - 1; has = true; continue; }
    }
    if (!ps && c === "`") { const e = skipBacktick(s, i); cur += MARK; dyn = true; has = true; i = (e < 0 ? s.length : e) - 1; continue; }
    if (c === "(" || (ps && c === "@" && s[i + 1] === "(")) {
      const e = skipSubst(s, c === "@" ? i + 1 : i, ps);
      cur += MARK; dyn = true; has = true; i = (e < 0 ? s.length : e) - 1; continue;
    }
    if (!ps && c === "{" && (has || !/\s/.test(s[i + 1] ?? " "))) { // brace expansion {a,b}
      const e = s.indexOf("}", i);
      cur += GLOB; dyn = true; has = true; i = e < 0 ? s.length : e; continue;
    }
    // output redirections: [n|&|*]> >> >| >&file; a stream copy (2>&1, >&2) names no file
    if (c === ">") {
      if (has && /^[0-9&*]+$/.test(cur)) { cur = ""; has = false; } else finish();
      const r = /^(>>|>\||>&|>)(&?[0-9-](?![^\s;|&)]))?/.exec(s.slice(i));
      i += r[0].length - 1;
      if (r[2] || (r[1] === ">&" && /^[0-9-](\s|$)/.test(s.slice(i + 1)))) continue;
      redirOp = r[1]; continue;
    }
    // input redirections, here-documents and here-strings: the next word is read, not written
    if (!ps && c === "<") {
      if (has && /^[0-9]+$/.test(cur)) { cur = ""; has = false; } else finish();
      let op = "<";
      while (s[i + 1] === "<" || s[i + 1] === "-" || s[i + 1] === "&" || s[i + 1] === ">") { if (s[i + 1] === "<") op += "<"; i++; }
      drop = op === "<<<" ? "<<<" : op === "<<" ? "<<" : "<"; continue;
    }
    if (ps && c === ",") { parts.push(cur); cur = ""; has = true; continue; }
    if (ps && c === "@" && !has && /[A-Za-z_]/.test(s[i + 1] ?? "")) { // splatting: @args is built at run time
      let j = i + 1;
      while (j < s.length && /\w/.test(s[j])) j++;
      cur += MARK; dyn = true; has = true; i = j - 1; continue;
    }
    if (!ps && c === "[" && has === false && s[i + 1] === "[") { cur += "[["; i++; has = true; continue; } // [[ test
    if (!ps && c === "[" && /^\[[^\]\s/]+\]/.test(s.slice(i))) { dyn = true; cur += GLOB; has = true; i = s.indexOf("]", i); continue; }
    if (/[*?]/.test(c)) { dyn = true; cur += GLOB; has = true; continue; }
    if (c === "~" && !has && (i + 1 >= s.length || /[\/\\\s]/.test(s[i + 1]))) { cur += os.homedir(); has = true; continue; }
    cur += c; has = true;
  }
  finish();
  return { words, redirs, stdin };
}

// $NAME, ${NAME}, $env:NAME (PowerShell), or a special that can't be known: { name | null, end }
function variableAt(s, i, ps) {
  if (s[i] !== "$") return null;
  if (s[i + 1] === "(") { const e = skipSubst(s, i + 1, ps); return { name: null, end: e < 0 ? s.length : e }; }
  if (s[i + 1] === "{") {
    const e = s.indexOf("}", i + 2);
    if (e < 0) return { name: null, end: s.length };
    const m = /^(env:)?([A-Za-z_][A-Za-z0-9_]*)$/i.exec(s.slice(i + 2, e));
    return { name: m && !(m[2] === "_" && !m[1]) ? m[2] : null, env: !!(m && m[1]), end: e + 1 };
  }
  const m = (ps ? /^\$(env:)?([A-Za-z_][A-Za-z0-9_]*)/i : /^\$()([A-Za-z_][A-Za-z0-9_]*)/).exec(s.slice(i, i + 256));
  if (m) return { name: m[2] === "_" && !m[1] ? null : m[2], env: !!m[1], end: i + m[0].length };
  if (/[@*#?$!0-9-]/.test(s[i + 1] ?? "")) return { name: null, end: i + 2 };
  return null;
}

// A variable's value when the command doesn't set it. Bash: the environment ($_ is never known). PowerShell: only
// $env:X is the environment; a plain $x is a script variable ($_, $f, $path), known only as $HOME, $null or $PWD.
function scopedValue(name, env, ps) {
  if (!ps || env) return name === "_" && !env ? null : envValue(name);
  const k = name.toLowerCase();
  if (k === "home") return os.homedir();
  if (k === "null") return "$null";
  return null;
}

function envValue(name) {
  const k = name.toLowerCase();
  if (k === "null") return "$null";
  if (k === "pwd") return null; // the shell's folder: unknown here
  if (k === "home") return process.env.HOME || os.homedir();
  const v = process.env[name] ?? (WIN ? Object.entries(process.env).find(([e]) => e.toLowerCase() === k)?.[1] : undefined);
  return v == null || v === "" ? null : v;
}

// ---------- mxcli and mx ----------

const MXCLI_WRITES = new Set(["exec", "rename", "init", "new", "add-tool", "test"]);
// The MDL statements that only read; any other (CREATE, ALTER, DROP, MOVE, GRANT ...) or one the guard doesn't know is refused.
const MDL_READS = new Set(["SHOW", "DESCRIBE", "SELECT", "SEARCH", "REFRESH", "CONNECT", "DISCONNECT", "EXPLAIN", "HELP", "STATUS", "LIST", "EXIT", "QUIT"]);
const MDL_WRITE_WORD = /(?<![\w.-])(CREATE|ALTER|DROP|RENAME|MOVE|GRANT|REVOKE|DELETE|INSERT|REPLACE|UPDATE|IMPORT|EXECUTE)(?![\w.-])/i;
const MDL_WRITE_LINE = /^\s*(CREATE|ALTER|DROP|RENAME|MOVE|GRANT|REVOKE|DELETE|INSERT|REPLACE|UPDATE|IMPORT|EXECUTE|SET)\b/im;
const MX_READS = new Set(["check", "show-version", "show-app-version", "show-module-version", "show-java-version", "show-private-values", "dump-mpr", "analyze-mpr", "diff",
  "export-security-overview", "export-update-assistant", "create-project-package", "create-solution-package", "create-module-package", "help"]);

const MXCLI_MSG = (what) =>
  `${what} writes the Mendix model from the command line. mxcli only reads here: its writes go round Studio Pro, skip the restore point and the error check, and mxcli 0.12's writes give a model Studio Pro 11.12 refuses to open ('mxcli check' doesn't catch it). Change the model through the Studio Pro connection (mcp__mendix__ped_get_schema -> ped_create_document / ped_update_document -> ped_check_errors). Reading is fine: show, describe, search, refs, lint, -c "SHOW ...", and for a full catalog 'mxcli search "anything" -q --format names'.`;
const DOCKER_MSG = "'mxcli docker' builds and runs the app in a container, which is not how the suite runs it. Run the app from Studio Pro (F5, or the app-run tools), and query it with 'mxcli oql --direct --host localhost --port <admin port> ...'.";

function judgeMdl(text) {
  if (text.includes(MARK)) refuse(MXCLI_MSG("'mxcli -c' with text the shell builds at run time (the guard can't tell it only reads)"));
  // one pass, as MDL reads it: a string ('' inside is a quote) hides -- and /*, and a comment hides quotes
  let clean = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "'" || c === '"') {
      let j = i + 1;
      for (; j < text.length; j++) { if (text[j] === c) { if (text[j + 1] === c) { j++; continue; } break; } }
      clean += c + c; i = j; continue;
    }
    if (c === "-" && text[i + 1] === "-") { const e = text.indexOf("\n", i); clean += " "; i = e < 0 ? text.length : e - 1; continue; }
    if (c === "/" && text[i + 1] === "*") { const e = text.indexOf("*/", i + 2); clean += " "; i = e < 0 ? text.length : e + 1; continue; }
    clean += c;
  }
  const stmts = clean.split(/;|\n\s*\/\s*(?:\n|$)/).map((x) => x.trim()).filter(Boolean);
  if (!stmts.length) refuse(MXCLI_MSG("'mxcli -c' with no statement"));
  // a statement on a line of its own, after a newline, starts there whatever the separators
  for (const st of stmts) if (MDL_WRITE_LINE.test(st.split("\n").slice(1).join("\n"))) refuse(MXCLI_MSG(`'mxcli -c' with a line that changes something`));
  for (const st of stmts) {
    const words = st.split(/\s+/);
    const first = words[0].toUpperCase();
    const read = MDL_READS.has(first) && (first !== "REFRESH" || /^CATALOG$/i.test(words[1] || "")) && !(first !== "SELECT" && first !== "SEARCH" && MDL_WRITE_WORD.test(words.slice(1, 3).join(" ")));
    if (!read) refuse(MXCLI_MSG(`'mxcli -c "${st.slice(0, 60)}"' (${MDL_READS.has(first) ? "a statement that changes something" : `not one of the reads the guard knows: ${[...MDL_READS].join(", ")}`})`));
  }
}

function judgeMxcli(args) {
  let sub = null, subWord = null, second = null;
  const cmds = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i], v = a.v;
    if (a.flagLike && /^(-h|--help)$/.test(v)) return; // help runs nothing
    if (sub == null && !a.flagLike && v === "help") return;
    if (sub == null && a.flagLike && /^(-v|--version)$/.test(v) && args.length === 1) return;
    if (a.flagLike) {
      if (v === "-c" || v === "--command") { cmds.push(args[i + 1] ? args[++i].v : ""); continue; }
      if (v.startsWith("--command=")) { cmds.push(v.slice(10)); continue; }
      if (/^-c./.test(v)) { cmds.push(v.slice(2)); continue; }
      if (["-o", "--output", "-p", "--project", "-f", "--format", "-e", "--exclude"].includes(v)) { i++; continue; }
      continue;
    }
    if (sub == null) { sub = v.toLowerCase(); subWord = a; continue; }
    if (second == null) second = v.toLowerCase();
  }
  if (subWord && subWord.dyn) refuse(MXCLI_MSG(`'mxcli' with a command the shell builds at run time (the guard can't tell it only reads)`));
  if (sub === "docker") refuse(DOCKER_MSG);
  if (sub && MXCLI_WRITES.has(sub)) refuse(MXCLI_MSG(`'mxcli ${sub}'`));
  if (sub === "widget" && ["init", "docs", "extract"].includes(second)) refuse(MXCLI_MSG(`'mxcli widget ${second}'`));
  if (sub === "fmt" && args.some((a) => /^(-w|--write)(=.*)?$/.test(a.v))) refuse(MXCLI_MSG("'mxcli fmt -w' (it rewrites files in place)"));
  if (sub === "diag" && args.some((a) => a.v === "--fix" || a.v.startsWith("--fix="))) refuse(MXCLI_MSG("'mxcli diag --fix'"));
  if (sub === "tui") refuse(MXCLI_MSG("'mxcli tui' (an interactive editor that can change the model)"));
  for (const c of cmds) judgeMdl(c);
  if (sub == null && !cmds.length) refuse(MXCLI_MSG("'mxcli' with no command (the REPL, which runs any MDL it is given)"));
}

// the mx commands of this call that may change an app: { words (null: built by the shell at run time), cwd (null: unknown) }
export const mxWrites = [];
let cwd = null; // where the command is by now: a cd moves it (a cd inside ( ) is taken to last, which is close enough)
const CD = new Set(["cd", "chdir", "pushd", "set-location", "push-location", "sl"]);
const winPath = (w) => (process.platform === "win32" ? w.replace(/^\/([a-z])(?=\/|$)/i, "$1:/") : w).replace(/^~(?=[\\/]|$)/, () => os.homedir());
function moved(args) {
  const to = args.find((a) => !a.flagLike && !/^\/d$/i.test(a.v));
  cwd = !to || to.dyn || BUILT.test(to.v) || to.v === "-" ? null : path.isAbsolute(winPath(to.v)) ? path.resolve(winPath(to.v)) : cwd && path.resolve(cwd, winPath(to.v));
}
// mx called through a variable ($mx convert ...) or Start-Process: known by its writing commands
const MX_WRITERS = /^(convert|update-widgets|module-import|merge|git-merge|translate|sync-java-dependencies|rename-design-properties|delete-private-values|set-[\w-]+)$/i;
function judgeMx(args) {
  if (args.some((a) => /^(-h|--help|\/\?)$/.test(a.v))) return;
  const sub = args.find((a) => !a.flagLike && !/^\/[A-Za-z?]/.test(a.v));
  if (!sub) return; // mx alone prints its commands
  if (sub.dyn || !MX_READS.has(sub.v.toLowerCase())) mxWrites.push({ words: args.map((a) => (a.dyn || BUILT.test(a.v) ? null : a.v)), cwd });
}

// Text another program runs (node -e, python -c, Start-Process ...): only mxcli writes can be seen in it.
const MXCLI_MENTION = /(?<![\w.-])mxcli(?:\.exe)?(?![\w.-])/i;
const MXCLI_COMMAND = /(?<![\w.-])mxcli(?:\.exe)?(?=["'`,\s\])]|$)/gi;
export function backstop(text) {
  for (const m of text.matchAll(MXCLI_COMMAND)) {
    // its own arguments: to the end of the line or command, quotes and list commas taken out
    const rest = text.slice(m.index + m[0].length).split(/[\n;|&]|\)\s*[;)]/)[0];
    const words = rest.split(/[\s,'"`\]\[]+/).filter(Boolean);
    let sub = null;
    for (let i = 0; i < words.length; i++) {
      if (/^(-p|--project|-o|--output|-f|--format)$/.test(words[i])) { i++; continue; }
      if (words[i].startsWith("-")) continue;
      sub = words[i].toLowerCase();
      break;
    }
    if (sub === "docker") refuse(DOCKER_MSG);
    if (sub && (MXCLI_WRITES.has(sub) || sub === "tui")) refuse(MXCLI_MSG(`'mxcli ${sub}' (in text another program runs)`));
    if (sub === "diag" && /--fix\b/.test(rest)) refuse(MXCLI_MSG("'mxcli diag --fix' (in text another program runs)"));
    if (/(?<![\w-])(-c|--command)(?![\w-])/.test(rest) && MDL_WRITE_WORD.test(rest)) refuse(MXCLI_MSG("'mxcli -c' with a statement that changes something (in text another program runs)"));
  }
}

// ---------- walking the command ----------

const PREFIXES = new Set(["&", ".", "sudo", "env", "time", "exec", "nohup", "command", "builtin", "nice", "timeout", "winpty", "stdbuf", "doas",
  "then", "do", "else", "elif", "if", "while", "until", "!", "{", "}"]);
export const SHELLS = new Set(["sh", "bash", "zsh", "dash", "ksh"]);
export const PWSH = new Set(["powershell", "pwsh"]);
const EVALS = new Set(["eval", "iex", "invoke-expression"]);
const OPAQUE = new Set(["node", "python", "python3", "py", "perl", "ruby", "deno", "bun", "start-process", "saps", "start", "invoke-command", "icm",
  "start-job", "wsl", "ssh", "xargs", "find", "parallel", "watch", "script", "runas", "schtasks", "wt", "mintty", "conhost", "awk", "gawk", "source", "npx", "npm", "pnpm", "yarn"]);
export const UNSEEN = Symbol("stdin the guard can't read"); // a pipe or file feeding a shell, its text unknown
export const KEYWORDS = new Set(["for", "foreach", "case", "function", "select", "switch", "trap", "try", "catch", "finally", "return", "exit", "break", "continue", "param"]);

// Throws a Refusal when the command writes the model from the command line.
export function judgeCommand(command, { powershell = false, from = null } = {}) {
  cwd = from;
  const ctx = { text: String(command || ""), vars: new Map(), pipedText: null, lastEcho: null };
  walk(String(command || ""), powershell, ctx, 0);
}

// Walks a command for another guard, which judges it instead of this one. Everywhere this file would judge, `visit` is asked:
//   command(name, args, head, text, again)  one command; true when that settles it, else the walk goes into shells, eval ...
//   built(head, args, text)                 a command whose name the shell builds at run time
//   script(name, text, again)               a here-document fed to a program that isn't a shell
//   unseen(text)                            a shell reads a script the walk can't see; the whole command
// `again` walks further: { walk(text, powershell), script(text, powershell) (walk, for a whole script), shell(name, args), stdin (text, UNSEEN or null) }.
export function visitCommand(command, powershell, visit) {
  walk(command, powershell, { text: command, vars: new Map(), pipedText: null, lastEcho: null, visit }, 0);
}

// A script something is given to run. When all of it is only known at run time, what it holds is looked for in the whole command.
const ONLY_UNKNOWN = /^\s*(?:\u0001(?:[.[][^\s/]*)?\s*)+$/;   // $x, $x.cmd, $x['a']
function walkScript(text, ps, ctx, depth) {
  if (ONLY_UNKNOWN.test(text)) (ctx.visit ? ctx.visit.unseen : backstop)(ctx.text);
  walk(text, ps, ctx, depth);
}

function walk(text, ps, ctx, depth) {
  if (depth > 12) refuse("the command nests shells too deeply for the guard to read.");
  if (!ps) text = text.replace(/\r/g, "");
  let prev = null;
  const body = [];
  const flush = () => {
    if (!body.length) return;
    const t = body.join("\n");
    body.length = 0;
    if (prev && SHELLS.has(prev)) walk(t, false, ctx, depth + 1);
    else if (prev && PWSH.has(prev)) walk(t, true, ctx, depth + 1);
    else if (prev && ctx.visit) ctx.visit.script(prev, t, { walk: (x, p) => walk(x, p, ctx, depth + 1) });
    else if (prev && OPAQUE.has(prev)) backstop(t);
  };
  for (const raw of splitStatements(text, ps)) {
    if (raw.startsWith(BODY) || raw.startsWith(XBODY)) { body.push(raw.slice(BODY.length)); if (ctx.visit && raw.startsWith(XBODY)) for (const x of expansions(raw.slice(XBODY.length))) walk(x, false, ctx, depth + 1); continue; }
    flush();
    if (raw === OPEN || raw === CLOSE) continue;
    if (raw.startsWith(JOIN)) {
      ctx.pipedText = raw.slice(JOIN.length) === "|" ? (ctx.lastEcho ?? UNSEEN) : null;
      continue;
    }
    let s = raw;
    const bal = parenBalance(raw);
    if (bal > 0 && /^\s*\(/.test(raw)) s = raw.replace(/^\s*/, "").slice(bal);
    else if (bal < 0 && /\)\s*$/.test(raw)) s = raw.replace(/\s*$/, "").slice(0, bal);
    for (const inner of subCommands(s, ps)) walk(inner, ps, { ...ctx, vars: new Map(ctx.vars) }, depth + 1);
    const pipedText = ctx.pipedText;
    ctx.lastEcho = null;
    prev = statementBody(s, ps, ctx, depth, pipedText);
    ctx.pipedText = null;
  }
  flush();
}

// the $( ) and backtick spans the shell runs in a line of an unquoted here-document, where quotes mean nothing
function expansions(line) {
  const out = [];
  for (let i = 0; i < line.length; i++) {
    if (line[i] === "\\") { i++; continue; }
    const at = line[i] === "$" && line[i + 1] === "(" ? i + 1 : line[i] === "`" ? i : -1;
    if (at < 0) continue;
    const e = line[i] === "$" ? skipSubst(line, at, false) : skipBacktick(line, at);
    out.push(line.slice(at + 1, e < 0 ? undefined : e - 1));
    i = e < 0 ? line.length : e - 1;
  }
  return out;
}

// ( minus ) outside quotes: > 0 opens a group the statement doesn't close, < 0 closes one opened before it
function parenBalance(s) {
  const t = s.replace(/'[^']*'|"(?:[^"\\`]|[\\`].)*"/g, "");
  return (t.match(/\(/g) || []).length - (t.match(/\)/g) || []).length;
}

export const verbOf = (w) => path.basename(String(w).replace(/\\/g, "/")).toLowerCase();
export const plain = (v) => v.replace(/\.(exe|cmd|bat|com|ps1)$/, "");

// PowerShell: the end of a run of [type] or [Attribute()] at i, spaces included; i when there is none
function skipTypes(s, i) {
  for (;;) {
    const from = i;
    while (/\s/.test(s[i] ?? "")) i++;
    if (s[i] !== "[") return s[i] === undefined ? from : i;
    if ((i = skipSquare(s, i)) < 0) return from;
  }
}
// [ ... ] at i, with quotes and brackets inside: the index past it, or -1
function skipSquare(s, i) {
  for (let j = i, open = 0; j < s.length; j++) {
    if (s[j] === "`") { j++; continue; }
    if (s[j] === "'" || s[j] === '"') { const e = s[j] === "'" ? skipSingle(s, j, true) : skipDouble(s, j, true); if (e < 0) return -1; j = e - 1; continue; }
    if (s[j] === "[") open++; else if (s[j] === "]" && --open === 0) return j + 1;
  }
  return -1;
}
// A PowerShell assignment: { name (null unless its target is one plain variable), add (+=), rest: what is assigned }, or null.
// Targets: $x, [type]$x, $x.member, $x['key'], [type]::Member, several with commas between, and any of these in ( ).
function psAssignment(s) {
  let i = 0, name = null, count = 0, plainTarget = true;
  for (;;) {
    const typed = skipTypes(s, i);
    if (s[typed] === "(") { const e = skipSubst(s, typed, true); if (e < 0) return null; i = e; plainTarget = false; }
    else if (s[typed] === "$") {
      const m = /^\$(?:\{(?:env:)?([^}]+)\}|(?:(?:script|global|local|private|env):)?([A-Za-z_]\w*))/i.exec(s.slice(typed, typed + 256));
      if (!m) return null;
      name = m[1] ?? m[2]; i = typed + m[0].length;
    } else if (typed > i && s.startsWith("::", typed)) { i = typed; plainTarget = false; }
    else return null;
    for (;;) {
      const member = /^(?:\.|::)(?:\w+|'[^']*'|"[^"]*"|\$\w+)/.exec(s.slice(i, i + 256));
      if (member) i += member[0].length;
      else if (s[i] === "[") { const e = skipSquare(s, i); if (e < 0) return null; i = e; }
      else break;
      plainTarget = false;
    }
    count++;
    while (/\s/.test(s[i] ?? "")) i++;
    if (s[i] !== ",") break;
    i++;
  }
  const op = /^([+\-*\/%]|\?\?)?=(?!=)\s*/.exec(s.slice(i, i + 4096));
  return op && { name: count === 1 && plainTarget ? name : null, add: op[1] === "+", rest: s.slice(i + op[0].length) };
}

// The variables a param( ... ) block names. A literal default is taken as the value, as mxcli's rules did before; another guard
// (visit) gets "unknown", since the call may pass something else.
function rememberParams(inside, ctx) {
  const parts = [""];
  for (let i = 0; i < inside.length; i++) {
    const c = inside[i];
    const e = c === "'" ? skipSingle(inside, i, true) : c === '"' ? skipDouble(inside, i, true) : c === "(" ? skipSubst(inside, i, true) : c === "[" ? skipSquare(inside, i) : 0;
    if (e < 0) return;
    if (e) { parts[parts.length - 1] += inside.slice(i, e); i = e - 1; } else if (c === ",") parts.push(""); else parts[parts.length - 1] += c;
  }
  for (const p of parts) {
    const name = /^\$([A-Za-z_]\w*)/.exec(p.slice(skipTypes(p, 0)))?.[1];
    if (!name) continue;
    const lit = /^(?:'((?:[^']|'')*)'|"([^"`$]*)")\s*$/.exec(psAssignment(p)?.rest ?? "");
    ctx.vars.set(name.toLowerCase(), !lit || ctx.visit ? MARK : lit[1] != null ? lit[1].replace(/''/g, "'") : lit[2]);
  }
}

// PowerShell operators: after a value ($x, 'text', 5) they make an expression, which runs nothing itself
const OPERATOR = /^-(?:[ci]?(?:eq|ne|gt|ge|lt|le|like|notlike|match|notmatch|contains|notcontains|in|notin|replace|split)|join|is|isnot|as|and|or|xor|band|bor|bxor|shl|shr|f)$/i;

function statementBody(s, ps, ctx, depth, pipedText = null) {
  let trimmed = s.trim();
  if (ps) { // param(...) on the same line as the command after it
    const at = skipTypes(trimmed, 0), p = /^param\s*\(/i.exec(trimmed.slice(at, at + 64));
    if (p) {
      const from = at + p[0].length, e = skipSubst(trimmed, from - 1, true);
      rememberParams(trimmed.slice(from, e < 0 ? undefined : e - 1), ctx);
      trimmed = e < 0 ? "" : trimmed.slice(e).trim();
    }
  }
  const set = ps ? psAssignment(trimmed) : null;
  if (!trimmed || (!set && trimmed.startsWith("("))) return null; // a ( ) group: its insides were walked already
  // PowerShell assignment: $x = 'literal' is remembered; <any target> = <command> runs the command
  if (set) {
    const { rest } = set, key = set.name?.toLowerCase();
    if (!key && !ctx.visit) backstop(trimmed);   // what such a target holds isn't remembered, so text that is run later is judged here
    const keep = (v) => { if (key) ctx.vars.set(key, set.add ? (ctx.vars.get(key) ?? MARK) + v : v); };
    const lit = /^(?:'((?:[^']|'')*)'|"([^"`$]*)")\s*$/.exec(rest);
    if (lit) { keep(lit[1] != null ? lit[1].replace(/''/g, "'") : lit[2]); return null; }
    const one = tokenize(rest, true, ctx.vars);
    if (/^(?:"|@['"])/.test(rest) && one.words.length === 1 && !one.redirs.length) { keep(one.words[0].v); return null; }
    keep(MARK);
    return rest ? statementBody(rest, ps, ctx, depth, pipedText) : null;
  }
  const { words, stdin: input } = tokenize(trimmed, ps, ctx.vars);
  // the script a shell here reads on stdin: literal (a here-string, echo '...' |), UNSEEN (a file, cat x |, a group), or none
  const stdinText = input.herestring != null ? input.herestring : input.heredoc ? null : input.file ? UNSEEN : pipedText;
  // a PowerShell statement that is only a string: its text goes down the pipe
  if (ps && words.length === 1 && words[0].quoted) { ctx.lastEcho = words[0].v; return null; }
  // so is one that is only a variable
  if (ps && /^\$(?:\w+:)?\w+$/.test(trimmed)) { ctx.lastEcho = words[0]?.dyn ? null : words[0]?.v ?? null; return null; }
  let i = 0;
  if (!ps) {
    while (i < words.length && /^[A-Za-z_][A-Za-z0-9_]*\+?=/.test(words[i].v) && !words[i].flagLike) i++;
    if (i === words.length) { // NAME=value alone: remembered
      for (const w of words) { const e = w.v.indexOf("="); ctx.vars.set(w.v.slice(0, e).replace(/\+$/, "").toLowerCase(), w.v.slice(e + 1)); }
      return null;
    }
    if (["export", "declare", "local", "readonly", "typeset"].includes(words[i].v)) {
      for (const w of words.slice(i + 1)) { const e = w.v.indexOf("="); if (e > 0) ctx.vars.set(w.v.slice(0, e).toLowerCase(), w.v.slice(e + 1)); }
      return null;
    }
  }
  let called = false;   // & or . before the head: it is run, whatever it is
  while (i < words.length) {
    const v = words[i].v.toLowerCase();
    if (PREFIXES.has(v)) {
      if (v === "&" || v === ".") called = true;
      i++;
      if (v === "env") while (i < words.length && (/^[A-Za-z_]\w*=/.test(words[i].v) || words[i].flagLike)) {
        if (words[i].v === "-C" || words[i].v === "--chdir") i++; // env -C DIR: DIR is its value
        i++;
      }
      // their own options, and the values those take (nice -n 10, sudo -u x, timeout -s KILL 5)
      const valued = { nice: ["-n"], sudo: ["-u", "-g", "-C", "-h", "-p", "-U", "-r", "-t"], doas: ["-u", "-C"], timeout: ["-s", "-k"], stdbuf: ["-i", "-o", "-e"] }[v] || [];
      if (["sudo", "doas", "nice", "timeout", "stdbuf", "exec", "command", "nohup", "time"].includes(v))
        while (i < words.length && words[i].flagLike) i += valued.includes(words[i].v) ? 2 : 1;
      if (v === "timeout") while (i < words.length && /^\d/.test(words[i].v)) i++;
      continue;
    }
    if (!ps && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[i].v)) { i++; continue; }
    break;
  }
  if (i >= words.length) return null;
  const head = words[i];
  const args = words.slice(i + 1);
  if (ps && ctx.visit && !called && /[$'"[!\d@]/.test(head.first) && args[0] && OPERATOR.test(args[0].v) && args[0].flagLike) return null;
  if (head.dyn && ctx.visit) { ctx.visit.built(head, args, trimmed); return null; }
  if (head.dyn) { if (args[0] && MX_WRITERS.test(args[0].v) && /(?<![A-Za-z])mx|\.mpr\b/i.test(trimmed)) judgeMx(args); backstop(trimmed); return null; } // a command the shell builds: only an mxcli mention can be judged
  const name = plain(verbOf(head.v));
  // for NAME in LIST: NAME is the list's one word (a pattern stays a pattern), or unknown
  if (name === "for" && !ps && args[0] && args[1] && args[1].v === "in") ctx.vars.set(args[0].v.toLowerCase(), args.length === 3 ? args[2].v : MARK);
  if (ctx.visit && ctx.visit.command(name, args, head, trimmed, { walk: (x, p) => walk(x, p, ctx, depth + 1), script: (x, p) => walkScript(x, p, ctx, depth + 1), shell: (n, a) => runShell(n, a, ctx, depth, stdinText), stdin: stdinText })) return name;
  if (KEYWORDS.has(name)) return name;
  if (name === "mxcli") { judgeMxcli(args); return name; }
  if (name === "mx") { judgeMx(args); return name; }
  if (CD.has(name)) { moved(args); return name; }
  if (["start-process", "saps", "start"].includes(name)) {
    const k = args.findIndex((a) => plain(verbOf(a.v)) === "mx");
    if (k >= 0) judgeMx(args.slice(k + 1).filter((a) => !/^-(argumentlist|args|wait|nonewwindow|filepath)$/i.test(a.v)).flatMap((a) => (a.parts ? a.parts.map((x) => x.v ?? x) : [a.v]).flatMap((v) => (/\.mpr$/i.test(v) ? [v] : v.split(/[,\s]+/))).map((v) => v.replace(/^['"]|['"]$/g, "")).filter(Boolean).map((v) => ({ ...a, v, flagLike: v.startsWith("-") }))));
  }
  if (["echo", "printf", "write-output", "write"].includes(name)) {
    const shown = args.filter((a, k) => !(name === "echo" && !ps && a.flagLike && /^-[neE]+$/.test(a.v) && k === 0));
    ctx.lastEcho = shown.some((a) => a.dyn) ? null : name === "printf" && shown[0] ? shown[0].v.replace(/\\n/g, "\n") : shown.map((a) => a.v).join(" ");
    return name;
  }
  if (SHELLS.has(name) || PWSH.has(name)) { runShell(name, args, ctx, depth, stdinText); return name; }
  if (name === "cmd") {
    // cmd /c "a b" and cmd /c"a b" run the text after /c; several words are joined back as typed
    const k = args.findIndex((a) => /^\/\/?[ckCK]/.test(a.v));
    if (k >= 0) {
      const glued = args[k].v.replace(/^\/\/?[ckCK]/, "");
      const after = args.slice(k + 1);
      const rest = after.map((a) => (/\s/.test(a.v) ? `"${a.v}"` : a.v));
      walk(!glued && after.length === 1 ? after[0].v : glued && !rest.length ? glued : [glued, ...rest].filter(Boolean).join(" "), true, ctx, depth + 1);
    }
    return name;
  }
  if (EVALS.has(name)) { walkScript(args.map((a) => a.v).join(" "), ps, ctx, depth + 1); return name; }
  if (OPAQUE.has(name) && !ctx.visit) backstop(trimmed);
  return name;
}

// A shell run with these arguments: walk the script it runs (-c, -Command), or the script it reads from stdin when
// that is literal (a here-string, echo '...' |). Stdin it can't read ({ echo ...; } | bash, cat x.sh | bash): the whole
// command is checked for a literal mxcli write. A script file's own text is not read (a known gap).
function runShell(name, args, ctx, depth, stdinText) {
  const fromStdin = () => {
    if (stdinText === UNSEEN) (ctx.visit ? ctx.visit.unseen : backstop)(ctx.text);
    else if (stdinText != null) walkScript(stdinText, PWSH.has(name), ctx, depth + 1);
  };
  if (SHELLS.has(name)) {
    const k = args.findIndex((a) => a.flagLike && /^-[a-zA-Z]*c[a-zA-Z]*$/.test(a.v) && !a.v.startsWith("--"));
    if (k >= 0) {
      let j = k + 1;
      if (args[j] && args[j].v === "--") j++;
      if (args[j]) walkScript(args[j].v, false, ctx, depth + 1);
      return;
    }
    if (args.some((a) => a.v === "-s") || !args.some((a) => !a.flagLike)) fromStdin();
    return;
  }
  const k = args.findIndex((a) => a.flagLike && /^-(c|co|com|comm|comma|comman|command)$/i.test(a.v));
  if (k >= 0) {
    const rest = args.slice(k + 1);
    if (rest.length === 1 && rest[0].v === "-") fromStdin();
    else walkScript(rest.map((a) => a.v).join(" "), true, ctx, depth + 1);
  } else if (!args.some((a) => a.flagLike && /^-(f|fi|fil|file)$/i.test(a.v))) {
    const rest = args.filter((a) => !a.flagLike);
    if (rest.length) walkScript(rest.map((a) => a.v).join(" "), true, ctx, depth + 1);
    else fromStdin();
  }
}

// ---------- an mx command that writes: the app closed, a restore point first ----------

// The .mpr files the words name (a file, or a folder holding one); a name that can't be read here is skipped.
function mprsNamed(words, from) {
  const out = [];
  for (const w of words) {
    if (!w || BUILT.test(w)) continue;
    if (!from && !path.isAbsolute(winPath(w))) continue;
    const p = path.resolve(from || "", winPath(w));
    try {
      if (/\.mpr$/i.test(p)) { if (fs.existsSync(p)) out.push(p); }
      else if (fs.statSync(p).isDirectory()) out.push(...fs.readdirSync(p).filter((f) => /\.mpr$/i.test(f)).map((f) => path.join(p, f)));
    } catch {}
  }
  return out;
}
const READ_ONLY = /(^|:)(model-reviewer|plan-critic|adjudicator)$/; // as in guard-reviewers.mjs
function openIn(mpr) {
  let pid = null;
  try { pid = JSON.parse(fs.readFileSync(`${mpr}.lock`, "utf8").replace(/^\uFEFF/, "")).ProcessId; } catch { return false; }
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; }
}
// The app's folder as it is now, new files included (git stash create leaves those out), as a commit on no branch; null when
// it matches the last commit. Built in an index of its own, so what is staged stays as it is.
function restorePoint(at) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mx-restore-"));
  const git = (...a) => execFileSync("git", ["-C", at, ...a], { encoding: "utf8", timeout: 20000, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, GIT_INDEX_FILE: path.join(tmp, "index") } }).trim();
  try {
    const own = path.resolve(at, execFileSync("git", ["-C", at, "rev-parse", "--git-path", "index"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim());
    if (fs.existsSync(own)) fs.copyFileSync(own, path.join(tmp, "index"));
    git("add", "-A", ".");
    const tree = git("write-tree");
    if (tree === git("rev-parse", "HEAD^{tree}")) return null;
    return git("-c", "user.name=mendix-agentic", "-c", "user.email=restore-point@localhost", "commit-tree", tree, "-p", "HEAD", "-m", "restore point before mx");
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
function mxBasics(event, deny) {
  const dir = projectDir(event), project = loadProject(dir);
  const targets = new Set();
  if (mxWrites.length && READ_ONLY.test(String(event.agent_type || ""))) deny(`${event.agent_type} is read-only, and this mx command can change an app. Report the finding instead.`);
  for (const { words, cwd: from } of mxWrites) {
    const verb = String(words[0] || "").toLowerCase();
    if (verb === "create-project") continue;
    // convert without --in-place reads its inputs and writes its last word
    const copy = verb === "convert" && !words.some((w) => /^(--in-place|-p)$/.test(w || ""));
    const named = mprsNamed(copy ? words.slice(-1) : words.slice(1), from);
    named.forEach((m) => targets.add(m));
    // a name that can't be read here may be the workspace's own app
    if (project && project.mprPath && (words.includes(null) || (!named.length && !copy))) targets.add(project.mprPath);
  }
  for (const mpr of targets) if (openIn(mpr)) deny(`this mx command can change ${path.basename(mpr)}, which is open in Studio Pro: Studio Pro would overwrite it or be left with an old copy. Close that Studio Pro first, then run it again.`);
  for (const mpr of targets) {
    const at = path.dirname(mpr);
    let line;
    try {
      const sha = restorePoint(at);
      line = sha ? `${sha}\tmx\trestore: git -C "${at}" checkout ${sha} -- .` : "(clean)\tmx\tworking tree matches HEAD";
    } catch (e) { line = `(failed)\tmx\t${e.message.split("\n")[0]}`; }
    if (project) try { fs.appendFileSync(path.join(stateDir(dir), "checkpoints.log"), `${new Date().toISOString()}\t${line}\n`); } catch {}
  }
}

// ---------- the hook ----------

const isMain = process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (isMain) {
  const event = readEvent();
  if (!event) {
    reply({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: "BLOCKED: the command-write guard couldn't read this tool call; refusing rather than guessing." } });
    process.exit(0);
  }
  const tool = String(event.tool_name || "");
  if (!SHELL_TOOLS.has(tool)) process.exit(0);
  const command = String((event.tool_input && event.tool_input.command) || "");
  const deny = (msg) => {
    reply({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: `BLOCKED: ${msg}` } });
    process.exit(0);
  };
  // Monitor takes a command or a WebSocket to watch (ws: { url }). With neither, its input isn't what these guards know how to read,
  // so none of them saw what would run. This refusal covers guard-vc, guard-discard and guard-portal too.
  if (tool === "Monitor" && typeof event.tool_input?.command !== "string" && !(event.tool_input?.command === undefined && event.tool_input?.ws?.url && typeof event.tool_input.ws.url === "string"))
    deny("the command-write guard couldn't find the command in this Monitor call; refusing rather than guessing. Run it with Bash (run_in_background) instead.");
  try {
    judgeCommand(command, { powershell: tool === "PowerShell", from: event.cwd || projectDir(event) });
    if (mxWrites.length && tool === "Monitor") deny(`Monitor stops its command at a time limit, which could cut this off half way, and this mx command ${mxWrites.every((w) => MX_WRITERS.test(w.words[0] || "")) ? "writes an app" : "isn't known to only read"}. Nothing was run. Run it with Bash, in the background if it is long.`);
    if (mxWrites.length) mxBasics(event, deny);
  } catch (e) {
    if (e instanceof Refusal) deny(e.message);
    // An internal error: refuse a command this guard exists for (one that names mxcli or mx), let the rest through.
    if (MXCLI_MENTION.test(command) || /(?<![\w.-])mx(\.exe)?(?![\w.-])/i.test(command))
      deny(`the command-write guard hit an internal error (${e.message}); refusing rather than guessing.`);
  }
  process.exit(0);
}
