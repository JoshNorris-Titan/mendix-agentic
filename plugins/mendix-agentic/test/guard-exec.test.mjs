// The command-write guard (hooks/guard-exec.mjs, SPB-131): mxcli and mx only read, and no Bash or PowerShell command
// writes into a Mendix checkout outside checkoutWrites.allowedPaths. Each test runs the hook as Claude Code would (one
// JSON event on stdin) in a throwaway workspace under the OS temp folder.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const HOOK = path.join(PLUGIN, "hooks", "guard-exec.mjs");

function workspace(settings = {}) {
  const ws = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "mx-exec-")));
  const app = path.join(ws, "app");
  for (const d of ["mprcontents", "theme/web", "theme/native", "themesource/mytheme/web", "javasource", ".claude/lint-rules"]) fs.mkdirSync(path.join(app, d), { recursive: true });
  fs.writeFileSync(path.join(app, "Demo.mpr"), "index");
  fs.writeFileSync(path.join(app, "theme", "web", "main.scss"), "a{}");
  fs.mkdirSync(path.join(ws, ".claude"), { recursive: true });
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "Demo", checkout: "app", mpr: "Demo.mpr", ...settings }));
  fs.writeFileSync(path.join(ws, "notes.md"), "notes");
  return { ws, app, done: () => fs.rmSync(ws, { recursive: true, force: true }) };
}

function run(w, tool, command, cwd = w.ws, env = {}) {
  const r = spawnSync("node", [HOOK], {
    input: JSON.stringify({ hook_event_name: "PreToolUse", tool_name: tool, tool_input: { command }, cwd }),
    encoding: "utf8",
    env: { ...process.env, CLAUDE_PROJECT_DIR: w.ws, ...env },
  });
  assert.equal(r.status, 0, `guard-exec exited ${r.status}: ${r.stderr}`);
  const out = r.stdout ? JSON.parse(r.stdout) : null;
  return out && out.hookSpecificOutput ? out.hookSpecificOutput : null;
}
const denied = (w, tool, cmd, cwd, env) => {
  const d = run(w, tool, cmd, cwd, env);
  assert.equal(d && d.permissionDecision, "deny", `${tool} should refuse: ${cmd}`);
  return d.permissionDecisionReason;
};
const passes = (w, tool, cmd, cwd, env) => {
  const d = run(w, tool, cmd, cwd, env);
  assert.equal(d, null, `${tool} should let through: ${cmd}\n${d && d.permissionDecisionReason}`);
};

test("mxcli: every model-writing form is refused, from Bash and PowerShell", () => {
  const w = workspace();
  try {
    for (const c of [
      "mxcli exec script.mdl",
      "mxcli -p app/Demo.mpr exec script.mdl",
      "./mxcli rename -p app/Demo.mpr Main.A Main.B",
      "mxcli init app",
      "mxcli new Thing",
      "mxcli add-tool cursor",
      "mxcli test tests/ -p app/Demo.mpr",
      "mxcli widget init -p app/Demo.mpr",
      "mxcli -p app/Demo.mpr -c \"CREATE ENTITY Main.Thing (Name: String)\"",
      "mxcli -p app/Demo.mpr -c 'CONNECT LOCAL \"app/Demo.mpr\"; DROP ENTITY Main.Thing'",
      "mxcli -p app/Demo.mpr -c \"GRANT Main.User ON Main.Thing (READ *)\"",
      "mxcli -p app/Demo.mpr -c \"$STMT\"",
      "mxcli -p app/Demo.mpr",
      "mxcli -p app/Demo.mpr <<'EOF'\nCREATE ENTITY Main.X (A: String);\nEOF",
      "cd app && mxcli exec ../x.mdl",
      "bash -c \"mxcli exec x.mdl\"",
      "sh -lc 'mxcli -p app/Demo.mpr -c \"ALTER ENTITY Main.A ADD ATTRIBUTE B: String\"'",
      "node -e \"require('child_process').execSync('mxcli exec x.mdl')\"",
      "ls *.mdl | xargs mxcli exec",
      "MX=mxcli; $MX exec x.mdl",
    ]) denied(w, "Bash", c);
    assert.match(denied(w, "Bash", "mxcli docker build -p app/Demo.mpr"), /Docker|container/i);
    assert.match(denied(w, "Bash", "mxcli exec x.mdl"), /Studio Pro connection/);
    for (const c of [
      "& \"C:\\tools\\mxcli.exe\" exec script.mdl",
      "mxcli.exe -p app\\Demo.mpr -c 'DROP ENTITY Main.Thing'",
      "& mxcli rename -p app\\Demo.mpr Main.A Main.B",
      "powershell -NoProfile -Command \"mxcli exec x.mdl\"",
      "powershell -EncodedCommand " + Buffer.from("mxcli exec x.mdl", "utf16le").toString("base64"),
      "cmd /c mxcli exec x.mdl",
      "Start-Process mxcli -ArgumentList 'exec','x.mdl'",
      "$s = 'x.mdl'; mxcli exec $s",
      "Invoke-Expression 'mxcli init .'",
    ]) denied(w, "PowerShell", c);
  } finally { w.done(); }
});

