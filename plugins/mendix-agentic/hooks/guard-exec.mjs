// PreToolUse guard for Bash and PowerShell (SPB-131): command-line model writes, and shell writes into the checkout.
// It replaces the projects' own guard-exec.sh (Titan Time's and WebCoQuote's), which knew only the mxcli forms.
//
//   * mxcli only reads. Refused: exec, rename, init, new, add-tool, test, widget init, diag --fix, tui, docker, the REPL (mxcli with no
//     command), and -c / --command with any MDL statement that isn't a read it knows (SHOW, DESCRIBE, SELECT, SEARCH,
//     REFRESH CATALOG ...). Its writes go round Studio Pro and skip the restore point and the error check, and mxcli
//     0.12's writes give a model Studio Pro 11.12 refuses to open (`mxcli check` doesn't catch it). --help is fine.
//   * Mendix's own mx.exe only looks: check, show-*, dump-mpr, analyze-mpr, diff, export-*, create-*-package.
//   * The shell writes nothing into a Mendix checkout (the project's `checkout`, and any app folder: a .mpr beside mprcontents, theme, javasource ...): not a
//     redirection (> >> tee), not a file command (cp, mv, rm, mkdir, touch, sed -i, Set-Content, Out-File, Copy-Item,
//     Remove-Item, New-Item, [IO.File]::Write*, unzip, Expand-Archive ...) aimed inside one, not a remove or move of a
//     folder that holds the checkout. Folders a project edits there on purpose (Titan Time's theme) are listed in
//     checkoutWrites.allowedPaths, relative to the checkout.
//   * Targets are resolved as the shell would: cd / Set-Location / pushd are followed, Git Bash's /c/... and ~ become
//     native paths, environment variables and literal assignments in the same command are expanded, links are followed
//     to where they land, and the literal folder in front of a glob or an unknown variable is what is judged. sh -c,
//     bash -c, powershell -Command / -EncodedCommand, cmd /c, eval, Invoke-Expression and a shell fed a here-document are
//     read inside; text other programs run (node -e, python -c, Start-Process) is checked for mxcli writes only.
//   * It stops the ordinary forms of an honest mistake; it is NOT a sandbox. Known gaps: a link or junction made earlier
//     in the same command (mklink /J, New-Item -ItemType Junction, ln -s) and then written through; a script file's
//     own writes (node x.mjs, python x.py, powershell -File, bash x.sh); the Write and Edit tools, which this hook doesn't
//     see. Git commands are not this hook's: the ones that throw away work are permission ask rules (SPB-283, SPB-286).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readEvent, reply, projectDir, loadProject } from "./lib.mjs";
import { OPEN, CLOSE, JOIN, BODY, XBODY, splitStatements, subCommands, skipSubst, skipBacktick } from "./shell-read.mjs";

const MARK = "\u0001"; // stands for text the shell builds at run time ($X it can't resolve, $( ))
const GLOB = "\u0002"; // stands for a pattern the shell matches against the disk (*, ?, [ab], {a,b})
const BUILT = /[\u0001\u0002]/;
const WIN = process.platform === "win32";

export class Refusal extends Error {}
const refuse = (msg) => { throw new Refusal(msg); };

// ---------- reading one statement into words ----------

