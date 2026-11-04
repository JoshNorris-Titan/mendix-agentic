// PreToolUse git guard for Bash and PowerShell. Decides from the RESOLVED TARGET (which
// repo the command acts on), not from flag shapes. Ported from Titan Time's guard-git.py,
// whose header records the three defects of the regex it replaced.
//
//   * A Mendix repo (its git root holds a *.mpr) allows read-only git only. Josh commits
//     from Studio Pro; a CLI commit loses metadata and can break Mendix Cloud deploys.
//   * Any repo denies the forms whose only effect is to destroy uncommitted work.
//   * Any other git command that changes something asks Josh first, except in a repo the
//     project lists in git.freeRepos (never a Mendix repo). The workspace's auto-push hook
//     is not a tool call, so it is not affected.
//   * Anything that mentions git and cannot be parsed is denied. Fails closed.
//   * Targets are resolved as the shell would: Git Bash's /c/... (and /cygdrive/c, /mnt/c,
//     ~) become native paths; separators inside quotes do not split a statement; a
//     variable target is used only when the same command assigns it a literal exactly
//     once; git inside $( ), ( ) or backticks is judged on its own.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { readEvent, reply, loadProject } from "./lib.mjs";

// Read-only subcommands. An allow-list: a subcommand git adds later, or a local alias,
// is treated as a change rather than silently passed.
const READONLY = new Set([
  "status", "diff", "log", "show", "rev-parse", "branch", "ls-files", "ls-tree",
  "cat-file", "for-each-ref", "describe", "blame", "shortlog", "remote", "rev-list",
  "name-rev", "check-ignore", "check-attr", "config", "count-objects", "grep",
  "whatchanged", "reflog", "fetch", "version", "help", "verify-pack", "cherry", "merge-base", "ls-remote",
]);
// `branch`, `remote` and `config` can also write. Their write forms ask.
const READONLY_UNLESS = {
  branch: (r) => r.some((t) => /^-(d|D|m|M|c|C|f)$|^--(delete|move|copy|force|set-upstream-to|unset-upstream)/.test(t)),
  remote: (r) => r.length > 0 && !["-v", "--verbose", "show", "get-url"].includes(r[0]),
  config: (r) => !r.some((t) => /^(--get|--get-all|--get-regexp|--list|-l)$/.test(t)) && r.filter((t) => !t.startsWith("-")).length > 1,
  // --upload-pack (git takes any unique prefix, so --up…) names a program for git to run.
  "ls-remote": (r) => r.some((t) => /^--up/.test(t)),
  fetch: (r) => r.some((t) => /^--up/.test(t)),
};

const INTERPRETERS = new Set(["sh", "bash", "zsh", "powershell", "powershell.exe", "pwsh", "cmd", "cmd.exe", "iex", "invoke-expression", "xargs", "find", "eval", "start-process"]);
const CD_VERBS = new Set(["cd", "chdir", "pushd", "set-location", "sl", "push-location"]);
const PREFIXES = new Set(["&", ".", "sudo", "env", "time", "exec", "nohup"]);

// git at a command position, also by path ("C:\Program Files\Git\cmd\git.exe") or after
// PowerShell's call operator.
const GIT_INVOKE = /(?:^|[;&|\n(]\s*)\s*(?:&\s*)?(?:"[^"]*[\\/]|'[^']*[\\/]|[^\s"';&|]*[\\/])?git(?:\.exe)?["']?(?:\s|$)/i;
const INTERP_HEAD = /^\s*(?:sh|bash|zsh|powershell|pwsh|cmd|iex|invoke-expression|xargs|find|eval|start-process)\b/i;
const GIT_WORD = /(^|[^A-Za-z0-9_-])git(\.exe)?([^A-Za-z0-9_-]|$)/i;
const VARIABLE = /[$`]|%[A-Za-z_][A-Za-z0-9_]*%/;

class ParseError extends Error {}

function deny(reason) {
  reply({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: `BLOCKED: ${reason}` } });
  process.exit(0);
}
function ask(reason) {
  reply({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "ask", permissionDecisionReason: reason } });
  process.exit(0);
}

// Split one statement into words. Bash: POSIX quoting, backslash escapes. PowerShell:
// backslash is a path separator, backtick escapes.
function tokenize(s, powershell) {
  const out = [];
  let cur = "", has = false, q = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q === "'") {
      if (c === "'") q = null; else cur += c;
      continue;
    }
    if (q === '"') {
      if (c === '"') { q = null; continue; }
      if (!powershell && c === "\\" && i + 1 < s.length && '"\\$`'.includes(s[i + 1])) { cur += s[++i]; continue; }
      if (powershell && c === "`" && i + 1 < s.length) { cur += s[++i]; continue; }
      cur += c;
      continue;
    }
    if (c === "'" || c === '"') { q = c; has = true; continue; }
    if (/\s/.test(c)) { if (has) { out.push(cur); cur = ""; has = false; } continue; }
    if (!powershell && c === "\\" && i + 1 < s.length) { cur += s[++i]; has = true; continue; }
    if (powershell && c === "`" && i + 1 < s.length) { cur += s[++i]; has = true; continue; }
    cur += c; has = true;
  }
  if (q) throw new ParseError("unbalanced quote");
  if (has) out.push(cur);
  return out;
}

