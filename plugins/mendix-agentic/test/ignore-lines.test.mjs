// SPB-305: the ignore lines Studio Pro adds for its Commit window go when no commit came of it (sp-commit.ps1; vc.mjs's in combine-short)
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const SCRIPTS = fileURLToPath(new URL("../skills/autonomous/scripts/", import.meta.url));

test("Restore-IgnoreBefore: cut off while HEAD stands, left once a commit was made", { skip: process.platform !== "win32" }, (t) => {
  const co = fs.mkdtempSync(path.join(os.tmpdir(), "ignore-lines-")), ig = path.join(co, ".gitignore"), OLD = "*.mpr.lock\n*.mpr.bak\n"; t.after(() => fs.rmSync(co, { recursive: true, force: true, maxRetries: 5 }));
  const g = (...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "core.autocrlf=false", ...a], { cwd: co, encoding: "utf8", stdio: "pipe" });
  g("init", "-q"); fs.writeFileSync(ig, OLD); g("add", "."); g("commit", "-qm", "one");
  const play = (between) => { const f = path.join(co, ".git", "play.ps1");
    fs.writeFileSync(f, `. '${path.join(SCRIPTS, "ignore-lines.ps1")}'\nSet-Location '${co}'\n$b = Get-IgnoreBefore '${path.join(co, "App.mpr")}'\n[IO.File]::AppendAllText('${ig}', "/.svn/\`r\`n/App.mpr.lock\`r\`n")\n${between}\nRestore-IgnoreBefore $b\nRestore-IgnoreBefore $null\n`);
    const r = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", f], { encoding: "utf8" }); assert.equal(r.status, 0, r.stderr); return fs.readFileSync(ig, "utf8"); };
  assert.equal(play(""), OLD);
  assert.match(play("git -c user.name=t -c user.email=t@example.com commit -qam two"), /App\.mpr\.lock/);
});

test("sp-commit.ps1 looks before the Commit menu and restores however it ends; -Unsent takes an .mpr", () => {
  const s = fs.readFileSync(path.join(SCRIPTS, "sp-commit.ps1"), "utf8"), at = (x) => { const i = s.indexOf(x); assert.ok(i > 0, x); return i; };
  assert.ok(at("$ignoreBefore = try { Get-IgnoreBefore") < at("Invoke-Menu $p 'Version Control' 'Commit*'")); assert.match(s, /finally \{ Restore-IgnoreBefore \$ignoreBefore \}\r?\n\} finally \{ Exit-UiInputLock \}/);
  assert.match(s, /\$p = if \(\$Mpr\) \{ Get-MprStudioPro \$Mpr \} else \{ Get-AppStudioPro \$App \}/);
});