// The words of one statement, quoting taken out and known variables expanded: { v (MARK where the shell builds text),
// parts (PowerShell: the value split at unquoted commas), dyn, flagLike (an unquoted -word) }. Redirections come back
// apart as { op, target } for every > and >> form; < forms, here-documents and stream copies (2>&1) are dropped.
export function tokenize(s, ps, vars = new Map()) {
  const words = [], redirs = [], stdin = { herestring: null, heredoc: false, file: false };
  let cur = "", has = false, dyn = false, quoted = false, parts = [], redirOp = null, drop = false;
  const finish = () => {
    if (!has) return;
    const w = { v: cur, parts: [...parts, cur].filter((p) => p !== ""), dyn, quoted, flagLike: !quoted && cur.startsWith("-") };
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
  if (/^\$\(\s*(pwd|Get-Location)\s*\)/i.test(s.slice(i, i + 32))) return { name: "pwd", end: s.indexOf(")", i) + 1 };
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
  if (k === "pwd") return null; // follows cd: unknown here
  if (k === "home") return process.env.HOME || os.homedir();
  const v = process.env[name] ?? (WIN ? Object.entries(process.env).find(([e]) => e.toLowerCase() === k)?.[1] : undefined);
  return v == null || v === "" ? null : v;
}

// ---------- paths ----------

function nativePath(p) {
  if (p === "~" || p.startsWith("~/") || p.startsWith("~\\")) p = os.homedir() + p.slice(1);
  p = p.replace(/^(?:Microsoft\.PowerShell\.Core\\)?FileSystem::/i, "");
  if (!WIN) return p;
  // Git Bash's /tmp is the user's temp folder
  if (/^\/tmp(\/|$)/.test(p)) return path.join(os.tmpdir(), p.slice(4));
  const m = /^\/(?:cygdrive\/|mnt\/)?([a-zA-Z])(?=\/|$)(.*)$/.exec(p);
  if (m) return `${m[1].toUpperCase()}:\\${m[2].replace(/^\/+/, "").replace(/\//g, "\\")}`;
  return p;
}
const norm = (p) => { const r = path.resolve(p).replace(/[\\/]+$/, ""); return WIN ? r.toLowerCase() : r; };
const inside = (child, parent) => { const c = norm(child), p = norm(parent); return c === p || c.startsWith(p.endsWith(path.sep) ? p : p + path.sep); };

// The path with every link on the way followed: the nearest folder that exists, made real, plus the rest.
function realish(abs) {
  let d = abs;
  const tail = [];
  for (let n = 0; n < 64; n++) {
    try { return path.join(fs.realpathSync.native(d), ...tail.reverse()); } catch {}
    const up = path.dirname(d);
    if (up === d) return abs;
    tail.push(path.basename(d)); d = up;
  }
  return abs;
}

const mprCache = new Map();
function holdsMpr(d) {
  const k = norm(d);
  if (!mprCache.has(k)) {
    let v = false;
    // an app folder: a .mpr beside an app's own folders (a lone .mpr, like a diff's mpr_HEAD.mpr in a temp folder, isn't one)
    try {
      const names = fs.readdirSync(d).map((n) => n.toLowerCase());
      v = names.some((n) => n.endsWith(".mpr")) && names.some((n) => ["mprcontents", "themesource", "theme", "javasource", "javascriptsource", "widgets", "deployment", "userlib", ".mendix-cache"].includes(n));
    } catch {}
    mprCache.set(k, v);
  }
  return mprCache.get(k);
}

// The Mendix checkout a path is in: the project's checkout, else the nearest folder up that holds a .mpr; else null.
export function checkoutOf(abs, checkoutDir) {
  if (checkoutDir && inside(abs, checkoutDir)) return checkoutDir;
  for (let d = abs, n = 0; n < 64; n++) {
    if (holdsMpr(d)) return d;
    const up = path.dirname(d);
    if (up === d) return null;
    d = up;
  }
  return null;
}

// Whether a path in a checkout is in one of the project's allowed folders: relative to the checkout, / or \, * for
// one folder name. An entry that is absolute or climbs out with .. is ignored.
export function allowedIn(abs, root, allowed) {
  const rel = path.relative(root, abs).replace(/\\/g, "/");
  const relParts = rel === "" ? [] : rel.split("/");
  for (const raw of allowed || []) {
    const e = String(raw).trim().replace(/\\/g, "/").replace(/^(\.\/)+/, "").replace(/\/+$/, "");
    if (!e || e === "." || path.isAbsolute(e) || /^[A-Za-z]:/.test(e) || e.split("/").includes("..")) continue;
    const parts = e.split("/");
    if (parts.length > relParts.length) continue;
    const seg = (p) => new RegExp(`^${p.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*").replace(/\?/g, "[^/]")}$`, WIN ? "i" : "");
    if (parts.every((p, i) => seg(p).test(relParts[i]))) return true;
  }
  return false;
}

// ---------- what each command writes ----------

// Bash and coreutils file commands: flags that take a value, which positionals are written ("all", "rest" = all but
// the first, "last" = the destination when there are two or more), flags naming the destination, and whether the
// command removes or moves what it names.
const BASH_FILE = {
  rm: { pos: "all", removes: true },
  rmdir: { pos: "all", removes: true },
  unlink: { pos: "all", removes: true },
  shred: { value: ["-n", "-s", "--iterations", "--size"], pos: "all", removes: true },
  mkdir: { value: ["-m", "--mode", "-Z", "--context"], pos: "all" },
  touch: { value: ["-d", "-r", "-t", "--date", "--reference"], pos: "all" },
  truncate: { value: ["-s", "-r", "--size", "--reference"], pos: "all" },
  tee: { pos: "all" },
  sponge: { pos: "all" },
  chmod: { value: ["--reference"], pos: "rest" },
  chown: { value: ["--reference", "--from"], pos: "rest" },
  chgrp: { value: ["--reference"], pos: "rest" },
  cp: { value: ["-t", "-S", "--target-directory", "--suffix", "--backup", "--reflink", "--sparse", "--preserve", "--no-preserve"], pos: "last", dest: ["-t", "--target-directory"] },
  install: { value: ["-t", "-S", "-m", "-o", "-g", "--target-directory", "--mode", "--owner", "--group", "--suffix"], pos: "last", dest: ["-t", "--target-directory"] },
  ln: { value: ["-t", "-S", "--target-directory", "--suffix"], pos: "last", dest: ["-t", "--target-directory"] },
  rsync: { value: ["-e", "--rsh", "--exclude", "--include", "--filter", "-f", "--files-from", "--backup-dir", "--chmod"], pos: "last", removesIf: /^--(delete|remove-source-files)/ },
  mv: { value: ["-t", "-S", "--target-directory", "--suffix", "--backup"], pos: "all", removes: true, dest: ["-t", "--target-directory"] },
};
// In PowerShell these words are aliases of cmdlets (read the PowerShell way); the rest of BASH_FILE are programs.
const PS_ALIASES_OF_BASH = new Set(["rm", "rmdir", "mkdir", "tee", "cp", "mv"]);

// PowerShell cmdlets (and cmd's own words, which read the same way inside cmd /c). params: the parameters bound by
// position, in order; target: the ones whose value is written; value: other parameters that take a value; rest: extra
// positionals also bind to the first parameter (a list of paths); cwdIfNone: with no target named, it writes where it
// runs; removes: it removes or moves what it names.
const PS_COMMON_VALUE = ["erroraction", "ea", "warningaction", "wa", "informationaction", "infa", "errorvariable", "ev", "warningvariable", "wv",
  "outvariable", "ov", "outbuffer", "ob", "pipelinevariable", "pv", "informationvariable", "iv"];
const PATHS = ["path", "literalpath", "pspath", "lp"];
const SPECS = {};
const def = (names, spec) => { for (const n of names) SPECS[n] = spec; };
def(["set-content", "sc", "add-content", "ac"], { params: ["path", "value"], target: PATHS, value: ["encoding", "stream", "filter", "include", "exclude", "credential", "delimiter"] });
def(["out-file"], { params: ["filepath", "encoding"], target: ["filepath", ...PATHS], value: ["width", "inputobject"] });
def(["clear-content", "clc"], { params: ["path"], rest: true, target: PATHS, value: ["filter", "include", "exclude", "stream", "credential"] });
def(["new-item", "ni", "md", "mkdir"], { params: ["path"], rest: true, target: PATHS, value: ["itemtype", "type", "value", "name", "target", "credential"], joinName: true });
def(["remove-item", "ri", "rm", "del", "erase", "rd", "rmdir"], { params: ["path"], rest: true, target: PATHS, value: ["filter", "include", "exclude", "stream", "credential"], removes: true });
def(["copy-item", "cpi", "cp", "copy"], { params: ["path", "destination"], target: ["destination"], value: ["filter", "include", "exclude", "credential", "tosession", "fromsession"], cwdIfNone: true });
def(["move-item", "mi", "mv", "move"], { params: ["path", "destination"], target: [...PATHS, "destination"], value: ["filter", "include", "exclude", "credential"], removes: true });
def(["rename-item", "rni", "ren", "rename"], { params: ["path", "newname"], target: PATHS, value: ["credential"], removes: true });
def(["tee-object", "tee"], { params: ["filepath"], target: ["filepath", ...PATHS], value: ["inputobject", "variable", "encoding"] });
def(["export-csv", "epcsv", "export-clixml"], { params: ["path"], target: PATHS, value: ["inputobject", "delimiter", "encoding", "depth", "usequotes", "quotefields"] });
def(["expand-archive"], { params: ["path", "destinationpath"], target: ["destinationpath"], cwdIfNone: true });
def(["compress-archive"], { params: ["path", "destinationpath"], target: ["destinationpath"], value: ["compressionlevel"] });
def(["invoke-webrequest", "iwr", "invoke-restmethod", "irm", "curl", "wget"], { params: ["uri"], target: ["outfile"], value: ["method", "headers", "body", "contenttype", "useragent", "infile", "credential", "websession", "sessionvariable", "timeoutsec", "maximumredirection", "proxy", "certificate"] });
def(["start-bitstransfer"], { params: ["source", "destination"], target: ["destination"], value: ["credential"] });
def(["set-itemproperty", "sp", "set-item", "si"], { params: ["path", "name", "value"], target: PATHS, value: ["type", "filter", "include", "exclude", "credential"] });
def(["start-transcript"], { params: ["path"], target: [...PATHS, "outputdirectory"], value: ["append"] });
def(["xcopy", "robocopy"], { params: ["source", "destination"], target: ["destination"], cmd: true, cwdIfNone: true });

// Bash words: positionals and flag values (after -- everything is positional).
function bashArgs(args, valueFlags = []) {
  const pos = [], named = [];
  let dashes = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (!dashes && a.v === "--") { dashes = true; continue; }
    if (!dashes && a.flagLike && a.v.length > 1) {
      const eq = a.v.indexOf("=");
      if (a.v.startsWith("--") && eq > 0) { named.push({ flag: a.v.slice(0, eq), w: { ...a, v: a.v.slice(eq + 1), parts: [a.v.slice(eq + 1)] } }); continue; }
      if (valueFlags.includes(a.v) && i + 1 < args.length) { named.push({ flag: a.v, w: args[++i] }); continue; }
      // a cluster of short options (-rt DIR, -tDIR, -rvt DIR): the first that takes a value takes the rest, or the next word
      if (!a.v.startsWith("--")) {
        for (let k = 1; k < a.v.length; k++) {
          const f = "-" + a.v[k];
          if (!valueFlags.includes(f)) continue;
          const attached = a.v.slice(k + 1);
          if (attached) named.push({ flag: f, w: { ...a, v: attached, parts: [attached] } });
          else if (i + 1 < args.length) named.push({ flag: f, w: args[++i] });
          break;
        }
      }
      continue;
    }
    pos.push(a);
  }
  return { pos, named };
}