test("mxcli: reads, help and mere mentions go through", () => {
  const w = workspace();
  try {
    for (const c of [
      "mxcli --version",
      "mxcli exec --help",
      "mxcli help exec",
      "mxcli -p app/Demo.mpr -c \"SHOW ENTITIES\"",
      "mxcli -p app/Demo.mpr -c \"SHOW MODULES; DESCRIBE ENTITY Main.Thing\"",
      "mxcli -p app/Demo.mpr -c \"REFRESH CATALOG FULL\"",
      "mxcli -p app/Demo.mpr -c \"SELECT Name FROM CATALOG.ENTITIES WHERE Name LIKE '%Delete%'\"",
      "mxcli search \"anything\" -q --format names -p app/Demo.mpr >/dev/null",
      "mxcli lint -p app/Demo.mpr --exclude System > lint.txt 2>&1",
      // what lint-register.mjs --command prints (SPB-182), with the redirect added
      "mxcli search \"anything\" -q --format names -p \"app/Demo.mpr\"; mxcli lint -p \"app/Demo.mpr\" --exclude System > lint.txt 2>&1",
      "mxcli refs Main.Thing -p app/Demo.mpr",
      "mxcli describe microflow Main.ACT_Save -p app/Demo.mpr",
      "mxcli widget list -p app/Demo.mpr",
      "echo \"mxcli exec is refused here\"",
      "grep -n \"mxcli exec\" notes.md",
      "git log --oneline -3",
    ]) passes(w, "Bash", c);
    for (const c of [
      "mxcli show entities -p app\\Demo.mpr",
      "& \"C:\\tools\\mxcli.exe\" lint -p app\\Demo.mpr --exclude System | Out-File lint.txt",
      "Select-String -Path notes.md -Pattern 'mxcli exec'",
      "mxcli search \"anything\" -q --format names -p \"app/Demo.mpr\"; mxcli lint -p \"app/Demo.mpr\" --exclude System *> lint.txt",
    ]) passes(w, "PowerShell", c);
  } finally { w.done(); }
});

test("mx: only its looking commands go through", () => {
  const w = workspace();
  try {
    passes(w, "PowerShell", "& \"C:\\Program Files\\Mendix\\11.12.6\\modeler\\mx.exe\" check app\\Demo.mpr");
    passes(w, "Bash", "\"/c/Program Files/Mendix/11.12.6/modeler/mx.exe\" show-version app/Demo.mpr");
    passes(w, "Bash", "mx --help");
    for (const c of ["convert app/Demo.mpr", "update-widgets app/Demo.mpr", "module-import x.mpk app/Demo.mpr", "set-app-version app/Demo.mpr 1.2.3", "merge a b c"])
      assert.match(denied(w, "Bash", `mx ${c}`), /only looks/);
    denied(w, "PowerShell", "& \"C:\\Program Files\\Mendix\\11.12.6\\modeler\\mx.exe\" convert app\\Demo.mpr");
  } finally { w.done(); }
});

