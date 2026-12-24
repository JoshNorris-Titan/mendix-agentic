// The command-write guard (hooks/guard-exec.mjs): mxcli only reads and mx writes only a closed app. Shell writes into a Mendix checkout are
// not its business (SPB-038). Each test runs the hook as Claude Code would (one JSON event on stdin) in a throwaway
// workspace under the OS temp folder.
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
      // what lint-register.mjs --command prints, with the redirect added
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

test("mx: looking always goes through; writing needs the app closed, and takes a restore point", () => {
  const w = workspace();
  const git = (...a) => { const r = spawnSync("git", ["-C", w.app, "-c", "user.name=t", "-c", "user.email=t@example.com", ...a], { encoding: "utf8" }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };
  const lock = path.join(w.app, "Demo.mpr.lock"), log = path.join(w.ws, ".claude", "state", "checkpoints.log");
  try {
    git("init", "-q"); git("add", "-A"); git("commit", "-qm", "x");
    fs.writeFileSync(path.join(w.app, "Demo.mpr"), "changed");
    const writes = ["convert --in-place app/Demo.mpr", "update-widgets app/Demo.mpr", "module-import x.mpk app/Demo.mpr", "convert --in-place app", "merge $BASE a b"];
    // closed (no lock, or one a crash left behind): all of them run, each after a restore point
    for (const l of [null, JSON.stringify({ ProcessId: 999999999 })]) {
      if (l) fs.writeFileSync(lock, l);
      for (const c of writes) passes(w, "Bash", `mx ${c}`);
    }
    const lines = fs.readFileSync(log, "utf8").trim().split("\n");
    assert.equal(lines.length, writes.length * 2);
    const sha = lines[0].split("\t")[1];
    assert.match(sha, /^[0-9a-f]{40}$/);
    assert.equal(git("show", `${sha}:Demo.mpr`), "changed");
    // open: refused, naming the app; looking still works, and so does writing a copy somewhere else
    fs.writeFileSync(lock, JSON.stringify({ ProcessId: process.pid }));
    for (const c of writes) assert.match(denied(w, "Bash", `mx ${c}`), /Demo\.mpr, which is open in Studio Pro/);
    denied(w, "PowerShell", "& \"C:\\Program Files\\Mendix\\11.12.6\\modeler\\mx.exe\" convert --in-place app\\Demo.mpr");
    passes(w, "PowerShell", "& \"C:\\Program Files\\Mendix\\11.12.6\\modeler\\mx.exe\" check app\\Demo.mpr");
    passes(w, "Bash", "\"/c/Program Files/Mendix/11.12.6/modeler/mx.exe\" show-version app/Demo.mpr");
    passes(w, "Bash", "mx --help");
    fs.mkdirSync(path.join(w.ws, "copy")); fs.writeFileSync(path.join(w.ws, "copy", "Demo.mpr"), "x");
    passes(w, "Bash", "mx convert --in-place copy");
    passes(w, "Bash", "mx create-project --app-name New");
    assert.equal(fs.readFileSync(log, "utf8").trim().split("\n").length, writes.length * 2 + 1, "a looking command takes none");
    // the app is the one the command is in by then
    passes(w, "Bash", "cd copy && mx update-widgets Demo.mpr");
    passes(w, "PowerShell", "Set-Location copy; mx convert --in-place .");
    passes(w, "Bash", "mx convert app/Demo.mpr out"); // only reads app
    passes(w, "Bash", "mx show-private-values");
    denied(w, "Bash", "cd copy && cd ../app && mx update-widgets Demo.mpr");
    denied(w, "Bash", "mx merge $(x) copy/Demo.mpr copy/Demo.mpr"); // the unread name may be the open app
    denied(w, "Bash", 'MX=$(which mx); "$MX" convert --in-place app/Demo.mpr');
    denied(w, "PowerShell", "$mx = Join-Path 'C:\\x' 'mx.exe'; & $mx convert --in-place app\\Demo.mpr");
    denied(w, "PowerShell", "Start-Process mx.exe -ArgumentList 'convert','--in-place','app\\Demo.mpr' -Wait");
    passes(w, "PowerShell", "Start-Process mx.exe -ArgumentList 'check','app\\Demo.mpr' -Wait");
    passes(w, "PowerShell", "Start-Process mx.exe -ArgumentList 'update-widgets','copy\\Demo.mpr' -Wait"); // closed, whatever the workspace's app is
    passes(w, "PowerShell", "& $git merge origin/main");
    passes(w, "Bash", 'GIT=$(which git); "$GIT" merge origin/main');
    // new files are in the restore point, and what is staged stays as it was
    fs.rmSync(lock); git("checkout", "--", "Demo.mpr"); fs.mkdirSync(path.join(w.app, "mprcontents"), { recursive: true }); fs.writeFileSync(path.join(w.app, "mprcontents", "new.mxunit"), "n");
    passes(w, "Bash", "mx convert --in-place app");
    assert.equal(git("show", `${fs.readFileSync(log, "utf8").trim().split("\n").at(-1).split("\t")[1]}:mprcontents/new.mxunit`), "n");
    assert.match(git("status", "--porcelain"), /^\?\? mprcontents/m);
  } finally { w.done(); }
});


test("shell writes into the checkout are not the guard's (SPB-038)", () => {
  const w = workspace();
  try {
    for (const c of [
      "echo x > app/a.txt",
      "echo x >> app/theme/web/main.scss",
      "cd app && touch new.txt",
      "cp notes.md app/javasource/",
      "mv app/theme/web/main.scss ../old.scss",
      "rm -rf app/mprcontents",
      "sed -i 's/a/b/' app/theme/web/main.scss",
      "cat > app/x.txt <<'EOF'\nhello\nEOF",
      "unzip widgets.zip -d app/widgets",
      "find app -name '*.tmp' -delete",
      "bash -c 'echo x > app/a.txt'",
      "echo 'echo x > app/a.txt' | bash",
      "cat script.sh | bash",
      "cd \"$UNKNOWN_DIR_X\" && echo x > a.txt",
      "echo x > $(mktemp)",
      "rm -rf app",
    ]) passes(w, "Bash", c, w.ws);
    passes(w, "Bash", "rm -rf .", w.app);
    for (const c of [
      "Set-Content -Path app\\a.txt -Value 'x'",
      "'x' | Out-File app\\a.txt",
      "New-Item -ItemType Directory -Force app\\newdir",
      "Remove-Item -Recurse -Force app\\mprcontents",
      "Copy-Item notes.md -Destination app\\",
      "Expand-Archive w.zip -DestinationPath app\\widgets",
      "Get-ChildItem -Path app -Recurse | Remove-Item",
      "cmd /c \"echo x > app\\a.txt\"",
      "robocopy . app\\javasource notes.md",
    ]) passes(w, "PowerShell", c);
  } finally { w.done(); }
});

test("mxcli forms the reviews found: prefixes, MDL, splatting, nested shells, built commands, mentions", () => {
  const w = workspace();
  try {
    // prefix commands with option values
    for (const c of ["nice -n 10 mxcli exec x.mdl", "sudo -u x mxcli exec x.mdl", "npx mxcli exec x.mdl", "mxcli -v exec x.mdl",
      "env -C app mxcli exec x.mdl", "timeout -s KILL 5 mxcli exec x.mdl", "cmd //c mxcli exec x.mdl"]) denied(w, "Bash", c);
    // MDL: a changing statement on its own line; a module named like a keyword is still a read
    denied(w, "Bash", "mxcli -p app/Demo.mpr -c \"DESCRIBE ENTITY M.X\nCREATE ENTITY M.Y (A: String)\"");
    passes(w, "Bash", "mxcli -p app/Demo.mpr -c \"DESCRIBE MICROFLOW Import.ACT_X\"");
    denied(w, "Bash", "mxcli lint -p app/Demo.mpr -c \"DROP ENTITY Core.X\"");
    denied(w, "Bash", "mxcli -p app/Demo.mpr --timeout 30 -c \"DROP ENTITY Core.X\"");
    // MDL strings and comments read in one pass
    denied(w, "Bash", "mxcli -p app/Demo.mpr -c \"SEARCH '--'; DROP ENTITY Main.X\"");
    denied(w, "Bash", "mxcli -p app/Demo.mpr -c \"SEARCH '/*'; CREATE ENTITY Main.X (A: String); SEARCH '*/';\"");
    passes(w, "Bash", "mxcli -p app/Demo.mpr -c \"SEARCH 'drop -- table'; SHOW ENTITIES -- CREATE later\"");
    // mxcli diag --fix, tui, widget docs/extract, fmt -w, script wrappers
    for (const c of ["mxcli diag --check-units --fix -p app/Demo.mpr", "mxcli tui -p app/Demo.mpr", "mxcli.cmd exec x.mdl", "mxcli.bat exec x.mdl",
      "mxcli widget docs -p app/Demo.mpr", "mxcli widget extract x.mpk", "mxcli fmt -w x.mdl"]) denied(w, "Bash", c);
    passes(w, "Bash", "mxcli diag --check-units -p app/Demo.mpr");
    passes(w, "Bash", "mxcli lint -p app/Demo.mpr -o app/lint.txt");
    denied(w, "PowerShell", "& .\\mxcli.ps1 exec x.mdl");
    // PowerShell splatting
    denied(w, "PowerShell", "$a=@('exec','x.mdl'); mxcli @a");
    denied(w, "PowerShell", "mxcli @a");
    // nested shells and literal scripts on stdin
    denied(w, "Bash", "bash -c -- 'mxcli exec x.mdl'");
    denied(w, "Bash", "echo 'mxcli exec x.mdl' | bash");
    denied(w, "Bash", "bash <<< 'mxcli exec x.mdl'");
    denied(w, "Bash", "bash <<'EOF'\nmxcli exec x.mdl\nEOF");
    denied(w, "PowerShell", "'mxcli exec x.mdl' | powershell -Command -");
    denied(w, "Bash", "(cd app && mxcli exec x.mdl)");
    denied(w, "Bash", "echo $(mxcli exec x.mdl)");
    // stdin the guard can't read: the whole command is checked for a literal mxcli write
    denied(w, "Bash", "{ echo 'mxcli exec x.mdl'; } | bash");
    denied(w, "Bash", "(echo 'mxcli -p app/Demo.mpr exec x.mdl') | bash");
    denied(w, "PowerShell", "& { 'mxcli exec x.mdl' } | powershell -Command -");
    passes(w, "Bash", "cat script.sh | bash");
    passes(w, "Bash", "bash < script.sh");
    passes(w, "Bash", "{ echo 'ls'; } | bash");
    passes(w, "Bash", "mxcli -p app/Demo.mpr -c \"SHOW MODULES\" > \"$PWD/out.txt\"");
    // mxcli as a word inside other text is not a command; a program running it is
    passes(w, "Bash", "node x.mjs --log out/mxcli.log --suite test");
    denied(w, "Bash", "python -c \"import subprocess; subprocess.run(['mxcli', 'exec', 'x.mdl'])\"");
    denied(w, "Bash", "find . -name '*.mdl' -exec mxcli exec {} \\;");
  } finally { w.done(); }
});

test("PowerShell: every kind of assignment target, and a param(...) on the same line, still show the command after it", () => {
  const w = workspace();
  try {
    for (const t of ["$x", "[string]$x", "[string[]]$x", "$r.out", "$r['a']", "$a, $b", "($x)", "$x +", "$script:x"]) { denied(w, "PowerShell", `${t}= mxcli exec x.mdl`); passes(w, "PowerShell", `${t}= mxcli lint`); }
    denied(w, "PowerShell", "$x | % { $_.r = mxcli exec x.mdl }"); denied(w, "PowerShell", "& { param($x) mxcli exec $x }"); denied(w, "PowerShell", "function F { param([string]$x = 'a)') mxcli rename a b }");
    for (const c of ["$x['a'] = 'mxcli exec x'; iex $x['a']", "$h.cmd = 'mxcli exec x'; Invoke-Expression $h.cmd", "$a, $b = 'mxcli exec x', 'y'; iex $a", "$a = 'mxcli exec x','y'; iex $a[0]", "&mxcli exec x", "$r = &mxcli exec x", "$s = @'\nmxcli exec x\n'@\niex $s", "& { param([string]$q='DROP MODULE X') mxcli -c $q }"]) denied(w, "PowerShell", c);
    for (const c of ["param([string]$q='SHOW MODULES') mxcli -c $q", "& { param($p = 'a,b', [string]$q = \"SHOW MODULES\") mxcli -c $q }", "&mxcli lint", "$x -match 'a'"]) passes(w, "PowerShell", c);
    passes(w, "PowerShell", "& { param($x) mxcli search $x }");
  } finally { w.done(); }
});

test("fails closed: an unreadable event, and an internal error on a command naming mxcli or mx, are refused", () => {
  const w = workspace();
  try {
    const raw = (input) => {
      const r = spawnSync("node", [HOOK], { input, encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: w.ws } });
      assert.equal(r.status, 0);
      return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput.permissionDecision : null;
    };
    assert.equal(raw("{not json"), "deny");
    // 200 nested $( ) overflows the shell reader: an internal error, not a refusal
    const deep = "$(".repeat(200) + "x" + ")".repeat(200);
    const ev = (command) => JSON.stringify({ tool_name: "Bash", tool_input: { command }, cwd: w.app });
    assert.equal(raw(ev("echo " + deep)), null);
    assert.equal(raw(ev("mxcli show entities " + deep)), "deny");
    assert.equal(raw(ev("mx check " + deep)), "deny");
  } finally { w.done(); }
});