// PowerShell parameters: -Name value, -Name:value, unambiguous prefixes (-Dest), switches; then positional binding.
function psBind(args, spec) {
  const known = [...new Set([...spec.params, ...(spec.target || []), ...(spec.value || []), ...PS_COMMON_VALUE])];
  const bound = new Map(), pos = [];
  const add = (k, w) => { if (!bound.has(k)) bound.set(k, []); bound.get(k).push(w); };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    const m = a.flagLike ? /^-([A-Za-z][\w-]*)(:(.*))?$/s.exec(a.v) : null;
    if (m) {
      const name = m[1].toLowerCase();
      const full = known.includes(name) ? name : known.filter((k) => k.startsWith(name)).sort((x, y) => x.length - y.length)[0];
      if (m[2] !== undefined) { if (full) add(full, { ...a, v: m[3], parts: [m[3]] }); continue; }
      if (full && i + 1 < args.length) { add(full, args[++i]); continue; }
      continue; // a switch (-Force, -Recurse, -Append ...)
    }
    if ((spec.cmd && /^\/[A-Za-z]+(:\S*)?$/.test(a.v)) || /^\/[A-Za-z?]{1,2}(:\S*)?$/.test(a.v)) continue; // xcopy /E, robocopy /MIR, copy /y
    pos.push(a);
  }
  const free = spec.params.filter((p) => !bound.has(p) && !(PATHS.includes(p) && PATHS.some((q) => bound.has(q))));
  pos.forEach((w, k) => {
    if (k < free.length) add(free[k], w);
    else if (spec.rest && spec.params[0]) add(spec.params[0], w);
    else add("$extra", w);
  });
  return bound;
}

// Every path one command writes, as words; removes: it removes or moves them (a folder holding the checkout counts).
export function writeTargets(verb, args, ps) {
  const out = [];
  const all = (w) => { for (const p of (w.parts && w.parts.length ? w.parts : [w.v])) out.push({ v: p, dyn: w.dyn }); };
  const here = () => out.push({ v: ".", dyn: false });
  const exe = verb.endsWith(".exe");
  const base = exe ? verb.slice(0, -4) : verb;
  const asBash = BASH_FILE[base] && (!ps || exe || !PS_ALIASES_OF_BASH.has(base));
  if (asBash) {
    const spec = BASH_FILE[base];
    const { pos, named } = bashArgs(args, spec.value);
    const removes = !!spec.removes || (!!spec.removesIf && args.some((a) => spec.removesIf.test(a.v)));
    const dest = named.filter((n) => (spec.dest || []).includes(n.flag));
    if (dest.length) { dest.forEach((n) => all(n.w)); if (base === "mv") pos.forEach(all); }
    else if (spec.pos === "all") pos.forEach(all);
    else if (spec.pos === "rest") pos.slice(1).forEach(all);
    else if (spec.pos === "last" && pos.length > 1) all(pos.at(-1));
    return { out, removes };
  }
  if (base === "sed") {
    if (!args.some((a) => a.flagLike && (/^-[a-zA-Z]*i/.test(a.v) || a.v.startsWith("--in-place")))) return { out, removes: false };
    const { pos, named } = bashArgs(args, ["-e", "-f", "--expression", "--file", "-l", "--line-length"]);
    const scripted = named.some((n) => ["-e", "-f", "--expression", "--file"].includes(n.flag));
    (scripted ? pos : pos.slice(1)).forEach(all);
    return { out, removes: false };
  }
  if (base === "sort") {
    const { named } = bashArgs(args, ["-o", "--output", "-k", "-t", "-S", "-T", "--key", "--field-separator", "--buffer-size", "--temporary-directory"]);
    named.filter((n) => n.flag === "-o" || n.flag === "--output").forEach((n) => all(n.w));
    return { out, removes: false };
  }
  if (base === "perl" || base === "ruby") {
    if (!args.some((a) => a.flagLike && /^-[a-zA-Z]*i/.test(a.v))) return { out, removes: false };
    const { pos } = bashArgs(args, ["-e", "-E", "-M", "-I"]);
    pos.forEach(all);
    return { out, removes: false };
  }
  if (base === "patch") {
    if (args.some((a) => a.v === "--dry-run")) return { out, removes: false };
    const { pos, named } = bashArgs(args, ["-d", "--directory", "-i", "--input", "-o", "--output", "-p", "-r", "-B", "-D", "-F", "-V", "-z"]);
    const dir = named.find((n) => n.flag === "-d" || n.flag === "--directory");
    const o = named.find((n) => n.flag === "-o" || n.flag === "--output");
    if (o) all(o.w); else if (pos.length) all(pos[0]); else if (dir) all(dir.w); else here();
    return { out, removes: false };
  }
  if (["gzip", "gunzip", "bzip2", "bunzip2", "xz", "unxz", "zstd"].includes(base)) {
    if (args.some((a) => a.flagLike && /^-[a-zA-Z]*[clt]/.test(a.v) || ["--stdout", "--list", "--test"].includes(a.v))) return { out, removes: false };
    bashArgs(args, ["-S", "--suffix"]).pos.forEach(all);
    return { out, removes: true };
  }
  if (base === "dd") { for (const a of args) if (a.v.startsWith("of=")) out.push({ v: a.v.slice(3), dyn: a.dyn }); return { out, removes: false }; }
  if (base === "unzip") {
    if (args.some((a) => /^-[a-zA-Z]*[lvtZp]/.test(a.v))) return { out, removes: false }; // listing, testing, to stdout
    const i = args.findIndex((a) => a.v === "-d");
    if (i >= 0 && args[i + 1]) all(args[i + 1]); else here();
    return { out, removes: false };
  }
  if (base === "tar") {
    const first = args[0] ? args[0].v : "";
    const mode = /^-?[A-Za-z]+$/.test(first) && !first.startsWith("--") ? first : "";
    const has = (re, long) => re.test(mode) || args.some((a) => (a.flagLike && !a.v.startsWith("--") && re.test(a.v)) || long.includes(a.v));
    if (has(/x/, ["--extract", "--get"])) {
      const i = args.findIndex((a) => a.v === "-C" || a.v === "--directory");
      const eq = args.find((a) => a.v.startsWith("--directory="));
      if (i >= 0 && args[i + 1]) all(args[i + 1]); else if (eq) out.push({ v: eq.v.slice(12), dyn: eq.dyn }); else here();
    } else if (has(/[cru]/, ["--create", "--append", "--update"])) {
      const i = args.findIndex((a) => a.v === "-f" || a.v === "--file" || /^-[A-Za-z]*f$/.test(a.v));
      if (i >= 0 && args[i + 1] && args[i + 1].v !== "-") all(args[i + 1]);
      else if (/f/.test(mode) && args[1] && args[1].v !== "-") all(args[1]);
    }
    return { out, removes: false };
  }
  if (base === "7z" || base === "7za") {
    const o = args.find((a) => a.v.startsWith("-o"));
    if (args[0] && /^[ex]$/.test(args[0].v)) { if (o) out.push({ v: o.v.slice(2), dyn: o.dyn }); else here(); }
    else if (args[0] && /^[aud]$/.test(args[0].v) && args[1]) all(args[1]);
    return { out, removes: false };
  }
  if (base === "curl" && (!ps || exe)) {
    for (let i = 0; i < args.length; i++) {
      const v = args[i].v;
      if ((v === "-o" || v === "--output") && args[i + 1] && args[i + 1].v !== "-") all(args[i + 1]);
      else if (v.startsWith("--output=")) out.push({ v: v.slice(9), dyn: args[i].dyn });
      else if (/^-[a-zA-Z]*o(.+)$/.test(v) && !v.startsWith("--")) out.push({ v: v.slice(v.indexOf("o") + 1), dyn: args[i].dyn });
      else if (/^-[a-zA-Z]*O$/.test(v) || v === "--remote-name") here();
    }
    return { out, removes: false };
  }
  if (base === "wget" && (!ps || exe)) {
    const named = ["-O", "--output-document", "-P", "--directory-prefix"];
    let set = false;
    for (let i = 0; i < args.length; i++) {
      const v = args[i].v, m = /^-[a-zA-Z]*([OP])(.*)$/.exec(v);
      if (named.includes(v)) { set = true; if (args[i + 1] && args[i + 1].v !== "-") all(args[i + 1]); }
      else if (m && !v.startsWith("--")) { set = true; const val = m[2] || (args[i + 1] && args[i + 1].v); if (val && val !== "-") out.push({ v: val, dyn: args[i].dyn }); }
      else if (v === "--spider" || v.startsWith("--output-document=")) { set = true; if (v.length > 19 && v.slice(19) !== "-") out.push({ v: v.slice(19), dyn: args[i].dyn }); }
    }
    if (!set) here();
    return { out, removes: false };
  }
  const spec = exe && !SPECS[verb] && !["xcopy", "robocopy"].includes(base) ? null : SPECS[base];
  if (!spec || (!ps && !spec.cmd)) return { out, removes: false };
  const bound = psBind(args, spec);
  const removes = !!spec.removes || (base === "robocopy" && args.some((a) => /^\/(mov|move|mir|purge)$/i.test(a.v)));
  for (const t of spec.target) for (const w of bound.get(t) || []) all(w);
  if (spec.removes && bound.has("$extra")) bound.get("$extra").forEach(all);
  if (base === "robocopy" && removes) for (const w of bound.get("source") || []) all(w);
  // New-Item -Name x [-Path dir]: the item is dir\x
  if (spec.joinName && bound.has("name")) {
    const dirs = PATHS.flatMap((p) => bound.get(p) || []);
    const name = bound.get("name")[0];
    out.length = 0;
    for (const d of dirs.length ? dirs.flatMap((w) => w.parts.length ? w.parts : [w.v]) : ["."]) out.push({ v: path.join(d, name.v), dyn: name.dyn || dirs.some((w) => w.dyn) });
  }
  if (!out.length && spec.cwdIfNone && [...bound.keys()].some((k) => k !== "destination" && k !== "destinationpath")) here();
  return { out, removes };
}