test("checkout writes: Bash forms into the checkout are refused", () => {
  const w = workspace();
  try {
    for (const c of [
      "echo x > app/a.txt",
      "echo x >> app/theme/web/main.scss",
      "printf 'x' 1> app/javasource/A.java",
      "cd app && touch new.txt",
      "cd app/theme; echo x > web/main.scss",
      "pushd app && mkdir newdir && popd",
      "cp notes.md app/",
      "cp -r notes.md app/javasource/",
      "cp -t app notes.md",
      "mv app/theme/web/main.scss ../old.scss",
      "rm -rf app/mprcontents",
      "rm app/theme/web/*.scss",
      "sed -i 's/a/b/' app/theme/web/main.scss",
      "tee app/x.txt < notes.md",
      "cat > app/x.txt <<'EOF'\nhello\nEOF",
      "unzip widgets.zip -d app/widgets",
      "tar -xzf t.tgz -C app",
      "curl -o app/a.js https://example.com/a.js",
      "ln -s notes.md app/notes.md",
      "dd if=notes.md of=app/x.bin",
      "find app -name '*.tmp' -delete",
      "echo x > \"$CLAUDE_PROJECT_DIR/app/a.txt\"",
      "D=app/javasource; cp notes.md $D/",
      "bash -c 'echo x > app/a.txt'",
      "bash <<'EOF'\nrm -rf app/mprcontents\nEOF",
      "(cd app && rm Demo.mpr)",
      "echo $(rm app/Demo.mpr)",
      "rm -rf .",
    ]) denied(w, "Bash", c, c === "rm -rf ." ? w.app : w.ws);
    assert.match(denied(w, "Bash", "echo x > app/a.txt"), /checkoutWrites\.allowedPaths/);
    assert.match(denied(w, "Bash", `rm -rf "${w.ws.replace(/\\/g, "/")}"`, os.tmpdir()), /holds the Mendix checkout/);
    if (process.platform === "win32") {
      const gitBash = "/" + w.app[0].toLowerCase() + w.app.slice(2).replace(/\\/g, "/");
      denied(w, "Bash", `echo x > ${gitBash}/a.txt`, os.tmpdir());
    }
  } finally { w.done(); }
});

test("checkout writes: PowerShell forms into the checkout are refused", () => {
  const w = workspace();
  try {
    for (const c of [
      "Set-Content -Path app\\a.txt -Value 'x'",
      "Set-Content app\\a.txt 'x'",
      "Add-Content -LiteralPath app\\theme\\web\\main.scss -Value 'b{}'",
      "'x' | Out-File app\\a.txt",
      "'x' | Out-File -FilePath app\\a.txt -Encoding utf8",
      "'x' > app\\a.txt",
      "'x' | Tee-Object -FilePath app\\a.txt",
      "New-Item -ItemType File -Path app -Name x.txt",
      "New-Item -ItemType Directory -Force app\\newdir",
      "mkdir app\\newdir",
      "Remove-Item -Recurse -Force app\\mprcontents",
      "rm app\\Demo.mpr",
      "del app\\Demo.mpr",
      "Copy-Item notes.md -Destination app\\",
      "Copy-Item -Path notes.md app\\notes.md",
      "cp notes.md app\\javasource",
      "Move-Item app\\theme\\web\\main.scss ..\\old.scss",
      "Rename-Item app\\Demo.mpr Old.mpr",
      "Clear-Content app\\theme\\web\\main.scss",
      "Expand-Archive w.zip -DestinationPath app\\widgets",
      "Invoke-WebRequest https://example.com/a.js -OutFile app\\a.js",
      "[IO.File]::WriteAllText(\"$env:CLAUDE_PROJECT_DIR\\app\\a.txt\", 'x')",
      "[System.IO.File]::Delete('app\\Demo.mpr')",
      "Set-Location app; Set-Content x.txt 'y'",
      "Push-Location app\\theme; 'x' | Out-File web\\main.scss; Pop-Location",
      "$p = 'app\\a.txt'; Set-Content $p 'y'",
      "$null = New-Item -ItemType File app\\a.txt",
      "Get-ChildItem *.md | ForEach-Object { Copy-Item $_ -Destination app\\javasource }",
      "powershell -NoProfile -Command \"Set-Content app\\a.txt y\"",
      "cmd /c \"echo x > app\\a.txt\"",
      "cmd /c copy notes.md app\\notes.md",
      "robocopy . app\\javasource notes.md",
      "Set-Content -Path \"$env:CLAUDE_PROJECT_DIR\\app\\a.txt\" -Value x",
    ]) denied(w, "PowerShell", c);
  } finally { w.done(); }
});