test("guard-exec is wired for Bash and PowerShell, fails closed, and sits on the safety floor", async () => {
  const cfg = JSON.parse(fs.readFileSync(path.join(PLUGIN, "hooks", "hooks.json"), "utf8"));
  const entry = cfg.hooks.PreToolUse.find((e) => e.matcher === "^(Bash|PowerShell|Monitor)$");
  const h = entry.hooks.find((x) => /guard-exec\.mjs/.test(x.command));
  assert.ok(h, "guard-exec.mjs is on the Bash|PowerShell matcher");
  assert.equal(h.onFailure, "block");
  const S = await import("../lib/settings.mjs");
  // the setting is gone: a project that still has it gets no problem reported
  assert.deepEqual(S.normalize({ checkoutWrites: { allowedPaths: ["theme"] } }, null).problems, []);
  const f = S.FLOOR.find((x) => x.id === "command-writes");
  assert.ok(f && f.hooks.includes("guard-exec.mjs") && f.exceptions.length === 0);
  assert.doesNotMatch(f.rule, /checkout/);
  const core = fs.readFileSync(path.join(PLUGIN, "core.md"), "utf8");
  assert.match(core, /mxcli never writes the model/);
  assert.doesNotMatch(core, /checkoutWrites/);
  // other tools are not its business
  const r = spawnSync("node", [HOOK], { input: JSON.stringify({ tool_name: "Write", tool_input: { file_path: "x", content: "mxcli exec" } }), encoding: "utf8" });
  assert.equal(r.stdout, "");
});
