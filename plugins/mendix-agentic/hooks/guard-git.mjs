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
import { fileURLToPath } from "node:url";
import { readEvent, reply, loadProject } from "./lib.mjs";
import { lookOnly } from "./look-only.mjs";
import { OPEN, CLOSE, JOIN, BODY, XBODY, splitStatements, subCommands as spans, skipSubst, skipBacktick } from "./shell-read.mjs";

// Read-only git is decided by look-only.mjs (SPB-147): the commands, and the exact options each may carry.

const INTERPRETERS = new Set(["sh", "bash", "zsh", "powershell", "powershell.exe", "pwsh", "cmd", "cmd.exe", "iex", "invoke-expression", "xargs", "find", "eval", "start-process",
  "sh.exe", "bash.exe", "zsh.exe", "pwsh.exe", "wsl", "wsl.exe", "node", "node.exe", "python", "python3", "python.exe", "py", "py.exe",
  "perl", "perl.exe", "ruby", "deno", "bun", "source", "trap", "invoke-command", "start-job", "start-threadjob", "invoke-item",
  "awk", "gawk", "mawk", "sed", "start", "saps", "ssh", "script", "watch", "parallel",
  "dash", "ksh", "fish", "tclsh", "wish", "expect", "lua", "php", "irb", "wmic", "forfiles",
  "conhost", "runas", "schtasks", "at", "ssh-agent", "strace", "ltrace", "gdb", "busybox", "cmd", "chroot", "nsenter", "unshare",
  "setsid", "stdbuf", "taskset", "ionice", "flock", "firejail", "mintty", "wt", "alacritty", "wezterm"]);
const CD_VERBS = new Set(["cd", "chdir", "pushd", "set-location", "sl", "push-location"]);
const PREFIXES = new Set(["&", ".", "sudo", "env", "time", "exec", "nohup", "command", "builtin", "nice", "coproc", "timeout", "winpty", "stdbuf"]);

