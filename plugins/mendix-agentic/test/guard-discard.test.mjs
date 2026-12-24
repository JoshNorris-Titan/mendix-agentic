// SPB-281: git commands that can throw away uncommitted work wait for a yes Josh types (hooks/guard-discard.mjs, hooks/git-discard.mjs).
// The commands are only read, never run, but for the harmless ones in a temporary repository; the notes of a yes go to a temporary folder.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { discards } from "../hooks/git-discard.mjs";
import { sent } from "./typed-helpers.mjs";

const HOOKS = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "hooks");
const root = fs.mkdtempSync(path.join(os.tmpdir(), "mx-discard-"));
after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
const LOG = path.join(root, "session.jsonl");
const S = "0a0a0a0a-1111-2222-3333-555555555555";
const ENV = { ...process.env, LOCALAPPDATA: path.join(root, "local"), CLAUDE_CODE_ENTRYPOINT: "cli", CLAUDE_PROJECT_DIR: root };
delete ENV.MENDIX_AUTONOMOUS_RUN;
const run = (hook, event, env = {}) => {
  const r = spawnSync(process.execPath, [path.join(HOOKS, hook)], { input: JSON.stringify({ session_id: S, cwd: root, ...event }), encoding: "utf8", env: { ...ENV, ...env } });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout ? JSON.parse(r.stdout) : null;
};
const guard = (command, more = {}, env) => run("guard-discard.mjs", { hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command }, ...more }, env);
const type = (prompt, more = {}, env) => run("portal-yes.mjs", { hook_event_name: "UserPromptSubmit", prompt, ...sent(LOG), ...more }, env)?.hookSpecificOutput.additionalContext ?? null;
const why = (o) => o?.hookSpecificOutput.permissionDecisionReason ?? null;
const wordOf = (o) => why(o).match(/exactly `(yes [0-9a-f]{6})`/)?.[1];

const Q = "`", R = String.raw;
const BOTH = ["git reset --hard", "git checkout -- a.txt", "git checkout main", "git checkout .", "git restore .", "git clean -fd", "git clean -nf", "git clean -n -f", "git clean -d", "git clean -n $x", "git clean -d .", "git clean -d -- -n", "git clean -n -e x", "git switch --create x --discard-changes", "git stash list -n 5 6", "cmd=$(cat <<'EOF'\ngit reset --hard\nEOF\n)\nssh box \"$cmd\"", "cmd=$(cat <<'EOF'\ngit reset --hard\nEOF\n)\nbash -c \"$cmd\"", "cmd=$(cat <<'EOF'\ngit reset --hard\nEOF\n)\neval $cmd", "cmd=$(cat <<'EOF'\ngit stash\nEOF\n)\nbash <<< \"$cmd\"", "git clean -n --force", "git stash -h x", "git stash list --format=%h --output=x", "git stash", "git stash push -u", "git stash pop", "git stash drop", "git stash clear",
  "git switch main", "git switch -C x", "git switch -c x main", "git switch -f -c x", "git checkout -B x", "git checkout -b x origin/main", "git checkout -b x", "git checkout -b ticket/X-1", "git checkout -f -b x", "git switch -c", "git switch --discard-changes x", "git stash list --output=x", "git stash show --output=a.txt",
  "git -C ../app reset --hard", 'git -C "C:/My Apps/x" reset --hard', "git -c core.autocrlf=false checkout .", "git -c x=y -C z restore .", "git -c alias.x=reset x --hard", "git --git-dir=.git --work-tree=. reset --hard", "git --git-dir .git clean -fdx", "git -c a.b=c stash list",
  "git.exe reset --hard", "GIT RESET --hard", "git --no-pager stash", "cd app && git reset --hard", "git status; git stash", "git status | git stash", "git status\ngit clean -fd", "git fetch || git switch main", "git stash list && git stash drop", "git switch -c x && git reset --hard",
  "cmd /c git reset --hard", 'cmd /c "git reset --hard"', 'cmd.exe /d /c "echo hi & git clean -fd"', 'cmd /c "cd app && git checkout ."', 'cmd /c "if exist x git reset --hard"', 'cmd /c "call git reset --hard"', 'cmd /c "for %i in (a) do git checkout %i"', 'cmd /c "git re^set --hard"',
  'bash -c "git reset --hard"', "bash -lc 'cd x; git stash'", 'powershell -Command "git reset --hard"', "powershell -NoProfile -Command git clean -fd", 'pwsh -c "cd x; git restore ."', 'powershell -Command "cmd /c git reset"', 'powershell -NoProfile "git reset"',
  "wsl git reset --hard", 'wsl bash -c "git reset --hard"', "npx git checkout .", 'ssh box "git -C app reset --hard"', "ssh -p 22 u@box git clean -fd", "git submodule foreach git reset --hard", "git submodule foreach --recursive 'git clean -xfd'", 'git rebase -x "git reset --hard" main', "git bisect run git checkout .",
  `node -e "require('child_process').execSync('git reset --hard')"`, `node -e "require('child_process').execFileSync('git', ['-C', 'a b', 'checkout', '.'])"`, `python -c "import os; os.system('git stash')"`];
