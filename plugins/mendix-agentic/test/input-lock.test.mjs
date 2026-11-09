// SPB-255: the Studio Pro UI scripts take the machine-wide input lock (the named mutex Global\agentic-input, shared
// with studio-agentic SAG-041) before they drive Studio Pro in any way (UI Automation, keys, clicks, launch, close),
// refuse while another agent holds it, and release it however they end.
// Nothing here opens Studio Pro, runs a UI script or sends input: the behaviour is probed on input-lock.ps1 alone with
// test mutex names (Global\agentic-input-test-<guid>), and the scripts' wiring is checked by reading them.
// Windows only (PowerShell 5.1).
//
// The static check (SPB-258, from studio-agentic SAG-139) reads every .ps1, .mjs, .js and .cjs file in the plugin
// (test/ and node_modules/ aside) for the ways a script drives Studio Pro (DRIVE_FORMS below): UI Automation, keys
// (SendKeys Send and SendWait, SendInput, keybd_event), clicks, focus (SetForegroundWindow, ShowWindow, SetFocus),
// window messages (PostMessage, SendMessage, WM_CLOSE), close and kill (CloseMainWindow, Stop-Process, taskkill,
// .Kill()), Start-Process of Studio Pro, the suite's UI helpers wherever a command can start, and running the unlocked
// launcher open-studio-pro.ps1. Every file that matches must be listed in REGISTRY with how it stays safe, and each
// listing is checked. PowerShell is read with a scanner that knows strings, comments and here-strings, so a '#' in a
// string is not a comment, and a lock call inside a string or an indented block doesn't count.
// It is still a text check, not a parser. Known limits (what it still misses):
//   - a drive spelled at run time: Invoke-Expression, or & $cmd on a name built from parts; a user32 or UI Automation
//     call the forms don't list, or one reached through reflection or COM; Python (the plugin's .py files read models
//     and drive no UI);
//   - a block whose body isn't indented (`if ($false) {` with Assert-UiInputLock at the start of the next line), or an
//     Assert-UiInputLock after an unconditional exit, still counts as taking the lock;
//   - Start-Process of Studio Pro through a variable with no "studio" on that line (Stop-Process, taskkill and
//     .Kill() always count);
//   - in JavaScript, only whole-line comments are left out (a file whose trailing comment mentions a form has to be
//     listed), order inside a Node script isn't judged, and its PowerShell text is checked only where REGISTRY names
//     the function that builds it.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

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

