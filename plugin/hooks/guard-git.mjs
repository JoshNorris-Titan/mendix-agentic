// PreToolUse git guard for Bash and PowerShell. Decides from the RESOLVED TARGET (which
// repo the command acts on), not from flag shapes. Ported from Titan Time's guard-git.py,
// whose header records the three defects of the regex it replaced.
//
//   * A Mendix repo (its git root holds a *.mpr) allows read-only git only. Josh commits
//     from Studio Pro; a CLI commit loses metadata and can break Mendix Cloud deploys.
//   * Any repo denies the forms whose only effect is to destroy uncommitted work.
//   * Any other git command that changes something asks Josh first. The workspace's
//     auto-push hook is not a tool call, so it is not affected.
//   * Anything that mentions git and cannot be parsed is denied. Fails closed.
import fs from "node:fs";
import path from "node:path";
import { readEvent, reply } from "./lib.mjs";

// Read-only subcommands. An allow-list: a subcommand git adds later, or a local alias,
// is treated as a change rather than silently passed.
const READONLY = new Set([
  "status", "diff", "log", "show", "rev-parse", "branch", "ls-files", "ls-tree",
  "cat-file", "for-each-ref", "describe", "blame", "shortlog", "remote", "rev-list",
  "name-rev", "check-ignore", "check-attr", "config", "count-objects", "grep",
  "whatchanged", "reflog", "fetch", "version", "help", "verify-pack", "cherry",
]);
// `branch`, `remote` and `config` can also write. Their write forms ask.
const READONLY_UNLESS = {
  branch: (r) => r.some((t) => /^-(d|D|m|M|c|C|f)$|^--(delete|move|copy|force|set-upstream-to|unset-upstream)/.test(t)),
  remote: (r) => r.length > 0 && !["-v", "--verbose", "show", "get-url"].includes(r[0]),
  config: (r) => !r.some((t) => /^(--get|--get-all|--get-regexp|--list|-l)$/.test(t)) && r.filter((t) => !t.startsWith("-")).length > 1,
};

const INTERPRETERS = new Set(["sh", "bash", "zsh", "powershell", "powershell.exe", "pwsh", "cmd", "cmd.exe", "iex", "invoke-expression", "xargs", "find", "eval", "start-process"]);
const CD_VERBS = new Set(["cd", "chdir", "pushd", "set-location", "sl", "push-location"]);
const PREFIXES = new Set(["&", ".", "sudo", "env", "time", "exec", "nohup"]);

const SEP = /\s*(?:&&|\|\||[;&|\n])\s*/;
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

function judge(event) {
  const cmd = (event.tool_input && event.tool_input.command) || "";
  if (typeof cmd !== "string" || !cmd.trim() || !GIT_WORD.test(cmd)) return;
  const powershell = /powershell/i.test(event.tool_name || "");
  let cwd = event.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd();
  const asks = [];

  for (const raw of cmd.split(SEP)) {
    const stmt = raw.trim();
    if (!stmt) continue;
    const relevant = GIT_INVOKE.test(raw) || (INTERP_HEAD.test(stmt) && GIT_WORD.test(stmt));
    let toks;
    if (!relevant) {
      try { toks = tokenize(stmt, powershell); } catch { continue; }
      if (toks.length > 1 && CD_VERBS.has(path.basename(toks[0]).toLowerCase())) cwd = path.resolve(cwd, toks[1]);
      continue;
    }
    try { toks = tokenize(stmt, powershell); } catch {
      deny("could not parse this git command. Run the git part as its own simple, quoted command.");
    }
    while (toks.length && PREFIXES.has(toks[0])) toks.shift();
    if (!toks.length) continue;
    const head = path.basename(toks[0].replace(/\\/g, "/")).toLowerCase();
    if (CD_VERBS.has(head)) { if (toks.length > 1) cwd = path.resolve(cwd, toks[1]); continue; }
    if (INTERPRETERS.has(head)) deny(`git invoked through ${head} cannot be analysed. Run git directly.`);
    if (head !== "git" && head !== "git.exe") continue;

    const targets = [];
    let sub = null, i = 1;
    while (i < toks.length) {
      const t = toks[i];
      if (t === "-C" && i + 1 < toks.length) { targets.push(toks[i + 1]); i += 2; continue; }
      if (t.startsWith("-C") && t.length > 2) { targets.push(t.slice(2)); i += 1; continue; }
      const m = /^--(work-tree|git-dir)(?:=(.*))?$/.exec(t);
      if (m) {
        const v = m[2] != null ? m[2] : toks[i + 1];
        if (v != null) targets.push(m[1] === "git-dir" ? path.dirname(v) : v);
        i += m[2] != null ? 1 : 2;
        continue;
      }
      if (t === "-c" && i + 1 < toks.length) { i += 2; continue; }
      if (t.startsWith("-")) { i += 1; continue; }
      sub = t.toLowerCase();
      break;
    }
    if (sub == null) continue;
    const rest = toks.slice(i + 1);

    const reason = destructive(sub, rest);
    if (reason) deny(`${reason}. Commit or stash deliberately instead.`);

    const readonly = READONLY.has(sub) && !(READONLY_UNLESS[sub] && READONLY_UNLESS[sub](rest));
    const dirs = targets.length ? targets : [cwd];
    for (const tg of dirs) {
      if (targets.length && VARIABLE.test(tg)) deny(`git target '${tg}' contains an unexpanded variable; the guard cannot tell which repo it resolves to. Use a literal path.`);
      const d = path.isAbsolute(tg) ? tg : path.resolve(cwd, tg);
      const model = isModelRepo(d);
      if (model == null && !readonly && sub !== "init" && sub !== "clone") deny(`cannot resolve a git repo for '${d}'; refusing 'git ${sub}'.`);
      if (model && !readonly) deny(MODEL_MSG(sub, repoRoot(d)));
    }
    if (!readonly) asks.push(`git ${sub}`);
  }
  if (asks.length) ask(`Git changes ask first in this project (${[...new Set(asks)].join(", ")}). The workspace backs itself up automatically at the end of each turn.`);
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