const BASH = ["g''it re\"set\" --hard", R`git re\set --hard`, R`\git reset --hard`, "git \\\n  reset --hard", R`"C:/Program Files/Git/cmd/git.exe" reset --hard`, R`/c/Program\ Files/Git/bin/git reset`, "sudo git reset", "X=1 git reset", "env A=b git clean -fd", "time git stash", "nohup git reset &", "(cd x; git reset --hard)", "{ git reset --hard; }",
  "echo $(git stash)", `echo ${Q}git stash${Q}`, 'x="$(git checkout .)"', "if git stash; then echo ok; fi", "if true; then git reset; fi", "for f in a b; do git checkout $f; done", "for c in reset clean; do git $c; done", "c=reset; git $c --hard", "g=git; $g reset --hard", 'c="git reset --hard"; $c', 'eval "git reset --hard"', "f() { git reset --hard; }; f",
  "case x in x) git reset;; esac", "trap 'git stash' EXIT", "echo 'git reset --hard' | bash", "bash <<'EOF'\ngit reset --hard\nEOF", "bash <<< 'git reset'", "cat <<EOF\n$(git reset --hard)\nEOF", `cat <<EOF\nit's ${Q}git stash${Q}\nEOF`, "{ echo git reset --hard; } | bash", "git ls-files -m | xargs git checkout --", "echo reset | xargs git", "find . -name x -exec git checkout {} \\;",
  "setsid git reset", "busybox sh -c 'git reset'", '"$GIT" reset --hard', "$(which git) reset --hard", "git ${x:-reset} --hard", 'git "$@"; : reset', "alias g=git; g reset", "ssh box <<'EOF'\ngit reset --hard\nEOF", "python - <<'EOF'\nimport subprocess\nsubprocess.run(['git','reset','--hard'])\nEOF", "cmd //c git reset --hard", 'git checkout -b "$b"', "git switch -c x$(date)", "git-reset --hard", "$(git --exec-path)/git-reset --hard",
  '"$(which git)" -C x reset --hard', '"$GIT" --no-pager -C "$D" checkout main', '"$GIT" -c a.b=c stash', "git ls-files | xargs -0 -n 1 git checkout --", "ls | xargs -I {} git -C {} reset --hard", "ls | xargs -I{} sh -c 'git -C {} stash'", "ls | xargs sudo git restore", "ls | xargs git stash list", "ls | xargs git -C", "find . -name .git -execdir git clean -fd \\; -print", "find . -exec grep -l x {} \\; -exec git checkout {} +",
  'python - <<EOF\nimport subprocess\nsubprocess.run([\n "git", "-C", repo,\n "checkout", "main"\n])\nEOF', "node -e 'require(\"child_process\").execFileSync(\"git\", [\n  \"reset\", \"--hard\"\n])'"];