test("checkout writes: reading the checkout and writing elsewhere go through", () => {
  const w = workspace();
  try {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "mx-scratch-"));
    try {
      const s = scratch.replace(/\\/g, "/");
      for (const c of [
        "echo x > notes.txt",
        "echo x >> work.log 2>&1",
        "cat app/Demo.mpr > /dev/null",
        "ls app > listing.txt",
        `cp app/Demo.mpr "${s}/copy.mpr"`,
        `cp -r app/theme "${s}/"`,
        "grep -rn Thing app/javasource | tee found.txt",
        "cd app && git status",
        "cd app && ls; cd .. && echo x > out.txt",
        "cd app && cat Demo.mpr > ../copy.mpr",
        `sed 's/a/b/' app/theme/web/main.scss > "${s}/main.scss"`,
        `tar -czf "${s}/app.tgz" app`,
        `mkdir -p "${s}/a/b"`,
        "rm -f notes.md",
        "node -e \"console.log(1)\" > out.txt",
        "npm run build",
      ]) passes(w, "Bash", c);
      for (const c of [
        "Set-Content -Path notes.txt -Value 'app\\a.txt'",
        "Get-Content app\\Demo.mpr | Out-File copy.txt",
        "Get-ChildItem app -Recurse > listing.txt",
        `Copy-Item app\\Demo.mpr -Destination "${scratch}\\copy.mpr"`,
        `Copy-Item -Path app\\theme -Destination "${scratch}" -Recurse`,
        "Remove-Item notes.md",
        "$x = Get-Content app\\theme\\web\\main.scss; $x | Set-Content main.scss",
        "Get-ChildItem app -Name 2>&1 | Out-Null",
        "Test-Path app\\Demo.mpr > $null",
      ]) passes(w, "PowerShell", c);
    } finally { fs.rmSync(scratch, { recursive: true, force: true }); }
  } finally { w.done(); }
});

test("checkout writes: the project's allowed folders take shell writes, the rest of the checkout doesn't", () => {
  const w = workspace({ checkoutWrites: { allowedPaths: ["theme/web", "themesource\\*\\web", ".claude/lint-rules"] } });
  try {
    for (const c of [
      "echo 'b{}' >> app/theme/web/main.scss",
      "sed -i 's/a/b/' app/theme/web/main.scss",
      "cp notes.md app/themesource/mytheme/web/notes.scss",
      "cd app/theme/web && echo x > extra.scss",
      "cp rules/*.star app/.claude/lint-rules/",
      "mv app/.claude/lint-rules/a.star app/.claude/lint-rules/a.star.off",
    ]) passes(w, "Bash", c);
    for (const c of [
      "Set-Content -Path app\\theme\\web\\x.scss -Value 'a{}'",
      "Add-Content app\\themesource\\mytheme\\web\\main.scss 'b{}'",
      "Copy-Item rules\\*.star -Destination app\\.claude\\lint-rules",
    ]) passes(w, "PowerShell", c);
    for (const c of ["echo x > app/theme/native/x.js", "echo x > app/theme/x.scss", "cp notes.md app/javasource/", "mv app/theme/web/main.scss app/x.scss", "rm -rf app/theme"])
      assert.match(denied(w, "Bash", c), /allowed now: theme\/web/);
    denied(w, "PowerShell", "Set-Content app\\javasource\\A.java 'x'");
    denied(w, "PowerShell", "Remove-Item -Recurse app\\themesource");
    // the allow list never lets mxcli write the model
    denied(w, "Bash", "mxcli exec app/theme/web/x.mdl");
  } finally { w.done(); }
  // entries that climb out or are absolute allow nothing
  const v = workspace({ checkoutWrites: { allowedPaths: ["../app", "C:\\x", "/abs", "."] } });
  try {
    denied(v, "Bash", "echo x > app/a.txt");
  } finally { v.done(); }
});