function repoRoot(p) {
  let d;
  try { d = fs.realpathSync.native(p); } catch { return null; }
  for (;;) {
    if (fs.existsSync(path.join(d, ".git"))) return d;
    const parent = path.dirname(d);
    if (parent === d) return null;
    d = parent;
  }
}

function isModelRepo(p) {
  const root = repoRoot(p);
  if (root == null) return null;
  try { return fs.readdirSync(root).some((n) => n.toLowerCase().endsWith(".mpr")); } catch { return null; }
}

function destructive(sub, rest) {
  if (sub === "reset" && rest.some((t) => ["--hard", "--merge", "--keep"].includes(t)))
    return "`git reset --hard/--merge/--keep` discards uncommitted work irrecoverably";
  if (sub === "clean" && rest.some((t) => /^-[a-zA-Z]*[fdx]/.test(t)))
    return "`git clean -f/-d/-x` deletes untracked files irrecoverably";
  if ((sub === "checkout" || sub === "restore") && (rest.includes("--") || rest.includes(".") || rest.some((t) => t.endsWith("/") || t.endsWith("\\"))))
    return `\`git ${sub}\` with a pathspec overwrites working-tree files irrecoverably`;
  if (sub === "stash" && ["drop", "clear"].includes(rest[0]))
    return `\`git stash ${rest[0]}\` deletes stashed work irrecoverably`;
  return null;
}

const MODEL_MSG = (sub, root) =>
  `'git ${sub}' targets the Mendix checkout at ${root}. Model changes stay uncommitted: Josh reviews, saves and commits from Studio Pro. A CLI commit loses metadata and can break the Mendix Cloud deploy.`;

// Git Bash spells Windows paths /c/Users/...; Node on Windows reads that as \c\Users on the
// current drive, which is no repo at all. Map the drive forms (and ~) to native paths before
// deciding which repo a command targets. On other platforms only ~ is expanded.
function nativePath(p) {
  if (typeof p !== "string") return p;
  if (p === "~" || p.startsWith("~/") || p.startsWith("~\\")) p = os.homedir() + p.slice(1);
  if (process.platform !== "win32") return p;
  const m = /^\/(?:cygdrive\/|mnt\/)?([a-zA-Z])(?=\/|$)(.*)$/.exec(p);
  if (m) return `${m[1].toUpperCase()}:\\${m[2].replace(/^\/+/, "").replace(/\//g, "\\")}`;
  return p;
}

// Split a command into statements at ; & | && || and newlines, but not at a separator
// inside quotes on the same line ("--format=%h|%s", a commit message with a semicolon).
// A newline always ends a statement and resets the quote state, so a quote opened in a
// heredoc body can never hide the lines after it.
function splitStatements(cmd, powershell) {
  const out = [];
  for (const line of cmd.split("\n")) {
    let cur = "", q = null;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (q) {
        if (c === q) q = null;
        else if (q === '"' && !powershell && c === "\\" && i + 1 < line.length) { cur += c + line[++i]; continue; }
        else if (q === '"' && powershell && c === "`" && i + 1 < line.length) { cur += c + line[++i]; continue; }
        cur += c;
        continue;
      }
      if (c === "'" || c === '"') { q = c; cur += c; continue; }
      if (!powershell && c === "\\" && i + 1 < line.length) { cur += c + line[++i]; continue; }
      if (powershell && c === "`" && i + 1 < line.length) { cur += c + line[++i]; continue; }
      if (c === ";" || c === "&" || c === "|") {
        out.push(cur);
        cur = "";
        while (i + 1 < line.length && (line[i + 1] === "&" || line[i + 1] === "|")) i++;
        continue;
      }
      cur += c;
    }
    out.push(cur);
  }
  return out;
}

