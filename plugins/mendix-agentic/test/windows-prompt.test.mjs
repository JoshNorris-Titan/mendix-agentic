// SPB-273: a Windows question on the screen stopped the suite driving Studio Pro, and run-app.ps1 said nothing about it.
// Nothing here opens Studio Pro, raises a question or presses anything: scripts run from a copy with stand-ins.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkPrompt, promptAtStart, SCRIPT } from "../lib/windows-prompt.mjs";
import { promptLines } from "../skills/studio-pro-authoring/scripts/workspace-doctor.mjs";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const AUTO = path.join(PLUGIN, "skills", "autonomous", "scripts");
const skip = process.platform !== "win32";
const read = (f) => fs.readFileSync(path.join(AUTO, f), "utf8").replace(/\r\n/g, "\n");
const temp = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "win-prompt-")); t.after(() => fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })); return d; };
const BASE = ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass"];
const run = (args, env = {}) => spawnSync("powershell.exe", [...BASE, ...args], { encoding: "utf8", timeout: 60000, windowsHide: true, env: { ...process.env, ...env } });
const runAsync = (args) => new Promise((done) => {
  const p = spawn("powershell.exe", [...BASE, ...args], { windowsHide: true });
  let stdout = "", stderr = "";
  p.stdout.on("data", (d) => { stdout += d; }); p.stderr.on("data", (d) => { stderr += d; });
  p.on("close", (status) => done({ status, stdout, stderr }));
});
const JAVA = "C:\\Program Files\\Eclipse Adoptium\\jdk-21\\bin\\javaw.exe";
// a question on show, as Get-WindowsPrompt gives it
const question = (program) => `function Get-WindowsPrompt { [pscustomobject]@{ Handle = 1; Id = 1; Title = 'Windows Security'; Left = 0; Top = 0; Right = 10; Bottom = 10; Dpi = 96; Program = ${program ? `'${program}'` : "$null"} } }\nfunction Save-PromptShot { 'C:\\shot.png' }`;
function copy(t, extra = "") {
  const d = temp(t);
  fs.cpSync(AUTO, d, { recursive: true });
  fs.appendFileSync(path.join(d, "input-lock.ps1"), "\nfunction Assert-UiInputLock { }\nfunction Exit-UiInputLock { }\n");
  fs.appendFileSync(path.join(d, "windows-prompt-core.ps1"), `\n${extra}\n`);
  fs.writeFileSync(path.join(d, "App.mpr"), "x");
  return d;
}