const PS = ["& git reset --hard", "& 'C:\\Program Files\\Git\\cmd\\git.exe' reset --hard", `git re${Q}set --hard`, `git ${Q}\n reset --hard`, "& { git stash }", "if ($x) { git checkout . }", "foreach ($f in $l) { git restore $f }", "$r = git stash", "$c = 'reset'; git $c", "$a = 'reset','--hard'; git @a", "iex 'git reset --hard'", "Invoke-Expression \"git stash\"", "'git reset --hard' | iex", "git --% reset --hard", "$(git stash)",
  "Start-Process git -ArgumentList 'reset','--hard'", "Start-Process -FilePath git.exe -ArgumentList @('-C','a b','clean','-fd')", "[Diagnostics.Process]::Start('git','reset --hard')", "Invoke-Command { git reset }", "Set-Alias g git; g reset", "try { git clean -fd } catch {}", "function f { git reset }; f", "$git = 'git'; & $git reset", "& $git reset --hard",
  "&git reset --hard", "$r = &git stash", "& { &git stash }", "1; &git stash", "& $git -C x stash -match 'y'", "$h.cmd = 'git reset --hard'; iex $h.cmd", "$x['a'] = 'git stash'; iex $x['a']", "$a, $b = 'git stash', 'y'; iex $a",
  ...["ssh box $s", "iex $s", "bash -c $s", "powershell -Command $s", "$s | iex", "$s | bash"].flatMap((run) => [`$s = @'\ngit reset --hard\n'@\n${run}`, `$s = @"\ncd x\ngit reset --hard\n"@\n${run}`]), "$x -match (git stash)", "$x -eq 1; git stash",
  "[string]$x = git checkout main", "[string[]]$x = git stash", "[ValidateSet('a]','b')][string] $x = git stash", "$r.out = git reset --hard", "$r['a'] = git reset --hard", "$r[$i].b = git stash", "$a, $b = git stash pop", "$a, [int]$r.x = git stash pop", "($x) = git stash", "${a b} = git stash", "[Foo]::Bar = git stash", "$x | % { $_.r = git stash }", "$x += git stash", "$a = 'git re'; $a += 'set --hard'; iex $a", "$h = @{ a = git stash }", "$h = @{ a = 1; b = git stash }", "$x = $y = git stash", "$x = if ($y) { git stash }",
  "function F { param($x) git reset --hard $x }", "& { param($x) git stash }", "Start-Job { param($d) git -C $d stash }", "& { param([string]$x = 'a)', $y) git stash }", "& { [CmdletBinding()] param($x) git stash }", "& { param($x) $r = git stash }",
  "& $git -C $d reset --hard", "& $git -c x=y checkout main", "& $exe --no-pager stash", "& $git -C $d $cmd; 'reset'"];

test("each form that can throw away work is caught, in Bash and in PowerShell", () => {
  const missed = [];
  for (const c of BOTH) for (const ps of [false, true]) if (!discards(c, ps)) missed.push(`${ps ? "PowerShell" : "Bash"}: ${c}`);
  for (const c of BASH) if (!discards(c, false)) missed.push(`Bash: ${c}`);
  for (const c of PS) if (!discards(c, true)) missed.push(`PowerShell: ${c}`);
  assert.deepEqual(missed, []);
});

test("forms that can't lose anything, other git, and commands that only mention one go through", () => {
  const stopped = [], no = (c, ps) => { if (discards(c, ps)) stopped.push(`${ps ? "PowerShell" : "Bash"}: ${c}`); };
  for (const c of ["git stash list", "git stash show", "git stash show -p", "git stash show stash@{0}", "git stash show -p stash@{12}", "git clean -n", "git clean --dry-run", "git clean -nd", "git clean -n -d", "git clean -ndX", "git clean -xn", "git clean --dry-run -d", "git clean -nd -- src", "git clean -n -d .", "git clean -ndq", "git clean -n src docs/a", "git stash list -n 5", "git stash list -n 5 --oneline", "git switch --create ticket/X-1", "git stash list -5", "git stash list --format=%gd", "git stash list --date=iso --oneline", "git -P stash list", "git reset -h", "git checkout --help", "git switch -c ticket/X-1", "git -C ../app stash list", "git --no-pager stash list", "cd app && git switch -c x",
    "git status", "git log --grep reset", 'git log --grep="git reset"', "git log -- restore/a.txt", "git diff main..checkout", "git show stash@{0}", "git branch clean-up", "git push origin switch", "git merge reset-branch", "git bisect reset", "git worktree add ../clean main", "git add checkout.md; git status", "git help reset", "git submodule foreach git status",
    'git commit -m "git reset --hard is refused now"', 'git commit -m "Fix: git stash; git clean -fd && git checkout ."', "git commit -m 'switch to main' && git push", "git tag -m 'a | git reset' v1", 'gh pr create --title "x" --body "Never run git reset --hard"', 'echo "git reset --hard"', "echo git reset --hard", 'grep -rn "git reset" .', "rg git checkout", "npm run clean && git status", 'node "C:/x/skills/version-control/scripts/vc.mjs" switch main', "node x.mjs --note 'git stash'",
    "cmd /c git status; echo reset", 'cmd /c "git stash list"', 'bash -c "git log --grep reset"', 'powershell -Command "git status; Write-Output reset"', "ssh box git log --grep reset", "claude --resume x 'git reset'", "node -e \"console.log('git reset --hard')\"", "cat docs/git/reset.md", "ls ~/git clean"]) { no(c, false); no(c, true); }
  for (const c of ["git commit -F - <<'EOF'\nStop `git reset --hard`\n\nit's $(git stash) too\nEOF", "git commit -m \"$(cat <<'EOF'\nSPB-1: git reset; git clean -fd\ngit checkout .\nEOF\n)\"", "cat > notes.md <<'EOF'\ngit reset --hard\nEOF", "git status # git reset", "python - <<'EOF'\ns = 'git reset --hard'\nopen('x.md','w').write(s)\nEOF", "printf 'git stash\\n' > notes.txt", "sed -n '/git reset/p' x | head", "awk '/git reset/' x", "find git -name reset", 'git ls-files | xargs grep -l "git reset"', 'find . -name "*.md" -exec grep -l "git stash" {} +', "find . -exec echo git reset \\;", "ls | xargs git log --", "ls | xargs -n 1 echo git reset", "'$PY' tool.py reset; git status", "python - <<'EOF'\nimport subprocess\nsubprocess.run(['git', 'status'])\nx = 'reset'\nEOF"]) no(c, false);
  for (const c of ["Select-String 'git reset' *.md", "$m = 'never git reset --hard'; Write-Host $m", "git commit -m @'\nStop git reset --hard\ngit stash\n'@", "if ($t -match 'git reset') { 'x' }", "<# git reset #> git status", "$r.note = 'git reset --hard'", "git log --oneline | Where-Object { $_ -match 'restore' }", "if ($b -eq 'clean') { 1 }", "$x -split 'reset'; git status", "$x = 'git a'; $x -replace 'git', 'reset'", "'git reset' -match 'reset'", "$n.Count -gt 1 -and $b -ceq 'stash'", "$m = @'\ngit reset --hard\n'@\ngit commit -m $m", "$m = @'\ngit reset --hard\n'@\n$m | Set-Content x.md", "git status 2>&1", "& { param($c = 'reset') git log $c }", "[string]$x = \"git stash\"", "$r['git reset'] = git status", "$a, $b = 'git reset', 'x'", "& { param($x = 'git reset') git status }", "if ($x.a -eq 'git stash') { git status }", "Get-ChildItem | Where-Object { $_.Name -match 'git checkout' }"]) no(c, true);
  assert.deepEqual(stopped, []);
});