test("checkout writes: any folder holding a .mpr counts, and links into one are followed", () => {
  const w = workspace();
  try {
    const other = path.join(w.ws, "work", "release");
    fs.mkdirSync(other, { recursive: true });
    fs.writeFileSync(path.join(other, "Demo.mpr"), "index");
    // a lone .mpr (a diff's mpr_HEAD.mpr in a temp folder) is not an app folder
    passes(w, "Bash", "echo x > work/release/a.txt");
    fs.mkdirSync(path.join(other, "mprcontents"));
    denied(w, "Bash", "echo x > work/release/a.txt");
    denied(w, "PowerShell", "Set-Content work\\release\\a.txt 'x'");
    passes(w, "Bash", "echo x > work/notes.txt");
    const link = path.join(w.ws, "rules-link");
    fs.symlinkSync(path.join(w.app, ".claude", "lint-rules"), link, process.platform === "win32" ? "junction" : "dir");
    assert.match(denied(w, "Bash", "cp notes.md rules-link/"), /\.claude\/lint-rules/);
    denied(w, "PowerShell", "Copy-Item notes.md -Destination rules-link\\");
  } finally { w.done(); }
});

test("checkout writes: a folder change the guard can't follow is refused only when something is written", () => {
  const w = workspace();
  try {
    assert.match(denied(w, "Bash", "cd \"$UNKNOWN_DIR_X\" && echo x > a.txt"), /can't follow/);
    passes(w, "Bash", "cd \"$UNKNOWN_DIR_X\" && ls");
  } finally { w.done(); }
});

test("review findings: /tmp, piped removes, cmd //c, built targets, prefix options, more writers", () => {
  const w = workspace();
  try {
    // Git Bash's /tmp is the temp folder, never a checkout
    for (const c of ["echo hi > /tmp/out.txt", "mkdir -p /tmp/foo", "cp app/Demo.mpr /tmp/b.mpr"]) passes(w, "Bash", c);
    // a remove fed through the pipe is judged on what the pipe names, else where it runs
    denied(w, "PowerShell", "Get-ChildItem -Path app -Recurse | Remove-Item");
    denied(w, "PowerShell", "Get-ChildItem app -Filter *.tmp | Remove-Item -Force");
    denied(w, "PowerShell", "Get-ChildItem | Remove-Item", w.app);
    passes(w, "PowerShell", "Get-ChildItem notes.md | Remove-Item");
    // Git Bash's cmd //c
    denied(w, "Bash", "cmd //c mxcli exec x.mdl");
    denied(w, "Bash", "cmd //c \"dir > x.txt\"", w.app);
    // a target built whole at run time: refused with the shell inside the checkout, let through from a temp folder
    const scratch = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "mx-scratch-")));
    for (const c of ["echo x > \"$UNSET_SCRATCH_X/o.txt\"", "echo x > $(mktemp)"]) { denied(w, "Bash", c, w.app); passes(w, "Bash", c, scratch); }
    passes(w, "PowerShell", "$out = \"$env:TEMP\\a.txt\"; 'x' | Out-File $out", w.app);
    denied(w, "PowerShell", "$out = \"$env:CLAUDE_PROJECT_DIR\\app\\a.txt\"; 'x' | Out-File $out");
    // prefix commands with option values
    denied(w, "Bash", "nice -n 10 mxcli exec x.mdl");
    denied(w, "Bash", "sudo -u x mxcli exec x.mdl");
    denied(w, "Bash", "npx mxcli exec x.mdl");
    denied(w, "Bash", "mxcli -v exec x.mdl");
    // MDL: a changing statement on its own line; a module named like a keyword is still a read
    denied(w, "Bash", "mxcli -p app/Demo.mpr -c \"DESCRIBE ENTITY M.X\nCREATE ENTITY M.Y (A: String)\"");
    passes(w, "Bash", "mxcli -p app/Demo.mpr -c \"DESCRIBE MICROFLOW Import.ACT_X\"");
    // more in-place writers
    for (const c of ["perl -pi -e 's/a/b/' app/theme/web/main.scss", "sort -o app/x.txt notes.md", "gzip app/Demo.mpr", "patch -p1 -d app < fix.diff"]) denied(w, "Bash", c);
    assert.match(denied(w, "Bash", "rm -rf app"), /the Mendix checkout itself/);
    // second review: $PWD-built paths, provider paths, -c after a command, wget -qO-, sc.exe, patch --dry-run, cd -
    for (const c of ["echo x > \"$PWD/a.txt\"", "echo x > $(pwd)/a.txt"]) denied(w, "Bash", c, w.app);
    denied(w, "PowerShell", "'x' | Set-Content \"$PWD\\a.txt\"", w.app);
    denied(w, "PowerShell", "[IO.File]::WriteAllText(\"$PWD\\app\\a.txt\", 'x')");
    for (const c of ["Set-ItemProperty HKCU:\\Software\\X -Name a -Value 1", "Remove-Item Env:FOO", "Set-Item env:FOO bar"]) passes(w, "PowerShell", c, w.app);
    denied(w, "Bash", "mxcli lint -p app/Demo.mpr -c \"DROP ENTITY Core.X\"");
    denied(w, "Bash", "mxcli -p app/Demo.mpr --timeout 30 -c \"DROP ENTITY Core.X\"");
    passes(w, "Bash", "wget -qO- https://example.com", w.app);
    passes(w, "PowerShell", "sc.exe query wuauserv", w.app);
    passes(w, "Bash", "patch --dry-run -p1 < fix.diff", w.app);
    assert.match(denied(w, "Bash", "cd -; echo hi > x.txt"), /can't follow/);
  } finally { w.done(); }
});

