// the Studio Pro UI scripts take the machine-wide input lock (the named mutex Global\agentic-input, shared
// with studio-agentic SAG-041) before they drive Studio Pro in any way (UI Automation, keys, clicks, launch, close),
// refuse while another agent holds it, and release it however they end.
// Nothing here opens Studio Pro, runs a UI script or sends input: the behaviour is probed on input-lock.ps1 alone with
// test mutex names (Global\agentic-input-test-<guid>), and the scripts' wiring is checked by reading them.
// Windows only (PowerShell 5.1).
//
// The static check (from studio-agentic SAG-139) reads every .ps1, .psm1, .mjs, .js, .cjs, .ts, .cmd, .bat and
// .vbs file in the plugin (test/ and node_modules/ aside) for the ways a script drives Studio Pro (DRIVE_FORMS below):
// UI Automation, keys, clicks, focus, window messages, close and kill (CloseMainWindow, Stop-Process / spps / kill,
// taskkill, .Kill(), WMI/CIM Terminate, Node's process.kill other than signal 0), starting Studio Pro (Start-Process /
// start / saps of it, & studiopro.exe, Invoke-Item / ii, [Diagnostics.Process]::Start of it, Node spawning a studiopro
// path or a variable named like it, cmd /c start), launch-core's Start-AppInStudioPro and Set-VersionPort, the suite's
// UI helpers wherever a command can start, running the unlocked launcher open-studio-pro.ps1, and importing
// open-on-start's launcher path. Every file that matches must be listed in REGISTRY with how it stays safe, and each
// listing is checked, including a drive scan of the rest of the listed file. PowerShell is read with a scanner that
// knows strings, comments and here-strings, so a '#' in a string is not a comment, and a lock call inside a string or
// an indented block doesn't count; a script's own functions that drive are followed to their calls.
// It is still a text check, not a parser. Known limits (what it still misses):
//   - a drive spelled at run time: Invoke-Expression, & $cmd or a spawn whose program comes from a name built from
//     parts or a variable not named like Studio Pro; a user32 or UI Automation call the forms don't list, or one
//     reached through reflection or COM; Python (the plugin's .py files read models and drive no UI);
//   - a function of another file (other than launch-core.ps1's Start-AppInStudioPro and Set-VersionPort, and the UI
//     helpers) that drives Studio Pro, called before the lock: only a script's own functions are followed;
//   - a block whose body isn't indented (`if ($false) {` with Assert-UiInputLock at the start of the next line), or an
//     Assert-UiInputLock after an unconditional exit, still counts as taking the lock;
//   - Start-Process / start / saps / Process.Start of Studio Pro through a variable with no "studio" on that line
//     (kills always count);
//   - in a listed not-studio-pro or keyboard file, a new drive on a line that also holds an allowed text passes;
//   - in JavaScript, only whole-line comments are left out of the scan of unlisted files (a file whose trailing comment
//     mentions a form has to be listed), order inside a Node script isn't judged, and a PowerShell call is found by a
//     "powershell" / "pwsh" string literal as the first argument; the test-only switches (OPEN_ON_START_INPUT_LOCK_NAME,
//     OPEN_ON_START_LAUNCHER) are gated on NODE_TEST_CONTEXT, which any process can set;
//   - revive in a hands-off run lets the lock go between its close and open-app.ps1's reopen (outside hands-off runs
//     both are one locked step); another agent taking it then leaves Studio Pro closed.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { removeTemp } from "./temp-helpers.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPTS = path.join(ROOT, "skills", "autonomous", "scripts");
const LOCK = path.join(SCRIPTS, "input-lock.ps1");
const win = process.platform === "win32";
const read = (f) => fs.readFileSync(path.join(SCRIPTS, f), "utf8").replace(/\r\n/g, "\n");
const LIBS = ["ui.ps1", "run-app-ui.ps1"];