test("the words come after what would run is shown; then the same command goes once", () => {
  const cmd = 'cd app && git reset --hard "a b"', first = guard(cmd), word = wordOf(first);
  assert.equal(first.hookSpecificOutput.permissionDecision, "deny"); assert.match(why(first), /^WAITING FOR JOSH: nothing was run/);
  for (const t of [cmd, root, word]) assert.ok(first.systemMessage.includes(t) && why(first).includes(t), t);
  assert.equal(wordOf(guard(cmd)), word, "the same words until it is used");
  assert.match(type(word), /yes to the git command [0-9a-f]{12} is noted.*that command only, once/);
  // something else isn't covered by it
  for (const [c, more] of [[`${cmd} `], ["cd app && git reset --hard a b"], [cmd, { cwd: os.tmpdir() }], [cmd, { tool_name: "PowerShell" }], [cmd, { session_id: "ffffffff-1111-2222-3333-444444444444" }]]) assert.notEqual(why(guard(c, more)), null, c);
  assert.equal(guard(cmd), null, "no decision of its own: the project's ask rules still apply");
  assert.match(why(guard(cmd)), /WAITING FOR JOSH/, "once");
});

test("what isn't a yes: other words, a program's, an agent's, one taken back, an old one", () => {
  const cmd = "git checkout -- notes.txt", waits = (m) => assert.match(why(guard(cmd)) ?? "", /WAITING FOR JOSH/, m);
  const word = wordOf(guard(cmd));
  for (const t of ["yes", "go ahead", "yes, reset it", `ok ${word}`, `${word} please`, "yes 0a0a0a"]) { type(t); waits(t); }
  type(word, {}, { CLAUDE_CODE_ENTRYPOINT: "sdk-cli" }); waits("a program"); type(word, {}, { MENDIX_AUTONOMOUS_RUN: "T-1" }); waits("hands-off"); type(word, { agent_id: "a" }); waits("an agent");
  type(word); type("wait, no"); waits("taken back");
  type(word); const notes = path.join(root, "local", "mendix-agentic", "portal-yes"), yes = fs.readdirSync(notes).find((f) => f.endsWith(".yes")), old = new Date(Date.now() - 11 * 60 * 1000);
  for (const f of [yes, yes.replace(/yes$/, "shown")]) fs.utimesSync(path.join(notes, f), old, old);
  assert.match(guard(cmd).systemMessage, /^Josh's yes ran out/); waits("over ten minutes old");
  // and Claude can't send it: by a command (also with quotes inside the words), a timer or another session
  const sent = word.replace("yes ", 'y"e"s '), send = (c) => run("guard-portal.mjs", { hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: c } });
  for (const w of [word, sent]) assert.match(why(send(`claude -p ${w} --resume ${S}`)), /words of a yes/);
  assert.match(why(run("portal-yes.mjs", { hook_event_name: "PreToolUse", tool_name: "SendMessage", tool_input: { message: word } })), /words of a yes/);
});

