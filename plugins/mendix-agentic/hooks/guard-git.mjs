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
import { execFileSync } from "node:child_process";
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
const PREFIXES = new Set(["&", ".", "sudo", "env", "time", "exec", "nohup", "command", "builtin", "nice"]);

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
  // git accepts any shortening of a long option (--f, --forc, --disc), so match those too; a shortening
  // git finds ambiguous is an error there, so refusing it costs nothing
  const long = (t, full, min) => t.length >= min && full.startsWith(t.split("=")[0]);
  // the letters of a short-option cluster (-qW), up to one that takes a value (-bname, -sHEAD)
  const shorts = (t, valued) => {
    if (!/^-[a-zA-Z]/.test(t) || t.startsWith("--")) return [];
    const out = [];
    for (const c of t.slice(1)) { out.push(c); if (valued.includes(c)) break; }
    return out;
  };
  if ((sub === "checkout" || sub === "switch") && rest.some((t) => shorts(t, "bBcCo").includes("f") || long(t, "--force", 3) || (sub === "switch" && long(t, "--discard-changes", 3))))
    return `\`git ${sub} --force\` throws away uncommitted changes irrecoverably`;
  // restore writes the working tree unless it only unstages (--staged without --worktree)
  if (sub === "restore") {
    const staged = rest.some((t) => shorts(t, "s").includes("S") || long(t, "--staged", 4));
    const worktree = rest.some((t) => shorts(t, "s").includes("W") || long(t, "--worktree", 3));
    const paths = rest.some((t) => !t.startsWith("-") || long(t, "--pathspec-from-file", 4));
    if (paths && !(staged && !worktree)) return "`git restore` on a file overwrites its working-tree changes irrecoverably";
  }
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
  let cmd = (event.tool_input && event.tool_input.command) || "";
  if (typeof cmd !== "string" || !cmd.trim() || !GIT_WORD.test(cmd)) return;
  const powershell = /powershell/i.test(event.tool_name || "");
  // PowerShell reads curly quotes as quotes; read them the same way so quoted text means the same thing
  if (powershell) cmd = cmd.replace(/[“”„]/g, '"').replace(/[‘’‚‛]/g, "'");
  const asks = [];
  const vars = new Map();
  vars.counts = assignmentCounts(cmd, powershell);
  // Setting where git keeps its repo or index points git somewhere other than the repo the guard
  // resolves, so it is refused outright for any command that runs git. Checked on the raw text: quoting
  // can't hide one (a commit message that writes one as an assignment is refused too).
  if (GIT_REDIRECT.test(cmd) || (powershell && GIT_REDIRECT.test(cmd.replace(/`/g, "")))) deny("this command sets a git location variable (GIT_DIR, GIT_WORK_TREE, GIT_COMMON_DIR or GIT_INDEX_FILE), which can point git at another repo. Use git -C <repo> instead.");
  const workspace = nativePath(process.env.CLAUDE_PROJECT_DIR || event.cwd || process.cwd());
  const project = loadProject(workspace);
  const start = nativePath(event.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd());
  vars.free = freeRepos(project, workspace);
  vars.start = start;
  // A change can skip the question only when the whole command is plain git statements and nothing else
  // (no variables, pipes, brackets, redirection, folder changes or other programs), so the folder it starts
  // in is the folder git runs in, and nothing else can set where git writes.
  vars.plain = vars.free.size > 0 && plainGitOnly(cmd, powershell);
  judgeCommand(cmd, start, powershell, vars, asks, 0);
  if (asks.length) ask(`Git changes ask first in this project (${[...new Set(asks)].join(", ")}). ${project?.backup?.autoPush ? " The workspace backs itself up automatically at the end of each turn." : ""}`);
}

// A statement that runs git after bash `NAME=value` words or a prefix command (env, time, command, nice...).
const ASSIGN_WORD = /^[A-Za-z_][A-Za-z0-9_]*=/;
const ASSIGN_GIT = /^\s*(?:(?:[A-Za-z_][A-Za-z0-9_]*=(?:"[^"]*"|'[^']*'|\S*)|env|sudo|time|nohup|exec|command|builtin|nice)\s+)+["']?(?:\S*[\\/])?git(?:\.exe)?["']?(?:\s|$)/i;
const GIT_REDIRECT = /\bGIT_(DIR|WORK_TREE|COMMON_DIR|INDEX_FILE)\s*\+?=|\$env:GIT_(DIR|WORK_TREE|COMMON_DIR|INDEX_FILE)\b|env:[\\/]?GIT_(DIR|WORK_TREE|COMMON_DIR|INDEX_FILE)\b/i;

// True when every statement is `git …` with nothing that could run, expand or redirect anything else.
// Quoted text counts only when nothing inside it can expand (single quotes, or double quotes without $ or `).
// One left-to-right scan: printable ASCII only; outside quotes only plain word characters, `;` and `&&`;
// inside double quotes nothing that expands ($, `, and in bash \). Statements are split by the same scan.
function plainGitOnly(cmd, powershell) {
  if (!/^[\x20-\x7E]*$/.test(cmd)) return false;
  const statements = [""];
  let quote = null;
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i];
    if (quote) {
      if (c === quote) {
        // PowerShell 5.1 hands git a quoted argument ending in \ or holding " without escaping it, so git
        // would split it into more arguments than the guard sees
        if (powershell && cmd[i - 1] === "\\") return false;
        // a quoted word stands alone: PowerShell 5.1 splits 'a'b into two arguments where bash joins
        // them, and drops an empty '' entirely, so neither is plain
        if (cmd[i - 1] === quote || (i + 1 < cmd.length && !/[\s;&]/.test(cmd[i + 1]))) return false;
        quote = null; statements[statements.length - 1] += "Q"; continue;
      }
      if (quote === '"' && (c === "$" || c === "`" || (!powershell && c === "\\"))) return false;
      if (powershell && quote === "'" && c === '"') return false;
      continue;
    }
    if (c === "'" || c === '"') {
      if (i > 0 && !/[\s;&]/.test(cmd[i - 1])) return false; // a quote opens only at the start of a word
      quote = c; continue;
    }
    if (c === ";") { statements.push(""); continue; }
    if (c === "&" && cmd[i + 1] === "&") { statements.push(""); i++; continue; }
    if (!/[A-Za-z0-9 _.\/:@=+,-]/.test(c) && !(powershell && c === "\\")) return false;
    if (powershell && c === "@") return false; // splatting
    statements[statements.length - 1] += c;
  }
  if (quote) return false;
  return statements.every((s) => /^\s*git(\.exe)?\s+\S/i.test(s));
}

// The repos a project lets git change without asking (git.freeRepos), as resolved repo roots. Each entry
// must be a folder inside the workspace (not the workspace itself) that is the top of its own repo, and
// not a Mendix repo; any other entry frees nothing.
function freeRepos(project, workspace) {
  const roots = new Set();
  let ws;
  try { ws = fs.realpathSync.native(workspace); } catch { return roots; }
  for (const rel of project?.git?.freeRepos ?? []) {
    if (typeof rel !== "string" || path.isAbsolute(rel) || rel.split(/[\\/]/).includes("..")) continue;
    let dir;
    try { dir = fs.realpathSync.native(path.resolve(workspace, rel)); } catch { continue; }
    const key = (p) => path.normalize(p).replace(/[\\/]+$/, "").toLowerCase();
    if (key(dir) === key(ws) || !key(dir).startsWith(key(ws) + path.sep)) continue;
    const root = repoRoot(dir);
    if (!root || key(root) !== key(dir) || isModelRepo(root)) continue;
    roots.add(key(root));
  }
  return roots;
}

// Whether one git command may skip the question: a plain command (above), whose only top-level option is
// one `-C` naming a listed repo, doing one of a few everyday things in exactly these shapes. Anything the
// guard can't vouch for asks, as before. Note a free commit, push or checkout still runs that repo's own
// git hooks, like any git command.
const NAME = /^[A-Za-z0-9_][A-Za-z0-9_./-]*$/;
function git1(root, args) {
  return execFileSync("git", ["-C", root, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
}
function isFree(sub, rest, cTargets, otherTop, vars, cwd) {
  if (!vars.plain || otherTop || cTargets.length !== 1) return false;
  let t = nativePath(cTargets[0]);
  if (!path.isAbsolute(t)) t = path.resolve(cwd, t);
  const root = repoRoot(t);
  const key = (p) => path.normalize(p).replace(/[\\/]+$/, "").toLowerCase();
  if (!root || key(root) !== key(t) || !vars.free.has(key(root))) return false;
  try {
    // the repo's own config must not move its working tree or git folder elsewhere
    const [top, gitDir, common] = git1(root, ["rev-parse", "--show-toplevel", "--absolute-git-dir", "--path-format=absolute", "--git-common-dir"]).split(/\r?\n/);
    const dotGit = path.join(root, ".git");
    if (key(nativePath(top)) !== key(root) || key(nativePath(gitDir)) !== key(dotGit) || key(nativePath(common || "")) !== key(dotGit)) return false;
    // nor send its refs or objects elsewhere: no commondir file, and no linked .git, refs or objects folder
    if (fs.existsSync(path.join(dotGit, "commondir"))) return false;
    try { if (fs.readFileSync(path.join(dotGit, "objects", "info", "alternates"), "utf8").trim()) return false; } catch {}
    for (const p of [dotGit, path.join(dotGit, "refs"), path.join(dotGit, "objects")]) {
      if (key(fs.realpathSync.native(p)) !== key(p)) return false;
    }
  } catch { return false; }
  switch (sub) {
    case "add":
      return rest.every((x) => !x.startsWith("-") || ["-A", "--all", "-u", "--update"].includes(x));
    case "commit": {
      for (let i = 0; i < rest.length; i++) {
        const x = rest[i];
        if (["-m", "-am", "--message"].includes(x)) { i++; continue; }
        if (["-a", "--all", "-q", "--quiet"].includes(x)) continue;
        if (x.startsWith("-")) return false;
      }
      return true;
    }
    case "push": {
      // `push [-u] <remote> [<branch> | HEAD:<branch>]`, to a remote of this repo whose push address is a network one
      const args = rest.filter((x) => !["-u", "--set-upstream", "-q", "--quiet"].includes(x));
      if (args.some((x) => x.startsWith("-")) || args.length < 1 || args.length > 2) return false;
      if (!NAME.test(args[0]) || (args[1] && !(NAME.test(args[1]) || /^HEAD:[A-Za-z0-9_][A-Za-z0-9_./-]*$/.test(args[1])))) return false;
      try {
        if (!git1(root, ["remote"]).split(/\r?\n/).includes(args[0])) return false;
        // git pushes to every push address, so every one must be a network one
        const urls = git1(root, ["remote", "get-url", "--push", "--all", args[0]]).split(/\r?\n/).filter(Boolean);
        return urls.length > 0 && urls.every((u) => /^(https?|ssh):\/\/|^[\w.-]+@[\w.-]+:/.test(u));
      } catch { return false; }
    }
    case "checkout":
      // create or reset a branch: `checkout -b|-B <name> [<start>]`
      return ["-b", "-B"].includes(rest[0]) && rest.length >= 2 && rest.length <= 3 && rest.slice(1).every((x) => NAME.test(x));
    case "switch":
      // `switch -c|-C <name> [<start>]`, or `switch <existing branch>`
      if (["-c", "-C"].includes(rest[0])) return rest.length >= 2 && rest.length <= 3 && rest.slice(1).every((x) => NAME.test(x));
      if (rest.length !== 1 || !NAME.test(rest[0])) return false;
      try { git1(root, ["show-ref", "--verify", "--quiet", `refs/heads/${rest[0]}`]); return true; } catch { return false; }
    default:
      return false;
  }
}

function judgeCommand(cmd, cwd, powershell, vars, asks, depth) {
  if (depth > 5) deny("git nested too deeply in sub-commands to analyse. Run git directly.");
  for (const raw of splitStatements(cmd, powershell)) {
    const stmt = raw.trim();
    if (!stmt) continue;
    const assigned = depth === 0 ? literalAssignment(stmt, powershell) : null;
    if (assigned) { if (vars.counts.get(assigned[0]) === 1) vars.set(assigned[0], assigned[1]); continue; }
    const relevant = GIT_INVOKE.test(raw) || ASSIGN_GIT.test(stmt) || (INTERP_HEAD.test(stmt) && GIT_WORD.test(stmt)) ||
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
    // `env`, `sudo` and the like, and bash `NAME=value` words before the command, are not the command.
    while (toks.length && (PREFIXES.has(toks[0]) || ASSIGN_WORD.test(toks[0]))) toks.shift();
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
    const cTargets = [];
    let otherTop = false; // any top-level option but -C: the command then never skips the question
    const target = (v) => nativePath(expandTarget(v, vars));
    let sub = null, i = 1, globalConfig = false;
    while (i < toks.length) {
      const t = toks[i];
      if (t === "-C" && i + 1 < toks.length) { targets.push(target(toks[i + 1])); cTargets.push(expandTarget(toks[i + 1], vars)); i += 2; continue; }
      if (t.startsWith("-C") && t.length > 2) { targets.push(target(t.slice(2))); cTargets.push(expandTarget(t.slice(2), vars)); i += 1; continue; }
      const m = /^--(work-tree|git-dir)(?:=(.*))?$/.exec(t);
      if (m) {
        const v = m[2] != null ? m[2] : toks[i + 1];
        otherTop = true;
        if (v != null) targets.push(m[1] === "git-dir" ? path.dirname(target(v)) : target(v));
        i += m[2] != null ? 1 : 2;
        continue;
      }
      if (t === "-c" && i + 1 < toks.length) { globalConfig = otherTop = true; i += 2; continue; }
      if (/^--config-env(=|$)/.test(t)) { globalConfig = otherTop = true; i += t.includes("=") ? 1 : 2; continue; }
      if (t.startsWith("-")) { otherTop = true; i += 1; continue; }
      // exact case: git runs a built-in only when its case matches, and anything else as an alias
      // (matched in any case), so `git Commit` is not `git commit`
      sub = t;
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
    for (const tg of dirs) {
      if (targets.length && VARIABLE.test(tg)) deny(`git target '${tg}' contains an unexpanded variable; the guard cannot tell which repo it resolves to. Use a literal path.`);
      const d = path.isAbsolute(tg) ? tg : path.resolve(cwd, tg);
      const model = isModelRepo(d);
      if (model == null && !readonly && sub !== "init" && sub !== "clone") deny(`cannot resolve a git repo for '${d}'; refusing 'git ${sub}'.`);
      if (model && !readonly) deny(MODEL_MSG(sub, repoRoot(d)));
    }
    if (!readonly && !isFree(sub, rest, cTargets, otherTop, vars, cwd)) asks.push(`git ${sub}`);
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