// The arguments of a .NET call, split at the commas outside quotes and brackets.
function splitArgs(text) {
  const out = [];
  let cur = "", depth = 0, q = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { cur += c; if (c === q) q = null; else if (c === "`") cur += text[++i] ?? ""; continue; }
    if (c === "'" || c === '"') { q = c; cur += c; continue; }
    if (c === "(" || c === "[" || c === "{") depth++;
    if (c === ")" || c === "]" || c === "}") depth--;
    if (c === "," && depth === 0) { out.push(cur.trim()); cur = ""; continue; }
    cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
// The value of one PowerShell expression the guard can follow: a string, a variable, (Join-Path a b); else MARK.
function psValue(e, vars) {
  e = e.trim();
  const variable = (env, name) => vars.get(name.toLowerCase()) ?? scopedValue(name, !!env, true) ?? MARK;
  let m;
  if ((m = /^'((?:[^']|'')*)'$/.exec(e))) return m[1].replace(/''/g, "'");
  if ((m = /^"((?:[^"`]|`.)*)"$/.exec(e))) return m[1].replace(/\$\{(env:)?([A-Za-z_]\w*)\}|\$(env:)?([A-Za-z_]\w*)|\$\([^)]*\)|`(.)/gi, (m0, e1, a, e2, b, c) => (c != null ? c : a ? variable(e1, a) : b ? variable(e2, b) : MARK));
  if ((m = /^\$(env:)?([A-Za-z_]\w*)$/i.exec(e))) return variable(m[1], m[2]);
  if ((m = /^\(\s*Join-Path\s+(.+)\)$/is.exec(e))) {
    const parts = m[1].replace(/-(Path|ChildPath)\s+/gi, "").match(/'(?:[^']|'')*'|"(?:[^"`]|`.)*"|\S+/g) || [];
    if (parts.length === 2) return path.join(psValue(parts[0], vars), psValue(parts[1], vars));
  }
  return MARK;
}