const GIT_WORD = /(^|[^A-Za-z0-9_-])git(\.exe)?([^A-Za-z0-9_-]|$)/i;
const VARIABLE = /[$`]|%[A-Za-z_][A-Za-z0-9_]*%/;

class ParseError extends Error {}

let denyNote = ""; // added to a refusal found while judging git in a folder other than the one followed
function deny(reason) {
  reply({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: `BLOCKED: ${reason}${denyNote}` } });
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
  out.redirs = new Set(); // indexes of words that start with an unquoted > or < (a redirection, not an argument)
  out.dyn = new Set(); // indexes of words the shell expands before git sees them ($X, $( ), globs, {a,b}, PowerShell (…) and [cast])
  let cur = "", has = false, q = null, dyn = false, unq = "";
  const push = () => {
    if (!powershell && hasBraceList(unq, false)) dyn = true; // bash brace expansion
    if (!powershell && !["[", "[[", "]", "]]"].includes(unq) && /[*?]|\[[^\]]+\]/.test(unq)) dyn = true; // a glob
    if (dyn) out.dyn.add(out.length);
    out.push(cur); cur = ""; has = false; dyn = false; unq = "";
  };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    // PowerShell: & and . run what follows even with no space (&git, &'git', .'git'); keep them a word of their own
    if (powershell && !q && !has && (c === "&" || (c === "." && /['"]/.test(s[i + 1] || ""))) && i + 1 < s.length && !/\s/.test(s[i + 1])) {
      out.push(c); continue;
    }
    if (q !== "'" && (c === "$" && !(!powershell && !q && s[i + 1] === "'") || (!powershell && c === "`"))) dyn = true;
    if (!q && powershell && c === ",") { dyn = true; if (!has) continue; } // ,--output: PowerShell drops a leading comma
    if (!q && powershell && !has && /[(@[]/.test(c)) dyn = true;
    if (!q) unq += c;
    if (q === "'") {
      if (c === "'") q = null; else cur += c;
      continue;
    }
    // a PowerShell here-string (@' … '@, @" … "@) is one word, quotes inside it and all
    if (powershell && !q && c === "@" && (s[i + 1] === "'" || s[i + 1] === '"') && /^[ \t]*\r?\n/.test(s.slice(i + 2))) {
      const end = s.indexOf("\n" + s[i + 1] + "@", i + 2);
      if (end < 0) throw new ParseError("unbalanced here-string");
      cur += s.slice(s.indexOf("\n", i) + 1, end); has = true; if (s[i + 1] === '"') dyn = true; i = end + 2; continue;
    }
    if (q !== "'" && c === "$" && s[i + 1] === "(") {
      const e = skipSubst(s, i + 1, powershell);
      if (e < 0) throw new ParseError("unbalanced $(");
      cur += s.slice(i, e); has = true; i = e - 1; continue;
    }
    if (!powershell && q !== "'" && c === "`") {
      const e = skipBacktick(s, i);
      if (e < 0) throw new ParseError("unbalanced backtick");
      cur += s.slice(i, e); has = true; i = e - 1; continue;
    }
    if (q === '"') {
      if (c === '"') { q = null; continue; }
      if (!powershell && c === "\\" && i + 1 < s.length && '"\\$`'.includes(s[i + 1])) { cur += s[++i]; continue; }
      if (powershell && c === "`" && i + 1 < s.length) { cur += s[++i]; continue; }
      cur += c;
      continue;
    }
    if (!powershell && c === "$" && s[i + 1] === "'") {
      // bash ANSI-C quoting: $'\x67it' is git
      let j = i + 2, body = "";
      while (j < s.length && s[j] !== "'") { if (s[j] === "\\" && j + 1 < s.length) body += s[j++]; body += s[j++]; }
      if (j >= s.length) throw new ParseError("unbalanced quote");
      cur += ansiC(body); has = true; i = j; continue;
    }
    if (c === "'" || c === '"') { q = c; has = true; continue; }
    // bash splits words only on space, tab and newline (NBSP, \v, \f stay in the word); PowerShell on any space
    if ((powershell ? /\s/ : /[ \t\n]/).test(c)) { if (has) push(); else { dyn = false; unq = ""; } continue; }
    if (!powershell && c === "\\" && i + 1 < s.length) { cur += s[++i]; has = true; continue; }
    if (powershell && c === "`" && i + 1 < s.length) { cur += s[++i]; has = true; continue; }
    if (!powershell && has && /[<>]/.test(c) && !/^[\d*&]*[<>]*$/.test(cur)) push(); // HEAD>file, not 1<> or 2>>
    if (!has && (/[<>]/.test(c) || (/[\d*&]/.test(c) && /^[\d*&]+[<>]/.test(s.slice(i))))) out.redirs.add(out.length);
    cur += c; has = true;
  }
  if (q) throw new ParseError("unbalanced quote");
  if (has) push();
  return out;
}

function repoRoot(p) {
  let d;
  try { d = fs.realpathSync.native(p); } catch { return null; }
  for (;;) {
    const dot = path.join(d, ".git");
    try {
      const st = fs.statSync(dot);
      const ok = (f) => fs.existsSync(path.join(dot, f));
      if (st.isFile() ? /^gitdir:/m.test(fs.readFileSync(dot, "utf8")) : ok("HEAD") && ((ok("objects") && ok("refs")) || ok("commondir"))) return d;
    } catch {}
    const parent = path.dirname(d);
    if (parent === d) return null;
    d = parent;
  }
}

function hasMpr(d) {
  try { return fs.readdirSync(d).some((n) => n.toLowerCase().endsWith(".mpr")); } catch { return false; }
}
// The git folder a working folder uses: its .git folder (through any link), or where its .git file points.
function gitDirOf(dir) {
  let g = path.join(dir, ".git");
  for (let n = 0; n < 6; n++) {
    let st;
    try { st = fs.statSync(g); } catch { return null; }
    if (st.isDirectory()) { try { return fs.realpathSync.native(g); } catch { return g; } }
    let m;
    try { m = /^gitdir:\s*(.+?)\s*$/m.exec(fs.readFileSync(g, "utf8")); } catch { return null; }
    if (!m) return null;
    g = path.resolve(path.dirname(g), nativePath(m[1]));
  }
  return null;
}
// Whether a git folder belongs to a Mendix repo: the repo it is the .git of, or (a worktree or a commondir file)
// the repo whose .git it lives in or shares.
function modelGitDir(g, n = 0) {
  if (!g || n > 6) return false;
  let real = g;
  try { real = fs.realpathSync.native(g); } catch {}
  try {
    if (fs.statSync(real).isFile()) {
      const m = /^gitdir:\s*(.+?)\s*$/m.exec(fs.readFileSync(real, "utf8"));
      return m ? modelGitDir(path.resolve(path.dirname(real), nativePath(m[1])), n + 1) : false;
    }
  } catch { return false; }
  const roots = [];
  for (const d of [real, (() => { try { const c = fs.readFileSync(path.join(real, "commondir"), "utf8").trim(); return c ? fs.realpathSync.native(path.resolve(real, c)) : null; } catch { return null; } })()]) {
    if (!d) continue;
    const parts = d.replace(/\\/g, "/").split("/.git");
    if (parts.length > 1) roots.push(parts[0]);
    if (path.basename(d).toLowerCase() === ".git") roots.push(path.dirname(d));
  }
  return roots.some(hasMpr);
}
// The nearest folder at or above d that git would take as a git folder itself (a HEAD file, and refs and objects or a
// commondir), stopping at the first folder that holds a .git; null when there is none.
function bareGitDir(d) {
  let cur = path.resolve(d);
  for (let n = 0; n < 40; n++) {
    try {
      if (fs.statSync(path.join(cur, "HEAD")).isFile() &&
          (fs.existsSync(path.join(cur, "commondir")) || (fs.existsSync(path.join(cur, "refs")) && fs.existsSync(path.join(cur, "objects")))))
        return cur;
    } catch {}
    if (fs.existsSync(path.join(cur, ".git"))) return null;
    const up = path.dirname(cur);
    if (up === cur) return null;
    cur = up;
  }
  return null;
}
function isModelRepo(p) {
  const root = repoRoot(p);
  if (root == null) return null;
  return hasMpr(root) || modelGitDir(gitDirOf(root));
}

function destructive(sub, rest) {
  if (sub === "reset" && rest.some((t) => ["--hard", "--merge", "--keep"].some((o) => t.length >= 3 && o.startsWith(t.split("=")[0]))))
    return "`git reset --hard/--merge/--keep` discards uncommitted work irrecoverably";
  if (sub === "clean" && rest.some((t) => /^-[a-zA-Z]*[fdx]/.test(t) || (t.length >= 3 && "--force".startsWith(t))))
    return "`git clean -f/-d/-x` deletes untracked files irrecoverably";
  if ((sub === "checkout" || sub === "restore") && (rest.includes("--") || rest.includes(".") || rest.some((t) => t.endsWith("/") || t.endsWith("\\") || /^:/.test(t))))
    return `\`git ${sub}\` with a pathspec overwrites working-tree files irrecoverably`;
  // checkout <tree-ish> <path>: two words and no new branch is a pathspec
  if (sub === "checkout" && rest.some((t) => t.length >= 4 && "--pathspec-from-file".startsWith(t.split("=")[0])))
    return "`git checkout --pathspec-from-file` overwrites working-tree files irrecoverably";
  if (sub === "checkout" && rest.some((t) => !t.startsWith("-") && /[*?[]/.test(t)))
    return "`git checkout` with a pattern overwrites working-tree files irrecoverably";
  if (sub === "checkout" && !rest.some((t) => /^-[a-zA-Z]*[bB]|^--orphan/.test(t)) && rest.filter((t) => !t.startsWith("-")).length >= 2)
    return "`git checkout <commit> <path>` overwrites working-tree files irrecoverably";
  if (sub === "rm" && !rest.some((t) => t.length >= 4 && "--cached".startsWith(t)) && rest.some((t) => /^-[a-zA-Z]*f/.test(t) || (t.length >= 3 && "--force".startsWith(t))))
    return "`git rm -f` deletes files with uncommitted changes irrecoverably";
  if (sub === "checkout-index" && rest.some((t) => /^-[a-zA-Z]*f/.test(t) || (t.length >= 3 && "--force".startsWith(t))))
    return "`git checkout-index -f` overwrites working-tree files irrecoverably";
  if (sub === "read-tree" && rest.some((t) => /^-[a-zA-Z]*u/.test(t)) && rest.some((t) => (t.length >= 4 && "--reset".startsWith(t)) || /^-[a-zA-Z]*m/.test(t)))
    return "`git read-tree -u` overwrites working-tree files irrecoverably";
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
  `'git ${sub}' targets the Mendix checkout at ${root}. Git there only looks: a CLI commit loses Studio Pro's metadata and can break the Mendix Cloud deploy. When Josh asks for a commit, push, pull or branch change, use mendix-agentic:version-control (vc.mjs).`;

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
// The text the shell runs inside a statement ($( ), ( ), backticks), where it involves git (shell-read.mjs).
function subCommands(stmt, powershell) {
  return spans(stmt, powershell).filter((t) => involvesGit(t, powershell));
}

// Variables: a git target that is a variable is used only when the same command assigns it
// a plain literal exactly once, as its own statement, before the git statement
// (PowerShell `$m = "C:\x"`, bash `M="/c/x"`). Any other variable target is refused.
function assignmentCounts(cmd, powershell) {
  const counts = new Map();
  const add = (n) => counts.set(n.toLowerCase(), (counts.get(n.toLowerCase()) || 0) + 1);
  const any = powershell ? /\$\{?(?:[A-Za-z]+:)?([A-Za-z_][A-Za-z0-9_]*)\}?\s*[-+*/]?=(?!=)/g : /(?:^|[\s;&|(])([A-Za-z_][A-Za-z0-9_]*)\+?=/g;
  for (const m of cmd.matchAll(any)) add(m[1]);
  if (powershell) for (const m of cmd.matchAll(/foreach\s*\(\s*\$([A-Za-z_][A-Za-z0-9_]*)\s+in\b/gi)) add(m[1]);
  // a name that also appears bare outside quotes (bash: beyond its one NAME=, PowerShell: at all) can be set
  // another way (for M in, read M, printf -v M, Set-Variable m, $script:m): count it again, so it isn't trusted
  const bare = cmd.replace(/'[^']*'|"(?:[^"\\`]|\\.|`.)*"/g, " ");
  for (const [name, n] of [...counts]) {
    if (new RegExp(`(['"])${name}\\1|['"]${name}\\s*\\+?=`, "i").test(cmd)) { counts.set(name, n + 1); continue; }
    const hits = (bare.match(new RegExp(`(?<![\\w$:{.-])${name}(?![\\w])`, "gi")) || []).length;
    if (hits > (powershell ? 0 : 1)) counts.set(name, n + 1);
  }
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

// ---- SPB-147: reading a statement the way the shell will run it ----

// The command with the shell's own quoting and escapes taken out, so `g\it`, `g''it`, `"g"it`, `g${x}it`,
// bash $'\x67it' and PowerShell g`it all read as git. Used only to decide whether git is involved.
function ansiC(b) {
  return b.replace(/\\x([0-9a-fA-F]{1,2})|\\([0-7]{1,3})|\\u([0-9a-fA-F]{1,4})|\\U([0-9a-fA-F]{1,8})|\\(.)/g, (m, h, o, u, U, c) => {
    try {
      return h ? String.fromCharCode(parseInt(h, 16)) : o ? String.fromCharCode(parseInt(o, 8)) : u ? String.fromCharCode(parseInt(u, 16))
        : U ? String.fromCodePoint(parseInt(U, 16)) : ({ n: "\n", t: "\t" })[c] ?? c;
    } catch { return "?"; }
  });
}
function deobfuscate(s, powershell) {
  if (powershell) return s.replace(/`/g, "").replace(/['"]\s*\+\s*['"]/g, "").replace(/['"]/g, "");
  return s.replace(/\$'((?:[^'\\]|\\.)*)'/g, (_, b) => ansiC(b)).replace(/\$\{[^}]*\}|\$\(\s*\)|``/g, "").replace(/[\\'"]/g, "");
}
// The same with every expansion taken out (g$@it, g$(:)it, g$X'it' all leave git), for the question "is git involved".
function deobfuscateAll(s, powershell) {
  const t = powershell ? s : s.replace(/\$\([^()]*\)|`[^`]*`|\$\{[^}]*\}|\$[A-Za-z_]\w*|\$[@*#?$!0-9-]/g, "");
  return deobfuscate(t, powershell);
}
// Whether text holds a bash brace list {a,b} or range {1..3}, in one pass (a regex backtracks badly on {a,{a,{a,…).
// noSpace: the list holds no whitespace (as it must, unquoted, to expand).
function hasBraceList(text, noSpace) {
  let open = -1, comma = false, space = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "{") { open = i; comma = false; space = false; }
    else if (open >= 0 && c === "}") { if (comma && !(noSpace && space)) return true; open = -1; }
    else if (open >= 0) {
      if (c === "," || (c === "." && text[i + 1] === ".")) comma = true;
      if (/\s/.test(c)) space = true;
    }
  }
  return false;
}
// A glob (g?t, /mingw64/bin/g*.exe, *) that would match git's own name.
function globIsGit(word) {
  const base = String(word).replace(/\\/g, "/").split("/").pop();
  if (!/[*?[]/.test(base) || ["[", "[[", "]", "]]"].includes(base) || !/g/i.test(base.replace(/\[[^\]]*\]/g, ""))) return false; // [ and [[ are bash's test command; * alone is not git
  let re;
  try { re = new RegExp("^" + base.replace(/[.+^${}()|\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".") + "$", "i"); } catch { return true; }
  return re.test("git") || re.test("git.exe");
}
// Any glob that could match git's name (?it.exe, [g]it, [f-h]it, *it), without globIsGit's "holds a g" shortcut;
// only a bare * is left out. Used to decide whether a command needs reading at all.
function globCouldBeGit(word) {
  const base = String(word).replace(/\\/g, "/").split("/").pop();
  if (!/[*?[]/.test(base) || ["[", "[[", "]", "]]", "*"].includes(base)) return false;
  try {
    const re = new RegExp("^" + base.replace(/[.+^${}()|\\]/g, "\\$&").replace(/\[!/g, "[^").replace(/\*/g, ".*").replace(/\?/g, ".") + "$", "i");
    return re.test("git") || re.test("git.exe");
  } catch { return true; }
}
const GIT_COMPANION = /(?:^|[^\w-])(?:git-[\w-]+|scalar)(?:\.exe)?(?:[^\w-]|$)/i;
function involvesGit(s, powershell) {
  if (/\^/.test(s) && /(?:^|[\s;|&(])cmd(?:\.exe)?\s/i.test(s) && involvesGit(s.replace(/\^/g, ""), powershell)) return true;
  return GIT_WORD.test(s) || GIT_WORD.test(deobfuscate(s, powershell)) || GIT_WORD.test(deobfuscateAll(s, powershell)) ||
    GIT_COMPANION.test(s) || s.split(/[\s;&|()'"]+/).some(globIsGit);
}

// Ways of setting what git reads before it runs: a git variable (GIT_DIR, GIT_EXTERNAL_DIFF, GIT_CONFIG_COUNT…),
// or where git finds its config (HOME, USERPROFILE, XDG_CONFIG_HOME); PowerShell's Env: drive and
// SetEnvironmentVariable; a bash export, declare or read whose name isn't written out.
const CONFIG_VARS = "GIT_[A-Z0-9_]*|HOME|USERPROFILE|HOMEDRIVE|HOMEPATH|XDG_CONFIG_HOME|PROGRAMDATA|ALLUSERSPROFILE|PATH|BASH_ENV|ENV|PATHEXT";
const ENV_SET = new RegExp(`(?<![-\\w.])(?:${CONFIG_VARS})\\}?\\s*\\+?=(?!=)|\\$\\{(?:${CONFIG_VARS}):?[-=?+]`, "i");
// set without NAME= : for HOME in …, read HOME, printf -v HOME, export/declare HOME, unset
// bash keywords in a command position (case-sensitive, as bash is), naming a config variable as a word
const ENV_SET_WORD = new RegExp(`(?:^|[;&|\\n(]\\s*)(?:for|read|export|declare|typeset|local|readonly|printf|mapfile|readarray|unset)\\b[^;&|\\n]*(?<![-\\w.$:\\\\/])(?:${CONFIG_VARS})\\b(?![-.\\\\/])`);
// PowerShell's [Environment] class, whatever method name follows (it can be built: ("{0}{1}" -f …))
const ENV_CLASS = /\[(?:System\.)?Environment\]\s*::/i;
// PowerShell's Env: drive written to (Set-Item env:X, New-Item -Path Env: …); reading it (Get-ChildItem Env:) is fine
const ENV_DRIVE = /\b(?:set-item|si|new-item|ni|remove-item|ri|rm|del|clear-item|cli|set-content|sc|add-content|ac|copy-item|cpi|copy|move-item|mi|move|rename-item|rni|ren)\b[^;|\n]*(?:^|[^$\w{:])env:/i;
const ENV_API = /SetEnvironmentVariable/i;
const ENV_DYNAMIC = /\b(?:export|declare|typeset|readonly|local|read|printf\s+-v)\s+(?:-[a-zA-Z]+\s+)*[^\s=;&|]*[$`]/;
const ENV_GIT_NAME = /\b(?:export|declare|typeset|read|printf|mapfile|readarray)\b[^;&|\n]*\bGIT_/i;
function envTrick(cmd, plain) {
  for (const s of [cmd, plain]) {
    if (ENV_SET.test(s) || ENV_SET_WORD.test(s) || ENV_CLASS.test(s) || ENV_DRIVE.test(s) || ENV_API.test(s) || ENV_DYNAMIC.test(s) || ENV_GIT_NAME.test(s)) return true;
  }
  return false;
}

// PowerShell 5.1 hands git different words than a statement shows when a quoted word is empty, holds a ",
// ends in \, or starts a word and runs straight into more text ('x'--force). Those are refused.
function psQuirk(s) {
  if (/`["']/.test(s)) return true; // `" passes a bare " that git's own argument reading treats as a quote
  let q = null, start = 0, wordStart = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (q === '"' && c === "`" && i + 1 < s.length) { if (s[++i] === '"') return true; continue; }
      if (c !== q) continue;
      if (q === "'" && s[i + 1] === "'") { i++; continue; } // '' inside single quotes is one '
      const content = s.slice(start, i);
      if (content === "" || content.endsWith("\\") || content.includes('"')) return true;
      if (wordStart && i + 1 < s.length && !/[\s;|)]/.test(s[i + 1])) return true;
      q = null;
      continue;
    }
    if (c === "'" || c === '"') { q = c; start = i + 1; wordStart = i === 0 || /[\s;|(]/.test(s[i - 1]); }
  }
  return false;
}

// Redirections are not arguments: `2>$null`, `> out.txt`, `2>&1`. Only words the tokenizer saw start with an
// unquoted > or < count, so a quoted ">" stays an argument. Returns the other words, and where output is written.
function stripRedirections(toks) {
  const out = [];
  out.outputs = [];
  out.inputs = [];
  out.dynFlags = []; // lines up with the words from the end: only the front is ever taken off later
  const redirs = toks.redirs || new Set(), dyn = toks.dyn || new Set();
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (!redirs.has(i)) { out.push(t); out.dynFlags.push(dyn.has(i)); continue; }
    const m = /^[\d*&]*(>>?|<>|<)([|&]?)(.*)$/.exec(t); // <> opens the file for reading and writing
    if (!m) { out.push(t); out.dynFlags.push(dyn.has(i)); continue; }
    let target = m[3];
    if (m[2] === "&" && /^(\d+|-)?$/.test(target) && target !== "") continue; // >&2, 2>&1: a descriptor, no file
    if (!target) target = toks[++i] ?? "";
    if (m[1] !== "<" && target && !/^(\/dev\/null|\$null|nul)$/i.test(target)) out.outputs.push(target);
    if (m[1] === "<" && target && !m[2]) out.inputs.push(target);
  }
  return out;
}

// Shell words before the command that aren't the command: keywords, NAME=value words and prefix commands with
// their own options. Returns the command's words, whether variables were set for it, a folder `env -C` runs it
// in, and whether it was reached through a call operator. `unknown`: a prefix the guard can't read past.
const KEYWORDS = new Set(["if", "then", "elif", "else", "do", "while", "until", "!", "{", "(", "}", ")"]);
function stripPrefixes(input) {
  const toks = [...input];
  let envSet = false, chdir = null, called = false, conditional = false;
  const opts = (valueTaking) => {
    while (toks.length && toks[0].startsWith("-") && toks[0] !== "-") {
      const o = toks.shift();
      if (valueTaking.test(o)) toks.shift();
    }
  };
  while (toks.length) {
    const t = toks[0], low = path.basename(t.replace(/\\/g, "/")).toLowerCase().replace(/\.exe$/, "") || t;
    if (KEYWORDS.has(low)) { if (low !== "{" && low !== "(" && low !== "}" && low !== ")") conditional = true; toks.shift(); continue; }
    if (ASSIGN_WORD.test(t)) { envSet = true; toks.shift(); continue; }
    if (!PREFIXES.has(low)) break;
    toks.shift();
    if (low === "&" || low === ".") { called = true; continue; }
    if (low === "env") {
      while (toks.length && (toks[0].startsWith("-") || ASSIGN_WORD.test(toks[0]))) {
        const o = toks.shift();
        if (ASSIGN_WORD.test(o)) { envSet = true; continue; }
        if (o === "-C" || o === "--chdir") { chdir = toks.shift() ?? null; continue; }
        if (o.startsWith("--chdir=")) { chdir = o.slice(8); continue; }
        if (/^-C./.test(o)) { chdir = o.slice(2); continue; }
        if (o === "-u" || o === "--unset") { toks.shift(); continue; }
        if (/^(-i|--ignore-environment|-0|--null|-v|--debug|-)$/.test(o) || /^(--unset=|-u.)/.test(o)) continue;
        return { toks: [], unknown: `env ${o}` };
      }
      envSet = true;
    } else if (low === "nice") opts(/^(-n|--adjustment)$/);
    else if (low === "time") opts(/^(-f|-o|--format|--output)$/);
    else if (low === "exec") opts(/^-a$/);
    else if (low === "winpty") opts(/^$/);
    else if (low === "stdbuf") opts(/^-[ioe]$/);
    else if (low === "timeout") { opts(/^(-s|-k|--signal|--kill-after)$/); toks.shift(); } // then the duration
    else if (low === "command") {
      while (toks.length && toks[0].startsWith("-")) { if (/[vV]/.test(toks.shift())) return { toks: [] }; } // command -v only looks a name up
    } else if (low === "sudo") {
      while (toks.length && toks[0].startsWith("-")) {
        const o = toks.shift();
        if (/^-[CDR]|^--(chdir|chroot)/.test(o)) return { toks: [], unknown: `sudo ${o}` };
        if (/^-[ugphrtUTg]$/.test(o) || /^--(user|group|host|prompt|role|type|other-user|close-from)$/.test(o)) toks.shift();
      }
    }
  }
  return { toks, envSet, chdir, called, conditional };
}

// Programs that only print, list or search: the only ones whose arguments may name git (echo "git log", grep git).
// Any other program given git as an argument (dash -c 'git …', strace git …, forfiles /c "git …") may run it.
const TEXT_ONLY = new Set(["echo", "printf", "print", "write-output", "write-host", "write-error", "write-warning", "write-verbose",
  "cat", "type", "get-content", "gc", "head", "tail", "grep", "egrep", "fgrep", "rg", "findstr", "select-string",
  "sls", "ls", "dir", "get-childitem", "gci", "get-item", "gi", "test-path", "test", "[", "[[", "which", "where", "get-command",
  "gcm", "file", "stat", "wc", "sort", "uniq", "cut", "tr", "jq", "out-null", "out-file", "select-object", "format-list",
  "format-table", "measure-object", "sort-object", "convertto-json", "convertfrom-json", "true", "false", ":"].filter((n) => n !== "out-file"));
const READERS = new Set(["cat", "type", "get-content", "gc", "head", "tail", "grep", "egrep", "fgrep", "rg", "findstr", "select-string",
  "sls", "ls", "dir", "get-childitem", "gci", "get-item", "gi", "test-path", "test", "[", "[[", "file", "stat", "wc", "echo", "printf",
  "write-output", "write-host", "md5sum", "sha1sum", "sha256sum", "get-filehash", "du", "find"]);
const COPY_VERBS = new Set(["cp", "copy", "copy-item", "cpi", "mv", "move", "move-item", "mi", "ln", "mklink", "new-item", "ni"]);
// A word that names git as a program: git, git.exe, a path to one, or a quoted command line that starts with one.
// A word that runs git somewhere inside it: git itself, or a command line with git in a command position
// ("cmd /c git commit", "!git commit", "cd . && git commit"), as other programs take them.
const GIT_SUBS = "add|am|apply|archive|bisect|blame|branch|bundle|cat-file|checkout|checkout-index|cherry|cherry-pick|clean|clone|commit|commit-tree|config|count-objects|describe|diff|diff-tree|fetch|for-each-ref|format-patch|fsck|gc|grep|hash-object|help|init|log|ls-files|ls-remote|ls-tree|maintenance|merge|merge-base|mv|notes|pull|push|read-tree|rebase|reflog|remote|repack|replace|reset|restore|rev-list|rev-parse|revert|rm|shortlog|show|show-ref|sparse-checkout|stash|status|submodule|switch|symbolic-ref|tag|update-index|update-ref|worktree|write-tree|lfs|-C|-c|--[a-z-]+";
// git at a command position inside a word (its start, or after ; & | ( ! ` /c -c exec, a quote or a $( ), followed by
// a git command or option: "cmd /c git commit", "!git commit", "cd . && git push", "os.system('git reset --hard')".
// Free text that names git ("Fix the git guard", "Run git status first") is not a command.
const RUNS_GIT_RE = new RegExp(`(?:^|[;&|(!\`'"{@^=]\\s*|(?:^|\\s)(?:/c|-c|-Command|exec|xargs|eval|sh|bash|then|do|else|call|time|env|command|nice|\\d*e)\\s+)(?:[^\\s|;&()<>]*[\\\\/])?git(?:\\.exe)?\\s+(?:${GIT_SUBS})(?:\\s|$|[=;'"])`, "i");
const RUNS_GIT_LINES = new RegExp(RUNS_GIT_RE.source, "im");
const RUNS_GIT = (word) => {
  const w = String(word);
  if (/^\$\(|^`/.test(w)) return false; // a $( ) or backtick word is judged on its own (subCommands)
  return NAMES_GIT(w) || globIsGit(w) || RUNS_GIT_RE.test(w);
};
// A file sourced into this shell: refused when it sets git's variables or where git reads config, runs git, or can't
// be read first (process substitution, a missing file) while the command involves git.
function sourcedBad(target, cwd, vars, ps) {
  if (!target) return false;
  if (/^<\(|^\$\(|^[(@]/.test(target)) return vars.involvesGit;
  const t = nativePath(expandTarget(target, vars));
  const abs = VARIABLE.test(t) ? null : path.isAbsolute(t) ? t : cwd == null ? null : path.resolve(cwd, t);
  let text = null;
  try { if (abs && fs.statSync(abs).size < 1 << 20) text = fs.readFileSync(abs, "utf8"); } catch {}
  if (text == null) return vars.involvesGit;
  return envTrick(text, deobfuscate(text, ps)) || scriptRunsGit([abs], cwd);
}
// Which of an interpreter's arguments are code it will run. Languages and shells run code given with -c, -e, -p,
// --eval, -Command (and awk and sed their first word); a script path and the arguments after it are data, the script
// itself read by scriptRunsGit. Launchers (cmd, start, xargs, ssh, watch…) run all their arguments.
const SHELLS = new Set(["bash", "sh", "dash", "zsh", "ksh", "fish"]);
const LANGUAGES = new Set(["python", "python3", "py", "node", "perl", "ruby", "php", "lua", "deno", "bun", "bash", "sh", "dash", "zsh",
  "ksh", "fish", "pwsh", "powershell", "tclsh", "wish", "expect", "irb"]);
// Returns { code: indexes of code arguments, script: index of a script path or -1, stdin: true when it reads its
// program from stdin (no code given and no script).
function interpreterCode(name, args) {
  if (name === "awk" || name === "gawk" || name === "mawk" || name === "sed") {
    const first = args.findIndex((a) => !/^-/.test(a));
    return { code: args.map((a, k) => k).filter((k) => k === first || /^-e/.test(args[k - 1] || "") || /^--expression/.test(args[k])), script: -1, stdin: false };
  }
  if (!LANGUAGES.has(name)) return { code: args.map((a, k) => k), script: -1, stdin: false };
  const code = [];
  let script = -1;
  for (let k = 0; k < args.length; k++) {
    if (/^(?:-c|-e|-E|-p|-r|--eval|--print|--command|-Command|-c(?:ommand)?|-EncodedCommand|-enc|-File)$/i.test(args[k])) {
      if (args[k + 1] != null) { if (/^-File$/i.test(args[k])) script = k + 1; else code.push(k + 1); k++; }
      continue;
    }
    // short options run together, ending in the one that takes the code: perl -pe, perl -lne, node -pe, bash -xc,
    // python -Bc
    // (not PowerShell, whose options are whole words: -NoProfile is not -N -o … -e)
    if (!/^(?:pwsh|powershell)$/.test(name) && /^-[A-Za-z]{2,}$/.test(args[k]) && args[k].endsWith(SHELLS.has(name) || /^py/.test(name) ? "c" : "e")) {
      if (args[k + 1] != null) { code.push(k + 1); k++; }
      continue;
    }
    if (/^--eval=|^-e./.test(args[k])) { code.push(k); continue; }
    if (args[k] === "-" || /^\/dev\/(?:stdin|fd\/0)$|^\/proc\/self\/fd\/0$/.test(args[k])) break; // the program comes from stdin
    if (/^[-+][oO]$/.test(args[k]) && SHELLS.has(name)) { k++; continue; } // bash -o errexit: the option's value
    if (!/^-/.test(args[k])) { script = k; break; } // the script path: the rest are its arguments
  }
  // pwsh/powershell run a first plain word that isn't a .ps1 as a command
  if ((name === "pwsh" || name === "powershell") && !code.length && script >= 0 && !/\.ps1$/i.test(args[script])) { code.push(script); script = -1; }
  return { code, script, stdin: !code.length && script < 0 };
}
// A script file an interpreter is about to run (bash x.sh, pwsh -File x.ps1, python x.py): read it, and refuse when
// it involves git. A script that doesn't exist yet (written by the same command) can't be read: refused by
// writesGit instead.
// The suite's own version-control script runs git in the checkout by design; guard-vc.mjs decides whether it may run
// (only when Josh's latest message asks for the step). This exact file only, never a copy (SPB-240).
const VC_SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "version-control", "scripts", "vc.mjs").toLowerCase();
function scriptRunsGit(args, cwd) {
  for (const a of args) {
    if (/^-/.test(a)) continue;
    const t = nativePath(a);
    const abs = path.isAbsolute(t) ? t : cwd == null ? null : path.resolve(cwd, t);
    if (!abs) continue;
    if (path.resolve(abs).toLowerCase() === VC_SCRIPT) continue;
    let text;
    try {
      const st = fs.statSync(abs);
      if (!st.isFile() || st.size >= 1 << 20) continue;
      text = fs.readFileSync(abs, "utf8");
    } catch { continue; }
    if (RUNS_GIT_LINES.test(text)) return true;
    const ps = /\.ps1$/i.test(abs);
    const shell = ps || /\.(sh|bash)$/i.test(abs) || /^#!.*\b(?:ba|da|z|k)?sh\b/.test(text);
    if (shell) {
      // judged as if typed here: anything the guard would refuse or ask about, the script would run unasked
      try {
        const asks = [];
        const vars = new Map();
        vars.counts = assignmentCounts(text, ps);
        vars.involvesGit = involvesGit(text, ps);
        vars.cdpath = true; vars.free = new Set(); vars.plain = false; vars.written = new Set();
        // judged when it names git, or builds a program name (${G}t, "$(…)"x, 'g'+'it'): a plain $CC file.c is not
        if (!vars.involvesGit && !/\$\{?\w+\}?[A-Za-z'"]|(?:^|[;&|\n]\s*)["']?\$\(|['"]\s*\+\s*['"]/m.test(text)) continue;
        judgeCommand(text, cwd, ps, vars, asks, 1);
        if (asks.length) return true;
      } catch { return true; }
    } else if (involvesGit(text, false) && /exec|spawn|system|subprocess|Popen|child_process|Process\.Start|Runtime\.getRuntime/i.test(text)) return true;
  }
  return false;
}
// The file paths in a program's arguments, PowerShell -Param:value included.
const argPaths = (args) => args.map((a) => (/^-[\w-]+:(.+)$/.exec(a) || [])[1] ?? (/^-/.test(a) ? null : a)).filter(Boolean);
// A path that is a model file, inside a git folder, or a Mendix checkout's model folder.
// A path whose folders include .git, or git's own config file outside a repo (~/.gitconfig, ~/.config/git/config,
// <git>/etc/gitconfig), however the shell spells it: a glob (.gi?, .[g]it, ~/.gitconfi?), a bash brace list or range
// ({.git,z}, .{g,}it, .{f..h}it), or a Windows 8.3 short name (GIT~1).
// Bash braces, expanded (lists and single-character ranges), capped so a crafted word can't blow up.
function expandBraces(word, n = 0) {
  if (n > 8) return [word];
  for (let i = 0; i < word.length; i++) {
    if (word[i] !== "{") continue;
    let depth = 0, j = i, commas = [];
    for (; j < word.length; j++) {
      if (word[j] === "{") depth++;
      else if (word[j] === "}" && --depth === 0) break;
      else if (word[j] === "," && depth === 1) commas.push(j);
    }
    if (j >= word.length) return [word];
    const inner = word.slice(i + 1, j), pre = word.slice(0, i), post = word.slice(j + 1);
    let alts = null;
    if (commas.length) {
      alts = [];
      let from = i + 1;
      for (const c of [...commas, j]) { alts.push(word.slice(from, c)); from = c + 1; }
    } else {
      const r = /^(.)\.\.(.)$/.exec(inner);
      if (r) {
        const a = r[1].charCodeAt(0), b = r[2].charCodeAt(0);
        alts = [];
        for (let c = Math.min(a, b); c <= Math.max(a, b) && alts.length < 128; c++) alts.push(String.fromCharCode(c));
      }
    }
    if (!alts) continue;
    const out = [];
    for (const alt of alts) for (const w of expandBraces(pre + alt + post, n + 1)) { out.push(w); if (out.length > 256) return out; }
    return out;
  }
  return [word];
}
// One path segment against a name: equal (any case), or a glob that would match it. A glob matches a name starting
// with . only when it starts with . itself (as bash's globs do, so src/**/* never names .git); a bare * or ** is left out.
function segIs(seg, name) {
  const low = seg.toLowerCase();
  if (low === name) return true;
  if (!/[*?[]/.test(seg) || /^\*+$/.test(seg) || (name.startsWith(".") && !seg.startsWith("."))) return false;
  try { return new RegExp("^" + seg.replace(/[.+^${}()|\\]/g, "\\$&").replace(/\[!/g, "[^").replace(/\*/g, ".*").replace(/\?/g, ".") + "$", "i").test(name); } catch { return true; }
}
function namesGitDir(p) {
  return expandBraces(String(p)).some((one) => {
    const segs = one.replace(/\\/g, "/").split("/");
    const last = segs[segs.length - 1] ?? "", prev = segs[segs.length - 2] ?? "";
    if (segIs(last, ".gitconfig") || (segIs(last, "gitconfig") && segIs(prev, "etc")) || (segIs(last, "config") && segIs(prev, "git"))) return true;
    return segs.some((seg) => segIs(seg, ".git") || /^git~\d+$/i.test(seg));
  });
}
function touchesModel(p0, cwd, vars) {
  if (namesGitDir(p0)) return true;
  const t = expandPath(p0, vars);
  if (t == null) return false;
  const abs = path.isAbsolute(t) ? t : cwd == null ? null : path.resolve(cwd, t);
  if (abs == null) return false;
  if (/(^|[\\/])\.git([\\/]|$)/i.test(abs) || /\.mpr$/i.test(abs) || /[\\/]mprcontents([\\/]|$)/i.test(abs)) return true;
  return false;
}
// Programs that write the files named in their arguments.
const WRITERS = new Set(["tee", "tee-object", "set-content", "sc", "add-content", "ac", "out-file", "export-csv", "export-clixml",
  "sponge", "dd", "truncate", "cp", "copy", "copy-item", "cpi", "mv", "move", "move-item", "mi", "new-item", "ni", "install", "rsync"]);
const PS_ITEM_VERBS = new Set(["set-item", "si", "new-item", "ni", "remove-item", "ri", "clear-item", "cli", "set-content", "sc",
  "add-content", "ac", "copy-item", "cpi", "move-item", "mi", "rename-item", "rni", "new-itemproperty", "set-itemproperty", "sp"]);
// A path with $TEMP, ${TMPDIR}, $env:TEMP or %TEMP% read from this process's environment (TMPDIR falls back to the
// system temp folder); null when a variable is left the guard can't fill.
function expandPath(t0, vars) {
  if (/^[(@]/.test(t0)) return null; // a PowerShell expression: the guard can't tell the path
  let t = expandTarget(t0, vars)
    .replace(/\$env:(\w+)|%(\w+)%/gi, (m, a, b) => process.env[a || b] ?? m)
    .replace(/\$\{?([A-Za-z_]\w*)\}?/g, (m, n) => process.env[n] ?? (n === "TMPDIR" ? os.tmpdir() : m));
  t = nativePath(t);
  return VARIABLE.test(t) ? null : t;
}
const NAMES_GIT = (word) => {
  const t = String(word).replace(/^[(@,\s]+|[,;)\s]+$/g, ""); // PowerShell lists and calls: 'git', ('git')
  // git itself; a command line starting with git is judged by RUNS_GIT_RE (it must name a git command)
  return /^(?:[^\s|;&()<>]*[\\/])?git(?:\.exe)?$/i.test(t);
};

// A folder-change word anywhere in a statement the guard doesn't read as one (eval cd x, $(cd x), a .NET
// SetLocation call): from then on the folder is unknown.
const CD_WORD = /(?:^|[^\w-])(?:cd|chdir|pushd|popd|set-location|setlocation|sl|push-location|pushlocation|pop-location|poplocation)(?:[^\w-]|$)/i;
const POP_VERBS = new Set(["popd", "pop-location", "popd.exe"]);

// The folder after a cd-like statement, or null when the guard can't know it (popd, cd -, a variable).
function follow(head, toks, cwd, vars) {
  if (POP_VERBS.has(head)) return null;
  const args = [];
  for (let i = 1; i < toks.length; i++) {
    const t = toks[i];
    if (/^-(stackname)$/i.test(t)) { i++; continue; }
    if (/^-(path|literalpath)$/i.test(t)) { if (toks[i + 1] != null) args.unshift(toks[++i]); continue; }
    if (/^-(passthru)$/i.test(t) || /^-[LPe@]$/.test(t)) continue;
    if (/^-\w+:/.test(t)) return null; // -Path:<x> and the like: not followed
    args.push(t);
  }
  if (!args.length) return head === "cd" || head === "chdir" ? os.homedir() : null;
  if (namesGitDir(args[0])) vars.inGitDir = true; // a cd into a git folder: writes from here on change git's own files
  if (args[0] === "-" || /^~/.test(args[0]) || /[*?[]/.test(args[0])) return null; // a glob: the shell picks the folder
  if (vars.cdpath && !/^(\/|\.{1,2}([\\/]|$)|[A-Za-z]:)/.test(args[0])) return null; // bash looks along CDPATH first
  const t = nativePath(expandTarget(args[0], vars));
  if (VARIABLE.test(t)) return null;
  if (path.isAbsolute(t)) return t;
  return cwd == null ? null : path.resolve(cwd, t);
}

// More ")" than "(" outside quotes: the statement closes a group opened earlier.
function closesGroup(s) {
  let depth = 0, q = null;
  for (const c of s) {
    if (q) { if (c === q) q = null; continue; }
    if (c === "'" || c === '"') q = c;
    else if (c === "(") depth++;
    else if (c === ")") depth--;
  }
  return depth < 0;
}

// Top-level git options: those that take a value, those that only change how output is shown, and the rest.
const TOP_VALUED = new Set(["-C", "-c", "--git-dir", "--work-tree", "--namespace", "--attr-source", "--config-env", "--super-prefix"]);
const TOP_LOOK = new Set(["--no-pager", "-P", "--no-optional-locks", "--literal-pathspecs", "--glob-pathspecs", "--noglob-pathspecs",
  "--icase-pathspecs", "--no-replace-objects", "--no-lazy-fetch", "--no-advice", "--version", "-v",
  "--exec-path", "--html-path", "--man-path", "--info-path"]);
const TOP_OTHER = new Set(["-p", "--paginate", "--bare"]);
// The commands that can throw work away, given the right options.
const DESTROYS = ["reset", "clean", "checkout", "restore", "switch", "stash", "rm", "checkout-index", "read-tree"];
// The only settings a look-only command may carry with -c: colour and path quoting change how output looks.
const SAFE_CONFIG = /^(color\.[A-Za-z.]+|core\.quotepath)$/i;

function judge(event) {
  let cmd = (event.tool_input && event.tool_input.command) || "";
  if (typeof cmd !== "string" || !cmd.trim()) return;
  const powershell = /powershell/i.test(event.tool_name || "");
  // PowerShell reads curly quotes as quotes; read them the same way so quoted text means the same thing
  if (powershell) cmd = cmd.replace(/[\u201c\u201d\u201e]/g, '"').replace(/[\u2018\u2019\u201a\u201b]/g, "'").replace(/[\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]/g, " ");
  // line ends as each shell reads them: PowerShell 5.1 takes a lone CR as a new line; Git Bash deletes every CR
  // before it reads the command (even inside quotes: g<CR>it is git)
  cmd = powershell ? cmd.replace(/\r(?!\n)/g, "\n") : cmd.replace(/\r/g, "");
  // a pathological command (thousands of brackets) is refused at once rather than read slowly
  if (cmd.length > 50000) deny("this command is too long for the git guard to read. Split it up.");
  if ((cmd.match(/[(){}]/g) || []).length > 4000) deny("this command has too many brackets for the git guard to read. Simplify it.");
  const plain = deobfuscate(cmd, powershell);
  // a program name the shell builds ("$(printf gi)t", ${X}t, PowerShell & ( … )) could be git: judge those too
  const builtName = powershell
    ? /ProcessStartInfo|WScript\.Shell|Shell\.Application|-ComObject|Win32_Process|Invoke-CimMethod|Invoke-WmiMethod|[&.]\s*["'$(]|\biex\b|Invoke-Expression|InvokeScript|Start-Process|\bsaps\b|(?:^|[\s;|(])start\s|-e(?:nc|ncodedcommand)?\b|\[(?:System\.)?(?:Diagnostics\.)?Process\]/i.test(cmd)
    : hasBraceList(cmd, true) || /\$\(|`|\$\{|\$'|\$[A-Za-z_]|(?:^|[;&|\n(]\s*)[^\s;&|]*[*?[][^\s;&|]*(?:\s|$)|\|\s*(?:[^\s|;&()<>]*[\\/])?(?:sh|bash|dash|zsh|ksh|pwsh|powershell|python\d?|node|perl|ruby|tclsh)(?:\.exe)?\b|\bhash\s+-p\b/i.test(cmd);
  // read with line continuations joined, so gi\<newline>t is git
  const joinedCmd = powershell ? cmd.replace(/`\r?\n/g, "") : cmd.replace(/\\\r?\n/g, "");
  // text piped into a shell or interpreter, or an encoded PowerShell command, can be anything, git included, and
  // need never spell it: refused before anything else
  // xargs and the program it runs: only -I -n -L -P -d -a -E -s (and their long forms) take a value
  const xargsRuns = [...cmd.matchAll(/(?:^|[|;&\n]\s*)(?:[^\s|;&()<>]*[\\/])?xargs(?:\.exe)?((?:\s+(?:-[InLPdaEs]\s+\S+|--(?:replace|max-args|max-lines|max-procs|delimiter|arg-file|eof|max-chars)=?\S*|-[\w-]+))*)\s*([^\s;&|]*)/gi)]
    .some((m) => /-a\b|-I\b|--arg-file/.test(m[1]) || /^(?:[^\s|;&()<>]*[\\/])?(?:env|nice|command|time|nohup|sudo|exec|builtin|timeout|stdbuf|sh|bash|dash|zsh|ksh|pwsh|powershell|cmd|python\d?|node|perl|ruby|git|eval)(?:\.exe)?$/i.test(m[2]));
  if (xargsRuns || /\|\s*(?:[^\s|;&()<>]*[\\/])?(?:parallel|cmd)(?:\.exe)?\b/i.test(cmd) || /(?:^|[\s;|&(])cmd(?:\.exe)?\s[^;|&\n]*</i.test(cmd) ||
      /\|\s*(?:[^\s|;&()<>]*[\\/])?(?:sh|bash|dash|zsh|ksh|fish|pwsh|powershell|cmd|python\d?|py|node|perl|ruby|tclsh|wish|php|lua)(?:\.exe)?(?:\s+-[\w-]*)*\s*(?:\/dev\/stdin|\/dev\/fd\/0|\/proc\/self\/fd\/0)?\s*(?:$|[;&|)\n])/i.test(cmd) ||
      /(?:^|[\s;|&(])(?:[^\s|;&()<>]*[\\/])?(?:powershell|pwsh)(?:\.exe)?\s(?:[^;|\n]*\s)?-e(?:nc|ncodedcommand)?\s/i.test(cmd))
    deny("this command pipes text into a shell or interpreter (or runs an encoded PowerShell command), so the guard can't tell whether it runs git. Run the commands directly.");
  const runsScript = /\|\s*(?:[^\s|;&()<>]*[\\/])?(?:xargs|parallel|cmd)\b|\bgh\s+(?:pr\s+(?:checkout|co)|repo\s+(?:sync|clone|fork))\b|\.g[^\s\\/;|&]*[*?[][^\s\\/;|&]*|(?:^|[\s\\/])\.git(?:[\\/]|\s|$)|function:|Add-Type|Set-Alias|New-Alias|(?:^|[\s;|&(])(?:[^\s|;&()<>]*[\\/])?(?:bash|sh|dash|zsh|ksh|pwsh|powershell|python\d?|py|node|perl|ruby|source|cmd|start-process|saps|mintty|wt)(?:\.exe)?\s|\.(?:sh|ps1|bat|cmd|py)\b|(?:^|[\s;|&(])\.\s/i.test(cmd);
  // a program run by its path (./doit, ../scripts/x.bash, C:\tools\y) may be a script that runs git; a glob that
  // could match git's name (env /mingw64/bin/?it.exe) may be git itself: both are read
  const runsPath = /(?:^|[\s;&|(])(?:\.{1,2}[\\/]|[\\/]|[A-Za-z]:[\\/])|\.bash\b/i.test(cmd) || cmd.split(/[\s;&|()'"]+/).some(globCouldBeGit);
  const gitFiles = cmd.split(/[\s;&|()'"<>]+/).some(namesGitDir);
  if (!involvesGit(cmd, powershell) && !involvesGit(joinedCmd, powershell) && !builtName && !runsScript && !runsPath && !gitFiles) return;
  // an alias or function named for git hides it from every later statement
  if ((/(?:^|[\s;&|(])(?:alias|set-alias|new-alias|sal|nal|hash\s+-p)\s/i.test(cmd) || /(?:^|[^$\w{:])alias:/i.test(cmd)) && involvesGit(cmd, powershell)) deny("this command defines an alias alongside git, so the guard can't tell what later runs. Run git directly.");
  if (!powershell && /(?:^|[\s;&|(])hash\s+-p\b/.test(cmd)) deny("this command uses hash -p, which gives a program another name, so the guard can't tell what later runs. Run the program by its own name.");
  // the command's code only: here-document bodies and quoted text are not commands ("Don't let git log …")
  const codeText = splitStatements(cmd, powershell).filter((x) => !x.startsWith("\u0000"))
    .map((x) => x.replace(/'[^']*'|"(?:[^"\\]|\\.)*"/g, "''")).join("\n");
  if (!powershell && involvesGit(joinedCmd, powershell) &&
      /(?:^|[\s;&|(])(?:declare|typeset|local)\s+(?:-\w*\s+)*-\w*n\b|(?:^|[\s;&|(])(?:getopts|select|coproc|mapfile|readarray|let)\s|(?:^|[\s;&|(])exec\s+\{|(?:^|[\s;&|(])wait\s[^;&|\n]*-p\b|\(\([^()]*[^=!<>]=[^=]|\$\[[^\]]*[^=!<>]=[^=]/.test(codeText))
    deny("this command sets a variable in a way the guard can't follow (a nameref, getopts, select, let or arithmetic assignment, exec {var}>, wait -p, coproc, mapfile) alongside git, which could set git's own variables. Run git on its own.");
  if (!powershell && involvesGit(joinedCmd, powershell)) {
    for (const m of cmd.matchAll(/(?:^|[\s;&|(])(?:export|declare|typeset|local|readonly)\s+([^;&|\n]*)/g)) {
      const words = m[1].split(/\s+/).map((w) => w.replace(/^['"]+/, "")).filter((w) => w && !/^-/.test(w));
      if (words.some((w) => /^[^=]*[$`]/.test(w)))
        deny("this command exports a variable whose name the shell builds, alongside git, which could set git's own variables. Write the name out, or run git on its own.");
    }
  }
  if (!powershell && /(?:^|[\s;&|(])alias\s+[\w.-]+=[^;&|\n]*\$/.test(cmd)) deny("this command defines an alias from a variable, so the guard can't tell what it later runs. Name the program.");
  if (!powershell && /(?:^|[\s;&|(])set\s+(?:-[a-zA-Z]*a|-o\s+allexport)\b/.test(cmd)) deny("this command turns on set -a (export every variable) alongside git, which can set git's own variables. Leave it out.");
  // PowerShell `0 is a NUL: Windows cuts the command line there, so git never sees what follows
  if (powershell && /`0/.test(cmd)) deny("this command has a NUL (`0), which cuts git's command line short where the guard can't see it. Leave it out.");
  if (powershell) {
    // the Env: drive is fine to read (Get-ChildItem Env:); written, or reached through New-PSDrive, Set-Location or an
    // Environment type, it can set git's variables
    const envUse = [...cmd.matchAll(/(?:^|[^$\w{:])env:/gi)].some((m) => !/(?:Get-ChildItem|gci|ls|dir|Get-Item|gi|Get-Content|gc|Test-Path)\s+(?:-\w+\s+)*['"]?$/i.test(cmd.slice(0, m.index + 1)));
    if (involvesGit(joinedCmd, powershell) && (envUse || /New-PSDrive|\bEnvironment\b/i.test(cmd)))
      deny("this command reaches PowerShell's environment (Env:, New-PSDrive, an Environment type) alongside git, which can set git's own variables. Run git on its own.");
    if (/function:|Add-Type/i.test(cmd)) deny("this command defines a PowerShell function or compiles code, so the guard can't tell what later runs. Run the program directly.");
    if (/(?:Set-Alias|New-Alias|\bsal\b|\bnal\b)[^;|\n]*(?:\(|\$)/i.test(cmd)) deny("this command defines an alias from an expression, so the guard can't tell what it later runs. Name the program.");
  }
  // PowerShell ways of starting a process the guard can't see (.NET, COM, WMI/CIM)
  if (powershell && /ProcessStartInfo|Diagnostics\.Process\]\s*::\s*Start|WScript\.Shell|Shell\.Application|-ComObject|Win32_Process|Invoke-CimMethod|Invoke-WmiMethod/i.test(cmd))
    deny("this command starts a program through .NET, COM or WMI, so the guard can't tell whether it runs git. Run the program directly.");
  // PowerShell ways of running text as a command
  if (powershell && /InvokeScript|NewScriptBlock|\[scriptblock\]|InvokeCommand\.|\bInvoke-Expression\b|(?:^|[\s;|(&])iex\b/i.test(cmd))
    deny("this command runs text as PowerShell alongside git, so the guard can't tell what runs. Run git directly.");
  // a $( ) kept inert in single quotes, then evaluated by arithmetic, [[ ]], let, declare, read or eval
  if (!powershell && (/'[^']*(?:\$\(|`)[^']*'/.test(cmd) || /\\\$\\?\(|\\`/.test(cmd)) && /\$\(\(|\(\(|\$\[|\[\[|\btest\s+-v\b|\[\s+-v\b|\blet\b|\bdeclare\b|\btypeset\b|\bread\b|\bprintf\s+-v\b|\beval\b|\$\{!/.test(cmd) && involvesGit(joinedCmd, powershell))
    deny("this command stores a command in quotes and evaluates it later (arithmetic, [[ ]], let, declare, read, eval), alongside git. Run git directly.");
  // bash ${x@P} and the like expand prompts and run what they hold
  if (!powershell && /\$\{[^}]*@[PQEAKaku]\}/.test(cmd)) deny("this command uses a ${…@…} expansion alongside git, which can run what the variable holds. Run git directly.");
  const asks = [];
  const vars = new Map();
  vars.counts = assignmentCounts(cmd, powershell);
  vars.cdpath = /CDPATH/i.test(cmd) || !!process.env.CDPATH;
  vars.involvesGit = involvesGit(cmd, powershell) || involvesGit(joinedCmd, powershell);
  // Setting what git reads (its repo, index, config, programs) points git somewhere the guard can't see, so it
  // is refused outright for any command that runs git. Checked on the raw text and with quoting taken out.
  if ((vars.involvesGit || runsScript) && (envTrick(cmd, plain) || (powershell && envTrick(cmd.replace(/`/g, ""), plain))))
    deny("this command sets a git variable or where git reads its config (GIT_*, HOME, USERPROFILE, XDG_CONFIG_HOME, the Env: drive, or an export whose name isn't written out), which can point git at another repo or make it run a program. Use git -C <repo> <command> on its own.");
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

// A bash `NAME=value` word.
const ASSIGN_WORD = /^[A-Za-z_][A-Za-z0-9_]*=/;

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
  if (!path.isAbsolute(t)) { if (cwd == null) return false; t = path.resolve(cwd, t); }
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

// Judge every statement in order, following folder changes. `cwd` is null once the guard can't know the folder
// (popd, cd -, a folder change inside a sub-command): from then on only look-only git passes without a full -C path.
function judgeCommand(cmd, cwd, powershell, vars, asks, depth) {
  if (depth > 5) deny("git nested too deeply in sub-commands to analyse. Run git directly.");
  const groups = []; // the folder before each "(" group, restored when it closes
  // A { } block (a function body, a script block, an if or loop body) may run anywhere, any number of times,
  // so inside one the folder starts unknown; a folder change inside one leaves it unknown after.
  const blocks = [];
  // Every folder the command has been in, or may be in, so far. A cd can fail (cd .. extra), sit in a branch that
  // never runs (case, if, a function body) or be redone later by code set up to run then (trap, a function named cd,
  // a PowerShell breakpoint action); the guard can't always tell. So a git change is judged in each of them, and
  // refused when any is the Mendix checkout or unknown.
  const seen = vars.seen || (vars.seen = new Set());
  const moved = (to) => { for (const b of blocks) b.moved = true; if (cwd != null) seen.add(cwd); cwd = to; seen.add(to); };
  let lastGit = false; // the statement just before was git, with nothing after it on the same line
  const list = splitStatements(cmd, powershell);
  const joinedPipe = (k) => { for (let a = k - 1; a >= 0; a--) { if (list[a] === JOIN + "|") return true; if (list[a].trim()) return false; } return false; };
  const joined = (k) => {
    // after any joiner the statement may not run (false && cd x) or runs in a subshell; before one, only && is
    // safe to follow, since what comes after runs only once the cd has worked
    for (let a = k - 1; a >= 0; a--) { if (list[a].startsWith(JOIN)) return true; if (list[a] === OPEN || list[a] === CLOSE || list[a].trim()) break; }
    for (let b = k + 1; b < list.length; b++) { if (list[b].startsWith(JOIN)) return list[b] !== JOIN + "&&"; if (list[b].trim() || list[b] === OPEN || list[b] === CLOSE) break; }
    return false;
  };
  let feedsCode = false; // the statement before a here-document body runs code (bash <<EOF, python - <<EOF)
  let writesFile = false; // the statement before a here-document body writes a file (cat > x <<EOF)
  const written = vars.written || (vars.written = new Set()); // files this command writes (a script written, then run)
  for (let k = 0; k < list.length; k++) {
    const raw = list[k];
    if (raw.startsWith(JOIN)) continue;
    if (raw.startsWith(XBODY)) {
      // an unquoted here-document: bash runs its $( ) and backticks
      for (const inner of subCommands(raw.slice(XBODY.length), powershell)) judgeCommand(inner, cwd, powershell, vars, asks, depth + 1);
      if (feedsCode && involvesGit(raw.slice(XBODY.length), powershell)) deny("this command feeds git commands to a shell or interpreter through a here-document, so the guard can't judge them. Run git directly.");
      continue;
    }
    if (raw.startsWith(BODY)) {
      if (feedsCode && involvesGit(raw.slice(BODY.length), powershell)) deny("this command feeds git commands to a shell or interpreter through a here-document, so the guard can't judge them. Run git directly.");
      continue;
    }
    feedsCode = false;
    writesFile = false;
    if (raw === OPEN) {
      // `git … { … }`: a block handed to git as an argument; PowerShell turns it into text git would read
      if (lastGit) deny("this git command takes a { } block as an argument, so the guard can't tell what git receives. Write the arguments out.");
      blocks.push({ outer: cwd, moved: false }); cwd = null; continue;
    }
    lastGit = false;
    if (raw === CLOSE) { const b = blocks.pop(); if (b) cwd = b.moved ? null : b.outer; else cwd = null; continue; }
    let stmt = raw.trim();
    if (!stmt) continue;
    const assigned = depth === 0 ? literalAssignment(stmt, powershell) : null;
    if (assigned) {
      if (vars.involvesGit && /\$\(|`/.test(assigned[1])) deny("this command stores a $( ) or backtick command in a variable alongside git; eval, arithmetic or ${…@P} would run it. Run git directly.");
      if (vars.counts.get(assigned[0]) === 1) vars.set(assigned[0], assigned[1]);
      continue;
    }
    while (/^\(/.test(stmt) && !/^\(\s*\)/.test(stmt)) { if (!powershell) groups.push({ cwd, seen: new Set(seen) }); stmt = stmt.slice(1).trim(); }
    let closes = 0;
    while (/\)$/.test(stmt) && closesGroup(stmt)) { closes++; stmt = stmt.slice(0, -1).trim(); }
    const plain = deobfuscate(stmt, powershell);
    const mentionsGit = GIT_WORD.test(plain);
    // git inside $( ), ( ) or backticks is judged on its own, whatever the statement around it is
    for (const inner of subCommands(stmt, powershell)) judgeCommand(inner, cwd, powershell, vars, asks, depth + 1);
    let toks;
    try { toks = tokenize(stmt, powershell); } catch {
      if (mentionsGit) deny("could not parse this git command. Run the git part as its own simple, quoted command.");
      toks = [];
    }
    const words = stripRedirections(toks);
    // PowerShell: `$x = git …`, `$null = git …`, `[void] git …` run git; the assignment and casts are not the command
    if (powershell) {
      for (;;) {
        if (words.length >= 2 && /^\$[\w:{}]+$/.test(words[0]) && /^[-+*/]?=$/.test(words[1])) words.splice(0, 2);
        else if (words.length && /^\$[\w:{}]+[-+*/]?=$/.test(words[0])) words.splice(0, 1);
        else if (words.length && /^\[[\w.]+\]$/.test(words[0])) words.splice(0, 1);
        else break;
      }
    } else if (words[0] === "case") {
      // bash `case x in p) cmd` : the command starts after the pattern
      const k = words.findIndex((w) => w.endsWith(")"));
      words.splice(0, k < 0 ? words.length : k + 1);
    } else if (words.length > 1 && /^[^(]*\)$/.test(words[0])) words.splice(0, 1); // a later case arm
    // output sent into the Mendix checkout by any statement in a command that involves git ({ git status; } > x.mpr)
    for (const out of words.outputs) if (namesGitDir(out) || (vars.inGitDir && !/^(\/dev\/null|\$null|nul)$/i.test(out)))
      deny(`this command writes '${out}' inside a git folder, which can change what git runs. Leave the .git folder to git.`);
    if (vars.involvesGit) for (const out of words.outputs) {
      const t = expandPath(out, vars);
      const abs = t == null || /[*?[]/.test(t) ? null : path.isAbsolute(t) ? t : cwd == null ? null : path.resolve(cwd, t);
      if (abs == null || isModelRepo(path.dirname(abs)) || /[\\/]\.git([\\/]|$)/i.test(abs)) deny(`this command writes output to '${out}', which is in the Mendix checkout or a git folder (or a folder the guard can't tell). Send it somewhere else.`);
    }
    if (words.outputs.length) writesFile = true;
    for (const o of words.outputs) { const t = expandPath(o, vars); if (t) written.add(path.resolve(cwd ?? ".", t).toLowerCase()); }
    if (words[0] === "." || (!powershell && words[0] === "source")) {
      if (sourcedBad(words[1], cwd, vars, powershell)) deny(`'${words[0]} ${words[1] ?? ""}' sources a file that sets git's variables or config location, runs git, or can't be read first. Run git on its own.`);
      if (!powershell) { moved(null); } // a sourced script can change the folder
    }
    const pre = stripPrefixes(words);
    if (pre.unknown && mentionsGit) deny(`git run through '${pre.unknown}' cannot be analysed. Run git directly.`);
    toks = pre.toks;
    if (toks.length) {
      let head = path.basename(toks[0].trim().replace(/\\/g, "/")).toLowerCase();
      const dynTail = (n) => words.dynFlags.slice(-n);
      const headDyn = words.dynFlags[words.length - toks.length];
      // a program name the shell builds: a plain $VAR the command sets to a literal is used; anything else is refused
      if ((!powershell && headDyn) || (powershell && pre.called && (headDyn || /^[($]/.test(toks[0])))) {
        const v = /^\$\{?([A-Za-z_]\w*)\}?$/.exec(toks[0]);
        const known = v && vars.get(v[1].toLowerCase());
        if (known == null) deny("this command runs a program whose name the shell builds (a variable, $( ), a glob or a PowerShell expression), so the guard can't tell whether it is git. Name the program.");
        head = path.basename(known.replace(/\\/g, "/")).toLowerCase();
      }
      if (COPY_VERBS.has(head.replace(/\.exe$/, "")) && toks.slice(1).some((t) => /^(?:[^\s|;&()<>]*[\\/])?git(?:\.exe)?$/i.test(t) || globIsGit(t)))
        deny("this command copies, moves or links git itself, so a later command could run it under another name. Leave git where it is.");
      if (globIsGit(head)) head = "git"; // /mingw64/bin/g?t.exe runs git
      const companion = /^(?:git-([\w-]+)|(scalar))(?:\.exe)?$/.exec(head);
      if (companion) {
        // git-lfs migrate is `git lfs migrate`; scalar registers and maintains repos: both judged as git commands
        const where = pre.chdir == null ? cwd : follow("cd", ["cd", pre.chdir], cwd, vars);
        judgeGitEverywhere([companion[1] || "scalar", ...toks.slice(1)], where, pre, vars, asks, [false, ...dynTail(toks.length - 1)]);
      } else if (CD_VERBS.has(head) || POP_VERBS.has(head)) {
        // a cd that may not run (after then, do, &&, ||) or runs in a subshell (beside | or &) leaves the folder unknown
        moved(pre.conditional || joined(k) ? null : follow(head, toks, cwd, vars));
      }
      else if (head === "git" || head === "git.exe") {
        if (powershell && (psQuirk(stmt) || toks.slice(1).some((t) => /\s/.test(t) && /\\$/.test(t)))) deny("PowerShell 5.1 hands git this command's quoting differently from how it reads (an empty '' or \"\", a quoted word holding a \" or ending in \\, or a quote run straight into more text like 'x'--force). Write each argument as one plain word or one quoted word.");
        const where = pre.chdir == null ? cwd : follow("cd", ["cd", pre.chdir], cwd, vars);
        // output sent into the Mendix checkout (git log > Demo.mpr) overwrites a model file
        for (const out of words.outputs) {
          const t = expandPath(out, vars);
          const abs = t == null || /[*?[]/.test(t) ? null : path.isAbsolute(t) ? t : where == null ? null : path.resolve(where, t);
          if (abs == null || isModelRepo(path.dirname(abs))) deny(`this git command writes its output to '${out}', which is in the Mendix checkout (or a folder the guard can't tell). Send it somewhere outside the checkout.`);
        }
        judgeGitEverywhere(toks.slice(1), where, pre, vars, asks, dynTail(toks.length - 1));
        lastGit = /\S$/.test(raw) || raw.trim() !== "";
      } else if (INTERPRETERS.has(head) || INTERPRETERS.has(head.replace(/\.exe$/, "")) || (powershell && /^\[/.test(toks[0]))) {
        feedsCode = true;
        if (head === "source" || head === ".") { moved(null); } // a sourced script can change the folder
        if (vars.involvesGit && argPaths(toks.slice(1)).some((a) => touchesModel(a, cwd, vars)))
          deny(`'${toks[0]}' is given a model file or a git folder alongside git, so it may change what git reads or the model itself. Do it in a separate command, without git.`);
        const ic = interpreterCode(head.replace(/\.exe$/, ""), toks.slice(1));
        const argFlags = words.dynFlags.slice(-(toks.length - 1));
        const codeArgs = ic.code.map((k) => toks[k + 1]);
        const lang = head.replace(/\.exe$/, "");
        if (vars.involvesGit || codeArgs.some((a) => /\$|%\w+%|['"]\s*\+\s*['"]/.test(a))) {
          for (const code of codeArgs) {
            if (["bash", "sh", "dash", "zsh", "ksh"].includes(lang)) judgeCommand(code, cwd, false, vars, asks, depth + 1);
            else if (["pwsh", "powershell"].includes(lang)) judgeCommand(code, cwd, true, vars, asks, depth + 1);
          }
        }
        if (codeArgs.some((a) => /%[A-Za-z_]\w*%/.test(a) && /\b(?:call|set|for|start)\b/i.test(a)))
          deny(`${toks[0]} is given cmd code that builds a command from %VARIABLES%, so the guard can't tell whether it runs git. Run git directly.`);
        const codeMentionsGit = codeArgs.some((a) => {
          let t = head === "cmd" || head === "cmd.exe" ? a.replace(/\^/g, "") : a; // cmd's ^ escapes: g^it is git
          // read as written, and with strings joined ('g'+'it', 'g' 'it', ['gi','t'].join(''))
          return [t, t.replace(/['"]\s*[+,]?\s*['"]/g, "")].some((u) =>
            (/[\s'"(){};|&,]/.test(u) && (GIT_WORD.test(u) || GIT_WORD.test(deobfuscateAll(u, powershell)))) || NAMES_GIT(u) || globIsGit(u));
        });
        // a script this same command wrote: it can't be read yet, so it is refused
        if (ic.script >= 0) {
          const t = nativePath(toks[ic.script + 1]);
          if (written.has(path.resolve(cwd ?? ".", t).toLowerCase())) deny(`'${toks[0]}' runs '${toks[ic.script + 1]}', which this same command writes, so the guard can't read it first. Write it in one command and run it in the next.`);
        }
        // code the shell builds, a program read from a pipe, or a script that runs git: refused
        const codeDyn = ic.code.some((k) => argFlags[k]) || (ic.script >= 0 && argFlags[ic.script] && vars.involvesGit);
        // a program read from a file through < (bash < s.sh, python - < s.py)
        const fedFile = ic.stdin && words.inputs.length ? words.inputs[0] : null;
        if (fedFile && (scriptRunsGit([fedFile], cwd) || !fs.existsSync(path.resolve(cwd ?? ".", nativePath(fedFile)))))
          deny(`'${toks[0]}' reads its program from '${fedFile}', which runs git or can't be read first. Run git directly.`);
        if (codeMentionsGit || (powershell && /^\[/.test(toks[0]) && mentionsGit) || codeDyn || (joinedPipe(k) && ic.stdin) ||
            (/<<</.test(stmt) && mentionsGit) || (ic.script >= 0 && scriptRunsGit([toks[ic.script + 1]], cwd)))
          deny(`git invoked through ${toks[0]} cannot be analysed. Run git directly.`);
        // code that names a model file or a git folder, alongside git (git show HEAD:App.mpr | awk '{print > "App.mpr"}')
        if (vars.involvesGit && codeArgs.some((a) => /\.mpr\b|mprcontents|(?:^|[^\w.-])\.git(?![\w-])/i.test(a)))
          deny(`'${toks[0]}' is given code that names a model file or a git folder alongside git, so it may change the model or what git reads. Do it in a separate command, without git.`);
        if (CD_WORD.test(plain)) { moved(null); }
      } else if ((!powershell || pre.called) && /[$`*?[(]/.test(toks[0]) && !["[", "[["].includes(toks[0])) {
        if (mentionsGit || vars.involvesGit) deny("this command runs a program named by a variable alongside git, so the guard can't tell what runs. Run git directly.");
        moved(null); // it could be a folder change
      } else {
        const bare = head.replace(/\.exe$/, "");
        // a script run by its name or path: .sh .bash .ps1 .bat .cmd .py, or any program given by a path that isn't a
        // .exe (./doit, ../scripts/x with a #! line)
        const script = /\.(sh|bash|ps1|bat|cmd|py)$/i.test(toks[0]) || (/[\\/]/.test(toks[0]) && !/\.(exe|com|dll)$/i.test(toks[0]));
        if (script && written.has(path.resolve(cwd ?? ".", nativePath(toks[0])).toLowerCase()))
          deny(`'${toks[0]}' is written by this same command, so the guard can't read it first. Write it in one command and run it in the next.`);
        if (script && scriptRunsGit([toks[0]], cwd))
          deny(`the script '${toks[0]}' runs git, which the guard can't judge from here. Run its git commands directly.`);
        if (bare === "gh" && /^(?:pr\s+(?:checkout|co)|repo\s+(?:sync|clone|fork))\b/.test(toks.slice(1).join(" "))) {
          if (cwd == null || isModelRepo(cwd)) deny(`'gh ${toks.slice(1, 3).join(" ")}' runs git in the Mendix checkout (or a folder the guard can't tell). Model changes stay uncommitted: Josh commits from Studio Pro.`);
          asks.push(`gh ${toks.slice(1, 3).join(" ")}`);
        }
        if ((bare === "rg" || bare === "ripgrep") && toks.some((t) => /^--pre(=|$)/.test(t)) && vars.involvesGit)
          deny("rg --pre runs a program on every file it reads; with git involved the guard can't tell what runs. Leave --pre out.");
        // any program that isn't only reading text, given a model file, the model folder or a git folder, alongside git
        if (!READERS.has(bare) && argPaths(toks.slice(1)).some((a) => namesGitDir(a)))
          deny(`'${toks[0]}' is given a path inside a git folder, which can change what git runs. Leave the .git folder to git.`);
        if (vars.involvesGit && !READERS.has(bare) && argPaths(toks.slice(1)).some((a) => touchesModel(a, cwd, vars)))
          deny(`'${toks[0]}' is given a model file or a git folder alongside git, so it may change what git reads or the model itself. Do it in a separate command, without git.`);
        // a script that runs here (a .ps1 runs in this PowerShell session; source and . run in this shell) can change
        // the folder: from then on it is unknown
        if (/\.(ps1|sh|bash|bat|cmd)$/i.test(toks[0]) || bare === "source" || (pre.called && powershell)) { moved(null); }
        // PowerShell item and content verbs with a path the shell builds ("$('E')nv:GIT_DIR", ($e + 'GIT_DIR'))
        if (powershell && vars.involvesGit && PS_ITEM_VERBS.has(bare) && words.dynFlags.slice(-(toks.length - 1)).some(Boolean))
          deny(`'${toks[0]}' is given a path the shell builds alongside git, so the guard can't tell whether it sets git's variables or files. Write the path out.`);
        if (!TEXT_ONLY.has(bare) && toks.slice(1).some(RUNS_GIT))
          deny(`'${toks[0]}' is given git as an argument, so it may run git where the guard can't see it. Run git directly.`);
        // a program that writes files, writing into the checkout or a git folder (git log | tee Demo.mpr, Add-Content .git\config)
        if (vars.involvesGit && WRITERS.has(bare)) {
          const args = argPaths(toks.slice(1));
          if (args.some((a) => expandPath(a, vars) == null))
            deny(`'${toks[0]}' writes to a path the shell builds alongside git, so the guard can't tell whether it is in the checkout. Write the path out.`);
          for (const t0 of args) {
            const t = expandPath(t0, vars);
            const abs = t == null || /[*?[]/.test(t) ? null : path.isAbsolute(t) ? t : cwd == null ? null : path.resolve(cwd, t);
            if (abs == null || isModelRepo(path.dirname(abs)) || /[\\/]\.git([\\/]|$)/i.test(abs))
              deny(`'${toks[0]}' writes to '${t0}', which is in the Mendix checkout or a git folder (or a folder the guard can't tell), alongside git. Write somewhere else.`);
          }
        }
        if (CD_WORD.test(plain)) { moved(null); } // a folder change the guard can't follow (inside a sub-command, through eval, a .NET call…)
      }
    }
    if (!powershell) for (let k = 0; k < closes; k++) {
      // a ( ) subshell's folder changes and traps end with it: its folder and the folders seen before it come back
      const g = groups.pop();
      if (g) { cwd = g.cwd; seen.clear(); for (const f of g.seen) seen.add(f); } else cwd = null;
    }
  }
}

// One git command, judged in the folder the guard follows and again in every other folder the command has been in
// or may be in (see `seen` in judgeCommand): a refusal in any of them refuses; only the followed folder's
// questions are asked.
function judgeGitEverywhere(args, where, pre, vars, asks, dyn) {
  judgeGit(args, where, pre, vars, asks, dyn);
  for (const alt of vars.seen ?? []) {
    const w = pre.chdir == null ? alt : follow("cd", ["cd", pre.chdir], alt, vars);
    if (w === where) continue;
    denyNote = " (This command changes folder before git in a way the guard can't be sure takes effect, so git may run in an earlier folder. Use git -C <full path to the repo> instead of cd.)";
    try { judgeGit(args, w, pre, vars, [], dyn); } finally { denyNote = ""; }
  }
}

// One git command: its top-level options, the repo it acts on, and whether it only looks.
function judgeGit(args, cwd, pre, vars, asks, dyn = []) {
  let cTarget = null; // -C options chain: each relative one is taken from the one before, as git does
  const cTargets = [], others = [];
  let otherTop = false, notLook = !!pre.envSet, i = 0, sub = null, cUnknown = false, setsConfig = false;
  const gitDirs = [];
  const value = (t) => {
    const eq = t.indexOf("=");
    if (t.startsWith("--") && eq > 0) return [t.slice(eq + 1), 1];
    if (t.length > 2 && !t.startsWith("--")) return [t.slice(2), 1];
    return [args[i + 1], 2];
  };
  while (i < args.length) {
    const t = args[i];
    const name = t.startsWith("--") ? t.split("=")[0] : t.slice(0, 2);
    if (t.startsWith("-") && TOP_VALUED.has(name) && (t.startsWith("--") || t.length >= 2)) {
      const [v, step] = value(t);
      if (v == null) deny(`git ${name} needs a value; the guard can't tell what this command does.`);
      if (name === "-C") {
        if (dyn[step === 2 ? i + 1 : i]) cUnknown = true; // the shell builds this folder ({app,}, PowerShell ("app"))
        const e = expandTarget(v, vars);
        if (VARIABLE.test(e)) cUnknown = true; // a variable the guard can't resolve: only look-only git passes
        // a quoted ~ reaches git as ./~ while an unquoted one is home: the guard can't tell which
        if (/^~/.test(e)) cUnknown = true;
        const n = nativePath(e);
        cTarget = cTarget == null || path.isAbsolute(n) ? n : path.join(cTarget, n);
        cTargets.push(e);
      } else if (name === "--git-dir" || name === "--work-tree") {
        if (dyn[step === 2 ? i + 1 : i]) cUnknown = true; // a glob or expression: the guard can't tell the folder
        const n = nativePath(expandTarget(v, vars));
        if (VARIABLE.test(n)) cUnknown = true;
        if (name === "--git-dir") gitDirs.push(n); else others.push(n);
        otherTop = notLook = true;
      } else if (name === "-c" && /^alias\./i.test(v)) {
        deny("this git command defines an alias with -c, so the guard can't tell what it runs. Run the command itself.");
      } else if (name === "-c" && (SAFE_CONFIG.test(v.split("=")[0]) || /^core\.pager=(?:cat|less|more|less -R)$/i.test(v))) {
        otherTop = true; // a display setting can't run anything
      } else {
        otherTop = notLook = true; // any other -c (core.fsmonitor, core.pager…), --config-env, --namespace, --attr-source, --super-prefix
        if (name === "-c" || name === "--config-env") setsConfig = true;
      }
      i += step;
      continue;
    }
    if (/^--exec-path=/.test(t)) { otherTop = notLook = true; i++; continue; }
    if (TOP_LOOK.has(t)) { otherTop = true; i++; continue; }
    if (TOP_OTHER.has(t)) { otherTop = notLook = true; i++; continue; }
    if (t.startsWith("-")) deny(`git option '${t}' before the command isn't one the guard knows. Write it as git -C <repo> <command> ….`);
    // exact case: git runs a built-in only when its case matches, and anything else as an alias
    // (matched in any case), so `git Commit` is not `git commit`
    sub = t;
    break;
  }
  if (sub == null) return;
  if (dyn[i]) deny(`the git subcommand '${sub}' is built by the shell (a variable, $( ), a glob or {a,b}), so the guard can't tell what runs. Write it out.`);
  const rest = args.slice(i + 1);
  if (setsConfig && DESTROYS.includes(sub)) deny(`'git ${sub}' with a setting on the command line (-c clean.requireForce=false and the like) can destroy work without its usual safeguard. Run it without -c.`);
  // a word the shell expands after a literal -- is a path, never an option
  const dashes = rest.indexOf("--");
  const restDyn = dyn.slice(i + 1).some((d, k) => d && (dashes < 0 || k < dashes));
  if (restDyn) {
    notLook = true; // $X, $( ), a glob or {a,b} can become an option (--output=…) once the shell expands it
    if (DESTROYS.includes(sub))
      deny(`'git ${sub}' has an argument the shell builds (a variable, $( ), a glob or {a,b}), so the guard can't tell whether it destroys work. Write it out.`);
  }
  const reason = destructive(sub, rest);
  if (reason) deny(`${reason}. Commit or stash deliberately instead.`);
  let readonly = !notLook && lookOnly(sub, rest);
  if (readonly && sub === "fetch") {
    // fetch from a path or URL brings another repo's objects in: only a remote this repo already has is look-only
    const first = rest.find((t) => !t.startsWith("-"));
    const b = cUnknown ? null : cTarget == null ? cwd : path.isAbsolute(cTarget) ? cTarget : cwd == null ? null : path.resolve(cwd, cTarget);
    const root = b == null ? null : repoRoot(b);
    if (first) {
      let remotes = [];
      try { remotes = root ? git1(root, ["remote"]).split(/\r?\n/) : []; } catch {}
      if (!remotes.includes(first)) readonly = false;
    }
  }
  const base = cUnknown ? null : cTarget == null ? cwd : path.isAbsolute(cTarget) ? cTarget : cwd == null ? null : path.resolve(cwd, cTarget);
  const dirs = [base, ...others.map((o) => (path.isAbsolute(o) ? o : base == null ? null : path.resolve(base, o)))];
  if (!readonly) {
    for (const a of rest) {
      const v = (/^--?[\w-]+=(.+)$/.exec(a) || [])[1] ?? (/^-/.test(a) ? null : a);
      if (!v || /^[\w./-]*:[\w./-]*$/.test(v) && !/^[A-Za-z]:[\\/]/.test(v)) continue; // refspecs like HEAD:main
      const t = nativePath(expandTarget(v, vars));
      if (VARIABLE.test(t)) continue;
      const abs = path.isAbsolute(t) ? t : base == null ? null : path.resolve(base, t);
      if (!abs) continue;
      const near = fs.existsSync(abs) ? abs : path.dirname(abs);
      if (fs.existsSync(near) && (isModelRepo(near) || /\.mpr$/i.test(abs)))
        deny(`'git ${sub}' names '${v}', which is in the Mendix checkout. Model changes stay uncommitted: Josh commits from Studio Pro.`);
    }
  }
  for (const g of gitDirs) {
    const abs = cUnknown ? null : path.isAbsolute(g) ? g : base == null ? null : path.resolve(base, g);
    if (!readonly && (abs == null || modelGitDir(abs))) deny(`'git ${sub}' uses the git folder '${g}', which belongs to the Mendix checkout (or a folder the guard can't tell). Model changes stay uncommitted: Josh commits from Studio Pro.`);
  }
  for (const d of dirs) {
    // git takes a folder that is itself a git folder (or sits inside one) as the repo, before looking for .git above
    const bare = d == null ? null : bareGitDir(d);
    if (bare && !readonly && modelGitDir(bare)) deny(`'git ${sub}' runs in '${bare}', a git folder that belongs to the Mendix checkout (through its commondir or gitdir). Model changes stay uncommitted: Josh commits from Studio Pro.`);
    if (d == null) {
      if (!readonly) deny(`the guard can't tell which folder 'git ${sub}' runs in (a folder change it can't follow comes before it). Use git -C <full path to the repo> ${sub} ….`);
      continue;
    }
    const model = isModelRepo(d);
    if (sub === "checkout" && !model) {
      const words = rest.filter((t) => !t.startsWith("-"));
      const root = repoRoot(d);
      if (root && words.length === 1 && !rest.some((t) => /^-[a-zA-Z]*[bB]|^--orphan|^--detach/.test(t)) && fs.existsSync(path.resolve(d, words[0]))) {
        let branch = false;
        try { git1(root, ["rev-parse", "--verify", "--quiet", words[0] + "^{commit}"]); branch = true; } catch {}
        if (!branch) deny(`\`git checkout ${words[0]}\` names a file, so it overwrites that file's working-tree changes irrecoverably. Commit or stash deliberately instead.`);
      }
    }
    if (model == null && !readonly && sub !== "init" && sub !== "clone") deny(`cannot resolve a git repo for '${d}'; refusing 'git ${sub}'.`);
    if (model && !readonly) deny(`${MODEL_MSG(sub, repoRoot(d))} In the checkout git may only look, in the plain forms the guard knows (status, log, diff, show and the like, without options that write or run programs).`);
  }
  if (!readonly && !isFree(sub, rest, cTargets, otherTop, vars, cwd)) asks.push(`git ${sub}`);
}

const event = readEvent();
if (!event) process.exit(0);
try {
  judge(event);
} catch (e) {
  // Fail closed for anything that mentions git; let everything else through.
  const cmd = (event.tool_input && event.tool_input.command) || "";
  let risky = GIT_WORD.test(String(cmd)) || /nested too deeply/.test(e.message);
  try { risky = risky || involvesGit(String(cmd), /powershell/i.test(event.tool_name || "")); } catch { risky = true; }
  if (risky) deny(`the git guard hit an internal error (${e.message}); refusing rather than guessing.`);
}
process.exit(0);