test("a yes typed before the command was shown counts for nothing", async () => {
  process.env.LOCALAPPDATA = ENV.LOCALAPPDATA;
  const { codeFor, words } = await import("../lib/portal-yes.mjs"), cmd = "git stash drop";
  assert.match(type(words(codeFor("git", "Bash", cmd, root))), /counts for nothing/);
  assert.match(why(guard(cmd)), /WAITING FOR JOSH/);
});

test("refused outright, with no words to type: a hands-off run, a session a program started, a subagent, no session", () => {
  for (const [re, more, env] of [[/hands-off run never/, {}, { MENDIX_AUTONOMOUS_RUN: "T-1" }], [/started by a program/, {}, { CLAUDE_CODE_ENTRYPOINT: "sdk-cli" }], [/subagent never.*main session/, { agent_id: "a1" }], [/which session/, { session_id: undefined }]]) {
    const o = guard("git stash", more, env); assert.equal(o.hookSpecificOutput.permissionDecision, "deny"); assert.match(why(o), re); assert.equal(wordOf(o), undefined);
    assert.equal(guard("git stash list", more, env), null, "a form that can't lose anything stays as it was");
  }
});

test("a character that can't be seen is written out", () => {
  assert.match(guard("git reset --hard \u202e; echo \u200b").systemMessage, /<U\+202E>; echo <U\+200B>/);
});

test("of several calls at once only one gets the yes", async () => {
  process.env.LOCALAPPDATA = ENV.LOCALAPPDATA;
  const { codeFor, said, shown, takeYes, words } = await import("../lib/portal-yes.mjs"), code = codeFor("x");
  assert.match(code.slice(0, 6), /^(?=.*\d)(?=.*[a-f])/); assert.equal(codeFor("x"), code); assert.notEqual(codeFor("x", ""), code);
  shown(S, code); said(S, words(code), sent(LOG));
  const taker = `import { takeYes } from ${JSON.stringify(new URL("../lib/portal-yes.mjs", import.meta.url).href)}; process.stdout.write(String(takeYes("${S}", "${code}")));`;
  const got = await Promise.all([1, 2, 3, 4].map(() => new Promise((r) => { let o = ""; const p = spawn(process.execPath, ["--input-type=module", "-e", taker], { env: ENV }); p.stdout.on("data", (d) => (o += d)); p.on("close", () => r(o)); })));
  assert.equal(got.filter((x) => x === "true").length, 1, got.join()); assert.equal(takeYes(S, code), false);
});