// [IO.File]::WriteAllText('p', ...), [IO.Directory]::CreateDirectory('p'), [IO.StreamWriter]::new('p'), New-Object IO.StreamWriter 'p'
function dotnetTargets(stmt, vars) {
  const out = [];
  const re = /\[(?:System\.)?IO\.(File|Directory|FileInfo|DirectoryInfo|StreamWriter|FileStream)\]::(\w+)\s*\(|New-Object\s+(?:-TypeName\s+)?(?:System\.)?IO\.(StreamWriter|FileStream|FileInfo|DirectoryInfo)\b/gi;
  let m;
  while ((m = re.exec(stmt))) {
    const type = (m[1] || m[3]).toLowerCase(), method = (m[2] || "new").toLowerCase();
    const writes = ((type === "streamwriter" || type === "filestream") && method === "new") || (m[3] && /streamwriter|filestream/.test(type)) ||
      /^(write|append|create|copy|move|delete|replace|open$|openwrite|setattributes|encrypt|decrypt|setcreationtime|setlastwritetime|setlastaccesstime)/.test(method);
    if (!writes) continue;
    const start = m.index + m[0].length;
    let depth = m[2] ? 1 : 0, end = start;
    if (m[2]) for (; end < stmt.length && depth > 0; end++) { if (stmt[end] === "(") depth++; else if (stmt[end] === ")") depth--; }
    else end = stmt.length;
    const lits = splitArgs(stmt.slice(start, m[2] ? end - 1 : end)).map((a) => psValue(a, vars));
    const picked = method === "copy" ? lits.slice(1, 2) : method === "move" || method === "replace" ? lits.slice(0, 2) : lits.slice(0, 1);
    for (const v of picked) out.push({ v, dyn: v.includes(MARK) });
    if (!lits.length) out.push({ v: MARK, dyn: true });
  }
  return out;
}

// ---------- mxcli and mx ----------

const MXCLI_WRITES = new Set(["exec", "rename", "init", "new", "add-tool", "test"]);
// The MDL statements that only read; any other (CREATE, ALTER, DROP, MOVE, GRANT ...) or one the guard doesn't know is refused.
const MDL_READS = new Set(["SHOW", "DESCRIBE", "SELECT", "SEARCH", "REFRESH", "CONNECT", "DISCONNECT", "EXPLAIN", "HELP", "STATUS", "LIST", "EXIT", "QUIT"]);
const MDL_WRITE_WORD = /(?<![\w.-])(CREATE|ALTER|DROP|RENAME|MOVE|GRANT|REVOKE|DELETE|INSERT|REPLACE|UPDATE|IMPORT|EXECUTE)(?![\w.-])/i;
const MDL_WRITE_LINE = /^\s*(CREATE|ALTER|DROP|RENAME|MOVE|GRANT|REVOKE|DELETE|INSERT|REPLACE|UPDATE|IMPORT|EXECUTE|SET)\b/im;
const MX_READS = new Set(["check", "show-version", "show-app-version", "show-module-version", "show-java-version", "dump-mpr", "analyze-mpr", "diff",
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

function judgeMxcli(args, out) {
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
      if (["-o", "--output"].includes(v) && args[i + 1]) { out.push({ v: args[i + 1].v, dyn: args[i + 1].dyn }); i++; continue; }
      if (v.startsWith("--output=")) { out.push({ v: v.slice(9), dyn: a.dyn }); continue; }
      if (["-p", "--project", "-f", "--format", "-e", "--exclude"].includes(v)) { i++; continue; }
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

function judgeMx(args) {
  if (args.some((a) => /^(-h|--help|\/\?)$/.test(a.v))) return;
  const sub = args.find((a) => !a.flagLike && !/^\/[A-Za-z?]/.test(a.v));
  if (!sub) return; // mx alone prints its commands
  if (sub.dyn) refuse("'mx' with a command the shell builds at run time: the guard can't tell it only reads. Name the command (mx check ...).");
  if (!MX_READS.has(sub.v.toLowerCase()))
    refuse(`'mx ${sub.v}' changes the Mendix app from the command line; mx only looks here (${[...MX_READS].filter((x) => x !== "help").join(", ")}). Model changes go through Studio Pro and its connection, where the restore point and the error check run; Josh runs conversions, merges, version changes and module imports in Studio Pro.`);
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
const SHELLS = new Set(["sh", "bash", "zsh", "dash", "ksh"]);
const PWSH = new Set(["powershell", "pwsh"]);
const EVALS = new Set(["eval", "iex", "invoke-expression"]);
const OPAQUE = new Set(["node", "python", "python3", "py", "perl", "ruby", "deno", "bun", "start-process", "saps", "start", "invoke-command", "icm",
  "start-job", "wsl", "ssh", "xargs", "find", "parallel", "watch", "script", "runas", "schtasks", "wt", "mintty", "conhost", "awk", "gawk", "source", "npx", "npm", "pnpm", "yarn"]);
const CD_VERBS = new Set(["cd", "chdir", "pushd", "set-location", "sl", "push-location"]);
const KEYWORDS = new Set(["for", "foreach", "case", "function", "select", "switch", "trap", "try", "catch", "finally", "return", "exit", "break", "continue", "param"]);

// Throws a Refusal when the command writes the model from the command line or writes into a checkout.
export function judgeCommand(command, { powershell = false, cwd = process.cwd(), checkoutDir = null, allowed = [] } = {}) {
  mprCache.clear();
  const co = checkoutDir ? path.resolve(checkoutDir) : null;
  const ctx = { text: String(command || ""), cwd: cwd ? path.resolve(cwd) : null, vars: new Map(), piped: null, pipedText: null, lastEcho: null, lastPaths: [], checkoutDir: co ? realish(co) : null, shownCheckout: co, allowed, stack: [] };
  walk(String(command || ""), powershell, ctx, 0);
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
    else if (prev && OPAQUE.has(prev)) backstop(t);
  };
  const groups = []; // ( … ) subshells spread over several statements: the folder to go back to when each closes
  for (const raw of splitStatements(text, ps)) {
    if (raw.startsWith(BODY) || raw.startsWith(XBODY)) { body.push(raw.slice(BODY.length)); continue; }
    flush();
    if (raw === OPEN || raw === CLOSE) continue;
    if (raw.startsWith(JOIN)) {
      const pipe = raw.slice(JOIN.length) === "|";
      ctx.piped = pipe ? ctx.lastPaths : null;
      ctx.pipedText = pipe ? ctx.lastEcho : null;
      continue;
    }
    let s = raw, closes = 0;
    const bal = parenBalance(raw);
    if (bal > 0 && /^\s*\(/.test(raw)) {
      for (let k = 0; k < bal; k++) groups.push({ cwd: ctx.cwd, stack: [...ctx.stack] });
      s = raw.replace(/^\s*/, "").slice(bal);
    } else if (bal < 0 && /\)\s*$/.test(raw)) {
      closes = -bal;
      s = raw.replace(/\s*$/, "").slice(0, -closes);
    }
    for (const inner of subCommands(s, ps)) walk(inner, ps, { ...ctx, vars: new Map(ctx.vars), stack: [...ctx.stack] }, depth + 1);
    const piped = ctx.piped;
    ctx.lastPaths = [];
    ctx.lastEcho = null;
    prev = statement(s, ps, ctx, depth, piped);
    ctx.piped = null;
    ctx.pipedText = null;
    for (let k = 0; k < closes && groups.length; k++) Object.assign(ctx, groups.pop());
  }
  flush();
}

// ( minus ) outside quotes: > 0 opens a group the statement doesn't close, < 0 closes one opened before it
function parenBalance(s) {
  const t = s.replace(/'[^']*'|"(?:[^"\\`]|[\\`].)*"/g, "");
  return (t.match(/\(/g) || []).length - (t.match(/\)/g) || []).length;
}

const verbOf = (w) => path.basename(String(w).replace(/\\/g, "/")).toLowerCase();
const plain = (v) => v.replace(/\.(exe|cmd|bat|com|ps1)$/, "");

function statement(s, ps, ctx, depth, piped = null) {
  const saved = ctx.cwd;
  ctx.restoreCwd = false;
  try { return statementBody(s, ps, ctx, depth, piped); } finally { if (ctx.restoreCwd) { ctx.cwd = saved; ctx.restoreCwd = false; } }
}

function statementBody(s, ps, ctx, depth, piped = null) {
  const trimmed = s.trim();
  if (!trimmed) return null;
  if (ctx.cwd) ctx.vars.set("pwd", ctx.cwd); else ctx.vars.delete("pwd");
  if (trimmed.startsWith("(")) { // a ( ) group: its insides were walked already; what it writes after it is checked here
    for (const r of tokenize(trimmed, ps, ctx.vars).redirs) checkTarget(r.target, ctx, false);
    return null;
  }
  for (const t of dotnetTargets(trimmed, ctx.vars)) checkTarget(t, ctx, false);
  // PowerShell assignment: $x = 'literal' is remembered; $x = <command> runs the command
  if (ps) {
    const m = /^\$(?:(?:script|global|local|env):)?([A-Za-z_][A-Za-z0-9_]*)\s*\+?=(?!=)\s*/i.exec(trimmed);
    if (m) {
      const rest = trimmed.slice(m[0].length);
      const lit = /^(?:'((?:[^']|'')*)'|"([^"`$]*)")\s*$/.exec(rest);
      if (lit) { ctx.vars.set(m[1].toLowerCase(), lit[1] != null ? lit[1].replace(/''/g, "'") : lit[2]); return null; }
      const one = tokenize(rest, true, ctx.vars);
      if (/^"/.test(rest) && one.words.length === 1 && !one.redirs.length) { ctx.vars.set(m[1].toLowerCase(), one.words[0].v); return null; }
      ctx.vars.set(m[1].toLowerCase(), MARK);
      return rest ? statementBody(rest, ps, ctx, depth, piped) : null;
    }
  }
  const { words, redirs, stdin: input } = tokenize(trimmed, ps, ctx.vars);
  for (const r of redirs) checkTarget(r.target, ctx, false);
  // where this statement's stdin comes from: a here-string, a here-document (walked as its body), a file, a pipe
  const stdin = input.herestring != null ? { text: input.herestring } : input.heredoc ? null
    : input.file ? { unknown: true } : piped != null ? (ctx.pipedText != null ? { text: ctx.pipedText } : { unknown: true }) : null;
  // a PowerShell statement that is only a string: its text goes down the pipe
  if (ps && words.length === 1 && words[0].quoted) { ctx.lastEcho = words[0].v; return null; }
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
  while (i < words.length) {
    const v = words[i].v.toLowerCase();
    if (PREFIXES.has(v)) {
      i++;
      if (v === "env") while (i < words.length && (/^[A-Za-z_]\w*=/.test(words[i].v) || words[i].flagLike)) {
        // env -C DIR / --chdir=DIR: the command runs there
        const dir = words[i].v === "-C" || words[i].v === "--chdir" ? words[++i] : words[i].v.startsWith("--chdir=") ? { ...words[i], v: words[i].v.slice(8) } : /^-C./.test(words[i].v) ? { ...words[i], v: words[i].v.slice(2) } : null;
        if (dir) { ctx.restoreCwd = true; changeDir("cd", [dir], ps, ctx); }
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
  if (head.dyn) { backstop(trimmed); return null; } // a command the shell builds: only an mxcli mention can be judged
  const verb = verbOf(head.v);
  const name = plain(verb);
  // for NAME in LIST: NAME is the list's one word (a pattern stays a pattern), or unknown
  if (name === "for" && !ps && args[0] && args[1] && args[1].v === "in") ctx.vars.set(args[0].v.toLowerCase(), args.length === 3 ? args[2].v : MARK);
  if (KEYWORDS.has(name)) return name;
  if (CD_VERBS.has(name)) { changeDir(name, args, ps, ctx); return name; }
  if (name === "popd" || name === "pop-location") { ctx.cwd = ctx.stack.length ? ctx.stack.pop() : null; return name; }
  if (name === "mxcli") {
    const out = [];
    judgeMxcli(args, out);
    for (const t of out) checkTarget(t, ctx, false);
    return name;
  }
  if (name === "mx") { judgeMx(args); return name; }
  if (["echo", "printf", "write-output", "write", "echo.exe"].includes(name)) {
    const shown = args.filter((a, k) => !(name === "echo" && !ps && a.flagLike && /^-[neE]+$/.test(a.v) && k === 0));
    ctx.lastEcho = shown.some((a) => a.dyn) ? null : name === "printf" && shown[0] ? shown[0].v.replace(/\\n/g, "\n") : shown.map((a) => a.v).join(" ");
    return name;
  }
  if (SHELLS.has(name) || PWSH.has(name)) { runShell(name, args, ctx, depth, stdin); return name; }
  if (name === "cmd") {
    // cmd /c "a b > c" and cmd /c"a b > c" run the text after /c; several words are joined back as typed
    const k = args.findIndex((a) => /^\/\/?[ckCK]/.test(a.v));
    if (k >= 0) {
      const glued = args[k].v.replace(/^\/\/?[ckCK]/, "");
      const after = args.slice(k + 1);
      const rest = after.map((a) => (/\s/.test(a.v) ? `"${a.v}"` : a.v));
      walk(!glued && after.length === 1 ? after[0].v : glued && !rest.length ? glued : [glued, ...rest].filter(Boolean).join(" "), true, ctx, depth + 1);
    }
    return name;
  }
  if (EVALS.has(name)) { walk(args.map((a) => a.v).join(" "), ps, ctx, depth + 1); return name; }
  if (OPAQUE.has(name)) {
    backstop(trimmed);
    if (name === "perl" || name === "ruby") { const r = writeTargets(verb, args, ps); for (const t of r.out) checkTarget(t, ctx, false); }
    if (name === "awk" || name === "gawk") {
      // print > "file" / print >> "file" in the program, and gawk -i inplace on its files
      const { pos } = bashArgs(args, ["-v", "-F", "-f", "-i", "--assign", "--field-separator", "--file", "--include"]);
      const prog = pos[0] ? pos[0].v : "";
      for (const m of prog.matchAll(/>>?\s*"([^"]+)"/g)) checkTarget({ v: m[1], dyn: false }, ctx, false);
      if (args.some((a, k) => a.v === "-i" && args[k + 1] && args[k + 1].v === "inplace") || args.some((a) => a.v === "-iinplace")) for (const f of pos.slice(1)) checkTarget(f, ctx, false);
    }
    if (name === "xargs") {
      // xargs <command> ...: the command runs on paths read from the pipe, relative to here
      // its own options, and the values they take (-I {}, -n 1, -P 4, -d '\n')
      let j = 0;
      while (j < args.length && args[j].flagLike) j += /^-(I|n|P|L|d|E|s|a|-max-args|-max-procs|-delimiter|-arg-file|-replace)$/.test(args[j].v) ? 2 : 1;
      if (j < args.length) {
        const v = plain(verbOf(args[j].v));
        if (v === "mxcli") judgeMxcli(args.slice(j + 1), []);
        if (SHELLS.has(v) || PWSH.has(v)) runShell(v, args.slice(j + 1), ctx, depth, null);
        const { out, removes } = writeTargets(verbOf(args[j].v), args.slice(j + 1), ps);
        if (BASH_FILE[v] || SPECS[v] || out.length) {
          // a target the pipe fills in ({} or none named) is a name read from the pipe, relative to here: the names
          // themselves when the pipe's text is known (echo ../main | xargs rm -rf), else the folder it runs in
          const names = stdin && stdin.text != null ? stdin.text.split(/\s+/).filter(Boolean).map((n) => ({ v: n, dyn: false })) : [{ v: ".", dyn: false }];
          for (const t of out) {
            if (t.v.replace(BUILT, "") === "" || /^[\u0001\u0002]/.test(t.v)) names.forEach((n) => checkTarget(n, ctx, removes));
            else checkTarget(t, ctx, removes);
          }
          if (!out.length) names.forEach((n) => checkTarget(n, ctx, removes));
        }
      }
    }
    if (name === "find") {
      const firstExpr = args.findIndex((a) => a.flagLike || a.v === "!" || a.v === "(");
      const starts = (firstExpr < 0 ? args : args.slice(0, firstExpr));
      const roots = starts.length ? starts : [{ v: ".", dyn: false }];
      const found = (st) => findTouches(st, args, ctx);
      if (args.some((a) => a.v === "-delete")) for (const st of roots) found(st);
      // every -exec: what the command it runs writes; {} stands for each file found under the start folders
      args.forEach((a, k) => {
        if (!["-exec", "-execdir", "-ok", "-okdir"].includes(a.v) || !args[k + 1]) return;
        let e = k + 2;
        while (e < args.length && args[e].v !== ";" && args[e].v !== "+") e++;
        const runs = plain(verbOf(args[k + 1].v));
        const inner = args.slice(k + 2, e);
        if (runs === "mxcli") judgeMxcli(inner, []);
        if (SHELLS.has(runs) || PWSH.has(runs)) runShell(runs, inner, ctx, depth, null);
        const { out, removes } = writeTargets(verbOf(args[k + 1].v), inner, ps);
        for (const t of out) {
          if (/^[\u0001\u0002]/.test(t.v)) for (const st of roots) found(st);
          else checkTarget(t, ctx, removes);
        }
      });
    }
    return name;
  }
  // the paths this statement names, for a remove further down a PowerShell pipeline (gci main | Remove-Item)
  if (ps) ctx.lastPaths = args.filter((a, k) => !a.flagLike && !(k > 0 && args[k - 1].flagLike && !/^-(path|literalpath|lp)$/i.test(args[k - 1].v)));
  const { out, removes } = writeTargets(verb, args, ps);
  if (ps && removes && !out.length) {
    // Remove-Item / Move-Item / Rename-Item given its items through the pipe: what came down it, else where it runs
    const from = piped && piped.length ? piped : [{ v: ".", dyn: false }];
    for (const w of from) for (const p of (w.parts && w.parts.length ? w.parts : [w.v])) out.push({ v: p, dyn: w.dyn });
  }
  for (const t of out) checkTarget(t, ctx, removes);
  return name;
}

// A shell run with these arguments: walk the script it runs (-c, -Command, -EncodedCommand), or the script it reads
// from stdin when that is literal (a here-string, echo '...' |). A script on stdin the guard can't see is refused in or
// above the checkout; a script file is not read (a known gap).
function runShell(name, args, ctx, depth, stdin) {
  const fromStdin = () => {
    if (stdin && stdin.text != null) walk(stdin.text, PWSH.has(name), ctx, depth + 1);
    else if (stdin && stdin.unknown && nearCheckout(ctx, true))
      refuse(`'${name}' reads its script from a pipe or file the guard can't see, run in or above the Mendix checkout. Pass the script with -c (or -Command) so it can be checked, or run it from outside the checkout.`);
  };
  if (SHELLS.has(name)) {
    const k = args.findIndex((a) => a.flagLike && /^-[a-zA-Z]*c[a-zA-Z]*$/.test(a.v) && !a.v.startsWith("--"));
    if (k >= 0) {
      let j = k + 1;
      if (args[j] && args[j].v === "--") j++;
      if (args[j]) walk(args[j].v, false, ctx, depth + 1);
      return;
    }
    if (args.some((a) => a.v === "-s") || !args.some((a) => !a.flagLike)) fromStdin();
    return;
  }
  const k = args.findIndex((a) => a.flagLike && /^-(c|co|com|comm|comma|comman|command)$/i.test(a.v));
  const e = args.findIndex((a) => a.flagLike && /^-(e|ec|en|enc|enco|encod|encode|encoded|encodedc\w*)$/i.test(a.v));
  if (k >= 0) {
    const rest = args.slice(k + 1);
    if (rest.length === 1 && rest[0].v === "-") fromStdin();
    else walk(rest.map((a) => a.v).join(" "), true, ctx, depth + 1);
  } else if (e >= 0 && args[e + 1]) {
    let decoded = "";
    try { decoded = Buffer.from(args[e + 1].v, "base64").toString("utf16le"); } catch {}
    walk(decoded, true, ctx, depth + 1);
  } else if (!args.some((a) => a.flagLike && /^-(f|fi|fil|file)$/i.test(a.v))) {
    const rest = args.filter((a) => !a.flagLike);
    if (rest.length) walk(rest.map((a) => a.v).join(" "), true, ctx, depth + 1);
    else fromStdin();
  }
}

// find from a start folder, changing what it finds (-delete, -exec rm {}): judged like a remove of the start folder,
// except that a start folder which only holds the checkout is refused only when the search can reach a file in the
// checkout. The guard looks for one: plain -name / -iname / -type / -maxdepth searches only (anything else is refused),
// -prune of the checkout honoured, at most 100,000 entries looked at.
function findTouches(st, args, ctx) {
  const v = nativePath(String(st.v));
  if (st.dyn || BUILT.test(v) || !ctx.checkoutDir || ctx.cwd == null && !path.isAbsolute(v)) return checkTarget(st, ctx, true);
  const root = realish(path.isAbsolute(v) ? path.resolve(v) : path.resolve(ctx.cwd, v));
  if (!inside(ctx.checkoutDir, root) || inside(root, ctx.checkoutDir)) return checkTarget(st, ctx, true);
  const why = `this runs find from '${st.v}', which holds the Mendix checkout (${ctx.shownCheckout}), and changes what it finds`;
  const expr = args.slice(args.findIndex((a) => a.flagLike || a.v === "!" || a.v === "("));
  if (expr.some((a) => ["-o", "-or", "!", "-not", "(", ")", "-regex", "-iregex", "-path", "-ipath", "-wholename"].includes(a.v)) &&
      !(expr.some((a) => a.v === "-prune") && expr.some((a, k) => /^-(path|wholename)$/.test(a.v) && expr[k + 1] && inside(path.resolve(root, nativePath(expr[k + 1].v)), ctx.checkoutDir))))
    refuse(`${why}; the guard can't tell whether its expression reaches the checkout. Start it in the folder you mean, or prune the checkout.`);
  if (expr.some((a) => a.v === "-prune")) return; // the checkout is pruned
  const names = [];
  let maxdepth = Infinity;
  for (let k = 0; k < expr.length; k++) {
    if (expr[k].v === "-name" || expr[k].v === "-iname") names.push(new RegExp("^" + String(expr[k + 1] ? expr[k + 1].v : "").split(/[\u0002*]/).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*") + "$", expr[k].v === "-iname" || WIN ? "i" : ""));
    if (expr[k].v === "-maxdepth") maxdepth = Number(expr[k + 1] && expr[k + 1].v);
  }
  const depthOf = path.relative(root, ctx.checkoutDir).split(/[\\/]/).length;
  if (depthOf > maxdepth) return;
  if (!names.length) refuse(`${why}, with no -name to narrow it, so it reaches into the checkout.`);
  let seen = 0;
  const walkDir = (d, level) => {
    let ents = [];
    try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      if (++seen > 100000) refuse(`${why}; the checkout is too large for the guard to search. Start it in the folder you mean.`);
      if (names.every((re) => re.test(e.name))) refuse(`${why}, and it would reach '${path.relative(ctx.checkoutDir, path.join(d, e.name)).replace(/\\/g, "/")}' in the checkout.`);
      if (e.isDirectory() && e.name !== ".git" && level + 1 < maxdepth) walkDir(path.join(d, e.name), level + 1);
    }
  };
  walkDir(ctx.checkoutDir, depthOf);
}

function changeDir(verb, args, ps, ctx) {
  if (verb === "pushd" || verb === "push-location") ctx.stack.push(ctx.cwd);
  const named = args.findIndex((a) => a.flagLike && /^-(path|literalpath|lp|pspath)$/i.test(a.v));
  if (args.some((a) => a.v === "-")) { ctx.cwd = null; return; }
  const target = named >= 0 ? args[named + 1] : args.find((a) => !a.flagLike);
  if (!target) { if (!args.length) ctx.cwd = os.homedir(); return; }
  if (target.v === "-" || target.dyn) { ctx.cwd = null; return; }
  const p = nativePath(target.v);
  ctx.cwd = path.isAbsolute(p) ? path.resolve(p) : ctx.cwd == null ? null : path.resolve(ctx.cwd, p);
}

// Whether a target built at run time could be in the checkout: the shell is inside a checkout (or, for a remove or
// move, in a folder holding one: `rm -rf "$d"` over the folders there reaches it), its folder is unknown, or the
// command names the checkout's folder. A write from a folder that only holds the checkout (mktemp, a temp file) passes.
function nearCheckout(ctx, holdsToo) {
  if (ctx.cwd == null) return true;
  const real = realish(ctx.cwd);
  if (checkoutOf(real, ctx.checkoutDir)) return true;
  if (holdsToo && ctx.checkoutDir && inside(ctx.checkoutDir, real)) return true;
  if (ctx.checkoutDir) {
    const name = path.basename(ctx.shownCheckout || ctx.checkoutDir).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`(^|[\\s"'\`/\\\\(+,=:])${name}([/\\\\"'\`\\s)+,]|$)`, "i").test(ctx.text)) return true;
    if (ctx.text.toLowerCase().replace(/\\/g, "/").includes(String(ctx.shownCheckout).toLowerCase().replace(/\\/g, "/"))) return true;
  }
  return false;
}

// One path a command writes: refused when it lands in a Mendix checkout outside the project's allowed folders, or
// (a remove or move) when it holds the project's checkout.
function checkTarget(t, ctx, removes) {
  let v = String(t.v);
  if (/^[A-Za-z][\w.]+:/.test(v) && !/^[A-Za-z]:/.test(v) && !/^FileSystem::/i.test(v.replace(/^Microsoft\.PowerShell\.Core\\/i, ""))) return;
  if (/^(\/dev\/(null|stdout|stderr|tty|fd\/\d+)|nul|\$null|con|-)$/i.test(v)) return;
  const shown = v.replace(/\u0001/g, "$?").replace(/\u0002/g, "*");
  const first = v.search(BUILT);
  if (first === 0 && v[0] === MARK) {
    // a target built whole at run time (`mktemp`, $f from a loop or Join-Path): refused where it could well be the checkout
    if (nearCheckout(ctx, removes)) refuse(`this ${removes ? "removes or moves" : "writes to"} '${shown}', a path built at run time, while ${ctx.cwd ? `the shell is in or above the Mendix checkout (${ctx.cwd})` : "the guard can't tell which folder the shell is in"} or the command names the checkout, so the guard can't tell it stays out of the checkout. Write it out as a path, or run it from outside the checkout.`);
    return;
  }
  if (first >= 0) {
    const lit = nativePath(v.slice(0, first));
    const dirLit = lit === "" ? "." : /[\\/]$/.test(lit) ? lit : /[\\/]/.test(lit) ? path.dirname(lit) : ".";
    if (v[first] === GLOB && !v.slice(first).includes(MARK)) {
      // a pattern: judge what it matches on disk now (rm *.png, Remove-Item tests-wt-*); what is created later is judged by its folder
      const dirAbs = path.isAbsolute(nativePath(dirLit)) ? nativePath(dirLit) : ctx.cwd == null ? null : path.resolve(ctx.cwd, nativePath(dirLit));
      if (dirAbs) {
        const after = v.slice(first);
        const cut = after.search(/[\\/]/);
        const seg = (/[\\/]$/.test(lit) || lit === "" ? "" : path.basename(lit)) + (cut < 0 ? after : after.slice(0, cut));
        const more = cut < 0 ? "" : after.slice(cut + 1);
        const re = new RegExp("^" + seg.split(GLOB).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*") + "$", WIN ? "i" : "");
        let names = [];
        try { names = fs.readdirSync(dirAbs).filter((n) => re.test(n)); } catch {}
        for (const n of names) checkTarget({ v: path.join(dirAbs, n, more), dyn: false }, ctx, removes);
        if (removes) return;
      }
      v = dirLit;
    } else {
      // $X/out.txt, main/$f: the literal folder in front of it
      if (lit === "" && !nearCheckout(ctx, removes)) return;
      v = dirLit;
    }
  }
  const p = nativePath(v);
  if (!path.isAbsolute(p) && ctx.cwd == null)
    refuse(`this writes to '${shown}' after a folder change the guard can't follow, so it can't tell whether that is inside the Mendix checkout. Use a full path.`);
  const real = realish(path.isAbsolute(p) ? path.resolve(p) : path.resolve(ctx.cwd, p));
  if (removes && ctx.checkoutDir && !inside(real, ctx.checkoutDir) && inside(ctx.checkoutDir, real))
    refuse(`this removes or moves '${shown}', which holds the Mendix checkout (${ctx.shownCheckout}). The checkout changes only through Studio Pro.`);
  const root = checkoutOf(real, ctx.checkoutDir);
  if (!root || allowedIn(real, root, ctx.allowed)) return;
  if (removes && norm(real) === norm(root)) refuse(`this removes or moves '${shown}', the Mendix checkout itself (${root}). The checkout changes only through Studio Pro.`);
  const rel = path.relative(root, real).replace(/\\/g, "/") || ".";
  refuse(`this writes into the Mendix checkout from the shell ('${rel}' in ${root}). The model and the checkout's files change through Studio Pro and its connection, where the restore point and the error check run. Write scratch and output files outside the checkout (the scratchpad, the workspace). A folder the project edits there on purpose (its theme) goes in checkoutWrites.allowedPaths in .claude/mendix-project.json, relative to the checkout${ctx.allowed && ctx.allowed.length ? ` (allowed now: ${ctx.allowed.join(", ")})` : " (none now)"}; that is Josh's call, not the session's.`);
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
  if (tool !== "Bash" && tool !== "PowerShell") process.exit(0);
  const command = String((event.tool_input && event.tool_input.command) || "");
  const dir = projectDir(event);
  const project = loadProject(dir);
  const allowed = (project && project.checkoutWrites && project.checkoutWrites.allowedPaths) || [];
  const deny = (msg) => {
    reply({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: `BLOCKED: ${msg}` } });
    process.exit(0);
  };
  try {
    judgeCommand(command, { powershell: tool === "PowerShell", cwd: event.cwd || dir, checkoutDir: project ? project.checkoutDir : null, allowed });
  } catch (e) {
    if (e instanceof Refusal) deny(e.message);
    // An internal error: refuse a command this guard exists for, or one run in or above the checkout, or naming it.
    let near = true;
    try {
      const co = project && project.checkoutDir ? path.resolve(project.checkoutDir) : null;
      near = nearCheckout({ text: command, cwd: path.resolve(event.cwd || dir), checkoutDir: co ? realish(co) : null, shownCheckout: co }, true);
    } catch {}
    if (near || MXCLI_MENTION.test(command) || /(?<![\w.-])mx(\.exe)?(?![\w.-])/i.test(command) || /\.mpr\b/i.test(command))
      deny(`the command-write guard hit an internal error (${e.message}); refusing rather than guessing.`);
  }
  process.exit(0);
}