test("third review: script variables, ( ) groups, built targets, diag --fix, bundled flags, xargs/find, globs, mentions", () => {
  const w = workspace();
  try {
    const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "mx-scratch-")));
    // 1. PowerShell $_ and plain variables are script variables, never the environment
    denied(w, "PowerShell", "Get-ChildItem app/javasource | ForEach-Object { Remove-Item $_ -Recurse }");
    denied(w, "PowerShell", "Get-ChildItem app/javasource | % { Remove-Item $_ -Recurse }");
    // $_ is never read from the environment: an environment _ pointing elsewhere doesn't make the write look safe,
    // and one pointing into the checkout doesn't make a write from a scratch folder look unsafe
    denied(w, "PowerShell", "Set-Content $_ x", w.app, { _: path.join(tmp, "elsewhere.txt") });
    passes(w, "PowerShell", "Set-Content $_ x", tmp, { _: path.join(w.app, "a.txt") });
    denied(w, "Bash", "ls app | while read _; do rm \"$_\"; done", w.app);
    // 2. a statement that starts with a ( ) group still has its redirections checked
    denied(w, "Bash", "(echo x) > app/a.txt");
    denied(w, "PowerShell", "(Get-Content notes.md) -replace 'a','b' > app\\theme\\web\\a.scss");
    // 3. targets built whole at run time: refused near the checkout or when the command names it
    denied(w, "Bash", "f=$(echo app/a.txt); echo x > \"$f\"");
    denied(w, "PowerShell", "$f = Join-Path app 'a.txt'; Set-Content $f x");
    denied(w, "PowerShell", "Set-Content -Path ('app'+'\\a.txt') x");
    passes(w, "Bash", "echo x > $(mktemp)", tmp);
    // 4. mxcli diag --fix and tui
    denied(w, "Bash", "mxcli diag --check-units --fix -p app/Demo.mpr");
    denied(w, "Bash", "mxcli tui -p app/Demo.mpr");
    passes(w, "Bash", "mxcli diag --check-units -p app/Demo.mpr");
    // 5. bundled short flags, xargs -I, find -exec, cmd's own switches
    denied(w, "Bash", "cp -rt app/javasource notes.md");
    denied(w, "Bash", "ls *.md | xargs -I {} cp {} app/javasource/");
    denied(w, "Bash", "find . -name '*.md' -exec cp {} app/javasource/ \\;");
    denied(w, "Bash", "find app -name '*.java' -exec rm {} \\;");
    passes(w, "Bash", `find app -name '*.java' -exec cp {} "${tmp.replace(/\\/g, "/")}" \\;`);
    denied(w, "PowerShell", "cmd /c copy /y notes.md app\\b.md");
    // 6. patterns at the workspace root: judged on what they match
    fs.mkdirSync(path.join(w.ws, "tests-wt-a"));
    fs.mkdirSync(path.join(w.ws, "docs"));
    fs.writeFileSync(path.join(w.ws, "a.png"), "x");
    fs.writeFileSync(path.join(w.ws, "b.tmp"), "x");
    for (const c of ["rm -f *.png", "rm -rf tests-wt-*", "mv *.md docs/", "for f in *.png; do rm \"$f\"; done"]) passes(w, "Bash", c);
    for (const c of ["Remove-Item tests-wt-* -Recurse", "Get-ChildItem *.tmp | Remove-Item"]) passes(w, "PowerShell", c);
    for (const c of ["rm -rf *", "rm -rf ap*", "rm -rf */mprcontents"]) denied(w, "Bash", c);
    denied(w, "PowerShell", "Remove-Item a* -Recurse");
    // 7. mxcli as a word inside other text is not a command
    passes(w, "Bash", "node x.mjs --log out/mxcli.log --suite test");
    denied(w, "Bash", "python -c \"import subprocess; subprocess.run(['mxcli', 'exec', 'x.mdl'])\"");
  } finally { w.done(); }
});