test("the harmless forms really keep uncommitted work", () => {
  const repo = path.join(root, "repo"); fs.mkdirSync(repo);
  const git = (...a) => execFileSync("git", ["-C", repo, "-c", "user.name=T", "-c", "user.email=t@example.com", ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  git("init", "-q", "-b", "main"); fs.writeFileSync(path.join(repo, "a.txt"), "one"); git("add", "-A"); git("commit", "-q", "-m", "one");
  fs.writeFileSync(path.join(repo, "a.txt"), "two"); git("stash"); fs.writeFileSync(path.join(repo, "a.txt"), "mine"); fs.writeFileSync(path.join(repo, "new.txt"), "new");
  for (const c of ["stash list", "stash show", "stash show -p stash@{0}", "stash list --format=%gd", "clean -n", "clean --dry-run", "clean -ndx", "clean -n -d", "clean -nd -- a.txt", "clean -n -d .", "clean -ndq", "stash list -n 5", "switch -c x", "switch --create x2", "stash -h"]) {
    assert.equal(discards(`git ${c}`, false), false, c); git(...c.split(" "));
    assert.equal(fs.readFileSync(path.join(repo, "a.txt"), "utf8"), "mine", c); assert.ok(fs.existsSync(path.join(repo, "new.txt")), c);
  }
});

test("git switch -c leaves an unfinished merge alone; git checkout -b doesn't, so it needs the yes", () => {
  const repo = path.join(root, "merge"); fs.mkdirSync(repo);
  const git = (...a) => spawnSync("git", ["-C", repo, "-c", "user.name=T", "-c", "user.email=t@example.com", ...a], { encoding: "utf8" }).status;
  const save = (t, m) => { fs.writeFileSync(path.join(repo, "a.txt"), t); git("add", "-A"); git("commit", "-q", "-m", m); };
  git("init", "-q", "-b", "main"); save("one", "1"); git("switch", "-q", "-c", "side"); save("side", "2"); git("switch", "-q", "main"); save("main", "3"); git("merge", "side");
  fs.writeFileSync(path.join(repo, "a.txt"), "both"); git("add", "-A");
  const merging = () => fs.existsSync(path.join(repo, ".git", "MERGE_HEAD"));
  assert.ok(merging()); assert.notEqual(git("switch", "-c", "x"), 0); assert.ok(merging());
  assert.equal(git("checkout", "-b", "y"), 0); assert.equal(merging(), false);
  assert.match(why(guard("git checkout -b y")), /`git switch -c <new>` needs no yes/);
});

test("a very long line is read well within the hook's time", () => {
  for (const line of ["git ".repeat(60000), "x".repeat(240000) + " git", 'git "'.repeat(48000), "git reset-".repeat(24000), "(".repeat(100) + "git\n".repeat(60000)])
    for (const c of [`node -e 'execSync(${JSON.stringify(line)})'; git status # reset`, `git commit -m '${line} reset'`, `for x in '${line}'; do git status; done # reset`]) { const t = Date.now(); discards(c, false); discards(c, true); const ms = Date.now() - t; assert.ok(ms < 8000, `${ms} ms: ${line.slice(0, 20)} ${c.slice(0, 20)}`); }
});

test("a long command is shown by its start and its end, with how much is left out; the yes is for all of it", () => {
  const cmd = (x) => `echo ${"a".repeat(3000)}${x}${"b".repeat(3000)}; git reset --hard`, one = guard(cmd("1")), two = guard(cmd("2"));
  for (const t of [one.systemMessage, why(one)]) { assert.ok(t.length < 4000, String(t.length)); assert.match(t, /\[\.\.\. 4024 characters in the middle aren't shown here; the yes covers them too \.\.\.\][^]*git reset --hard/); }
  assert.notEqual(wordOf(one), wordOf(two), "a difference in the part that isn't shown is another command");
});

test("in the background and outside the sandbox are shown, and a yes to one isn't a yes to the other", () => {
  const cmd = "git stash clear", g = (more) => guard(cmd, { tool_input: { command: cmd, ...more } });
  const plainOne = g({}), back = g({ run_in_background: true }), open = g({ dangerouslyDisableSandbox: true });
  assert.doesNotMatch(plainOne.systemMessage, /background|sandbox/); assert.match(back.systemMessage, /runs in the background/); assert.match(open.systemMessage, /runs outside Claude Code's sandbox/);
  assert.equal(new Set([plainOne, back, open].map(wordOf)).size, 3);
  type(wordOf(plainOne)); assert.match(why(g({ run_in_background: true })), /WAITING/); assert.equal(g({}), null);
});

test("notes that can't be written: refused with a sentence, not a crash", () => {
  const blocked = path.join(root, "blocked"); fs.writeFileSync(blocked, "a file where the folder should be");
  const o = guard("git stash", {}, { LOCALAPPDATA: blocked });
  assert.equal(o.hookSpecificOutput.permissionDecision, "deny"); assert.match(why(o), /can't be written .*portal-yes.*Nothing was run\. Tell Josh/); assert.equal(wordOf(o), undefined);
});

test("hooks.json runs it for Bash and PowerShell and blocks when it fails; an ordinary command loads nothing", () => {
  const h = JSON.parse(fs.readFileSync(path.join(HOOKS, "hooks.json"), "utf8")).hooks.PreToolUse.find((g) => g.matcher === "^(Bash|PowerShell|Monitor)$").hooks.find((x) => /guard-discard\.mjs/.test(x.command));
  assert.equal(h.onFailure, "block");
  assert.deepEqual([...fs.readFileSync(path.join(HOOKS, "guard-discard.mjs"), "utf8").matchAll(/^import .*from "(.+)"/gm)].map((m) => m[1]), ["node:fs"]);
  assert.equal(guard("git status"), null); assert.equal(guard("npm run clean"), null);
});