// ---- The static check (SPB-258) ------------------------------------------------------------------------------------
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
  /\bStart-Process\b[^\n]*studio/, // starting Studio Pro (another program started isn't driving Studio Pro)
  /\bStop-Process\b|\btaskkill\b|\.Kill\s*\(/, // any kill: one aimed at something else is listed as such below
  /\bStart-AppInStudioPro\b/,
  // the suite's UI helpers, wherever a command can start: a line, after ; { ( | or =
  /(?:^|[;{(|=])[ \t]*(?:Invoke-Menu|Press|Set-Text|Click-At|Click-El|Assert-Front)\b/,
  // open-studio-pro.ps1 doesn't take the lock (Josh runs it at the keyboard), so running it unattended is driving
  /\bopen-studio-pro\.ps1\b/,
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
function lockOrderProblems(src) {
  const full = scan(src);
  const body = blankFunctions(full);
  const sc = { code: body, inStr: full.inStr };
  const drives = body.search(DRIVES), lib = firstOutside(LOADS_LIB, sc), own = firstOutside(TAKES, sc);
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
function drivesAnywhere(rel, text) {
  if (rel.endsWith(".ps1")) return code(text).search(DRIVES) >= 0;
  const js = text.split("\n").filter((l) => !/^\s*(?:\/\/|\/\*|\*)/.test(l)).join("\n").replace(/\.kill\s*\(/g, "");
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

// ---- Every file in the plugin that drives Studio Pro is listed here, with how it is kept safe (SPB-258) -------------
// The check scans every .ps1, .mjs, .js and .cjs file in the plugin (test/ and node_modules/ aside) for the forms in
// DRIVE_FORMS. A file that matches must be listed here, and each listing is checked:
//   entry      a PowerShell script that takes the lock itself: lockOrderProblems() finds nothing
//   locks-on-load  ui.ps1 / run-app-ui.ps1: take the lock as they load (their own test above)
//   library    defines functions only: its main body drives nothing; whoever calls its functions takes the lock
//   node-entry a Node script that runs open-studio-pro.ps1 (or PowerShell text that drives Studio Pro): it runs the
//              launcher only through locked-launch.mjs (lockedLaunchArgs(<the launcher's variable>); "-File" only
//              for its -WhatIf dry run, which writes and starts nothing),
//              and every PowerShell text it builds passes lockOrderProblems()
//   keyboard   run by Josh at the keyboard, so it takes no lock by design (SPB-255): nothing unattended may run it
//              except through locked-launch.mjs (the node-entry rule)
//   not-studio-pro  matches only because it stops a process that isn't Studio Pro; `proof` must be in its text
// A listed file that no longer matches fails too, so the list can't go stale.
const AUTO = "skills/autonomous/scripts/";
const OSP = "skills/open-studio-pro/scripts/";
const REGISTRY = {
  [`${AUTO}close-app.ps1`]: { kind: "entry" },
  [`${AUTO}convert-ui.ps1`]: { kind: "entry" },
  [`${AUTO}open-app.ps1`]: { kind: "entry" },
  [`${AUTO}private-value.ps1`]: { kind: "entry" },
  [`${AUTO}run-app.ps1`]: { kind: "entry" },
  [`${AUTO}sp-commit.ps1`]: { kind: "entry" },
  [`${AUTO}sp-merge.ps1`]: { kind: "entry" },
  [`${AUTO}ui.ps1`]: { kind: "locks-on-load" },
  [`${AUTO}run-app-ui.ps1`]: { kind: "locks-on-load" },
  [`${OSP}launch-core.ps1`]: { kind: "library" },
  [`${OSP}open-studio-pro.ps1`]: { kind: "keyboard" },
  "hooks/open-on-start.mjs": {
    kind: "node-entry", launcher: "LAUNCHER",
    scripts: async () => { const m = await import(pathToFileURL(path.join(ROOT, OSP, "locked-launch.mjs")).href); return Array.of(m.lockedLaunchScript(path.join(ROOT, OSP, "open-studio-pro.ps1"), "C:\\ws")); },
  },
  [`${OSP}revive.mjs`]: {
    kind: "node-entry", launcher: "OPEN",
    scripts: async () => {
      const m = await import(pathToFileURL(path.join(ROOT, OSP, "locked-launch.mjs")).href);
      const r = await import(pathToFileURL(path.join(ROOT, OSP, "revive.mjs")).href);
      return Array.of(r.closeScript(4242), m.lockedLaunchScript(path.join(ROOT, OSP, "open-studio-pro.ps1"), "C:\\ws"));
    },
  },
  // stops the hands-off session's own leftover processes; Studio Pro is kept (Leftovers marks it 'Studio Pro')
  [`${AUTO}session.ps1`]: { kind: "not-studio-pro", proof: "if ($p.Name -eq 'studiopro.exe') { return 'Studio Pro' }" },
  // taskkill on the screen demo's own child process tree
  "skills/screen-demo/scripts/lib/env.mjs": { kind: "not-studio-pro", proof: 'spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"]' },
  // taskkill on the upgrade's own `claude plugin` child at its timeout
  "skills/upgrade-suite/scripts/upgrade.mjs": { kind: "not-studio-pro", proof: 'spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"]' },
};
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) =>
  e.name === "node_modules" || (d === ROOT && e.name === "test") ? [] : e.isDirectory() ? walk(path.join(d, e.name)) : Array.of(path.join(d, e.name)));
const readRel = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8").replace(/\r\n/g, "\n");

test("every file in the plugin that drives Studio Pro is listed, and each listing holds (SPB-258)", async () => {
  const found = walk(ROOT).map((f) => path.relative(ROOT, f).replace(/\\/g, "/")).filter((rel) => /\.(ps1|mjs|js|cjs)$/.test(rel))
    .filter((rel) => drivesAnywhere(rel, readRel(rel)));
  const unlisted = found.filter((rel) => !REGISTRY[rel]);
  assert.deepEqual(unlisted, [], `these drive Studio Pro and aren't listed in REGISTRY (take the input lock, then list them): ${unlisted.join(", ")}`);
  const stale = Object.keys(REGISTRY).filter((rel) => !found.includes(rel));
  assert.deepEqual(stale, [], `listed in REGISTRY but no longer drive Studio Pro (or were renamed): ${stale.join(", ")}`);
  for (const [rel, entry] of Object.entries(REGISTRY)) {
    const text = readRel(rel);
    if (entry.kind === "entry") assert.deepEqual(lockOrderProblems(text), [], rel);
    else if (entry.kind === "library") assert.equal(blankFunctions(scan(text)).search(DRIVES), -1, `${rel}: a library's main body drives nothing`);
    else if (entry.kind === "locks-on-load") assert.ok(LIBS.includes(path.basename(rel)), rel);
    else if (entry.kind === "keyboard") assert.doesNotMatch(text, /Assert-UiInputLock|Enter-InputLock/, `${rel}: Josh's own run is unchanged`);
    else if (entry.kind === "not-studio-pro") assert.ok(text.includes(entry.proof), `${rel}: ${entry.proof}`);
    else if (entry.kind === "node-entry") {
      assert.match(text, new RegExp(`lockedLaunchArgs\\(${entry.launcher}\\b`), `${rel} runs ${entry.launcher} through lockedLaunchArgs`);
      // -File runs it without the lock: only its dry run (-WhatIf: every check read-only, nothing written or started)
      const unlocked = text.split("\n").filter((l) => new RegExp(`"-File",\\s*${entry.launcher}\\b`).test(l) && !/"-WhatIf"/.test(l));
      assert.deepEqual(unlocked, [], `${rel} runs ${entry.launcher} with -File (no lock) other than as a -WhatIf dry run`);
      for (const s of await entry.scripts()) assert.deepEqual(lockOrderProblems(s), [], `${rel}: ${s}`);
    } else assert.fail(`${rel}: unknown kind ${entry.kind}`);
  }
  for (const f of ["convert-ui.ps1", "private-value.ps1", "sp-commit.ps1", "sp-merge.ps1", "run-app.ps1", "open-app.ps1", "close-app.ps1"]) {
    assert.ok(found.includes(`${AUTO}${f}`), `${f} was found and checked`);
  }
});

// The rule's own check, one case per form the old check missed (its "Known limits" list before SPB-258): each sample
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
};
test("the rule's own check catches every form the old check missed, before the lock, and passes it after (SPB-258)", () => {
  for (const [name, body] of Object.entries(FORMS)) {
    assert.ok(code(body).search(DRIVES) >= 0, `${name}: recognised as driving Studio Pro`);
    assert.ok(lockOrderProblems(UNLOCKED(body)).includes("drives Studio Pro before taking the input lock"), `${name}: caught before the lock`);
    assert.deepEqual(lockOrderProblems(LOCKED(body)), [], `${name}: passes once the lock comes first`);
  }
});

test("the rule's own check: a '#' or '<#' inside a string is not a comment, so the drive after it on the line is seen (SPB-258)", () => {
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

test("the rule's own check: a lock call inside a string, a here-string or a block that may not run doesn't count (SPB-258)", () => {
  const drive = "$p.CloseMainWindow()";
  for (const fake of ["'Assert-UiInputLock'", "$s = @'\nAssert-UiInputLock\n'@", "$s = @\"\nAssert-UiInputLock\n\"@", "if ($false) {\n  Assert-UiInputLock\n}", "$sb = {\n  Assert-UiInputLock\n}"]) {
    const src = `. (Join-Path $PSScriptRoot 'input-lock.ps1')\n${fake}\ntry {\n${drive}\n} finally { Exit-UiInputLock }\n`;
    assert.ok(lockOrderProblems(src).includes("drives Studio Pro before taking the input lock"), fake);
  }
  // ui.ps1 loaded from inside a string doesn't take it either
  assert.ok(lockOrderProblems(`$s = @'\n. (Join-Path $PSScriptRoot 'ui.ps1')\n'@\ntry {\n${drive}\n} finally { Exit-UiInputLock }\n`).length);
});

test("the rule's own check: a Node script that runs open-studio-pro.ps1 or hands PowerShell a drive must be listed (SPB-258)", () => {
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
$child = "\`$m = New-Object System.Threading.Mutex(\`$false, '$script:InputLockName'); \`$g = \`$m.WaitOne(0); [IO.File]::WriteAllText('$ready', [string]\`$g); Start-Sleep -Seconds 60"
$psi = New-Object System.Diagnostics.ProcessStartInfo 'powershell.exe'
$psi.Arguments = '-NoProfile -NonInteractive -EncodedCommand ' + [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($child))
$psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
$h = [System.Diagnostics.Process]::Start($psi)
$until = (Get-Date).AddSeconds(90)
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
Remove-Item $ready -ErrorAction SilentlyContinue
[pscustomobject]$res | ConvertTo-Json
`);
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

// revive.mjs's close step (CloseMainWindow, then taskkill /T /F) holds the lock. The target here is a windowless
// node process this test starts, never a Studio Pro.
const REVIVE = path.join(ROOT, "skills", "open-studio-pro", "scripts", "revive.mjs");
const loadRevive = () => import(pathToFileURL(REVIVE).href);
const dummy = () => spawn(process.execPath, ["-e", "setTimeout(() => {}, 120000)"], { windowsHide: true, stdio: "ignore" });
const isAlive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

test("revive's close step takes the lock before it closes or kills anything and releases it after", async () => {
  const { closeScript } = await loadRevive();
  const s = closeScript(4242);
  const take = s.indexOf("Assert-UiInputLock"), close = s.indexOf("CloseMainWindow"), kill = s.indexOf("taskkill");
  assert.ok(take > 0 && take < close && close < kill, "lock, then close, then force-stop");
  assert.match(s, /\} finally \{ Exit-UiInputLock \}$/);
  assert.match(s, /\. '[^']*autonomous\\scripts\\input-lock\.ps1'/);
});

test("revive's close step: input lock held by another agent -> nothing is closed", { skip: !win, timeout: 120000 }, async () => {
  const { closeStudioPro } = await loadRevive();
  const name = `Global\\agentic-input-test-${crypto.randomUUID().replace(/-/g, "")}`;
  const ready = path.join(os.tmpdir(), `agentic-input-ready-${crypto.randomUUID()}`);
  const holder = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
    `$m = New-Object System.Threading.Mutex($false, '${name}'); $g = $m.WaitOne(0); [IO.File]::WriteAllText('${ready}', [string]$g); Start-Sleep -Seconds 60`], { windowsHide: true, stdio: "ignore" });
  const target = dummy();
  try {
    for (let i = 0; i < 600 && !fs.existsSync(ready); i++) await new Promise((r) => setTimeout(r, 100));
    assert.equal(fs.readFileSync(ready, "utf8").trim(), "True", "the stand-in agent holds the lock");
    const said = [];
    const ok = await closeStudioPro(target.pid, (m) => said.push(m), { lockName: name, waitSeconds: 2 });
    assert.equal(ok, false);
    assert.match(said.join("\n"), /not closing studiopro pid \d+: input lock held by another agent/);
    assert.equal(isAlive(target.pid), true, "the target was left alone");
  } finally { holder.kill(); target.kill(); fs.rmSync(ready, { force: true }); }
});

test("revive's close step: lock free -> it closes (here force-stops) the target and releases the lock", { skip: !win, timeout: 120000 }, async () => {
  const { closeStudioPro } = await loadRevive();
  const name = `Global\\agentic-input-test-${crypto.randomUUID().replace(/-/g, "")}`;
  const target = dummy();
  try {
    const said = [];
    const ok = await closeStudioPro(target.pid, (m) => said.push(m), { lockName: name, waitSeconds: 2 });
    assert.equal(ok, true, said.join("\n"));
    assert.match(said.join("\n"), /force-stopped: studiopro pid \d+/);
    const r = ps(`$m = New-Object System.Threading.Mutex($false, '${name}'); try { $g = $m.WaitOne(0); if ($g) { $m.ReleaseMutex() }; "free=$g" } catch [System.Threading.AbandonedMutexException] { 'abandoned' }`);
    assert.equal(r.out.trim(), "free=True", "released, not left held or abandoned");
  } finally { target.kill(); }
});
