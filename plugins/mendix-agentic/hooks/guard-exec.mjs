// PreToolUse guard for Bash and PowerShell (SPB-131): command-line model writes, and shell writes into the checkout.
// It replaces the projects' own guard-exec.sh (Titan Time's and WebCoQuote's), which knew only the mxcli forms.
//
//   * mxcli only reads. Refused: exec, rename, init, new, add-tool, test, widget init, docker, the REPL (mxcli with no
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
//   * Git is guard-git.mjs's. A script's own file writes are invisible here: this stops the ordinary forms, it is not a
//     sandbox.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readEvent, reply, projectDir, loadProject } from "./lib.mjs";
import { OPEN, CLOSE, JOIN, BODY, XBODY, splitStatements, subCommands, skipSubst, skipBacktick } from "./shell-read.mjs";

const MARK = "\u0001"; // stands for text the shell builds at run time ($X it can't resolve, $( ), a glob)
const WIN = process.platform === "win32";

export class Refusal extends Error {}
const refuse = (msg) => { throw new Refusal(msg); };

// ---------- reading one statement into words ----------

// The words of one statement, quoting taken out and known variables expanded: { v (MARK where the shell builds text),
// parts (PowerShell: the value split at unquoted commas), dyn, flagLike (an unquoted -word) }. Redirections come back
// apart as { op, target } for every > and >> form; < forms, here-documents and stream copies (2>&1) are dropped.
export function tokenize(s, ps, vars = new Map()) {
  const words = [], redirs = [];
  let cur = "", has = false, dyn = false, quoted = false, parts = [], redirOp = null, drop = false;
  const finish = () => {
    if (!has) return;
    const w = { v: cur, parts: [...parts, cur].filter((p) => p !== ""), dyn, flagLike: !quoted && cur.startsWith("-") };
    if (drop) drop = false;
    else if (redirOp) { redirs.push({ op: redirOp, target: w }); redirOp = null; }
    else words.push(w);
    cur = ""; has = false; dyn = false; quoted = false; parts = [];
  };
  const expand = (name) => {
    const k = name.toLowerCase();
    const v = vars.has(k) ? vars.get(k) : envValue(name);
    if (v == null) { dyn = true; return MARK; }
    if (v.includes(MARK)) dyn = true;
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
        if (v) { cur += v.name == null ? ((dyn = true), MARK) : expand(v.name); j = v.end - 1; continue; }
        cur += d;
      }
      has = true; quoted = true; i = j; continue;
    }
    if (c === "$") {
      const v = variableAt(s, i, ps);
      if (v) { cur += v.name == null ? ((dyn = true), MARK) : expand(v.name); i = v.end - 1; has = true; continue; }
    }
    if (!ps && c === "`") { const e = skipBacktick(s, i); cur += MARK; dyn = true; has = true; i = (e < 0 ? s.length : e) - 1; continue; }
    if (c === "(" || (ps && c === "@" && s[i + 1] === "(")) {
      const e = skipSubst(s, c === "@" ? i + 1 : i, ps);
      cur += MARK; dyn = true; has = true; i = (e < 0 ? s.length : e) - 1; continue;
    }
    if (!ps && c === "{" && (has || !/\s/.test(s[i + 1] ?? " "))) { // brace expansion {a,b}
      const e = s.indexOf("}", i);
      cur += MARK; dyn = true; has = true; i = e < 0 ? s.length : e; continue;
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
      while (s[i + 1] === "<" || s[i + 1] === "-" || s[i + 1] === "&" || s[i + 1] === ">") i++;
      drop = true; continue;
    }
    if (ps && c === ",") { parts.push(cur); cur = ""; has = true; continue; }
    if ((!ps && /[*?[]/.test(c)) || (ps && /[*?]/.test(c))) { dyn = true; cur += MARK; has = true; continue; }
    if (c === "~" && !has && (i + 1 >= s.length || /[\/\\\s]/.test(s[i + 1]))) { cur += os.homedir(); has = true; continue; }
    cur += c; has = true;
  }
  finish();
  return { words, redirs };
}