// The inner text of every $( ... ), ( ... ) and `...` span (bash) in a statement, so git
// run inside a command substitution or a PowerShell sub-expression is judged too.
function subCommands(stmt, powershell) {
  const out = [];
  const stack = [];
  for (let i = 0; i < stmt.length; i++) {
    if (stmt[i] === "(") stack.push(i + 1);
    else if (stmt[i] === ")" && stack.length) { const s = stack.pop(); out.push(stmt.slice(s, i)); }
  }
  if (stack.length) out.push(stmt.slice(stack[0]));
  if (!powershell) for (const m of stmt.matchAll(/`([^`]*)`?/g)) out.push(m[1]);
  return out.filter((s) => GIT_WORD.test(s));
}

// Variables: a git target that is a variable is used only when the same command assigns it
// a plain literal exactly once, as its own statement, before the git statement
// (PowerShell `$m = "C:\x"`, bash `M="/c/x"`). Any other variable target is refused.
function assignmentCounts(cmd, powershell) {
  const counts = new Map();
  const any = powershell ? /\$([A-Za-z_][A-Za-z0-9_]*)\s*[-+*/]?=(?!=)/g : /(?:^|[\s;&|(])([A-Za-z_][A-Za-z0-9_]*)\+?=/g;
  for (const m of cmd.matchAll(any)) counts.set(m[1].toLowerCase(), (counts.get(m[1].toLowerCase()) || 0) + 1);
  return counts;
}
function literalAssignment(stmt, powershell) {
  const m = powershell
    ? /^\$([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(?:"([^"$`]*)"|'([^']*)')$/.exec(stmt)
    : /^([A-Za-z_][A-Za-z0-9_]*)=(?:"([^"$`\\]*)"|'([^']*)'|([^\s"'$`\\;&|()<>]+))$/.exec(stmt);
  return m ? [m[1].toLowerCase(), m[2] ?? m[3] ?? m[4]] : null;
}

function expandTarget(t, vars) {
  const m = /^\$(?:\{([A-Za-z_][A-Za-z0-9_]*)\}|([A-Za-z_][A-Za-z0-9_]*))$/.exec(t);
  if (!m) return t;
  const v = vars.get((m[1] || m[2]).toLowerCase());
  return v == null ? t : v;
}

const cdTarget = (toks) => {
  const args = toks.slice(1).filter((t) => !/^-(path|literalpath)$/i.test(t));
  return args.length ? nativePath(args[0]) : null;
};

function judge(event) {
  const cmd = (event.tool_input && event.tool_input.command) || "";
  if (typeof cmd !== "string" || !cmd.trim() || !GIT_WORD.test(cmd)) return;
  const powershell = /powershell/i.test(event.tool_name || "");
  const asks = [];
  const vars = new Map();
  vars.counts = assignmentCounts(cmd, powershell);
  const workspace = nativePath(process.env.CLAUDE_PROJECT_DIR || event.cwd || process.cwd());
  const project = loadProject(workspace);
  vars.free = freeRepos(project, workspace);
  judgeCommand(cmd, nativePath(event.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd()), powershell, vars, asks, 0);
  if (asks.length) ask(`Git changes ask first in this project (${[...new Set(asks)].join(", ")}). ${project?.backup?.autoPush ? " The workspace backs itself up automatically at the end of each turn." : ""}`);
}

// The repos a project lets git change without asking (git.freeRepos), as resolved repo roots.
// A listed folder that isn't a repo, or is a Mendix repo, frees nothing.
function freeRepos(project, workspace) {
  const roots = new Set();
  for (const rel of project?.git?.freeRepos ?? []) {
    const root = repoRoot(path.resolve(workspace, rel));
    if (root && !isModelRepo(root)) roots.add(path.normalize(root).toLowerCase());
  }
  return roots;
}