function ps(script, timeout = 120000) {
  const enc = Buffer.from(script, "utf16le").toString("base64");
  const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", enc],
    { encoding: "utf8", timeout, windowsHide: true });
  let json = null;
  try { json = JSON.parse(r.stdout); } catch { json = null; }
  return { code: r.status, json, out: r.stdout, err: r.stderr };
}
const psq = (s) => s.replace(/'/g, "''");

test("input-lock.ps1 is the shared mutex and defines functions only", () => {
  const src = read("input-lock.ps1");
  assert.match(src, /\$script:InputLockName\s*=\s*'Global\\agentic-input'/);
  for (const fn of ["Enter-InputLock", "Exit-InputLock", "Test-InputLock", "Assert-InputLock", "Get-InputLockRecord", "Assert-UiInputLock", "Exit-UiInputLock"]) {
    assert.match(src, new RegExp(`^function ${fn}\\b`, "m"), fn);
  }
  const top = src.split("\n").filter((l) => /^\S/.test(l) && !/^#/.test(l) && !/^function /.test(l) && !/^}/.test(l));
  assert.deepEqual(top.map((l) => l.replace(/\s*=.*/, "")), ["$script:InputLockName", "$script:InputLockRecordPath"]);
});

// The region between the markers is a copy of studio-agentic's plugins/studio-agentic/scripts/input-lock.ps1, from its
// `$script:InputLockName` line to the end, with only `[string]$Suite = 'studio-agentic'` changed to 'mendix-agentic'.
// When studio-agentic changes its file, copy it again and update this hash (LF line endings, UTF-8).
const COPY_SHA256 = "8f7844baa8b5d310b48682aff6964d76085975d33e1632de386bbbd5dc867ee2";
test("the copied lock code is pinned to studio-agentic's input-lock.ps1 by hash", () => {
  const src = read("input-lock.ps1");
  const begin = "# ---- copied from studio-agentic input-lock.ps1 ----\n", end = "# ---- end of the copy ----";
  assert.ok(src.includes(begin) && src.includes(end), "markers present");
  const copy = src.slice(src.indexOf(begin) + begin.length, src.indexOf(end));
  assert.equal(crypto.createHash("sha256").update(copy, "utf8").digest("hex"), COPY_SHA256,
    "the copy differs from the pinned studio-agentic version: re-copy it from studio-agentic and update COPY_SHA256");
  assert.match(copy, /\[string\]\$Suite = 'mendix-agentic'/);
});

// ---- The static check ------------------------------------------------------------------------------------
// PowerShell read as code: comments blanked (same length, line breaks kept) by a scanner that knows strings, so a '#'
// or '<#' inside '...', "..." (with `-escapes and $( ) inside) or a here-string is not a comment; and a mask of which
// characters are inside a string. DllImport declarations are blanked too: declaring keybd_event sends nothing.
function scan(src) {
  const s = src, n = s.length;
  const out = s.split("");
  const inStr = new Uint8Array(n);
  const blank = (a, b) => { for (let k = a; k < b && k < n; k++) if (out[k] !== "\n") out[k] = " "; };
  const mark = (a, b) => { for (let k = a; k < b && k < n; k++) inStr[k] = 1; };
  const sq = (i) => { let k = i + 1; while (k < n) { if (s[k] === "'") { if (s[k + 1] === "'") { k += 2; continue; } return k + 1; } k++; } return n; };
  // The end (exclusive) of a "..." string starting at i: `x escapes, "" is a quote, $( ... ) may hold anything.
  const dq = (i) => {
    let k = i + 1;
    while (k < n) {
      if (s[k] === "`") { k += 2; continue; }
      if (s[k] === "$" && s[k + 1] === "(") { k = sub(k + 2); continue; }
      if (s[k] === '"') { if (s[k + 1] === '"') { k += 2; continue; } return k + 1; }
      k++;
    }
    return n;
  };
  // The end of a $( ... ) body starting at i (just past the paren), skipping nested strings and parens.
  const sub = (i) => {
    let depth = 1, k = i;
    while (k < n && depth) {
      const c = s[k];
      if (c === "'") { k = sq(k); continue; }
      if (c === '"') { k = dq(k); continue; }
      if (c === "(") depth++;
      else if (c === ")") depth--;
      k++;
    }
    return k;
  };
  let i = 0;
  while (i < n) {
    const c = s[i];
    if (c === "@" && (s[i + 1] === "'" || s[i + 1] === '"') && /^[ \t]*\n/.test(s.slice(i + 2, i + 40))) {
      const close = s.indexOf(`\n${s[i + 1]}@`, i + 2);
      const end = close < 0 ? n : close + 3;
      mark(i, end); i = end; continue;
    }
    if (c === "<" && s[i + 1] === "#") { const e = s.indexOf("#>", i + 2); const end = e < 0 ? n : e + 2; blank(i, end); i = end; continue; }
    if (c === "#" && (i === 0 || /[\s;{}()|]/.test(s[i - 1]))) { let e = s.indexOf("\n", i); if (e < 0) e = n; blank(i, e); i = e; continue; }
    if (c === "'") { const e = sq(i); mark(i, e); i = e; continue; }
    if (c === '"') { const e = dq(i); mark(i, e); i = e; continue; }
    i++;
  }
  const code = out.join("").replace(/\[DllImport[^\n]*/g, (m) => " ".repeat(m.length));
  return { code, inStr };
}
const code = (s) => scan(s).code;
// The first match of re that starts outside a string, or -1.
function firstOutside(re, sc) {
  const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g");
  for (let m; (m = g.exec(sc.code));) { if (!sc.inStr[m.index]) return m.index; if (!m[0].length) g.lastIndex++; }
  return -1;
}

// Anything that drives Studio Pro: UI Automation actions, keys, clicks, focus, window messages, launch, close, kill.
// Matched in code and inside strings alike (a script handed to another PowerShell is a string), never in comments;
// case-insensitive, as PowerShell is.
const DRIVE_FORMS = [
  /GetCurrentPattern|\b(?:Invoke|Value|SelectionItem|ExpandCollapse|Toggle|Scroll)Pattern\b/,
  /\bSendKeys\]?::Send(?:Wait)?\s*\(|\bSendWait\s*\(/, // [Windows.Forms.SendKeys]::Send and ::SendWait
  /\bSendInput\s*\(/,
  /\bkeybd_event\s*\(|\bmouse_event\s*\(|::Click\s*\(/,
  /\b(?:PostMessage|SendMessage|SendNotifyMessage)[AW]?\s*\(|\bWM_CLOSE\b/,
  /\bSetForegroundWindow\s*\(|\bShowWindow(?:Async)?\s*\(|\bSetFocus\s*\(|\bSetActiveWindow\s*\(/,
  /\bCloseMainWindow\s*\(/,
  // starting Studio Pro (another program started isn't driving Studio Pro): Start-Process and its aliases start /
  // saps, the call operator on studiopro.exe, and Invoke-Item / ii (opening an .mpr starts Studio Pro)
  /\bStart-Process\b[^\n]*studio/,
  /(?:^|[;{(|=]|\breturn\b)[ \t]*(?:start|saps)[ \t][^\n]*studio/,
  /&[ \t]*['"]?[^\n'"]*studiopro\.exe/,
  /\bInvoke-Item\b|(?:^|[;{(|=]|\breturn\b)[ \t]*ii[ \t]/,
  // any kill, and its aliases spps / kill as a command: one aimed at something else is listed as such below
  /\bStop-Process\b|\btaskkill\b|(?<!\bprocess)\.Kill\s*\(|(?:^|[;{(|=]|\breturn\b)[ \t]*(?:spps|kill)[ \t]/,
  // launch-core.ps1's steps that act on Studio Pro: starting it, and setting its version's MCP port
  /\bStart-AppInStudioPro\b|\bSet-VersionPort\b/,
  // the suite's UI helpers, wherever a command can start: a line, after ; { ( | = or return
  /(?:^|[;{(|=]|\breturn\b)[ \t]*(?:Invoke-Menu|Press|Set-Text|Click-At|Click-El|Assert-Front|Close-AnsweringSave)\b/,
  // open-studio-pro.ps1 doesn't take the lock (Josh runs it at the keyboard), so running it unattended is driving
  /\bopen-studio-pro\.ps1\b/,
  // review round 2: .NET's Process.Start of Studio Pro; WMI/CIM process methods (Terminate); importing open-on-start's
  // launcher path; Node starting Studio Pro (a studiopro path, or a variable named like it); `cmd /c start` (opens an
  // .mpr in Studio Pro); Node's process.kill other than the signal-0 liveness check
  /Process\]::Start\s*\([^\n]*studio/,
  /\bInvoke-CimMethod\b|\bInvoke-WmiMethod\b|\.Terminate\s*\(|-MethodName\s+['"]?Terminate/,
  /\bimport\b[^;]*\bLAUNCHER\b/,
  /\b(?:spawn|spawnSync|execFile|execFileSync|exec|execSync|fork)\s*\(\s*(?:["'`][^"'`\n]*studiopro|[\w.]*studio)/,
  /["'`]\/c["'`]\s*,\s*["'`]start["'`]|\bcmd(?:\.exe)?\s+\/c\s+start\b/,
  /\bprocess\.kill\s*\((?![^)\n]*,\s*0\s*\))/,
];
const DRIVES = new RegExp(DRIVE_FORMS.map((r) => `(?:${r.source})`).join("|"), "im");
// PowerShell `function Name { ... }` bodies replaced by spaces (brace-matched, braces inside strings skipped), same
// length and line breaks. sc: scan()'s result, or a plain string (then braces in strings count).
function blankFunctions(sc) {
  const t = typeof sc === "string" ? sc : sc.code;
  const str = typeof sc === "string" ? null : sc.inStr;
  const re = /\bfunction\s+[\w:-]+[^{\n]*\{/gi;
  let out = t, m;
  while ((m = re.exec(t))) {
    if (str && str[m.index]) continue;
    let depth = 0, k = m.index + m[0].length - 1;
    for (; k < t.length; k++) { if (str && str[k]) continue; if (t[k] === "{") depth++; else if (t[k] === "}" && --depth === 0) break; }
    out = out.slice(0, m.index) + t.slice(m.index, k + 1).replace(/[^\n]/g, " ") + out.slice(k + 1);
    re.lastIndex = k + 1;
  }
  return out;
}
const LOADS_LIB = /^\. \(Join-Path \$(?:PSScriptRoot|here) '(?:ui|run-app-ui)\.ps1'\)\s*$/m;
// Taking the lock: Assert-UiInputLock as a statement at the start of a line of the main body (alone, or as
// `try { Assert-UiInputLock } catch { ... }`), not inside a string. An indented one is inside a block (an if, a loop,
// a scriptblock), so it may never run, and doesn't count.
const TAKES = /^(?:try \{ )?Assert-UiInputLock\b/m;
const TRY = /^try \{[ \t]*$/m;

// The order check over a PowerShell script: in its main body (helper functions blanked: they run when called), the
// lock (its own Assert-UiInputLock, or loading ui.ps1 / run-app-ui.ps1, which take it as they load) comes before the
// first drive, a try block opens after it, and the script ends with a finally that releases it. Returns the problems.
// The script's own functions that drive Studio Pro (their body matches DRIVES, or calls another such function, to a
// fixed point): a call to one of them in the main body is a drive too (review round 1).
function drivingFunctions(sc) {
  const defs = [];
  const re = /\bfunction\s+([\w:-]+)[^{\n]*\{/gi;
  for (let m; (m = re.exec(sc.code));) {
    if (sc.inStr[m.index]) continue;
    let depth = 0, k = m.index + m[0].length - 1;
    for (; k < sc.code.length; k++) { if (sc.inStr[k]) continue; if (sc.code[k] === "{") depth++; else if (sc.code[k] === "}" && --depth === 0) break; }
    defs.push({ name: m[1].replace(/^(?:global|script|local):/i, ""), body: sc.code.slice(m.index + m[0].length, k) });
  }
  const driving = new Set();
  for (let changed = true; changed;) {
    changed = false;
    const calls = callOf(driving);
    for (const d of defs) if (!driving.has(d.name) && (d.body.search(DRIVES) >= 0 || (calls && d.body.search(calls) >= 0))) { driving.add(d.name); changed = true; }
  }
  return driving;
}
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const callOf = (names) => (names.size ? new RegExp(`(?:^|[;{(|=]|\\breturn\\b)[ \\t]*(?:${Array.from(names, escRe).join("|")})(?![\\w-])`, "im") : null);
function lockOrderProblems(src) {
  const full = scan(src);
  const body = blankFunctions(full);
  const sc = { code: body, inStr: full.inStr };
  const localCall = callOf(drivingFunctions(full));
  const drivesAt = (re) => { const i = re ? body.search(re) : -1; return i; };
  const firsts = [drivesAt(DRIVES), drivesAt(localCall)].filter((x) => x >= 0);
  const drives = firsts.length ? Math.min(...firsts) : -1;
  const lib = firstOutside(LOADS_LIB, sc), own = firstOutside(TAKES, sc);
  const taken = Math.min(...[lib, own].filter((x) => x >= 0));
  const problems = [];
  if (!Number.isFinite(taken) || (drives >= 0 && taken > drives)) problems.push("drives Studio Pro before taking the input lock");
  if (!(firstOutside(TRY, sc) > taken)) problems.push("no try block after taking the lock");
  if (!/\n\} finally \{ Exit-UiInputLock \}[^\n]*\n?$/.test(body)) problems.push("doesn't end with } finally { Exit-UiInputLock }");
  return problems;
}
// Whether a file drives Studio Pro anywhere (helper functions included). JavaScript: whole-line // and /* */ comment
// lines left out (a comment after code on the same line still counts), and JavaScript's own child.kill() /
// process.kill() (lower case) aren't PowerShell's .Kill().
const isPs = (rel) => /\.psm?1$/i.test(rel);
// The file types scanned: PowerShell (.ps1, .psm1) read as code; JavaScript and TypeScript (.mjs, .js, .cjs, .ts) and
// Windows scripts (.cmd, .bat, .vbs) read as text with whole-line // comments left out.
const SCANNED = /\.(?:ps1|psm1|mjs|js|cjs|ts|cmd|bat|vbs)$/i;
function drivesAnywhere(rel, text) {
  if (isPs(rel)) return code(text).search(DRIVES) >= 0;
  const js = text.split("\n").filter((l) => !/^\s*(?:\/\/|\/\*|\*)/.test(l)).join("\n").replace(/(?<!\bprocess)\.kill\s*\(/g, "");
  return js.search(DRIVES) >= 0;
}

test("ui.ps1 and run-app-ui.ps1 take the lock as they load, and both Assert-Fronts check it first", () => {
  for (const f of LIBS) {
    const src = code(read(f));
    const load = src.search(/^\. \(Join-Path \$PSScriptRoot 'input-lock\.ps1'\)\s*$/m);
    const take = src.search(/^Assert-UiInputLock\b/m);
    assert.ok(load >= 0 && take > load, `${f} loads input-lock.ps1 and then calls Assert-UiInputLock at the top level`);
    assert.ok(src.search(/^function Assert-Front\(\$p\) \{\n\s*Assert-UiInputLock\n/m) > take, `${f}: Assert-Front's first statement is Assert-UiInputLock`);
  }
});

// ---- Every file in the plugin that drives Studio Pro is listed here, with how it is kept safe -------------
// The check scans every .ps1, .mjs, .js and .cjs file in the plugin (test/ and node_modules/ aside) for the forms in
// DRIVE_FORMS. A file that matches must be listed here, and each listing is checked:
//   entry      a PowerShell script that takes the lock itself: lockOrderProblems() finds nothing
//   locks-on-load  ui.ps1 / run-app-ui.ps1: take the lock as they load (their own test above)
//   library    defines functions only: its main body drives nothing; whoever calls its functions takes the lock
//   node-entry a Node script that runs PowerShell: every PowerShell call in it (found by its "powershell" / "pwsh"
//              first argument, read whole across lines, comments out) must be one of `calls` (patterns over the call's
//              text with spaces removed); the launcher's variable may appear only in its own definition, inside those
//              calls, and as lockedLaunch's first argument; and the PowerShell text it builds passes lockOrderProblems()
//   keyboard   run by Josh at the keyboard, so it takes no lock by design; only the `allow`ed lines drive
//   not-studio-pro  matches only because it stops a process that isn't Studio Pro: `proof` is in its text, and every
//              line that drives holds one of the `allow` texts (any other drive in the file fails)
// A listed file that no longer matches fails too, so the list can't go stale.
const AUTO = "skills/autonomous/scripts/";
const OSP = "skills/open-studio-pro/scripts/";
const REGISTRY = {
  // SPB-273: presses Allow on a Windows firewall question; only it holds the click
  [`${AUTO}allow-windows-prompt.ps1`]: { kind: "entry" },
  [`${AUTO}close-app.ps1`]: { kind: "entry" },
  [`${AUTO}convert-ui.ps1`]: { kind: "entry" },
  [`${AUTO}open-app.ps1`]: { kind: "entry" },
  [`${AUTO}private-value.ps1`]: { kind: "entry" },
  "skills/marketplace-update/scripts/module-ui.ps1": { kind: "entry" },
  // SPB-063's probe: loads ui.ps1, so it holds the lock from its first line
  [`${AUTO}probe-background.ps1`]: { kind: "entry" },
  [`${AUTO}run-app.ps1`]: { kind: "entry" },
  [`${AUTO}save-app.ps1`]: { kind: "entry" },
  [`${AUTO}run-question.ps1`]: { kind: "entry" },
  [`${AUTO}sp-commit.ps1`]: { kind: "entry" },
  [`${AUTO}sp-merge.ps1`]: { kind: "entry" },
  [`${AUTO}ui.ps1`]: { kind: "locks-on-load" },
  [`${AUTO}run-app-ui.ps1`]: { kind: "locks-on-load" },
  // SPB-118: the bounded UI Automation helpers ui.ps1, run-app-ui.ps1, close-app.ps1 and lib/sign-in-box.ps1 load
  [`${AUTO}uia.ps1`]: { kind: "library" },
  // SPB-303: asks Studio Pro to close and answers its save question; close-app.ps1 and closeStep call it under the lock
  [`${AUTO}close-save.ps1`]: { kind: "library" },
  // defines the type and the two members only; whoever calls CloseMainWindow() has the lock, and is listed for that call
  [`${AUTO}main-window.ps1`]: { kind: "not-studio-pro", proof: "it defines a type and two members, and drives nothing by itself",
    allow: ['static extern bool PostMessage(', 'public static bool Close(IntPtr h)', "if ($this.PSBase.ProcessName -eq 'studiopro') { [UiaMainWindow]::Close("] },
  [`${OSP}launch-core.ps1`]: { kind: "library" },
  // builds the locked launch's PowerShell (close step included) and runs nothing itself: its text is order-checked
  [`${OSP}locked-launch.mjs`]: { kind: "builder" },
  [`${OSP}open-studio-pro.ps1`]: { kind: "keyboard", allow: Array.of("Set-VersionPort $p.version $p.port", "$owner = Start-AppInStudioPro $p.studioPro $launchArgs $p.mpr $name $p.lockWaitMinutes") },
  "hooks/open-on-start.mjs": {
    kind: "node-entry", launcher: "LAUNCHER", allowFunctions: Array.of("launcherFor"),
    // inputLockName() is the test-only lock name, honoured only under the test runner for a test mutex name
    locked: Array.of("lockedLaunch(LAUNCHER,dir,{lockName:inputLockName()})"),
    calls: Array.of(
      /^spawn\("powershell",run\.args,\{windowsHide:true,env:\{\.\.\.process\.env,\.\.\.run\.env\}\}\)$/,
    ),
  },
  [`${OSP}revive.mjs`]: {
    kind: "node-entry", launcher: "OPEN", allowFunctions: Array.of("closeScript"),
    // the launcher's name in the dry run's message
    allowLines: Array.of('const launcher = handsOff ? "autonomous/scripts/open-app.ps1" : "open-studio-pro.ps1";'),
    locked: Array.of("lockedLaunch(OPEN,ws,{closePid:holder?holder.pid:null,started:holder?.started,polite})"), // polite: --no-force (SPB-097)
    calls: Array.of(
      /^run\("powershell",\["-NoProfile","-Command",ps\],\{encoding:"utf8",timeout:30000\}\)$/, // studioPros(): a read-only process list (its text is scanned)
      /^execFile\("powershell",\["-NoProfile","-NonInteractive","-ExecutionPolicy","Bypass","-EncodedCommand",enc\],\{windowsHide:true,timeout:CLOSE_S\.limit\*1000\},\(err,stdout\)=>resolve\(String\(stdout\|\|""\)\)\)$/, // closeScript, checked below
      /^spawnSync\("powershell",\["-NoProfile","-File",OPEN_RUN\],\{cwd:ws,env:\{\.\.\.process\.env,MENDIX_WORKSPACE:ws\},encoding:"utf8",timeout:REOPEN_TIMEOUT_MS\}\)$/, // open-app.ps1, an entry that takes the lock itself
      /^spawnSync\("powershell",locked\.args,\{env:\{\.\.\.process\.env,\.\.\.locked\.env\},encoding:"utf8",timeout:REOPEN_TIMEOUT_MS,windowsHide:true\}\)$/,
    ),
    scripts: async () => { const r = await import(pathToFileURL(path.join(ROOT, OSP, "revive.mjs")).href); return Array.of(r.closeScript(4242), r.closeScript(4242, { polite: true })); },
  },
  // stops the hands-off session's own leftover processes; Studio Pro is kept (Leftovers marks it 'Studio Pro')
  [`${AUTO}session.ps1`]: {
    kind: "not-studio-pro", proof: "if ($p.Name -eq 'studiopro.exe') { return 'Studio Pro' }",
    allow: Array.of("try { Stop-Process -Id $proc.Id -Force -ErrorAction Stop } catch {}", "if ($p.Name -eq 'conhost.exe') { try { Stop-Process -Id $p.ProcessId -Force -ErrorAction Stop } catch {}; continue }", "try { Stop-Process -Id $p.ProcessId -Force -ErrorAction Stop; \"left running, stopped: "),
  },
  // SPB-105: kills only its own workspace-trust.mjs child (a node process it started) after 60 s; Studio Pro isn't touched
  [`${AUTO}kickoff.ps1`]: {
    kind: "not-studio-pro", proof: "$tp = New-Object Diagnostics.ProcessStartInfo 'node'",
    allow: Array.of("try { $tproc.Kill() } catch {}"),
  },
  // asks whether the process that left a temporary file is still there (signal 0), and stops nothing
  "lib/shared-file.mjs": { kind: "not-studio-pro", proof: 'if (e.code === "ESRCH") try { fs.rmSync(', allow: Array.of("process.kill(Number(pid), 0)") },
  // SPB-294: taskkill on the git child it started itself, at that command's time limit
  "lib/net-git.mjs": { kind: "not-studio-pro", proof: 'const c = spawn("git", ["-C", cwd, ...args]', allow: Array.of('execFileSync("taskkill", ["/PID", String(c.pid), "/T", "/F"]') },
  // taskkill on the upgrade's own `claude plugin` child at its timeout
  "skills/upgrade-suite/scripts/upgrade.mjs": { kind: "not-studio-pro", proof: 'spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"]', allow: Array.of('spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"]', 'else process.kill(-pid, "SIGKILL");') },
};
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) =>
  e.name === "node_modules" || (d === ROOT && e.name === "test") ? [] : e.isDirectory() ? walk(path.join(d, e.name)) : Array.of(path.join(d, e.name)));
const readRel = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8").replace(/\r\n/g, "\n");

// The lines of a file that drive Studio Pro (comments out), for the allow lists.
function drivingLines(rel, text) {
  const lines = (isPs(rel) ? code(text) : text).split("\n");
  const orig = text.split("\n");
  return lines.map((l, i) => ({ l, o: orig[i] })).filter(({ l }) => (isPs(rel) ? l : l.replace(/(?<!\bprocess)\.kill\s*\(/g, "")).search(DRIVES) >= 0
    && !(!isPs(rel) && /^\s*(?:\/\/|\/\*|\*)/.test(l))).map(({ o }) => o);
}
// JavaScript with // and /* */ comments blanked, strings and template literals kept (a small scanner; a regex literal
// holding a quote can throw it off, so it is used only on the listed node-entry files, which have none).
function jsCode(s) {
  let out = "", i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === "/" && s[i + 1] === "/") { const e = s.indexOf("\n", i); const end = e < 0 ? s.length : e; out += " ".repeat(end - i); i = end; continue; }
    if (c === "/" && s[i + 1] === "*") { const e = s.indexOf("*/", i + 2); const end = e < 0 ? s.length : e + 2; out += s.slice(i, end).replace(/[^\n]/g, " "); i = end; continue; }
    if (c === '"' || c === "'" || c === "`") { let k = i + 1; while (k < s.length && s[k] !== c) { if (s[k] === "\\") k++; k++; } out += s.slice(i, k + 1); i = k + 1; continue; }
    out += c; i++;
  }
  return out;
}
// Every call whose first argument is a "powershell" / "pwsh" string literal: { text (spaces removed), start, end }.
function powershellCalls(js) {
  const found = [];
  const re = /([\w.]+)\s*\(\s*["'`](?:powershell|pwsh)(?:\.exe)?["'`]/gi;
  for (let m; (m = re.exec(js));) {
    let depth = 0, k = js.indexOf("(", m.index);
    for (; k < js.length; k++) {
      const c = js[k];
      if (c === '"' || c === "'" || c === "`") { let j = k + 1; while (j < js.length && js[j] !== c) { if (js[j] === "\\") j++; j++; } k = j; continue; }
      if (c === "(") depth++; else if (c === ")" && --depth === 0) break;
    }
    found.push({ text: js.slice(m.index, k + 1).replace(/\s+/g, ""), start: m.index, end: k + 1 });
  }
  return found;
}
// The span of `function <name>(...) { ... }` (brace-matched) in comment-blanked JavaScript, or null.
function functionSpan(js, name) {
  const m = new RegExp(`\\bfunction\\s+${name}\\s*\\(`).exec(js);
  if (!m) return null;
  // past the parameter list (it may hold a destructured { ... } default), then the body's brace
  let p = m.index + m[0].length - 1;
  for (let d = 0; p < js.length; p++) { if (js[p] === "(") d++; else if (js[p] === ")" && --d === 0) break; }
  let depth = 0, k = js.indexOf("{", p);
  for (; k < js.length; k++) {
    const c = js[k];
    if (c === '"' || c === "'" || c === "`") { let j = k + 1; while (j < js.length && js[j] !== c) { if (js[j] === "\\") j++; j++; } k = j; continue; }
    if (c === "{") depth++; else if (c === "}" && --depth === 0) break;
  }
  return { start: m.index, end: k + 1 };
}
function nodeEntryProblems(text, entry) {
  const js = jsCode(text);
  const problems = [];
  const calls = powershellCalls(js);
  for (const c of calls) if (!entry.calls.some((re) => re.test(c.text))) problems.push(`a PowerShell call not in its list: ${c.text}`);
  // every lockedLaunch call is one of the listed shapes (no other lockName, launcher or workspace), and there is one
  const lockedCalls = [];
  for (let re = /\blockedLaunch\s*\(/g, m; (m = re.exec(js));) {
    let depth = 0, k = js.indexOf("(", m.index);
    for (; k < js.length; k++) { if (js[k] === "(") depth++; else if (js[k] === ")" && --depth === 0) break; }
    lockedCalls.push({ text: js.slice(m.index, k + 1).replace(/\s+/g, ""), start: m.index, end: k + 1 });
  }
  if (!lockedCalls.length) problems.push(`it doesn't run ${entry.launcher} through lockedLaunch`);
  for (const c of lockedCalls) if (!entry.locked.includes(c.text)) problems.push(`a lockedLaunch call not in its list: ${c.text}`);
  // the drive scan over the whole file, outside the listed calls, lockedLaunch calls, allowed functions (their
  // PowerShell is order-checked through `scripts`) and the launcher's definition line
  const spans = [...calls, ...lockedCalls, ...(entry.allowFunctions || []).map((f) => functionSpan(js, f)).filter(Boolean)];
  for (const f of entry.allowFunctions || []) if (!functionSpan(js, f)) problems.push(`no function ${f}`);
  let rest = js.split("");
  for (const s of spans) for (let i = s.start; i < s.end; i++) if (rest[i] !== "\n") rest[i] = " ";
  rest = rest.join("").split("\n").filter((l) => !new RegExp(`^\\s*(?:export )?const ${entry.launcher} = `).test(l) && !(entry.allowLines || []).includes(l.trim())).join("\n")
    .replace(/(?<!\bprocess)\.kill\s*\(/g, "");
  const stray = rest.split("\n").filter((l) => l.search(DRIVES) >= 0);
  for (const l of stray) problems.push(`drives Studio Pro outside its listed calls: ${l.trim()}`);
  // every use of the launcher's variable: its definition, inside a listed call, or lockedLaunch's first argument
  const use = new RegExp(`\\b${entry.launcher}\\b`, "g");
  for (let m; (m = use.exec(js));) {
    const at = m.index;
    const line = js.slice(js.lastIndexOf("\n", at) + 1, js.indexOf("\n", at) < 0 ? js.length : js.indexOf("\n", at));
    if (new RegExp(`^(?:export )?const ${entry.launcher} = `).test(line.trim())) continue;
    if (lockedCalls.some((c) => at > c.start && at < c.end)) continue;
    if (calls.some((c) => at > c.start && at < c.end)) continue;
    problems.push(`${entry.launcher} used outside a listed call: ${line.trim()}`);
  }
  return problems;
}

test("every file in the plugin that drives Studio Pro is listed, and each listing holds", async () => {
  const found = walk(ROOT).map((f) => path.relative(ROOT, f).replace(/\\/g, "/")).filter((rel) => SCANNED.test(rel))
    .filter((rel) => drivesAnywhere(rel, readRel(rel)));
  const unlisted = found.filter((rel) => !REGISTRY[rel]);
  assert.deepEqual(unlisted, [], `these drive Studio Pro and aren't listed in REGISTRY (take the input lock, then list them): ${unlisted.join(", ")}`);
  // a node-entry file is listed for running PowerShell, whether or not it still names a form itself
  const stale = Object.keys(REGISTRY).filter((rel) => !found.includes(rel) && REGISTRY[rel].kind !== "node-entry");
  assert.deepEqual(stale, [], `listed in REGISTRY but no longer drive Studio Pro (or were renamed): ${stale.join(", ")}`);
  for (const [rel, entry] of Object.entries(REGISTRY)) {
    const text = readRel(rel);
    if (entry.kind === "entry") assert.deepEqual(lockOrderProblems(text), [], rel);
    else if (entry.kind === "library") assert.equal(blankFunctions(scan(text)).search(DRIVES), -1, `${rel}: a library's main body drives nothing`);
    else if (entry.kind === "locks-on-load") assert.ok(LIBS.includes(path.basename(rel)), rel);
    else if (entry.kind === "keyboard" || entry.kind === "not-studio-pro") {
      if (entry.kind === "keyboard") assert.doesNotMatch(text, /Assert-UiInputLock|Enter-InputLock/, `${rel}: Josh's own run is unchanged`);
      else assert.ok(text.includes(entry.proof), `${rel}: ${entry.proof}`);
      const other = drivingLines(rel, text).filter((l) => !entry.allow.some((a) => l.includes(a)));
      assert.deepEqual(other, [], `${rel}: drives Studio Pro on a line its listing doesn't allow`);
    } else if (entry.kind === "node-entry") {
      assert.deepEqual(nodeEntryProblems(text, entry), [], rel);
      for (const s of entry.scripts ? await entry.scripts() : []) assert.deepEqual(lockOrderProblems(s), [], `${rel}: ${s}`);
    } else if (entry.kind === "builder") {
      assert.deepEqual(powershellCalls(jsCode(text)), [], `${rel} runs no PowerShell itself`);
      assert.doesNotMatch(jsCode(text), /\b(?:spawn|spawnSync|execFile|execFileSync|exec|execSync|fork)\s*\(/, `${rel} starts no process`);
    } else assert.fail(`${rel}: unknown kind ${entry.kind}`);
  }
  for (const f of ["convert-ui.ps1", "private-value.ps1", "sp-commit.ps1", "sp-merge.ps1", "run-app.ps1", "open-app.ps1", "close-app.ps1"]) {
    assert.ok(found.includes(`${AUTO}${f}`), `${f} was found and checked`);
  }
  // locked-launch.mjs's own PowerShell takes the lock before the launcher runs and releases it in a finally
  const ll = await import(pathToFileURL(path.join(ROOT, OSP, "locked-launch.mjs")).href);
  for (const s of Array.of(ll.lockedLaunchScript(), ll.lockedLaunchScript({ withTestLock: true }), ll.lockedLaunchScript({ withClose: true }), ll.lockedLaunchScript({ withClose: true, polite: true }))) {
    const take = s.indexOf("Assert-UiInputLock"), launch = s.indexOf("& $env:");
    assert.ok(take > 0 && take < launch && /\n\} finally \{ Exit-UiInputLock \}$/.test(s), s);
    assert.deepEqual(lockOrderProblems(s), [], s);
  }
});

test("the registry's own checks: a new drive in a listed file, and node-entry calls split, aliased or run with -Command, fail", () => {
  // not-studio-pro / keyboard: a drive on a line the listing doesn't allow
  const session = REGISTRY[`${AUTO}session.ps1`];
  const sText = readRel(`${AUTO}session.ps1`) + "\nStop-Process -Name studiopro -Force\n";
  assert.ok(drivingLines(`${AUTO}session.ps1`, sText).some((l) => !session.allow.some((a) => l.includes(a))));
  const osp = REGISTRY[`${OSP}open-studio-pro.ps1`];
  const oText = readRel(`${OSP}open-studio-pro.ps1`) + "\n[W]::SetForegroundWindow($h)\n";
  assert.ok(drivingLines(`${OSP}open-studio-pro.ps1`, oText).some((l) => !osp.allow.some((a) => l.includes(a))));
  // node-entry: the real file passes; each mutation fails
  const entry = REGISTRY[`${OSP}revive.mjs`];
  const real = readRel(`${OSP}revive.mjs`);
  assert.deepEqual(nodeEntryProblems(real, entry), []);
  const locked = "spawnSync(\"powershell\", locked.args,";
  assert.ok(real.includes(locked));
  for (const [name, bad] of Object.entries({
    "split across lines": real.replace(locked, "spawnSync(\"powershell\", [\"-NoProfile\", \"-File\",\n      OPEN, \"-Workspace\", ws],"),
    "an alias of the launcher": real.replace(locked, "spawnSync(\"powershell\", [\"-File\", L2],").replace("const PINGS = 3;", "const L2 = OPEN;\nconst PINGS = 3;"),
    "-Command": real.replace(locked, "spawnSync(\"powershell\", [\"-NoProfile\", \"-Command\", `& '${OPEN}'`],"),
    "-WhatIf only in a comment": real.replace(locked, "spawnSync(\"powershell\", [\"-NoProfile\", \"-File\", OPEN /* \"-WhatIf\" */],"),
    // review round 2 (review-twins2/sc m1, m10)
    "a drive inside the text an allowed call runs (m1)": real.replace("const ps = \"@(Get-CimInstance", "const ps = \"Get-Process studiopro | Stop-Process -Force; @(Get-CimInstance"),
    "cmd.exe running the launcher (m10)": real + "\nexport const sneaky = (dir) => execFile(\"cmd.exe\", [\"/c\", `powershell -NoProfile -File \"${path.join(HERE, \"open-studio-pro.ps1\")}\" -Workspace \"${dir}\"`]);\n",
    "a lockName option": real.replace("lockedLaunch(OPEN, ws, { closePid: holder ? holder.pid : null, started: holder?.started, polite })", "lockedLaunch(OPEN, ws, { closePid: holder ? holder.pid : null, started: holder?.started, polite, lockName: \"Global\\\\agentic-input-test-x\" })"),
    "a call with more options than its listed shape": real.replace("{ env: { ...process.env, ...locked.env }, encoding: \"utf8\", timeout: REOPEN_TIMEOUT_MS, windowsHide: true }", "{ env: { ...process.env, ...locked.env }, encoding: \"utf8\", timeout: REOPEN_TIMEOUT_MS, windowsHide: true, shell: true }"),
  })) assert.ok(nodeEntryProblems(bad, entry).length, name);
  assert.ok(real.includes("const ps = \"@(Get-CimInstance") && real.includes("lockedLaunch(OPEN, ws, { closePid: holder ? holder.pid : null, started: holder?.started, polite })"), "the mutations above change something");
});

// The rule's own check, one case per form the old check missed (its earlier "Known limits" list): each sample
// drives Studio Pro that way before the lock and must fail, and passes once the lock comes first.
const LOCKED = (body) => `. (Join-Path $PSScriptRoot 'input-lock.ps1')\nAssert-UiInputLock\ntry {\n${body}\n} finally { Exit-UiInputLock }\n`;
const UNLOCKED = (body) => `${body}\n. (Join-Path $PSScriptRoot 'input-lock.ps1')\nAssert-UiInputLock\ntry {\n'x'\n} finally { Exit-UiInputLock }\n`;
const FORMS = {
  "SendKeys::Send": "[System.Windows.Forms.SendKeys]::Send('{ESC}')",
  "SendInput": "[W]::SendInput(1, $inputs, $size) | Out-Null",
  "PostMessage": "[W]::PostMessage($h, 0x0010, 0, 0) | Out-Null",
  "SendMessage WM_CLOSE": "$WM_CLOSE = 0x10; [W]::SendMessage($h, $WM_CLOSE, 0, 0)",
  "ShowWindow": "[W]::ShowWindow($p.MainWindowHandle, 9) | Out-Null",
  "SetFocus": "$el.SetFocus()",
  "Start-Process studiopro.exe": "Start-Process 'C:\\Program Files\\Mendix\\11.12.6\\modeler\\studiopro.exe' -ArgumentList $mpr",
  "Start-Process $StudioPro": "Start-Process $StudioPro -ArgumentList $a",
  "Stop-Process": "Stop-Process -Id $sp.Id -Force",
  "stop-process (lower case)": "stop-process -name studiopro",
  "taskkill": "& taskkill.exe /PID $id /T /F",
  ".Kill()": "$sp.Kill()",
  "a helper inside an if": "if ($x) { Press $b 'Enter' }",
  "a helper after =": "$r = Invoke-Menu $p 'File' 'Save'",
  "a helper after ;": "Start-Sleep 1; Click-At $p $el",
  "open-studio-pro.ps1 run unattended": "& (Join-Path $PSScriptRoot 'open-studio-pro.ps1') -Workspace $ws",
  // review round 1 (probe-check.mjs)
  "spps alias": "spps -Name studiopro",
  "kill alias": "kill -Name studiopro",
  "start alias": "start 'C:/PF/Mendix/11/modeler/studiopro.exe'",
  "saps alias": "saps $StudioPro",
  "Invoke-Item": "Invoke-Item $mpr",
  "ii alias": "ii $mpr",
  "studiopro.exe run directly": "& 'C:/PF/Mendix/11/modeler/studiopro.exe' $mpr",
  "return helper": "$ok = $true\nif ($ok) { return Press $b }",
  "helper after % {": "Get-X | % { Press $b 'Enter' }",
  "helper in an else": "if ($x) { $null } else { Press $b }",
  "helper in @( )": "$r = @(Invoke-Menu $p 'File')",
  "helper after -and (": "Test-X -and (Press $b)",
  "Set-VersionPort": ". (Join-Path $PSScriptRoot 'launch-core.ps1')\nSet-VersionPort '11' 7000",
  "the script's own driving function": "function Kill-It { Stop-Process -Name studiopro -Force }\nKill-It",
  "an own function calling a driving one": "function A { [W]::SetForegroundWindow($h) }\nfunction B { A }\n$x = B",
  "a backtick-escaped quote before a #": "$t = \"a`\"#\"; $p.CloseMainWindow()",
};
test("the rule's own check catches every form the old check missed, before the lock, and passes it after", () => {
  for (const [name, body] of Object.entries(FORMS)) {
    assert.ok(lockOrderProblems(UNLOCKED(body)).includes("drives Studio Pro before taking the input lock"), `${name}: caught before the lock`);
    assert.deepEqual(lockOrderProblems(LOCKED(body)), [], `${name}: passes once the lock comes first`);
  }
});

test("the rule's own check: a '#' or '<#' inside a string is not a comment, so the drive after it on the line is seen", () => {
  for (const body of ["$t = 'a # b'; $p.CloseMainWindow()", "$t = \"<#\"; $p.CloseMainWindow()\n# end #>", "$t = @'\n# not a comment\n'@; $p.CloseMainWindow()", "$t = \"$(if ($a) { '#' })\"; $p.CloseMainWindow()"]) {
    assert.ok(code(body).search(DRIVES) >= 0, body);
    assert.ok(lockOrderProblems(UNLOCKED(body)).length, body);
    assert.deepEqual(lockOrderProblems(LOCKED(body)), [], body);
  }
  // and real comments are still out: a mention isn't a use, and a commented-out lock doesn't count
  assert.equal(code("# $p.CloseMainWindow()\n<# Press $b #>\n").search(DRIVES), -1);
  const commented = scan("# Assert-UiInputLock\n$p.CloseMainWindow()\n");
  assert.equal(firstOutside(TAKES, commented), -1, "a commented-out Assert-UiInputLock doesn't count");
  assert.ok(commented.code.search(DRIVES) >= 0);
  assert.equal(code("[DllImport(\"user32.dll\")] public static extern void keybd_event(byte k);").search(DRIVES), -1, "a declaration sends nothing");
});

test("the rule's own check: a lock call inside a string, a here-string or a block that may not run doesn't count", () => {
  const drive = "$p.CloseMainWindow()";
  for (const fake of ["'Assert-UiInputLock'", "$s = @'\nAssert-UiInputLock\n'@", "$s = @\"\nAssert-UiInputLock\n\"@", "if ($false) {\n  Assert-UiInputLock\n}", "$sb = {\n  Assert-UiInputLock\n}"]) {
    const src = `. (Join-Path $PSScriptRoot 'input-lock.ps1')\n${fake}\ntry {\n${drive}\n} finally { Exit-UiInputLock }\n`;
    assert.ok(lockOrderProblems(src).includes("drives Studio Pro before taking the input lock"), fake);
  }
  // ui.ps1 loaded from inside a string doesn't take it either
  assert.ok(lockOrderProblems(`$s = @'\n. (Join-Path $PSScriptRoot 'ui.ps1')\n'@\ntry {\n${drive}\n} finally { Exit-UiInputLock }\n`).length);
});

// Review round 2 (review-twins2/sc m2): ways an unlisted file could drive Studio Pro that the scan now sees.
test("the scan sees an unlisted file's other ways to start or stop Studio Pro, in every scanned file type (review round 2)", () => {
  const js = {
    "importing open-on-start's launcher": 'import { LAUNCHER } from "../../../hooks/open-on-start.mjs";',
    "spawn of a studioPro variable": "export const b = (cfg, mpr) => spawn(cfg.studioPro, [mpr], { detached: true });",
    "spawn of a studiopro.exe path": 'export const c = (mpr) => spawn("C:/Program Files/Mendix/11.12.6/modeler/studiopro.exe", [mpr], { detached: true });',
    "process.kill": "export const d = (pid) => process.kill(pid);",
    "cmd /c start": 'export const e = (mpr) => spawn("cmd", ["/c", "start", "", mpr]);',
  };
  for (const [name, line] of Object.entries(js)) assert.ok(drivesAnywhere("skills/zz/scripts/a.mjs", line), name);
  const ps = {
    "[Diagnostics.Process]::Start": "[System.Diagnostics.Process]::Start('C:\\PF\\Mendix\\11\\modeler\\studiopro.exe', $mpr) | Out-Null",
    "Invoke-CimMethod Terminate": "Get-CimInstance Win32_Process -Filter \"Name='studiopro.exe'\" | Invoke-CimMethod -MethodName Terminate",
  };
  for (const [name, line] of Object.entries(ps)) {
    assert.ok(drivesAnywhere("skills/zz/scripts/b.ps1", line), name);
    assert.ok(lockOrderProblems(UNLOCKED(line)).length && !lockOrderProblems(LOCKED(line)).length, `${name}: before and after the lock`);
  }
  // the other scanned types
  assert.ok(SCANNED.test("c.psm1") && drivesAnywhere("skills/zz/scripts/c.psm1", "Stop-Process -Name studiopro -Force"));
  for (const f of Array.of("d.cmd", "e.bat", "f.vbs", "g.ts")) assert.ok(SCANNED.test(f), f);
  assert.ok(drivesAnywhere("x.cmd", "taskkill /IM studiopro.exe /F"));
  assert.ok(drivesAnywhere("x.ts", 'execFile("cmd.exe", ["/c", "start", "", mpr]);'));
  // not a drive: the signal-0 liveness check, and a child process's own kill()
  assert.equal(drivesAnywhere("x.mjs", "process.kill(pid, 0);\nchild.kill();\n"), false);
});

test("the rule's own check: a Node script that runs open-studio-pro.ps1 or hands PowerShell a drive must be listed", () => {
  assert.ok(drivesAnywhere("x.mjs", 'spawn("powershell", ["-NoProfile", "-File", path.join(HERE, "open-studio-pro.ps1"), "-Workspace", ws]);'));
  assert.ok(drivesAnywhere("x.mjs", 'const s = "$p = Get-Process -Id $id; $null = $p.CloseMainWindow()";'));
  assert.ok(drivesAnywhere("x.mjs", 'execFile("taskkill", ["/PID", String(pid), "/F"]);'));
  assert.equal(drivesAnywhere("x.mjs", "// runs open-studio-pro.ps1\nchild.kill();\nprocess.kill(pid, 0);\n"), false, "a whole-line comment and JavaScript's own kill() don't count");
});

// The probe: another agent (a windowless child process standing in for studio-agentic's driver) holds the mutex, and
// Assert-UiInputLock refuses; once it is gone, the next call takes it and holds it for this process.
test("Assert-UiInputLock refuses while another process holds the mutex, then takes it once free", { skip: !win, timeout: 180000 }, () => {
  const r = ps(`
$ErrorActionPreference = 'Stop'
. '${psq(LOCK)}'
$script:InputLockName = 'Global\\agentic-input-test-' + [guid]::NewGuid().ToString('N')
$script:InputLockRecordPath = Join-Path ([IO.Path]::GetTempPath()) ('agentic-input-test-' + [guid]::NewGuid().ToString('N') + '.lock')
$ready = Join-Path ([IO.Path]::GetTempPath()) ('agentic-input-ready-' + [guid]::NewGuid().ToString('N'))
$child = "\`$m = New-Object System.Threading.Mutex(\`$false, '$script:InputLockName'); \`$g = \`$m.WaitOne(0); [IO.File]::WriteAllText('$ready.tmp', [string]\`$g); Move-Item -LiteralPath '$ready.tmp' -Destination '$ready'; for (\`$i = 0; \`$i -lt 600 -and (Get-Process -Id $PID -ErrorAction SilentlyContinue); \`$i++) { Start-Sleep -Seconds 1 }"
$psi = New-Object System.Diagnostics.ProcessStartInfo 'powershell.exe'
$psi.Arguments = '-NoProfile -NonInteractive -EncodedCommand ' + [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($child))
$psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
# the stand-in ends with this script (it watches this process), and is stopped in the finally however the script ends (SPB-232)
$h = [System.Diagnostics.Process]::Start($psi)
try {
$until = (Get-Date).AddSeconds(120)
while (-not (Test-Path $ready) -and (Get-Date) -lt $until) { Start-Sleep -Milliseconds 50 }
$res = [ordered]@{ holderHeld = (Test-Path $ready) -and ((Get-Content $ready -Raw).Trim() -eq 'True') }
$res.whileHeld = try { Assert-UiInputLock; 'allowed' } catch { $_.Exception.Message }
$res.heldAfterRefusal = [bool]($global:AgenticUiInputLock -and $global:AgenticUiInputLock.Held)
$h.Kill(); $null = $h.WaitForExit(30000)
$res.afterFree = try { Assert-UiInputLock; 'allowed' } catch { $_.Exception.Message }
$res.suite = (Get-InputLockRecord $script:InputLockRecordPath).suite
$res.again = try { Assert-UiInputLock; 'allowed' } catch { $_.Exception.Message }
$res.otherThread = & { $ps = [powershell]::Create(); try { @($ps.AddScript('param($f, $l) . $f; (Test-InputLock $l).held').AddArgument('${psq(LOCK)}').AddArgument($global:AgenticUiInputLock).Invoke())[-1] } finally { $ps.Dispose() } }
Exit-UiInputLock
$res.releasedByExit = -not $global:AgenticUiInputLock.Held
$res.recordGone = -not (Test-Path $script:InputLockRecordPath)
$res.exitTwice = try { Exit-UiInputLock; 'quiet' } catch { $_.Exception.Message }
[pscustomobject]$res | ConvertTo-Json
} finally {
  if (-not $h.HasExited) { try { $h.Kill(); $null = $h.WaitForExit(30000) } catch {} }
  Remove-Item $ready, "$ready.tmp" -ErrorAction SilentlyContinue
}
`, 170000);
  assert.ok(r.json, r.err + r.out);
  assert.equal(r.json.holderHeld, true, "the stand-in holder took the mutex");
  assert.match(r.json.whileHeld, /^refused: another agent is using the mouse and keyboard on this machine.*input lock is held/);
  assert.equal(r.json.heldAfterRefusal, false);
  assert.equal(r.json.afterFree, "allowed");
  assert.equal(r.json.suite, "mendix-agentic");
  assert.equal(r.json.again, "allowed", "a second call in the same script reuses the lock");
  assert.equal(r.json.otherThread, false, "the lock is this thread's, not just any caller's");
  assert.equal(r.json.releasedByExit, true);
  assert.equal(r.json.recordGone, true);
  assert.equal(r.json.exitTwice, "quiet");
});

test("a failure that isn't another agent holding the lock is reported as itself", { skip: !win, timeout: 60000 }, () => {
  const r = ps(`
. '${psq(LOCK)}'
$script:InputLockName = ''
try { Assert-UiInputLock; 'allowed' } catch { $_.Exception.Message }
`);
  assert.match(r.out.trim(), /^refused: the input lock could not be taken; not acting\. no lock name$/);
  assert.doesNotMatch(r.out, /another agent/);
});

// A script that took the lock and ends normally, by exit N, or by an error releases it in its finally: the record is
// gone and the next taker doesn't see an abandoned mutex. Without the finally (the "control" case) it is abandoned.
test("an entry script's finally releases the lock however it ends, so the next Enter isn't Abandoned", { skip: !win, timeout: 180000 }, () => {
  const r = ps(`
. '${psq(LOCK)}'
$out = [ordered]@{}
foreach ($mode in 'normal', 'exit', 'throw', 'control') {
  $name = 'Global\\agentic-input-test-' + [guid]::NewGuid().ToString('N')
  $rec = Join-Path ([IO.Path]::GetTempPath()) ('agentic-input-test-' + [guid]::NewGuid().ToString('N') + '.lock')
  $body = switch ($mode) { 'normal' { "'done'" } 'exit' { 'exit 3' } 'throw' { "throw 'boom'" } 'control' { "'done'" } }
  $src = @"
\`$ErrorActionPreference = 'Stop'
. '${psq(LOCK)}'
\`$script:InputLockName = '$name'; \`$script:InputLockRecordPath = '$rec'
Assert-UiInputLock
"@ + $(if ($mode -eq 'control') { "\`n$body\`n" } else { "\`ntry {\`n$body\`n} finally { Exit-UiInputLock }\`n" })
  $watch = New-Object System.Threading.Mutex($false, $name)   # keeps the mutex alive, so an abandon would show
  $psi = New-Object System.Diagnostics.ProcessStartInfo 'powershell.exe'
  $psi.Arguments = '-NoProfile -NonInteractive -EncodedCommand ' + [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($src))
  $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true; $psi.RedirectStandardError = $true; $psi.RedirectStandardOutput = $true
  $p = [System.Diagnostics.Process]::Start($psi); $null = $p.StandardOutput.ReadToEnd(); $null = $p.StandardError.ReadToEnd(); $null = $p.WaitForExit(60000)
  $l = Enter-InputLock -Name $name -RecordPath $null
  $out[$mode] = "exit=$($p.ExitCode) abandoned=$($l.Abandoned) record=$(Test-Path $rec)"
  Exit-InputLock $l; $watch.Dispose(); Remove-Item $rec -ErrorAction SilentlyContinue
}
[pscustomobject]$out | ConvertTo-Json
`);
  assert.ok(r.json, r.err + r.out);
  assert.equal(r.json.normal, "exit=0 abandoned=False record=False");
  assert.equal(r.json.exit, "exit=3 abandoned=False record=False");
  assert.equal(r.json.throw, "exit=1 abandoned=False record=False");
  assert.equal(r.json.control, "exit=0 abandoned=True record=True", "without the finally the mutex is abandoned (the false alarm)");
});

test("the order check judges the main body: a helper defined above it may drive Studio Pro, a lock inside one doesn't count", () => {
  const ok = blankFunctions(code("function Go($p) { Invoke-Menu $p 'Run' 'Stop' }\n. (Join-Path $PSScriptRoot 'ui.ps1')\ntry {\nGo $p\n} finally { Exit-UiInputLock }\n"));
  assert.ok(ok.search(DRIVES) < 0 && ok.search(LOADS_LIB) > 0, "the helper's Invoke-Menu isn't the first drive");
  const bad = blankFunctions(code("function Take { Assert-UiInputLock }\n$p.CloseMainWindow()\n"));
  assert.equal(bad.search(TAKES), -1, "Assert-UiInputLock inside a function isn't taking the lock");
  assert.ok(bad.search(DRIVES) >= 0);
});

// revive.mjs's close step (Close-AnsweringSave, then taskkill /T /F) holds the lock. The target here is a windowless
// node process this test starts, never a Studio Pro.
const REVIVE = path.join(ROOT, "skills", "open-studio-pro", "scripts", "revive.mjs");
const loadRevive = () => import(pathToFileURL(REVIVE).href);
const dummy = () => spawn(process.execPath, ["-e", "setTimeout(() => {}, 120000)"], { windowsHide: true, stdio: "ignore" });
const isAlive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

test("revive's close step takes the lock before it closes or kills anything and releases it after", async () => {
  const { closeScript } = await loadRevive();
  const s = closeScript(4242);
  const take = s.indexOf("Assert-UiInputLock"), close = s.indexOf("Close-AnsweringSave $p"), kill = s.indexOf("taskkill");
  assert.ok(take > 0 && take < close && close < kill, "lock, then close, then force-stop");
  assert.match(s, /\} finally \{ Exit-UiInputLock \}$/);
  assert.match(s, /\. '[^']*autonomous\\scripts\\input-lock\.ps1'/);
});

test("revive's close step doubles every quote PowerShell ends a '...' string at, curly ones included (review round 1)", { skip: !win, timeout: 60000 }, async () => {
  const { closeScript } = await loadRevive();
  const s = closeScript(4242, { lockName: "x'y‘z’w‚v‛u" });
  const line = s.split("\n").find((l) => l.startsWith("$script:InputLockName"));
  assert.equal(line, "$script:InputLockName = 'x''y‘‘z’’w‚‚v‛‛u'");
  // and PowerShell reads it back as the one string it was
  // a folder of its own per run, so two runs at once never share the probe file (SPB-238)
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mx-q-probe-"));
  const probe = path.join(dir, "probe.txt");
  try {
    // every quote PowerShell ends a '...' string at is doubled in the path too, curly ones included
    const r = ps(`${line.replace("$script:InputLockName", "$v")}\n[IO.File]::WriteAllText('${probe.replace(/['‘’‚‛]/g, "$&$&")}', $v)`);
    assert.equal(r.code, 0, r.err);
    assert.equal(fs.readFileSync(probe, "utf8"), "x'y‘z’w‚v‛u");
  } finally { removeTemp(dir); }
});

test("revive's close step: input lock held by another agent -> nothing is closed", { skip: !win, timeout: 240000 }, async () => {
  const { closeStudioPro } = await loadRevive();
  const name = `Global\\agentic-input-test-${crypto.randomUUID().replace(/-/g, "")}`;
  const ready = path.join(os.tmpdir(), `agentic-input-ready-${crypto.randomUUID()}`);
  const holder = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
    `$m = New-Object System.Threading.Mutex($false, '${name}'); $g = $m.WaitOne(0); [IO.File]::WriteAllText('${ready}.tmp', [string]$g); Move-Item -LiteralPath '${ready}.tmp' -Destination '${ready}'; for ($i = 0; $i -lt 600 -and (Get-Process -Id ${process.pid} -ErrorAction SilentlyContinue); $i++) { Start-Sleep -Seconds 1 }`], { windowsHide: true, stdio: "ignore" });
  const target = dummy();
  try {
    // written beside it and renamed into place, so it is never read empty (SPB-232); up to 2 minutes for PowerShell to start
    for (let i = 0; i < 1200 && !fs.existsSync(ready); i++) await new Promise((r) => setTimeout(r, 100));
    assert.ok(fs.existsSync(ready), "the stand-in agent never said whether it holds the lock (PowerShell didn't start in 2 minutes)");
    assert.equal(fs.readFileSync(ready, "utf8").trim(), "True", "the stand-in agent holds the lock");
    const said = [];
    const ok = await closeStudioPro(target.pid, (m) => said.push(m), { lockName: name, waitSeconds: 2 });
    assert.equal(ok, false);
    assert.match(said.join("\n"), /not closing studiopro pid \d+: input lock held by another agent/);
    assert.equal(isAlive(target.pid), true, "the target was left alone");
  } finally { holder.kill(); target.kill(); fs.rmSync(ready, { force: true }); }
});

test("revive's close step: lock free -> it goes ahead, leaves a program whose windows were never seen, and releases the lock", { skip: !win, timeout: 120000 }, async () => {
  const { closeStudioPro } = await loadRevive();
  const name = `Global\\agentic-input-test-${crypto.randomUUID().replace(/-/g, "")}`;
  const target = dummy();
  try {
    const said = [];
    const ok = await closeStudioPro(target.pid, (m) => said.push(m), { lockName: name, waitSeconds: 2 });
    assert.equal(ok, false, said.join("\n"));
    assert.match(said.join("\n"), /didn't close: no window of it can be seen from here/); assert.equal(isAlive(target.pid), true, "no window says nothing about it");
    const r = ps(`$m = New-Object System.Threading.Mutex($false, '${name}'); try { $g = $m.WaitOne(0); if ($g) { $m.ReleaseMutex() }; "free=$g" } catch [System.Threading.AbandonedMutexException] { 'abandoned' }`);
    assert.equal(r.out.trim(), "free=True", "released, not left held or abandoned");
  } finally { target.kill(); }
});
