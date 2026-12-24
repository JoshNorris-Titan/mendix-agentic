// Whether a shell command runs a git command that can throw away uncommitted work: reset, checkout, restore, clean, stash
// or switch (lib/git-ask.mjs, ASKED_GIT). For guard-discard.mjs. The command is read with guard-exec.mjs's walk, so git behind
// `cd x &&`, -C, -c, a full path, sudo, bash -c, powershell -Command, cmd /c, eval, a pipe into a shell, $( ) and ssh is seen,
// and one that is only mentioned (a commit message, a search, echo) isn't.
//
// discards(command, powershell) → true or false. Unsure is true: a name built at run time, or a command that can't be read.
// Only the plain forms in harmless() are left alone.
// Not seen: a script file's own commands, powershell -EncodedCommand, an alias in git's config, and a program written to get round it.
import { KEYWORDS, PWSH, SHELLS, UNSEEN, plain, verbOf, visitCommand } from "./guard-exec.mjs";
import { ASKED_GIT } from "../lib/git-ask.mjs";

const RISKY = new Set(ASKED_GIT);
const FOUND = Symbol("can throw away work");
const found = () => { throw FOUND; };

// git, then one of the six as a word of its own, in the same command: for text whose quoting belongs to another program
const LOOSE = new RegExp(String.raw`(?<![\w.-])git(?:\.exe)?(?![\w-])[^;|&\n]*?(?<![\w./-])(?:${ASKED_GIT.join("|")})(?![\w./=-])`, "i");
const loose = (text) => { if (LOOSE.test(text)) found(); };
// a script that starts programs (else its git words are only text)
const STARTS = /\b(?:exec(?:File)?(?:Sync)?|spawn\w*|system|popen\w*|check_call|check_output)\s*\(|\bsubprocess\b|\bchild_process\b|::Start\s*\(|\bqx\b|%x/i;
const startsGit = (text, name) => { if (STARTS.test(text) || (/^(perl|ruby)$/.test(name) && text.includes("`"))) loose(text); };

const TAKES_VALUE = new Set(["-C", "-c", "--git-dir", "--work-tree", "--namespace", "--super-prefix", "--config-env", "--attr-source"]);
const NEW_NAME = /^\w[\w./-]*$/;
const SHOWS = /^(-p|-u|--patch|--stat|--name-only|--name-status|--include-untracked)$/;

// The forms that can't lose anything, whole: anything more on the line and it isn't one.
function harmless(sub, rest) {
  const one = rest.length === 1 ? rest[0].v : null, named = rest.length === 2 && !rest[1].dyn && NEW_NAME.test(rest[1].v);
  if (sub === "stash") return one === "list" || (rest[0]?.v === "show" && rest.slice(1).every((a) => SHOWS.test(a.v) || /^(\d+|stash@(\{\d+\}|\u0002))$/.test(a.v)));   // \u0002: {0}, as bash's walk gives it
  if (sub === "clean") return one === "-n" || one === "--dry-run";
  if (sub === "switch") return named && rest[0].v === "-c";
  if (sub === "checkout") return named && rest[0].v === "-b";
  return false;
}

function judgeGit(args, again) {
  let i = 0, plainForm = true;
  for (; i < args.length && args[i].v.startsWith("-"); i++) {
    const v = args[i].v;
    if (v !== "-C" && v !== "--no-pager") plainForm = false;
    if (/^--config-env=alias\./i.test(v)) found();
    if (!TAKES_VALUE.has(v)) continue;
    i++;
    if ((v === "-c" || v === "--config-env") && /^alias\./i.test(args[i]?.v ?? "")) found();   // a name of its own for one of the six
  }
  const sub = args[i], rest = args.slice(i + 1);
  if (!sub) return;
  if (sub.dyn) found();
  const name = sub.v.toLowerCase();
  if (RISKY.has(name)) { if (!plainForm || !harmless(name, rest)) found(); return; }
  // git commands that run another command
  const text = (from) => rest.slice(from).map((a) => a.v).join(" ");
  if (name === "submodule") { const k = rest.findIndex((a) => a.v === "foreach"); if (k >= 0) again.walk(text(rest[k + 1]?.v === "--recursive" ? k + 2 : k + 1), false); }
  if (name === "bisect" && rest[0]?.v === "run") again.walk(text(1), false);
  if (name === "rebase") rest.forEach((a, k) => {
    const x = /^(?:-x|--exec=)(.+)$/s.exec(a.v)?.[1] ?? (/^(-x|--exec)$/.test(a.v) ? rest[k + 1]?.v : null);
    if (x) again.walk(x, false);
  });
}

// cmd.exe's own reading: & and | end a command outside double quotes, ^ escapes
function cmdParts(text) {
  const out = [""];
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') quoted = !quoted;
    if (!quoted && c === "^") { out[out.length - 1] += text[++i] ?? ""; continue; }
    if (!quoted && /[&|\n]/.test(c)) out.push(""); else out[out.length - 1] += c;
  }
  return out;
}

const INTERPRETERS = new Set(["node", "deno", "bun", "python", "python3", "py", "perl", "ruby"]);
const EVAL = /^(-\w*[epcEr]|--eval|--print|eval)$|^--(eval|print)=/;
// programs that run what they are given
const RUNNERS = new Set(["start-process", "saps", "start", "invoke-command", "icm", "start-job", "xargs", "parallel", "watch", "script", "runas", "schtasks", "wt", "mintty", "conhost"]);
// programs whose words are only text or file names
const MENTIONS = new Set(["echo", "printf", "write-output", "write", "write-host", "write-error", "write-warning", "write-verbose", "grep", "egrep", "fgrep", "rg", "ag", "ack", "findstr", "select-string", "sls",
  "cat", "type", "gc", "get-content", "less", "more", "head", "tail", "sed", "tee", "tee-object", "set-content", "add-content", "out-file", "ls", "dir", "gci", "get-childitem", "cp", "copy", "copy-item", "mv", "move", "move-item",
  "rm", "del", "remove-item", "mkdir", "md", "new-item", "touch", "test", "[", "[[", "wc", "sort", "diff", "man", "tldr", "help", "get-help", "which", "where", "whereis", "get-command", "gcm", "command"]);
const SSH_VALUE = /^-[BbcDEeFIiJLlmOopQRSWw]$/;

const visitor = {
  command(name, args, head, text, again) {
    if (name === "git") { judgeGit(args, again); return true; }
    if (name === "mxcli" || name === "mx") return true;   // guard-exec.mjs's own
    if (name.startsWith("git-") && RISKY.has(name.slice(4))) found();
    if (/^git(\.exe)?\s/i.test(head.v)) { again.walk([head.v, ...args.map((a) => a.v)].join(" "), false); return true; }   // $x holding a whole command
    if (KEYWORDS.has(name)) { loose(text); return true; }
    if (SHELLS.has(name) || PWSH.has(name)) return false;
    if (name === "eval" || name === "iex" || name === "invoke-expression") {
      if (!args.length && again.stdin === UNSEEN) found();
      if (!args.length && again.stdin) again.walk(again.stdin, name !== "eval");
      return false;
    }
    if (name === "cmd") {
      const k = args.findIndex((a) => /^\/\/?[ck]/i.test(a.v));
      if (k < 0) { if (again.stdin === UNSEEN) found(); if (again.stdin) cmdParts(again.stdin).forEach((x) => again.walk(x, true)); return true; }
      const rest = args.slice(k + 1).map((a) => a.v), glued = args[k].v.replace(/^\/\/?[ck]/i, "");
      const line = !glued && rest.length === 1 ? rest[0] : [glued, ...rest.map((v) => (/\s/.test(v) ? `"${v}"` : v))].filter(Boolean).join(" ");
      cmdParts(line).forEach((x) => again.walk(x, true));
      return true;
    }
    if (INTERPRETERS.has(name)) {
      const file = args.findIndex((a) => /\.(m?js|cjs|m?ts|py|pl|rb)$/i.test(a.v) && !a.v.startsWith("-")), k = args.findIndex((a) => EVAL.test(a.v));
      if (k >= 0 && (file < 0 || k < file)) startsGit(args.map((a) => a.v).join(" "), name);
      if (typeof again.stdin === "string") startsGit(again.stdin, name);
      return true;
    }
    if (name === "ssh") {
      let i = 0;
      while (i < args.length && args[i].v.startsWith("-")) i += SSH_VALUE.test(args[i].v) ? 2 : 1;
      const remote = args.slice(i + 1).map((a) => a.v).join(" ");
      if (remote) again.walk(remote, false); else if (typeof again.stdin === "string") again.walk(again.stdin, false);
      return true;
    }
    if (RUNNERS.has(name)) {
      loose(text);
      if (name === "xargs" && /(?<![\w.-])git(\.exe)?["']?(\s+-\S+)*\s*$/i.test(text)) found();   // what it is given is the git command
      return true;
    }
    if (name === "find" || /^g?awk$/.test(name)) { if (/\s-(exec|ok)(dir)?\s|\bsystem\s*\(|\|\s*"/.test(text)) loose(text); return true; }
    if (["alias", "set-alias", "new-alias", "sal", "nal"].includes(name)) { if (args.some((a) => /(^|[\s=/\\])git(\.exe)?(\s|$)/i.test(a.v))) found(); return true; }
    if (MENTIONS.has(name)) return false;
    // any other program: git, or a shell, as a word of its own after it may be what it runs (call, setsid, wsl, npx, busybox ...)
    for (let k = 0; k < args.length; k++) {
      const n = plain(verbOf(args[k].v)), next = args.slice(k + 1);
      if (n === "git" && !/\s/.test(args[k].v) && next.length) { judgeGit(next, again); return true; }
      if ((SHELLS.has(n) || PWSH.has(n)) && next.some((a) => /^-\w*c/i.test(a.v))) { again.shell(n, next); return true; }
      if (n === "cmd" && /^\/\/?[ck]$/i.test(next[0]?.v ?? "")) { cmdParts(next.slice(1).map((a) => a.v).join(" ")).forEach((x) => again.walk(x, true)); return true; }
    }
    return false;
  },
  built(head, args, text) {
    const name = plain(verbOf(head.v.replace(/[\u0001\u0002]/g, "")));
    if (name === "git") return judgeGit(args, { walk: (x) => loose(x) });
    if (name.startsWith("git-") && RISKY.has(name.slice(4))) found();
    const first = args.find((a) => !a.v.startsWith("-"));
    if (first && RISKY.has(first.v.toLowerCase())) found();
    startsGit(text, name);
  },
  script(name, text, again) {
    if (name === "ssh") again.walk(text, false);
    else if (name === "cmd") cmdParts(text).forEach((x) => again.walk(x, true));
    else if (INTERPRETERS.has(name)) startsGit(text, name);
  },
  unseen(text) { loose(text); },
};

export function discards(command, powershell) {
  try { visitCommand(String(command ?? ""), powershell, visitor); return false; } catch { return true; }   // found, or it can't be read
}