// run-app.ps1 itself, with a stand-in Studio Pro whose Run menu behaves as each case says
function runApp(t, body, core = "") {
  const d = copy(t, core);
  fs.writeFileSync(path.join(d, "App.mpr.lock"), '{"ProcessId": 4242}');
  fs.writeFileSync(path.join(d, "config.ps1"), `
    function Get-AutoConfig { [pscustomobject]@{ app = 'App'; workspace = '${d}'; apps = [pscustomobject]@{ App = [pscustomobject]@{ mpr = '${path.join(d, "App.mpr")}' } } } }
    function Get-Process { [pscustomobject]@{ Id = 4242; ProcessName = 'studiopro'; SessionId = 1; MainWindowHandle = $AE::RootElement.Current.NativeWindowHandle } }
    function Get-NetTCPConnection { }
    function Get-DesktopState { 'ok' }
    function Get-ProgramsThatAsk { }
    function Assert-Front($p) { }
    function Close-Menu { }
    function New-Pattern($expand) { $o = New-Object psobject; $o | Add-Member ScriptMethod Expand $expand; $o }
    function Find-TopMenu { $m = New-Object psobject; $m | Add-Member ScriptMethod GetCurrentPattern { $script:pattern }; $m }
    $script:pattern = New-Pattern { }
    function Late { throw (New-Object TimeoutException('Studio Pro did not answer (0x80131505)')) }
    ${body}`);
  return d;
}
const CASES = {
  "another window keeps the front": ["function Assert-Front($p) { throw 'not in the foreground (in front: notepad)' }", /couldn't bring Studio Pro to the front: .*notepad/],
  "no Run menu": ["function Find-TopMenu { }", /Run menu not found/],
  "the menu search times out": ["function Find-TopMenu { Late }", /did not answer/],
  "opening the menu times out": ["$script:pattern = New-Pattern { Late }", /didn't answer UI Automation while opening the Run menu/],
  "the search for Stop times out": ["function Find-Uia { Late }", /did not answer/],
  "the menu never opened": ["function Find-Uia { }; function Read-Uia { 'Collapsed' }", /the Run menu didn't open/],
  "no Stop item": ["function Find-Uia { }; function Read-Uia { 'Expanded' }", /Run > Stop not found/],
  "reading Stop times out": ["function Find-Uia { 'stop' }; function Read-Uia { Late }", /did not answer/],
};
test("run-app.ps1: every failure while looking at Run > Stop is one FAILED line, for start and stop", { skip }, async (t) => {
  await Promise.all(Object.entries(CASES).map(async ([name, [body, want]]) => {
    const d = runApp(t, body);
    for (const action of ["start", "stop"]) {
      const r = await runAsync(["-File", path.join(d, "run-app.ps1"), "-Action", action, "-Port", "18099"]);
      const out = r.stdout.trim().split(/\r?\n/);
      assert.equal(r.status, 1, `${name}, ${action}: ${r.stdout}${r.stderr}`);
      assert.equal(out.length, 1, `${name}, ${action}: ${r.stdout}`);
      assert.match(out[0], /^FAILED: /, `${name}, ${action}`);
      assert.match(out[0], want, `${name}, ${action}`);
    }
  }));
});
test("run-app.ps1 with a Windows question on show names it, for start and stop", { skip }, async (t) => {
  // the script's own Assert-Front, so the reason comes from where it does in use
  const real = read("run-app-ui.ps1").match(/^function Assert-Front\(\$p\) \{[\s\S]*?\n\}\n/m)[0];
  const d = runApp(t, `function Get-ForegroundPid { 1 }\nfunction Assert-DesktopUsable { }\n${real.replace(/^.*keybd_event.*$/gm, "").replace(/\[W\]::SetForegroundWindow\([^)]*\) \| Out-Null;/, "").replace(/^.*IsIconic.*$/m, "")}`, question(JAVA));
  for (const action of ["start", "stop"]) {
    const r = await runAsync(["-File", path.join(d, "run-app.ps1"), "-Action", action, "-Port", "18099"]);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout.trim(), /^FAILED: [^\r\n]*BLOCKED-BY-PROMPT: [^\r\n]*Windows Security[^\r\n]*PickerHost[^\r\n]*javaw\.exe[^\r\n]*allow-windows-prompt\.ps1[^\r\n]*shot\.png$/);
  }
});

test("both Assert-Fronts name the window that kept the front", { skip }, () => {
  for (const f of ["ui.ps1", "run-app-ui.ps1"]) assert.match(read(f), /if \(\$fg(Pid)? -ne \$p\.Id\) \{ throw \(Get-NotInFrontReason 'Studio Pro[^']*'\) \}/, f);
  const r = run(["-Command", `. '${path.join(AUTO, "windows-prompt-core.ps1")}'; function Get-WindowsPrompt { }; Get-NotInFrontReason 'Studio Pro'`]);
  assert.match(r.stdout.trim(), /^Studio Pro is not in the foreground; not acting \((in front: .+, window '.*', class .+|no window is in front)\)$/s, r.stderr);
});

test("which program a question is about, and which ones Claude may allow", { skip }, () => {
  const r = run(["-Command", `. '${path.join(AUTO, "windows-prompt-core.ps1")}'
    $t = [datetime]'2026-12-22 16:12:14'
    function E($s, $p) { [pscustomobject]@{ At = $t.AddSeconds($s); Program = $p } }
    $o = [ordered]@{
      own = Select-PromptProgram $t @((E 0.3 'C:\\a\\Java.exe'), (E 0.3 'c:\\a\\java.exe'), (E 7 'C:\\b\\node.exe'))
      two = "$(Select-PromptProgram $t @((E 0.3 'C:\\a\\java.exe'), (E 1 'C:\\b\\node.exe')))"
      none = "$(Select-PromptProgram $t @((E -30 'C:\\a\\java.exe')))"
      noStart = "$(Select-PromptProgram $null @((E 0 'C:\\a\\java.exe')))"
      allowed = @("$env:ProgramFiles\\Java\\bin\\java.exe", "$env:ProgramFiles\\Java\\bin\\JAVAW.exe".ToLower(), "$env:ProgramFiles\\nodejs\\node.exe" | ForEach-Object { Test-PromptAllowed $_ })
      refused = @('', "$env:ProgramFiles\\x\\other.exe", 'C:\\Users\\me\\node.exe', "$env:ProgramFiles\\..\\Users\\me\\java.exe", "$env:ProgramFiles-x\\java.exe" | ForEach-Object { Test-PromptAllowed $_ })
    }; $o | ConvertTo-Json`]);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { own: "c:\\a\\java.exe", two: "", none: "", noStart: "", allowed: [true, true, true], refused: [false, false, false, false, false] });
});

test("what Windows does about a program, from its firewall rules", { skip }, () => {
  const rule = (o) => `v2.10|Action=${o.a ?? "Allow"}|Active=${o.on ?? "TRUE"}|Dir=${o.d ?? "In"}|${o.p ? `Protocol=${o.p}|` : ""}${o.prof === null ? "" : `Profile=${o.prof ?? "Private"}|`}${o.x ?? ""}App=c:\\pf\\JAVA.exe|Name=n|`;
  const cases = { none: [], allow: [{ p: 6 }], every: [{ prof: null }], block: [{ p: 6 }, { a: "Block", p: 6 }], off: [{ on: "FALSE" }], out: [{ d: "Out" }], udp: [{ p: 17 }], public: [{ prof: "Public" }], onePort: [{ p: 6, x: "LPort=80|" }] };
  const r = run(["-Command", `. '${path.join(AUTO, "windows-prompt-core.ps1")}'
    $o = [ordered]@{}
    ${Object.entries(cases).map(([k, v]) => `$o.${k} = Get-ProgramState 'C:\\pf\\java.exe' @(${v.map((x) => `(ConvertFrom-FirewallRule 'r' '${rule(x)}')`).join(", ")})`).join("\n")}
    $o | ConvertTo-Json`]);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { none: "asks", allow: "allowed", every: "allowed", block: "blocked", off: "asks", out: "asks", udp: "asks", public: "asks", onePort: "asks" });
});

test("windows-prompt.ps1: check exits 1 on a question; allow-windows-prompt.ps1 refuses any program but Java or Node; set-up only what rules lists", { skip }, (t) => {
  const other = copy(t, question("C:\\Program Files\\Game\\game.exe"));
  const go = (d, ...a) => run(a[0] === "allow" ? ["-File", path.join(d, "allow-windows-prompt.ps1")] : ["-File", path.join(d, "windows-prompt.ps1"), "-Action", ...a]);
  const c = go(other, "check");
  assert.equal(c.status, 1, c.stderr);
  assert.match(c.stdout, /^BLOCKED-BY-PROMPT: [^\r\n]*game\.exe[^\r\n]*Only Josh can answer it/);
  const a = go(other, "allow");
  assert.equal(a.status, 1);
  assert.match(a.stdout.trim(), /^FAILED: BLOCKED-BY-PROMPT: [^\r\n]*Only Josh can answer it[^\r\n]*$/);
  const unread = go(copy(t, question(null)), "allow");
  assert.match(unread.stdout, /^FAILED: BLOCKED-BY-PROMPT: [^\r\n]*couldn't be read[^\r\n]*Only Josh/);
  // Java, but the question on show is no longer that one: nothing is pressed
  assert.match(go(copy(t, question(JAVA)), "allow").stdout, /^FAILED: the question changed or something is over it; nothing was pressed/);
  const none = copy(t, "function Get-WindowsPrompt { }\nfunction Get-AppPrograms { 'C:\\pf\\java.exe' }\nfunction Get-ProgramRules { }");
  const ok = go(none, "check");
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /^clear: [\s\S]*note: Windows will ask about 1 installed[^\r\n]*java\.exe/);
  assert.match(go(none, "rules").stdout, /asks\s+C:\\pf\\java\.exe[\s\S]*-Action set-up -Programs 'C:\\pf\\java\.exe'/);
  const s = go(none, "set-up", "-Programs", "C:\\pf\\evil.exe");
  assert.equal(s.status, 1);
  assert.match(s.stdout, /^FAILED: C:\\pf\\evil\.exe isn't one of/);
});

test("a commit, pull or push doesn't start with a question on show; abort is still tried; vc.mjs passes it on", { skip }, (t) => {
  const d = copy(t, question(JAVA));
  fs.appendFileSync(path.join(d, "desktop-state.ps1"), "\nfunction Get-DesktopState([int]$s) { 'ok' }\n");
  fs.appendFileSync(path.join(d, "ui.ps1"), "\nfunction Get-MprStudioPro($m) { Get-Process -Id $PID }\nfunction Get-AppStudioPro($a) { Get-Process -Id $PID }\nfunction Get-Dialogs($p) { }\n");
  const step = (s) => run(["-File", path.join(d, "sp-merge.ps1"), "-Mpr", path.join(d, "App.mpr"), "-Step", s, "-Message", "m"], { MENDIX_VC_RUN: "1" });
  for (const s of ["check", "commit"]) { const r = step(s); assert.equal(r.status, 1); assert.match(r.stderr.trim(), /^FAILED: BLOCKED-BY-PROMPT: [^\r\n]*$/, s); }
  assert.doesNotMatch(step("abort").stderr, /BLOCKED-BY-PROMPT/);
  assert.match(run(["-File", path.join(d, "sp-commit.ps1"), "-Message", "m"]).stderr.trim(), /^FAILED: BLOCKED-BY-PROMPT: [^\r\n]*$/);
  const vc = fs.readFileSync(path.join(PLUGIN, "skills", "version-control", "scripts", "vc.mjs"), "utf8");
  const re = new RegExp(vc.match(/if \(r\.failed && \/(.+?)\/\.test\(r\.failed\)\) refuse/)[1]);
  assert.match("FAILED: BLOCKED-BY-PROMPT: x", re);
  assert.match("FAILED: DISCONNECTED: x", re);
  const n = run(["-Command", `. '${path.join(d, "desktop-state.ps1")}'; Test-NoDesktop 'BLOCKED-BY-PROMPT: x'; Test-NoDesktop 'something else'`]);
  assert.deepEqual(n.stdout.trim().split(/\r?\n/), ["True", "False"]);
});

// allow-windows-prompt.ps1 with a stand-in screen: what it clicks, and that it believes only the closed question and the rule
test("allow presses once inside the Allow button and proves it; it fails when the question stays or the rule says otherwise", { skip }, async (t) => {
  const go = async (net, closes, rule) => {
    const d = copy(t, `${question(JAVA).replace("Handle = 1;", "Handle = 7;").replace("Right = 10; Bottom = 10; Dpi = 96", "Right = 458; Bottom = 417; Dpi = 96")}
      function Find-PromptWindow { if (-not ($script:clicked -and $${closes})) { ,@(7, 1, 0, 0, 458, 417, 96, 1) } }
      function Get-WindowAt { 7 }
      function Get-ProgramRules {
        ConvertFrom-FirewallRule 'mendix-agentic x' 'v2.10|Action=Allow|Active=TRUE|Dir=In|Profile=Private|App=${JAVA}|'
        ConvertFrom-FirewallRule 'TCP Query User{1}x' "v2.10|Action=$(if ($script:clicked) { '${rule}' } else { 'Block' })|Active=TRUE|Dir=In|Protocol=6|Profile=${net}|App=${JAVA}|" }`);
    const f = path.join(d, "allow-windows-prompt.ps1");
    const src = fs.readFileSync(f, "utf8").replace(/\r\n/g, "\n");
    const stub = src.replace(/function Invoke-PromptClick[\s\S]*?\n\}\n/, () => "function Invoke-PromptClick($x, $y) { $script:clicked = $true; [Console]::Out.WriteLine(\"click $x,$y\") }\n");
    assert.doesNotMatch(stub, /mouse_event/, "the real click is out of the copy");
    fs.writeFileSync(f, stub);
    return runAsync(["-File", f]);
  };
  const [ok, domain, open, block] = await Promise.all([go("Private", true, "Allow"), go("Public", true, "Allow"), go("Private", false, "Allow"), go("Private", true, "Block")]);
  for (const r of [ok, domain]) { assert.equal(r.status, 0, r.stdout + r.stderr); assert.match(r.stdout.trim(), /^click 124,376\r?\nallowed: [^\r\n]*javaw\.exe/); }
  assert.equal(open.status, 1);
  assert.match(open.stdout, /FAILED: pressed where Allow should be, but the question is still open/);
  assert.equal(open.stdout.match(/click/g).length, 1, "never presses twice");
  assert.equal(block.status, 1);
  assert.match(block.stdout, /FAILED: the question about [^\r\n]* closed, but the rule Windows made for it doesn't say Allow/);
});

test("a question's program is trusted only when its process shows nothing else and the window is Windows Security's", { skip }, () => {
  const r = run(["-Command", `. '${path.join(AUTO, "windows-prompt-core.ps1")}'
    function Get-PromptStart { [datetime]'2026-12-22' }
    function Get-PromptRuleEvents { [pscustomobject]@{ At = [datetime]'2026-12-22'; Program = '${JAVA}' } }
    function Get-Process { [pscustomobject]@{ ProcessName = $script:name } }
    $src = (Get-Command Get-WindowsPrompt).Definition.Replace('[WinPrompt]::Title($w[0])', '$script:title'); Set-Item function:Get-WindowsPrompt $src
    foreach ($c in @(1, 'PickerHost', 'Windows Security'), @(2, 'PickerHost', 'Windows Security'), @(1, 'other', 'Windows Security'), @(1, 'PickerHost', 'Something')) {
      $n, $script:name, $script:title = $c
      function Find-PromptWindow { ,@(7, 1, 0, 0, 10, 10, 96, $n) }
      [bool](Get-WindowsPrompt).Program }`]);
  assert.deepEqual(r.stdout.trim().split(/\r?\n/), ["True", "False", "False", "False"], r.stderr);
});

test("a question met after Run > Stop was pressed says so; one open after a start doesn't read as a failed start", { skip }, async (t) => {
  const fake = "$script:n = 0\nfunction Open-Menu { }\nfunction Find-Uia($a, $b, $c, $what) { if ($what -eq 'Run > Stop') { 'stop' } }\nfunction Start-Sleep { }\n";
  const stop = runApp(t, `${fake}function Read-Uia { $true }\nfunction Assert-Front($p) { $script:n++; if ($script:n -gt 2) { throw 'BLOCKED-BY-PROMPT: x.' } }`);
  const start = runApp(t, `${fake}function Read-Uia { $false }
    function Get-NetTCPConnection { if ($script:n -gt 0) { [pscustomobject]@{ OwningProcess = 1; LocalPort = 18099 } }; $script:n++ }
    function Get-CimInstance { [pscustomobject]@{ CommandLine = '${"$"}($PSScriptRoot)\\deployment'.Replace('$($PSScriptRoot)', $PSScriptRoot) } }
    function Invoke-WebRequest { [pscustomobject]@{ StatusCode = 200 } }`, question(JAVA));
  const [a, b] = await Promise.all([runAsync(["-File", path.join(stop, "run-app.ps1"), "-Action", "stop", "-Port", "18099"]), runAsync(["-File", path.join(start, "run-app.ps1"), "-Action", "start", "-Port", "18099"])]);
  assert.equal(a.status, 1, a.stdout + a.stderr);
  assert.match(a.stdout.trim(), /^FAILED: [^\r\n]*BLOCKED-BY-PROMPT: x\. Run > Stop had already been pressed/);
  assert.doesNotMatch(a.stdout, /Nothing was done/);
  assert.equal(b.status, 0, b.stdout + b.stderr);
  assert.match(b.stdout, /^started: [^\r\n]*\r?\nnote: the app is running, so don't start it again\.[^\r\n]*javaw\.exe[^\r\n]*allow-windows-prompt\.ps1/m);
  assert.doesNotMatch(b.stdout, /BLOCKED-BY-PROMPT|run this again/);
});

test("saving with Save All greyed out and a question on show is 'nothing to save', not an unsaved-work alarm", { skip }, (t) => {
  const d = copy(t);
  fs.appendFileSync(path.join(d, "ui.ps1"), "\nfunction Get-MprStudioPro($m) { [pscustomobject]@{ Id = $PID; SessionId = 1; MainWindowHandle = $AE::RootElement.Current.NativeWindowHandle } }\nfunction Get-Dialogs($p) { }\nfunction Assert-DesktopConnected { }\nfunction Find-TopMenu { }\nfunction Invoke-Menu { throw $env:MENU }\nfunction Assert-Front { throw 'BLOCKED-BY-PROMPT: x' }\nfunction Save-ByCommitQuestion($p) { [pscustomobject]@{ State = 'clean'; Docs = ''; Why = ''; Left = '' } }\n");
  const save = (menu) => run(["-File", path.join(d, "save-app.ps1"), "-Mpr", path.join(d, "App.mpr")], { MENU: menu });
  const grey = save("File > Save All* is disabled");
  assert.equal(grey.status, 2, grey.stderr);
  assert.match(grey.stdout, /greyed out and nothing is unsaved/);
  const other = save("File > Save All* not found");
  assert.equal(other.status, 1);
  assert.match(other.stderr, /^NOT SAVED: BLOCKED-BY-PROMPT/);
});

test("kickoff's look refuses a new ticket on a question and only warns a run already under way", { skip }, (t) => {
  const k = read("kickoff.ps1");
  const block = k.slice(k.indexOf("$question = @("), k.indexOf("\n\n$state = "));
  const go = (extra, resume) => { const d = copy(t, extra); return run(["-Command", `$here = '${d}'; $Resume = $${resume}; function Native([scriptblock]$r) { & $r }; function Refuse($w) { "REFUSED: $w" }; ${block}`]).stdout.trim(); };
  assert.match(go(question(JAVA), false), /^REFUSED: BLOCKED-BY-PROMPT: [^\r\n]*No ticket was started$/);
  assert.match(go(question(JAVA), true), /^WARNING: BLOCKED-BY-PROMPT: /);
  assert.equal(go("function Get-WindowsPrompt { }", false), "");
});

test("kickoff looks before it starts a new ticket", () => {
  const k = read("kickoff.ps1");
  const at = k.indexOf("windows-prompt.ps1");
  assert.ok(at > 0 && at < k.indexOf("'start.mjs') @startArgs"), "before start.mjs");
  assert.match(k, /if \(\$Resume\) \{ "WARNING: /);
});

test("the workspace check and session start report it before any work", () => {
  const line = "BLOCKED-BY-PROMPT: a Windows question is open";
  const fake = (tasks, out, calls = []) => (exe) => { calls.push(exe); return { status: 1, stdout: exe === "tasklist.exe" ? tasks : out, stderr: "" }; };
  const w = { platform: "win32" };
  assert.deepEqual(checkPrompt({ ...w, spawn: fake("", `${line}\r\nnote: Windows will ask about 1\r\n`) }), { blocked: line, note: "Windows will ask about 1", error: null });
  assert.deepEqual(checkPrompt({ ...w, spawn: fake("", "") }).error, "exit 1");
  assert.deepEqual(checkPrompt({ platform: "linux", spawn: () => assert.fail() }), { blocked: null, note: null, error: null });
  assert.deepEqual(promptLines({ blocked: line, note: "n", error: null }), [["warn", line], ["info", "n"]]);
  assert.equal(promptLines({ blocked: null, note: null, error: null })[0][0], "ok");
  assert.equal(promptLines({ blocked: null, note: null, error: "x" })[0][0], "info");
  const calls = [];
  assert.equal(promptAtStart({ ...w, spawn: fake("INFO: No tasks are running", line, calls) }), null);
  assert.deepEqual(calls, ["tasklist.exe"], "no PowerShell when nothing can be open");
  assert.equal(promptAtStart({ ...w, spawn: fake('"PickerHost.exe","1"', line) }), line);
  assert.equal(promptAtStart({ ...w, spawn: () => { throw new Error("x"); } }), null);
  assert.ok(fs.existsSync(SCRIPT));
});
