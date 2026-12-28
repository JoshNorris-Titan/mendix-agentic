// SPB-305: the ignore lines Studio Pro adds for its Commit window go when no commit came of it (ignore-lines.ps1, sp-commit.ps1; vc.mjs's in combine-short)
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const SCRIPTS = fileURLToPath(new URL("../skills/autonomous/scripts/", import.meta.url));

const PS = (f, ...a) => spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", f, ...a], { encoding: "utf8" });
const OLD = "*.mpr.lock\n*.mpr.bak\n", ADDED = "/.svn/\r\n/App.mpr.lock\r\n", skip = process.platform !== "win32";
function checkout(t) {
  const co = fs.mkdtempSync(path.join(os.tmpdir(), "ignore-lines-")), ig = path.join(co, ".gitignore"); t.after(() => fs.rmSync(co, { recursive: true, force: true, maxRetries: 5 }));
  const g = (...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "core.autocrlf=false", ...a], { cwd: co, encoding: "utf8", stdio: "pipe" });
  g("init", "-q"); fs.writeFileSync(ig, OLD); g("add", "."); g("commit", "-qm", "one"); return { co, ig, g };
}
const COMMIT = "git -c user.name=t -c user.email=t@example.com commit -qam two";

test("Restore-IgnoreBefore: cut off only when the words prove no commit is coming, HEAD stands and no window of a commit is open; says when they stay", { skip }, (t) => {
  const { co, ig } = checkout(t), f = path.join(co, ".git", "play.ps1");
  const play = (said, { busy = "$false", between = "" } = {}) => { fs.writeFileSync(ig, OLD);
    fs.writeFileSync(f, `. '${path.join(SCRIPTS, "ignore-lines.ps1")}'\nSet-Location '${co}'\n$b = Get-IgnoreBefore '${path.join(co, "App.mpr")}'\n[IO.File]::AppendAllText('${ig}', "/.svn/\`r\`n/App.mpr.lock\`r\`n")\n${between}\nRestore-IgnoreBefore $b '${said.replaceAll("'", "''")}' { ${busy} }\n$null = Restore-IgnoreBefore $null ''\n`);
    const r = PS(f); assert.equal(r.status, 0, r.stderr); return [fs.readFileSync(ig, "utf8") === OLD ? "cut" : "left", r.stdout.trim()]; };
  const over = ["ERRORS: the app has errors, so nothing was committed (Studio Pro asked whether to commit anyway and was answered No).", "no button. Studio Pro's Commit was cancelled before its button was pressed: nothing was committed", "Studio Pro asked before committing: 'x'. Answered No; nothing was committed.", "UNSAVED: Studio Pro has unsaved changes in Page 'M.P' and asked to save them before the commit. It was answered Cancel, so the commit didn't go ahead"];
  for (const said of over) assert.deepEqual(play(said), ["cut", "False"], said);
  for (const said of ["", "No Commit window within 90 s", "Studio Pro's commit didn't finish within 3 minutes (Committing still open)", "UNSAVED: x. Its Question window is still open in Studio Pro: press Cancel there", "ERRORS: x; the commit and push may still go through", "Studio Pro asks to sign in to the version control server", "Studio Pro: something it never said before"]) assert.deepEqual(play(said), ["left", "True"], said);
  assert.deepEqual(play(over[0], { busy: "$true" }), ["left", "True"], "a window of a commit is open");
  assert.deepEqual(play(over[0], { between: COMMIT }), ["left", "False"], "they are in the commit: nothing to say");
});

test("ignore-lines.ps1 run by vc.mjs takes what was there from a file, however long", { skip }, (t) => {
  const { co, ig } = checkout(t), from = path.join(co, ".git", "from"), long = OLD + "/some/long/folder/name/to/ignore/x.txt\n".repeat(2000); fs.mkdirSync(from);
  const go = (said) => { fs.writeFileSync(ig, long + ADDED); fs.writeFileSync(path.join(from, "was"), long); fs.writeFileSync(path.join(from, "said"), said); const r = PS(path.join(SCRIPTS, "ignore-lines.ps1"), "-IgnoreMpr", path.join(co, "App.mpr"), "-IgnoreFrom", from); assert.equal(r.status, 0, r.stderr); return fs.readFileSync(ig, "utf8"); };
  assert.equal(go("FAILED: ERRORS: x"), long); assert.equal(go("FAILED: x"), long + ADDED);
});