test("last review: MDL strings, splatting, nested shells, built paths, .NET, writers, xargs names, link gap", () => {
  const w = workspace();
  try {
    const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "mx-scratch-")));
    // 1. MDL strings and comments read in one pass
    denied(w, "Bash", "mxcli -p app/Demo.mpr -c \"SEARCH '--'; DROP ENTITY Main.X\"");
    denied(w, "Bash", "mxcli -p app/Demo.mpr -c \"SEARCH '/*'; CREATE ENTITY Main.X (A: String); SEARCH '*/';\"");
    passes(w, "Bash", "mxcli -p app/Demo.mpr -c \"SEARCH 'drop -- table'; SHOW ENTITIES -- CREATE later\"");
    // 2. PowerShell splatting
    denied(w, "PowerShell", "$a=@('exec','x.mdl'); mxcli @a");
    denied(w, "PowerShell", "mxcli @a");
    // 3. nested shells
    denied(w, "Bash", "cmd //c\"echo x > app\\a.txt\"");
    denied(w, "PowerShell", "cmd /c\"echo x > app\\a.txt\"");
    denied(w, "Bash", "bash -c -- 'echo x > app/a.txt'");
    denied(w, "Bash", "echo 'echo x > app/a.txt' | bash");
    denied(w, "Bash", "bash <<< 'echo x > app/a.txt'");
    denied(w, "PowerShell", "'Set-Content app\\a.txt x' | powershell -Command -");
    denied(w, "Bash", "cat script.sh | bash", w.app);
    passes(w, "Bash", "cat script.sh | bash", tmp);
    denied(w, "Bash", "ls | xargs sh -c 'echo x > app/a.txt'");
    denied(w, "Bash", "find . -name '*.md' -exec sh -c 'cp \"$1\" app/javasource/' _ {} \\;");
    passes(w, "Bash", "echo 'echo hi > out.txt' | bash");
    // 4+5. removes of a built path from a folder holding the checkout are refused; writes there pass
    for (const c of ["for d in */; do rm -rf \"$d\"javasource; done", "rm -rf \"$(ls -d a*p)/javasource\""]) denied(w, "Bash", c);
    denied(w, "PowerShell", "Get-ChildItem -Directory | ForEach-Object { Remove-Item $_ -Recurse -Force }");
    for (const c of ["tmp=$(mktemp); echo x > \"$tmp\"", "echo x > \"$SCRATCH_UNSET_Y/run-1.log\""]) passes(w, "Bash", c);
    passes(w, "PowerShell", "$t = New-TemporaryFile; Set-Content $t x");
    passes(w, "PowerShell", "$p = Join-Path $env:TEMP x.txt; 'x' | Out-File $p");
    // 6. .NET calls judge the path they are given, built or not
    denied(w, "PowerShell", "[IO.File]::WriteAllText((Join-Path $PWD 'app\\a.txt'),'x')");
    passes(w, "PowerShell", `[IO.File]::WriteAllText((Join-Path '${tmp}' 'a.txt'),'x')`);
    // 8. more writers
    denied(w, "Bash", "env -C app touch a.txt");
    denied(w, "PowerShell", "Start-Transcript -Path app\\a.txt");
    denied(w, "Bash", "awk '{ print > \"app/a.txt\" }' notes.md");
    denied(w, "Bash", "sort notes.md | sponge app/a.txt");
    for (const c of ["mxcli.cmd exec x.mdl", "mxcli.bat exec x.mdl", "mxcli widget docs -p app/Demo.mpr", "mxcli widget extract x.mpk", "mxcli fmt -w x.mdl"]) denied(w, "Bash", c);
    denied(w, "PowerShell", "& .\\mxcli.ps1 exec x.mdl");
    passes(w, "Bash", "awk '{ print $1 }' notes.md > out.txt");
    // find from a folder holding the checkout: refused only when it can reach a file in the checkout
    fs.writeFileSync(path.join(w.app, "theme", "web", "logo.png"), "x");
    denied(w, "Bash", "find . -name '*.png' -exec rm {} \\;");
    passes(w, "Bash", "find . -name '*.orig' -delete");
    denied(w, "Bash", "find . -type f -delete");
    passes(w, "Bash", "find . -path ./app -prune -o -name '*.png' -exec rm {} \\;");
    // 9. names piped into xargs are judged against the folder it runs in
    fs.mkdirSync(path.join(w.ws, "docs"), { recursive: true });
    denied(w, "Bash", "echo ../app | xargs rm -rf", path.join(w.ws, "docs"));
    passes(w, "Bash", "echo old.log | xargs rm -f", path.join(w.ws, "docs"));
  } finally { w.done(); }
});