function judgeCommand(cmd, cwd, powershell, vars, asks, depth) {
  if (depth > 5) deny("git nested too deeply in sub-commands to analyse. Run git directly.");
  for (const raw of splitStatements(cmd, powershell)) {
    const stmt = raw.trim();
    if (!stmt) continue;
    const assigned = depth === 0 ? literalAssignment(stmt, powershell) : null;
    if (assigned) { if (vars.counts.get(assigned[0]) === 1) vars.set(assigned[0], assigned[1]); continue; }
    const relevant = GIT_INVOKE.test(raw) || (INTERP_HEAD.test(stmt) && GIT_WORD.test(stmt)) ||
      (!powershell && /`\s*(?:[^`\s]*[\\/])?git(?:\.exe)?(?:\s|`|$)/i.test(raw));
    let toks;
    if (!relevant) {
      try { toks = tokenize(stmt, powershell); } catch { continue; }
      if (toks.length > 1 && CD_VERBS.has(path.basename(toks[0]).toLowerCase())) { const t = cdTarget(toks); if (t) cwd = path.resolve(cwd, t); }
      continue;
    }
    try { toks = tokenize(stmt, powershell); } catch {
      deny("could not parse this git command. Run the git part as its own simple, quoted command.");
    }
    while (toks.length && PREFIXES.has(toks[0])) toks.shift();
    if (!toks.length) continue;
    const head = path.basename(toks[0].replace(/\\/g, "/")).toLowerCase();
    if (CD_VERBS.has(head)) { const t = cdTarget(toks); if (t) cwd = path.resolve(cwd, t); continue; }
    if (INTERPRETERS.has(head)) deny(`git invoked through ${head} cannot be analysed. Run git directly.`);
    if (head !== "git" && head !== "git.exe") {
      // git at a command position inside $( ), ( ) or backticks: judge the inner command.
      for (const inner of subCommands(stmt, powershell)) judgeCommand(inner, cwd, powershell, vars, asks, depth + 1);
      continue;
    }

    const targets = [];
    const target = (v) => nativePath(expandTarget(v, vars));
    let sub = null, i = 1, globalConfig = false;
    while (i < toks.length) {
      const t = toks[i];
      if (t === "-C" && i + 1 < toks.length) { targets.push(target(toks[i + 1])); i += 2; continue; }
      if (t.startsWith("-C") && t.length > 2) { targets.push(target(t.slice(2))); i += 1; continue; }
      const m = /^--(work-tree|git-dir)(?:=(.*))?$/.exec(t);
      if (m) {
        const v = m[2] != null ? m[2] : toks[i + 1];
        if (v != null) targets.push(m[1] === "git-dir" ? path.dirname(target(v)) : target(v));
        i += m[2] != null ? 1 : 2;
        continue;
      }
      if (t === "-c" && i + 1 < toks.length) { globalConfig = true; i += 2; continue; }
      if (/^--config-env(=|$)/.test(t)) { globalConfig = true; i += t.includes("=") ? 1 : 2; continue; }
      if (t.startsWith("-")) { i += 1; continue; }
      sub = t.toLowerCase();
      break;
    }
    if (sub == null) continue;
    const rest = toks.slice(i + 1);

    const reason = destructive(sub, rest);
    if (reason) deny(`${reason}. Commit or stash deliberately instead.`);

    // A config set on the command line (core.sshCommand, protocol.ext.allow, …) can make a
    // network command run a program, so those aren't read-only with one.
    const readonly = READONLY.has(sub) && !(READONLY_UNLESS[sub] && READONLY_UNLESS[sub](rest)) &&
      !(globalConfig && (sub === "fetch" || sub === "ls-remote"));
    const dirs = targets.length ? targets : [cwd];
    let free = sub !== "init" && sub !== "clone";
    for (const tg of dirs) {
      if (targets.length && VARIABLE.test(tg)) deny(`git target '${tg}' contains an unexpanded variable; the guard cannot tell which repo it resolves to. Use a literal path.`);
      const d = path.isAbsolute(tg) ? tg : path.resolve(cwd, tg);
      const model = isModelRepo(d);
      if (model == null && !readonly && sub !== "init" && sub !== "clone") deny(`cannot resolve a git repo for '${d}'; refusing 'git ${sub}'.`);
      if (model && !readonly) deny(MODEL_MSG(sub, repoRoot(d)));
      const root = repoRoot(d);
      if (!root || !vars.free?.has(path.normalize(root).toLowerCase())) free = false;
    }
    if (!readonly && !free) asks.push(`git ${sub}`);
  }
}

const event = readEvent();
if (!event) process.exit(0);
try {
  judge(event);
} catch (e) {
  // Fail closed for anything that mentions git; let everything else through.
  const cmd = (event.tool_input && event.tool_input.command) || "";
  if (GIT_WORD.test(String(cmd))) deny(`the git guard hit an internal error (${e.message}); refusing rather than guessing.`);
}
process.exit(0);