// sp-commit.ps1 as it is, with ui.ps1's functions played: Studio Pro adds its lines as the menu is pressed, then ends as told
test("sp-commit.ps1: a refused commit leaves .gitignore as it was; one that may still come leaves the lines and says so", { skip }, (t) => {
  const { co, ig, g } = checkout(t), dir = path.join(co, ".git", "scripts"), wins = path.join(co, ".git", "wins"); fs.mkdirSync(dir);
  for (const f of ["sp-commit.ps1", "ignore-lines.ps1"]) fs.copyFileSync(path.join(SCRIPTS, f), path.join(dir, f));
  fs.writeFileSync(path.join(dir, "config.ps1"), `function Get-AutoConfig { [pscustomobject]@{ app = 'a'; apps = [pscustomobject]@{ a = [pscustomobject]@{ mpr = '${path.join(co, "App.mpr")}' } } } }\n`);
  fs.writeFileSync(path.join(dir, "ui.ps1"), `$ErrorActionPreference = 'Stop'; $script:Name = 1
function Get-AppStudioPro($a) { [pscustomobject]@{ Id = 1 } }
function Assert-DesktopConnected { }; function Assert-NoWindowsPrompt { }; function Exit-UiInputLock { Set-Content '${co}\\.git\\released' 1 }
function Read-Uia($w, $what) { "$w" }
function Get-Dialogs($p) { @(Get-Content -LiteralPath '${wins}' -ErrorAction SilentlyContinue | Where-Object { $_ }) }
function Test-UiaTimeout { $false }
function Invoke-Menu { [IO.File]::AppendAllText('${ig}', "/.svn/\`r\`n/App.mpr.lock\`r\`n") }
function Get-CommitWarningRefusal { Set-Content '${wins}' $env:PLAY_LEFT; 'ERRORS: the app has errors, so nothing was committed' }
function Wait-Dialog { if ($env:PLAY -eq 'none') { return $null }; Set-Content '${wins}' $env:PLAY; $env:PLAY }
`);
  const go = (play, left = "") => { fs.writeFileSync(ig, OLD); fs.rmSync(wins, { force: true }); fs.rmSync(path.join(co, ".git", "released"), { force: true }); const r = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(dir, "sp-commit.ps1"), "-Message", "m"], { encoding: "utf8", env: { ...process.env, PLAY: play, PLAY_LEFT: left } });
    assert.equal(r.status, 1, r.stdout); assert.ok(fs.existsSync(path.join(co, ".git", "released")), "the lock is let go"); return { err: r.stderr.replace(/\s+/g, " "), lines: fs.readFileSync(ig, "utf8") }; };
  const no = go("Warning"); assert.match(no.err, /ERRORS: the app has errors/); assert.equal(no.lines, OLD); assert.doesNotMatch(no.err, /added lines/);
  const open = go("Warning", "Committing"); assert.equal(open.lines, OLD + ADDED); assert.match(open.err, /ERRORS: .*added lines to \.gitignore .*were left there/);
  const none = go("none"); assert.equal(none.lines, OLD + ADDED); assert.match(none.err, /No Commit window within 90 s.*added lines to \.gitignore/);
  assert.equal(g("rev-list", "--count", "HEAD").trim(), "1");
  // there was none at all: the one Studio Pro makes stays, and that is said
  g("rm", "-q", "--cached", ".gitignore"); g("commit", "-qm", "none"); fs.rmSync(ig);
  const made = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(dir, "sp-commit.ps1"), "-Message", "m"], { encoding: "utf8", env: { ...process.env, PLAY: "Warning", PLAY_LEFT: "" } });
  assert.match(made.stderr.replace(/\s+/g, " "), /ERRORS: .*made a \.gitignore for its Commit window \(there was none\), and it was left there/); assert.ok(fs.existsSync(ig));
});