test("fails closed: an unreadable event, and an internal error near the checkout, are refused", () => {
  const w = workspace();
  try {
    const raw = (input, cwd) => {
      const r = spawnSync("node", [HOOK], { input, encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: w.ws } });
      assert.equal(r.status, 0);
      return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput.permissionDecision : null;
    };
    assert.equal(raw("{not json"), "deny");
    // 200 nested $( ) overflows the shell reader: an internal error, not a refusal
    const deep = "echo " + "$(".repeat(200) + "x" + ")".repeat(200);
    const ev = (cwd) => JSON.stringify({ tool_name: "Bash", tool_input: { command: deep }, cwd });
    assert.equal(raw(ev(w.app)), "deny");
    assert.equal(raw(ev(w.ws)), "deny");
    assert.equal(raw(ev(fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "mx-scratch-"))))), null);
  } finally { w.done(); }
});

test("guard-exec is wired for Bash and PowerShell, fails closed, and sits on the safety floor", async () => {
  const cfg = JSON.parse(fs.readFileSync(path.join(PLUGIN, "hooks", "hooks.json"), "utf8"));
  const entry = cfg.hooks.PreToolUse.find((e) => e.matcher === "Bash|PowerShell");
  const h = entry.hooks.find((x) => /guard-exec\.mjs/.test(x.command));
  assert.ok(h, "guard-exec.mjs is on the Bash|PowerShell matcher");
  assert.equal(h.onFailure, "block");
  const S = await import("../lib/settings.mjs");
  assert.deepEqual(S.normalize({}, null).checkoutWrites.allowedPaths, []);
  assert.deepEqual(S.normalize({ checkoutWrites: { allowedPaths: "theme" } }, null).checkoutWrites.allowedPaths, []);
  assert.ok(S.normalize({ checkoutWrites: { allowedPaths: "theme" } }, null).problems.some((p) => /checkoutWrites\.allowedPaths/.test(p)));
  const f = S.FLOOR.find((x) => x.id === "command-writes");
  assert.ok(f && f.hooks.includes("guard-exec.mjs") && f.exceptions.length === 0);
  const core = fs.readFileSync(path.join(PLUGIN, "core.md"), "utf8");
  assert.match(core, /command line never writes the model/);
  assert.match(core, /checkoutWrites\.allowedPaths/);
  // other tools are not its business
  const r = spawnSync("node", [HOOK], { input: JSON.stringify({ tool_name: "Write", tool_input: { file_path: "x", content: "mxcli exec" } }), encoding: "utf8" });
  assert.equal(r.stdout, "");
});