// $NAME, ${NAME}, $env:NAME (PowerShell), or a special that can't be known: { name | null, end }
function variableAt(s, i, ps) {
  if (s[i] !== "$") return null;
  if (/^\$\(\s*(pwd|Get-Location)\s*\)/i.test(s.slice(i, i + 32))) return { name: "pwd", end: s.indexOf(")", i) + 1 };
  if (s[i + 1] === "(") { const e = skipSubst(s, i + 1, ps); return { name: null, end: e < 0 ? s.length : e }; }
  if (s[i + 1] === "{") {
    const e = s.indexOf("}", i + 2);
    if (e < 0) return { name: null, end: s.length };
    const m = /^(?:env:)?([A-Za-z_][A-Za-z0-9_]*)$/i.exec(s.slice(i + 2, e));
    return { name: m ? m[1] : null, end: e + 1 };
  }
  const m = (ps ? /^\$(?:env:)?([A-Za-z_][A-Za-z0-9_]*)/i : /^\$([A-Za-z_][A-Za-z0-9_]*)/).exec(s.slice(i, i + 256));
  if (m) return { name: m[1], end: i + m[0].length };
  if (/[@*#?$!0-9-]/.test(s[i + 1] ?? "")) return { name: null, end: i + 2 };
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
      const short = valueFlags.find((f) => /^-[A-Za-z]$/.test(f) && a.v.startsWith(f) && a.v.length > 2 && !a.v.startsWith("--"));
      if (short) named.push({ flag: short, w: { ...a, v: a.v.slice(2), parts: [a.v.slice(2)] } });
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
    if (spec.cmd && /^\/[A-Za-z]+(:\S*)?$/.test(a.v)) continue; // xcopy /E, robocopy /MIR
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
    const variable = (name) => vars.get(name.toLowerCase()) ?? envValue(name) ?? MARK;
    const lits = [...stmt.slice(start, end).matchAll(/'((?:[^']|'')*)'|"((?:[^"`]|`.)*)"|\$(?:env:)?([A-Za-z_]\w*)/gi)].map((x) =>
      x[1] != null ? x[1].replace(/''/g, "'")
        : x[2] != null ? x[2].replace(/\$\{(?:env:)?([A-Za-z_]\w*)\}|\$(?:env:)?([A-Za-z_]\w*)|\$\([^)]*\)|`(.)/gi, (_, a, b, c) => (c != null ? c : a || b ? variable(a || b) : MARK))
        : variable(x[3]));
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
  const stmts = text.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ").replace(/'(?:[^']|'')*'/g, "''")
    .split(/;|\n\s*\/\s*(?:\n|$)/).map((x) => x.trim()).filter(Boolean);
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
  if (sub === "widget" && second === "init") refuse(MXCLI_MSG("'mxcli widget init'"));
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
const MXCLI_MENTION = /(?<![\w.-])mxcli(?:\.exe)?(?![\w-])/i;
export function backstop(text) {
  const m = MXCLI_MENTION.exec(text);
  if (!m) return;
  const after = text.slice(m.index);
  const sub = /(?<![\w-])(exec|rename|init|new|add-tool|test|docker)(?![\w-])/i.exec(after);
  if (sub) refuse(sub[1].toLowerCase() === "docker" ? DOCKER_MSG : MXCLI_MSG(`'mxcli ${sub[1]}' (in text another program runs)`));
  if (/(?<![\w-])(-c|--command)(?![\w-])/.test(after) && MDL_WRITE_WORD.test(after)) refuse(MXCLI_MSG("'mxcli -c' with a statement that changes something (in text another program runs)"));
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
  const ctx = { cwd: cwd ? path.resolve(cwd) : null, vars: new Map(), piped: null, lastPaths: [], checkoutDir: co ? realish(co) : null, shownCheckout: co, allowed, stack: [] };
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
    if (raw.startsWith(JOIN)) { ctx.piped = raw.slice(JOIN.length) === "|" ? ctx.lastPaths : null; continue; }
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
    prev = statement(s, ps, ctx, depth, piped);
    ctx.piped = null;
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
const plain = (v) => v.replace(/\.exe$/, "");

function statement(s, ps, ctx, depth, piped = null) {
  const trimmed = s.trim();
  if (!trimmed || trimmed.startsWith("(")) return null;
  if (ctx.cwd) ctx.vars.set("pwd", ctx.cwd); else ctx.vars.delete("pwd"); // a ( ) group: its insides were walked already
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
      return rest ? statement(rest, ps, ctx, depth, piped) : null;
    }
  }
  const { words, redirs } = tokenize(trimmed, ps, ctx.vars);
  for (const r of redirs) checkTarget(r.target, ctx, false);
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
      if (v === "env") while (i < words.length && (/^[A-Za-z_]\w*=/.test(words[i].v) || words[i].flagLike)) i++;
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
  if (SHELLS.has(name)) {
    const k = args.findIndex((a) => a.flagLike && /^-[a-zA-Z]*c$/.test(a.v));
    if (k >= 0 && args[k + 1]) walk(args[k + 1].v, false, ctx, depth + 1);
    return name;
  }
  if (PWSH.has(name)) {
    const k = args.findIndex((a) => a.flagLike && /^-(c|co|com|comm|comma|comman|command)$/i.test(a.v));
    const e = args.findIndex((a) => a.flagLike && /^-(e|ec|en|enc|enco|encod|encode|encoded|encodedc\w*)$/i.test(a.v));
    if (k >= 0) walk(args.slice(k + 1).map((a) => a.v).join(" "), true, ctx, depth + 1);
    else if (e >= 0 && args[e + 1]) {
      let decoded = "";
      try { decoded = Buffer.from(args[e + 1].v, "base64").toString("utf16le"); } catch {}
      walk(decoded, true, ctx, depth + 1);
    } else if (!args.some((a) => a.flagLike && /^-(f|fi|fil|file)$/i.test(a.v))) {
      const rest = args.filter((a) => !a.flagLike);
      if (rest.length) walk(rest.map((a) => a.v).join(" "), true, ctx, depth + 1);
    }
    return name;
  }
  if (name === "cmd") {
    const k = args.findIndex((a) => /^\/\/?[ckCK]$/.test(a.v));
    // cmd /c "a b > c" runs the text inside the quotes; several words are joined back as typed
    const rest = args.slice(k + 1);
    if (k >= 0) walk(rest.length === 1 ? rest[0].v : rest.map((a) => (/\s/.test(a.v) ? `"${a.v}"` : a.v)).join(" "), true, ctx, depth + 1);
    return name;
  }
  if (EVALS.has(name)) { walk(args.map((a) => a.v).join(" "), ps, ctx, depth + 1); return name; }
  if (OPAQUE.has(name)) {
    backstop(trimmed);
    if (name === "perl" || name === "ruby") { const r = writeTargets(verb, args, ps); for (const t of r.out) checkTarget(t, ctx, false); }
    if (name === "xargs") {
      // xargs <command> ...: the command runs on paths read from the pipe, relative to here
      const j = args.findIndex((a) => !a.flagLike);
      if (j >= 0) {
        const v = plain(verbOf(args[j].v));
        if (v === "mxcli") judgeMxcli(args.slice(j + 1), []);
        const { out, removes } = writeTargets(verbOf(args[j].v), args.slice(j + 1), ps);
        if (BASH_FILE[v] || SPECS[v] || out.length) { for (const t of out) checkTarget(t, ctx, removes); checkTarget({ v: ".", dyn: false }, ctx, removes); }
      }
    }
    if (name === "find") {
      const k = args.findIndex((a) => a.v === "-exec" || a.v === "-execdir" || a.v === "-ok" || a.v === "-okdir");
      const runs = k >= 0 && args[k + 1] ? plain(verbOf(args[k + 1].v)) : null;
      if (runs === "mxcli") judgeMxcli(args.slice(k + 2), []);
      if (args.some((a) => a.v === "-delete") || (runs && (BASH_FILE[runs] || SPECS[runs] || runs === "sed"))) {
        const firstExpr = args.findIndex((a) => a.flagLike || a.v === "!" || a.v === "(");
        const starts = (firstExpr < 0 ? args : args.slice(0, firstExpr));
        for (const st of starts.length ? starts : [{ v: ".", dyn: false }]) checkTarget(st, ctx, true);
      }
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

// One path a command writes: refused when it lands in a Mendix checkout outside the project's allowed folders, or
// (a remove or move) when it holds the project's checkout.
function checkTarget(t, ctx, removes) {
  let v = String(t.v);
  if (/^[A-Za-z][\w.]+:/.test(v) && !/^[A-Za-z]:/.test(v) && !/^FileSystem::/i.test(v.replace(/^Microsoft\.PowerShell\.Core\\/i, ""))) return;
  if (/^(\/dev\/(null|stdout|stderr|tty|fd\/\d+)|nul|\$null|con|-)$/i.test(v)) return;
  const shown = v.replace(new RegExp(MARK, "g"), "*");
  // text the shell builds: judge the literal folder in front of it ($X/out.txt with X unknown: where it runs)
  if (v.includes(MARK)) {
    const lit = nativePath(v.slice(0, v.indexOf(MARK)));
    if (lit === "" && !removes) return;
    v = lit === "" ? "." : /[\\/]$/.test(lit) ? lit : /[\\/]/.test(lit) ? path.dirname(lit) : ".";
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
  if (!event) process.exit(0);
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
    // An internal error: refuse a command this guard exists for, let the rest through.
    const co = project && project.checkoutDir ? path.basename(project.checkoutDir).toLowerCase() : null;
    const lower = command.toLowerCase();
    if (MXCLI_MENTION.test(command) || /(?<![\w.-])mx(\.exe)?(?![\w.-])/i.test(command) || /\.mpr\b/i.test(command) || (co && lower.includes(co)))
      deny(`the command-write guard hit an internal error (${e.message}); refusing rather than guessing.`);
  }
  process.exit(0);
}
