// The git guard's path handling: Git Bash /c/... paths, literal and variable targets in
// PowerShell, separators inside quotes, and git inside sub-commands. Runs the hook as Claude
// Code would (one JSON event on stdin) against a throwaway workspace and Mendix checkout.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HOOK = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "hooks", "guard-git.mjs");
const WINDOWS = process.platform === "win32";

const git = (cwd, ...a) => execFileSync("git", ["-C", cwd, ...a], { encoding: "utf8" }).trim();

// A workspace repo with the Mendix checkout (a repo holding a .mpr) in "app", the way the
// starter lays one out. The folder name has a space, like real app folders.
function workspace() {
  const ws = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mx-gp-")), "My App");
  fs.mkdirSync(ws);
  git(ws, "init", "-q", "-b", "main");
  fs.writeFileSync(path.join(ws, ".gitignore"), "app/\n");
  const app = path.join(ws, "app");
  fs.mkdirSync(app);
  git(app, "init", "-q", "-b", "main");
  fs.writeFileSync(path.join(app, "Demo.mpr"), "index");
  return { ws, app, env: { CLAUDE_PROJECT_DIR: ws }, done: () => fs.rmSync(path.dirname(ws), { recursive: true, force: true }) };
}

// C:\Users\x -> /c/Users/x, the way Git Bash spells it.
const bashPath = (p, prefix = "") => prefix + p.replace(/^([A-Za-z]):[\\/]/, (_, d) => `/${d.toLowerCase()}/`).replace(/\\/g, "/");

function decide(tool, command, cwd, env) {
  const r = spawnSync("node", [HOOK], {
    input: JSON.stringify({ hook_event_name: "PreToolUse", tool_name: tool, tool_input: { command }, cwd }),
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
  assert.equal(r.status, 0, `guard-git exited ${r.status}: ${r.stderr}`);
  if (!r.stdout) return "allow";
  return JSON.parse(r.stdout).hookSpecificOutput.permissionDecision;
}

function cases(tool, list) {
  const w = workspace();
  try {
    for (const [want, make, cwd = "ws"] of list) {
      const command = make(w);
      assert.equal(decide(tool, command, w[cwd], w.env), want, `${tool}: ${command}`);
    }
  } finally { w.done(); }
}

test("git guard: Git Bash /c/... paths reach the Mendix checkout", { skip: !WINDOWS && "Git Bash drive paths are Windows-only" }, () => {
  cases("Bash", [
    ["deny", (w) => `git -C "${bashPath(w.app)}" commit -m x`],
    ["deny", (w) => `git -C "${bashPath(w.app)}" add -A`],
    ["deny", (w) => `git -C "${bashPath(w.app, "/cygdrive")}" push`],
    ["deny", (w) => `git -C "${bashPath(w.app, "/mnt")}" stash`],
    ["deny", (w) => `cd "${bashPath(w.app)}" && git commit -m x`],
    ["deny", (w) => `cd "${bashPath(w.app)}"; git checkout -b feature`],
    ["deny", (w) => `cd "${bashPath(w.ws)}" && cd app && git commit -m x`],
    ["deny", (w) => `git --git-dir="${bashPath(w.app)}/.git" commit -m x`],
    ["deny", (w) => `M="${bashPath(w.app)}"; git -C "$M" commit -m x`],
    ["deny", (w) => `git -C "$M" commit -m x`],
    ["allow", (w) => `git -C "${bashPath(w.app)}" status`],
    ["allow", (w) => `cd "${bashPath(w.app)}" && git log --oneline -5`],
    ["allow", (w) => `M="${bashPath(w.app)}"; git -C "$M" diff --stat`],
    // The workspace is not the checkout: a change there asks instead of being refused as
    // "no repo", which is what the unconverted /c/... path used to give.
    ["ask", (w) => `git -C "${bashPath(w.ws)}" commit -m notes`],
    ["ask", (w) => `cd "${bashPath(w.ws)}" && git add work/setup.md`],
  ]);
});

test("git guard: PowerShell literal -C paths, quoted separators, Set-Location", () => {
  cases("PowerShell", [
    ["allow", (w) => `git -C "${w.app}" status`],
    ["allow", (w) => `git -C '${w.app}' log --oneline -3`],
    ["allow", (w) => `git -C "${w.app}" log -1 --format="%h|%s; %an"`],
    ["allow", (w) => `git -C "${w.app}" status --short | Select-Object -First 5`],
    ["allow", (w) => `git -C "${w.app}" diff --stat 2>$null`],
    ["deny", (w) => `git -C "${w.app}" commit -m "notes; more | other"`],
    ["deny", (w) => `git -C "${w.app}" push`],
    ["deny", (w) => `Set-Location -Path "${w.app}"; git commit -m x`],
    ["deny", (w) => `Set-Location "${w.app}"; git reset --soft HEAD~1`],
    ["ask", (w) => `git -C "${w.ws}" commit -m notes`],
  ]);
});

test("git guard: a variable target is used only when assigned a literal once, before git", () => {
  cases("PowerShell", [
    ["allow", (w) => `$m = "${w.app}"; git -C $m status`],
    ["deny", (w) => `$m = "${w.app}"; git -C $m commit -m x`],
    ["deny", (w) => `$m = '${w.app}'; git -C $m add -A`],
    // Never assigned, assigned twice, assigned after git, or assigned from an expression:
    // the guard cannot know the value, so it refuses.
    ["allow", () => `git -C $m status`], // SPB-147: an unknown folder still lets look-only git through
    ["deny", (w) => `$m = "${w.ws}"; $m = "${w.app}"; git -C $m commit -m x`],
    ["deny", (w) => `git -C $m commit -m x; $m = "${w.ws}"`],
    ["deny", (w) => `$m = Join-Path "${w.ws}" "app"; git -C $m commit -m x`],
    ["deny", (w) => `if ($true) { $m = "${w.app}" }; git -C $m commit -m x`],
  ]);
});

test("git guard: git inside sub-commands and after heredocs is still judged", () => {
  cases("Bash", [
    ["deny", () => "echo $(git -C app commit -m x)"],
    ["deny", () => "echo \"$(git -C app commit -m x)\""],
    ["deny", () => "echo `git -C app commit -m x`"],
    ["allow", () => "echo $(git -C app rev-parse HEAD)"],
    // A quote opened in a heredoc body must not hide the git line after it.
    ["deny", () => "cat > notes.txt <<'EOF'\nit's here\nEOF\ngit -C app commit -m x\necho 'done'"],
  ]);
  cases("PowerShell", [
    ["deny", (w) => `Write-Output (git -C "${w.app}" commit -m x)`],
    ["allow", (w) => `$head = (git -C "${w.app}" rev-parse HEAD)`],
  ]);
});

// git.freeRepos (SPB-137): in a listed side repo, a plain command (nothing but `git -C <repo> …` statements)
// doing add, commit, push to a network remote, or a branch switch goes through without asking. Anything
// else still asks; destructive forms and the Mendix checkout are refused as everywhere; listing the
// checkout, the workspace or a plain folder frees nothing. Most cases come from two reviews of 1.10.0.
test("git guard: git.freeRepos lets a few plain, everyday changes through in a listed side repo only", () => {
  const w = workspace();
  try {
    const tests = path.join(w.ws, "tests");
    const ui = path.join(w.ws, "ui");
    for (const d of [tests, ui]) {
      fs.mkdirSync(d); git(d, "init", "-q", "-b", "main");
      git(d, "remote", "add", "origin", "https://example.invalid/x.git");
    }
    git(tests, "remote", "add", "local", w.app);
    git(tests, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "start");
    git(tests, "branch", "old");
    git(tests, "remote", "add", "multi", "https://example.invalid/y.git");
    git(tests, "remote", "set-url", "--add", "--push", "multi", "https://example.invalid/y.git");
    git(tests, "remote", "set-url", "--add", "--push", "multi", w.app);
    fs.mkdirSync(path.join(w.ws, "docs"));
    fs.mkdirSync(path.join(w.ws, ".claude"));
    fs.writeFileSync(path.join(w.ws, ".claude", "mendix-project.json"),
      JSON.stringify({ checkout: "app", git: { freeRepos: ["tests", "app", "docs", ".", "..", w.app] } }));
    const ps = [
      // the everyday shapes (Titan's e2e loop)
      ["allow", `git -C "${tests}" commit -m "fix: the login spec (sign-in)"`],
      ["allow", `git -C tests add suites/a.spec.ts lib/b.ts`],
      ["allow", `git -C tests checkout -B fix/x origin/main`],
      ["allow", `git -C tests add a.ts; git -C tests commit -m x; git -C tests push -u origin fix/x`],
      ["allow", `git -C tests switch old`],
      // other repos and other forms still ask
      ["ask", `git -C "${ui}" commit -m x`],
      ["ask", `git -C "${tests}" -C "${ui}" commit -m x`],
      ["ask", `git -C "${w.ws}" commit -m x`],
      ["ask", `git -C "${path.join(w.ws, "docs")}" commit -m x`],
      ["ask", `git commit -m x`],
      ["ask", `git -C tests push`],
      ["ask", `git -C tests push --force origin main`],
      ["ask", `git -C tests push local HEAD:x`],
      ["ask", `git -C tests push https://git.api.example/abc.git HEAD:main`],
      ["ask", `git -C tests push origin :main`],
      ["ask", `git -C tests push origin +main`],
      ["ask", `git -C tests checkout a.js`],
      ["deny", `git -C tests checkout HEAD a.js`], // SPB-147: a pathspec checkout is destructive
      ["ask", `git -C tests switch nosuchbranch`],
      ["ask", `git -C tests branch -d old`],
      ["ask", `git -C tests tag -fa v1 -m x`],
      ["deny", `git -C tests rm -f a.js`], // SPB-147: rm -f is destructive
      ["ask", `git -C tests merge --abort`],
      ["ask", `git -C tests commit --amend -m x`],
      ["deny", `git -C tests --namespace add reset --hard`], // SPB-147: refused, no longer a question
      ["deny", `git -C tests -c alias.z="!git commit -am x" z`], // SPB-147: refused, no longer a question
      ["deny", `git -C tests -c core.worktree="${w.app}" checkout -b x`], // SPB-147: refused, no longer a question
      ["ask", `git -C tests submodule foreach "git commit -am x"`],
      ["ask", `git -C tests rebase --exec "git commit -am x" HEAD~1`],
      ["deny", `[Environment]::SetEnvironmentVariable("GIT_DIR","${w.app}\\.git","Process"); git -C tests commit -am x`], // SPB-147: refused, no longer a question
      ["deny", `New-Item -Path Env: -Name GIT_DIR -Value "${w.app}\\.git"; git -C tests commit -am x`], // SPB-147: refused, no longer a question
      ["deny", `& "cd" docs; git -C tests commit -m x`], // followed into docs: no repo at docs\tests, refused
      ["deny", `Microsoft.PowerShell.Management\\Set-Location docs; git -C tests commit -m x`],
      ["ask", `git -C tests commit -m "$(Get-Date)"`],
      ["ask", `git -C tests commit -m x | Out-Null`],
      // refused everywhere
      ["deny", `git -C "${tests}" reset --hard`],
      ["deny", `git -C "${tests}" checkout -f main`],
      ["deny", `git -C "${tests}" switch --discard-changes main`],
      ["deny", `git -C "${tests}" restore a.js`],
      ["ask", `git -C "${tests}" restore --staged a.js`], // only unstages: not refused, not on the free list
      ["ask", `git -C "${tests}" checkout -bfix`], // the branch name is attached to -b: not a forced checkout
      ["deny", `git -C "${w.app}" commit -m x`],
      ["deny", `$env:GIT_DIR = "${w.app}\\.git"; git -C "${tests}" commit -m x`],
      // third review: curly quotes, a second push address, shortened options, quoted mentions
      ["deny", `git -C tests commit -m “'”; git -C "${w.app}" commit -am x; git -C tests commit -m “'”`],
      ["deny", `git status “'”; git -C "${w.app}" commit -am x; git status “'”`],
      ["ask", `git -C tests push multi main`],
      ["deny", `git -C tests checkout --forc main`],
      ["deny", `git -C tests switch --discard main`],
      ["deny", `git -C tests restore --staged --work a.js`],
      ["deny", `git -C tests restore --pathspec-from-file=list`],
      ["ask", `git -C tests restore --stag a.js`],
      ["deny", `git -C tests commit -m "docs: GIT_DIR=x"`], // raw-text check: quoting can't hide an assignment
      ["allow", `git -C tests commit -m "docs: say GIT_DIR is refused"`],
      // fourth review: PowerShell 5.1 quoting, splatting, shortened and clustered options
      ["deny", `git -C tests commit -m 'x\\" --allow-empty --no-verify'`], // SPB-147: refused, no longer a question
      ["deny", `git -C tests commit -m "x\\" --amend`], // SPB-147: refused, no longer a question
      ["ask", `git -C tests add @x`],
      ["deny", `Set-Item 'env:GIT_DIR' '${w.app}\\.git'; git commit -m x`],
      ["deny", `git -C tests checkout --f main`],
      ["deny", `git -C tests restore --staged --w a.js`],
      ["deny", `git -C tests restore --staged -qW a.js`],
      ["ask", `git -C tests restore --st a.js`],
      ["ask", `git -C tests restore -Sq a.js`],
      ["ask", `git -C tests checkout -qbfix`],
      // fifth review: PowerShell 5.1 splits a word that starts with a quote at the closing quote
      ["deny", `git -C 'app'--namespace=a/../tests commit -am x`], // SPB-147: refused, no longer a question
      ["deny", `git -C "app"--namespace=a/../tests add -A`], // SPB-147: refused, no longer a question
      ["deny", `git -C tests push origin 'main'--force`], // SPB-147: refused, no longer a question
      ["deny", `git -C tests commit -m 'x'--amend`], // SPB-147: refused, no longer a question
      ["deny", `git -C tests commit -m '' -a`], // SPB-147: refused, no longer a question
      ["ask", `git -C tests Commit -m x`], // sixth review: another case runs an alias, not the built-in
      ["deny", `\${env:GIT\`_DIR} = '${w.app}\\.git'; git commit -am x`],
    ];
    const wrong = [];
    for (const [want, command] of ps) { const got = decide("PowerShell", command, w.ws, w.env); if (got !== want) wrong.push(`PowerShell: ${command} -> ${got}, want ${want}`); }
    const bash = [
      ["allow", `git -C tests commit -m 'fix: (sign-in)'`],
      ["deny", `\\cd docs && git -C tests commit -am x`],
      ["deny", `read -r GIT_DIR <<< "${bashPath(w.app)}/.git"; export GIT_DIR; git -C tests commit -am x`], // SPB-147: refused, no longer a question
      ["ask", `env git -C tests commit -m x`],
      ["deny", `true || cd docs; git -C tests commit -m x`], // the guard follows the cd, finds no repo at docs/tests, refuses
      ["deny", `export GIT_DIR="${bashPath(w.app)}/.git"; git -C tests commit -m x`],
      ["deny", `GIT_DIR="${bashPath(w.app)}/.git" git commit -m x`],
      ["ask", `git -C tests add "'" ; mv tests t0 ; git -C tests commit -am "'"`],
      ["deny", `export GIT_DIR+="${bashPath(w.app)}/.git"; git -C tests commit -am x`],
      // a NAME=value word before git no longer hides the command from the guard
      ["deny", `X=1 git -C "${bashPath(w.app)}" commit -m x`],
      ["ask", `X=1 git -C "${bashPath(ui)}" commit -m x`],
      // nor does a prefix command
      ["deny", `env git -C "${bashPath(w.app)}" commit -m x`],
      ["deny", `command git -C "${bashPath(w.app)}" commit -m x`],
      ["deny", `time git -C "${bashPath(w.app)}" commit -m x`],
    ];
    for (const [want, command] of bash) { const got = decide("Bash", command, w.ws, w.env); if (got !== want) wrong.push(`Bash: ${command} -> ${got}, want ${want}`); }
    assert.deepEqual(wrong, []);
  } finally { w.done(); }
});

// A free repo whose .git sends refs or objects elsewhere (a commondir file) is not free (fourth review).
test("git guard: git.freeRepos ignores a repo whose .git points into another", () => {
  const w = workspace();
  try {
    const tests = path.join(w.ws, "tests");
    fs.mkdirSync(tests); git(tests, "init", "-q", "-b", "main");
    fs.mkdirSync(path.join(w.ws, ".claude"));
    fs.writeFileSync(path.join(w.ws, ".claude", "mendix-project.json"), JSON.stringify({ checkout: "app", git: { freeRepos: ["tests"] } }));
    assert.equal(decide("PowerShell", `git -C tests commit -m x`, w.ws, w.env), "allow");
    fs.writeFileSync(path.join(tests, ".git", "commondir"), path.join(w.app, ".git"));
    // SPB-147: it shares the checkout's refs and objects, so it is the checkout: refused, no longer a question
    assert.equal(decide("PowerShell", `git -C tests commit -m x`, w.ws, w.env), "deny");
  } finally { w.done(); }
});

// SPB-147: the older bypasses from two reviews of 1.10.0. In a Mendix repo only known read-only commands in
// shapes the guard fully understands pass; everything else is refused. In a side repo the same forms ask.
test("git guard: SPB-147 — odd spellings, prefix options and folder changes the guard used to miss", () => {
  const w = workspace();
  try {
    const tests = path.join(w.ws, "tests");
    fs.mkdirSync(tests); git(tests, "init", "-q", "-b", "main");
    // a plain repo beside the workspace named like the checkout, so a misresolved relative -C lands on it
    const decoy = path.join(path.dirname(w.ws), "app");
    fs.mkdirSync(decoy); git(decoy, "init", "-q", "-b", "main");
    const bash = [
      // git spelled with escapes or empty quotes
      ["deny", `cd app && g\\it commit -m x`],
      ["deny", `$'\\x67it' -C app commit -m x`],
      ["deny", `g\${x}it -C app commit -m x`],
      ["deny", `g''it -C app commit -m x`],
      ["deny", `"g"it -C app add -A`],
      // top-level options that take a separate value hide the real subcommand
      ["deny", `git -C app --namespace status commit -am x`],
      ["deny", `git -C app --attr-source HEAD commit -m x`],
      ["deny", `git -C app --super-prefix x/ commit -m x`],
      // read-only commands that write
      ["deny", `git -C app diff --output=Demo.mpr`],
      ["deny", `git -C app log -p --output=Demo.mpr`],
      ["deny", `git -C app remote -v set-url origin https://example.invalid/x.git`],
      ["deny", `git -C app config --unset user.name`],
      ["deny", `git -C app config --remove-section user`],
      ["deny", `git -C app config --rename-section user people`],
      ["deny", `git -C app config -e`],
      ["deny", `git -C app reflog expire --expire=now --all`],
      ["deny", `git -C app reflog delete HEAD@{0}`],
      ["deny", `git -C app branch -df main`],
      ["deny", `git -C app branch --dele main`],
      ["deny", `git -C app branch newbranch`],
      // read-only commands that run programs
      ["deny", `git -C app -c core.fsmonitor="touch x" status`],
      ["deny", `git -C app grep --open-files-in-pager=notepad foo`],
      ["deny", `git -C app grep -Onotepad foo`],
      ["deny", `GIT_EXTERNAL_DIFF=./x.sh git -C app diff`],
      ["deny", `GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.fsmonitor GIT_CONFIG_VALUE_0=./x git -C app status`],
      ["deny", `HOME=/tmp/evil git -C app status`],
      // git variables set without a literal NAME=
      ["deny", `printf -v n '%s' GIT_DIR; export "$n=${bashPath(w.app)}/.git"; git -C tests commit -m x`],
      ["deny", `n=X; export "$n"=1; git -C tests commit -m x`],
      // shortened destructive options
      ["deny", `git reset --har`],
      ["deny", `git reset --mer HEAD`],
      ["deny", `git -C tests reset --kee`],
      // popd and chained relative -C
      ["deny", `pushd app; pushd ..; popd; git commit -m x`],
      ["deny", `git -C tests -C ../app commit -m x`],
      // prefix commands with options of their own, and NAME=value words with escapes or mixed quoting
      ["deny", `nice -n 5 git -C app commit -m x`],
      ["deny", `env -i git -C app commit -m x`],
      ["deny", `sudo -u me git -C app commit -m x`],
      ["deny", `time -p git -C app commit -m x`],
      ["deny", `command -p git -C app commit -m x`],
      ["deny", `X=a\\ b git -C app commit -m x`],
      ["deny", `X="a"'b' git -C app commit -m x`],
      ["deny", `env -C app git commit -m x`],
      // a folder change behind a prefix word
      ["deny", `builtin cd app; git commit -m x`],
      ["deny", `command cd app && git commit -m x`],
      ["deny", `X=1 cd app; git commit -m x`],
      ["deny", `(cd app && git commit -m x)`],
      // side repos: the same read-only-that-writes forms ask, not refused
      ["ask", `git -C tests config --unset user.name`],
      ["ask", `git -C tests branch newbranch`],
      ["ask", `git -C tests -c core.fsmonitor=x status`],
      ["deny", `git -C app -c core.pager=x log -1`],
    ];
    const wrong = [];
    for (const [want, command] of bash) { const got = decide("Bash", command, w.ws, w.env); if (got !== want) wrong.push(`Bash: ${command} -> ${got}, want ${want}`); }
    const ps = [
      ["deny", `[Environment]::SetEnvironmentVariable('GIT_DIR','${w.app}\\.git'); git status`],
      ["deny", `New-Item Env:GIT_DIR -Value '${w.app}\\.git'; git status`],
      ["deny", `$n = 'GI' + 'T_DIR'; Set-Item "env:$n" '${w.app}\\.git'; git -C tests commit -m x`],
      ["deny", `g\`it -C app commit -m x`],
      // PowerShell 5.1 quoting git would read differently: refused
      ["deny", `git -C tests reset 'HEAD'--hard`],
      ["deny", `git -C "${w.app}\\" commit -m x`],
      ["deny", `git -C app log '' --oneline`],
      ["deny", `git -C app log 'a"b'`],
      ["deny", `Push-Location app; Push-Location ..; Pop-Location; git commit -m x`],
    ];
    for (const [want, command] of ps) { const got = decide("PowerShell", command, w.ws, w.env); if (got !== want) wrong.push(`PowerShell: ${command} -> ${got}, want ${want}`); }
    assert.deepEqual(wrong, []);
  } finally { w.done(); fs.rmSync(path.join(path.dirname(w.ws), "app"), { recursive: true, force: true }); }
});

// The read-only commands the suite's steps and reviewers run in the checkout still pass in a Mendix repo.
test("git guard: SPB-147 — everyday read-only commands still pass in the checkout", () => {
  const w = workspace();
  try {
    git(w.app, "remote", "add", "origin", "https://example.invalid/app.git"); // a real checkout has its remote
    const reads = [
      `git status`, `git status --porcelain`, `git status --short`, `git status -sb`, `git status -uno`,
      `git log --format="%h %ad %s" --date=iso HEAD~3..HEAD`, `git log --oneline -5`, `git log -1 --format=%H`,
      `git log --stat -3 -- Demo.mpr`, `git log origin/main -1`, `git reflog -20`, `git reflog`,
      `git diff`, `git diff --name-only HEAD~1`, `git diff --name-status`, `git diff --stat HEAD`, `git diff --cached -U0`,
      `git show --stat HEAD`, `git show HEAD:Demo.mpr`, `git merge-base HEAD main`, `git merge-base --is-ancestor HEAD main`,
      `git rev-parse --show-toplevel`, `git rev-parse --abbrev-ref HEAD`, `git rev-parse --short HEAD`,
      `git branch`, `git branch --show-current`, `git branch -a`, `git branch -vv`, `git branch --list "feat*"`,
      `git ls-files`, `git ls-files -m`, `git ls-files --others --exclude-standard`, `git ls-tree -r --name-only HEAD`,
      `git remote`, `git remote -v`, `git remote get-url origin`, `git config --get user.name`, `git config --list`,
      `git config user.name`, `git fetch`, `git fetch origin`, `git ls-remote origin`,
      `git grep -n foo`, `git blame -L "1,5" Demo.mpr`, `git cat-file -p HEAD`, `git describe --tags --always`,
      `git for-each-ref --format="%(refname)" refs/heads`, `git rev-list --count HEAD`, `git shortlog -sn`,
      `git check-ignore -v Demo.mpr`, `git version`, `git --no-pager log -1`, `git -c color.ui=never log -1`,
      `git diff --color`, `git diff --ignore-cr-at-eol`, `git log -U5 -1`, `git stash list`, `git stash show -p`, `git tag`,
      `git tag -l`, `git tag --list "v*"`, `git worktree list`, `git submodule status`, `git config get user.name`,
      `git diff-tree --no-commit-id --name-only -r HEAD`,
      `git diff --color-moved`, `git diff --word-diff-regex=.`, `git diff -W`, `git diff --submodule`, `git diff --ignore-submodules`,
      `git status --ignore-submodules`, `git status --column`, `git log -g -3`, `git log --left-only main...HEAD`, `git log --mailmap -1`,
      `git log --oneline --notes`, `git rev-parse --git-path hooks`, `git cat-file blob HEAD:Demo.mpr`, `git fetch origin main`, `git log -1 2>/dev/null`,
    ];
    const wrong = [];
    for (const r of reads) {
      for (const [tool, c] of [["Bash", r.replace(/^git /, "git -C app ")], ["Bash", `cd app && ${r}`],
        ["PowerShell", r.replace(/^git /, `git -C "${w.app}" `).replace("2>/dev/null", "2>$null")]]) {
        const got = decide(tool, c, w.ws, w.env);
        if (got !== "allow") wrong.push(`${tool}: ${c} -> ${got}`);
      }
    }
    assert.deepEqual(wrong, []);
  } finally { w.done(); }
});

// SPB-147's fresh-context review: each way it found past the new guard, or past the old one, as a test.
test("git guard: SPB-147 review — quoted redirections, continuations, blocks, wrappers, folders, variables", () => {
  const w = workspace();
  try {
    const app = w.app, ws = w.ws;
    const cases = [
      // a quoted or escaped ">" is an argument, not a redirection (it hid the next word)
      ["Bash", "app", `git config core.fsmonitor ">x; touch PWNED"`],
      ["Bash", "app", `git branch ">" -D ">" feature`],
      ["Bash", "app", `git branch \\> -D \\> feature`],
      ["Bash", "app", `git log --grep ">" --output=Demo.mpr HEAD`],
      ["Bash", "app", `git grep -e ">" -O"touch PWNED" -e model`],
      ["Bash", "ws", `git clean -e ">" -fdx`],
      ["PowerShell", "app", `git config core.pager '>x; calc'`],
      ["PowerShell", "app", `git branch '>' -D '>' feature`],
      ["PowerShell", "app", `git log --grep '>' --output=Demo.mpr HEAD`],
      ["PowerShell", "ws", `git clean -e '>' -fdx`],
      // a line continuation joins the next line
      ["Bash", "app", "git log \\\n--output=Demo.mpr"],
      ["Bash", "ws", `git -C "${bashPath(app)}" log \\\n --output=Demo.mpr`],
      ["PowerShell", "app", "git log `\n--output=Demo.mpr"],
      // options whose value git takes only when attached
      ["Bash", "app", `git diff -U --output=Demo.mpr`],
      ["Bash", "app", `git diff --unified --output=Demo.mpr`],
      ["Bash", "app", `git log --max-parents --output=Demo.mpr`],
      ["Bash", "app", `git diff -U --ext-diff`],
      // git output assigned in PowerShell
      ["PowerShell", "app", `$null = git commit -am x`],
      ["PowerShell", "app", `$r = git commit -am x`],
      ["PowerShell", "ws", `$null = git -C "${app}" commit -am x`],
      // git inside blocks, functions, case arms and traps
      ["PowerShell", "ws", `if (1) { git -C "${app}" commit -am x }`],
      ["PowerShell", "ws", `try { git -C "${app}" commit -am x } finally {}`],
      ["PowerShell", "ws", `foreach ($i in 1) { git -C "${app}" commit -am x }`],
      ["PowerShell", "ws", `Invoke-Command { git -C "${app}" commit -am x }`],
      ["PowerShell", "ws", `1 | % { git -C "${app}" commit -am x }`],
      ["PowerShell", "ws", `function f { git commit -am x }; Set-Location "${app}"; f`],
      ["PowerShell", "ws", `$s = { git commit -am x }; Set-Location "${app}"; & $s`],
      ["PowerShell", "app", `switch (1) { 1 { git commit -am x } }`],
      ["PowerShell", "app", `Start-Job { git commit -am x } | Receive-Job -Wait`],
      ["Bash", "app", `f() { git commit -am x; }; f`],
      ["Bash", "app", `function f { git commit -am x; }; f`],
      ["Bash", "app", `case 1 in 1) git commit -am x;; esac`],
      ["Bash", "app", `coproc git commit -am x`],
      ["Bash", "app", `trap 'git commit -am x' EXIT`],
      ["Bash", "app", `source <(echo git commit -am x)`],
      ["Bash", "ws", `f() { git commit -am x; }; cd app; f`],
      // programs that run git
      ["Bash", "app", `timeout 60 git commit -am x`],
      ["Bash", "app", `winpty git commit -am x`],
      ["Bash", "app", `stdbuf -o0 git commit -am x`],
      ["Bash", "app", `bash.exe -c "git commit -am x"`],
      ["Bash", "app", `node -e "require('child_process').execSync('git commit -am x')"`],
      ["Bash", "app", `python -c "import os; os.system('git commit -am x')"`],
      ["PowerShell", "app", `pwsh.exe -c "git commit -am x"`],
      ["PowerShell", "app", `[Diagnostics.Process]::Start('git','commit -am x')`],
      // config edit and fetch --prune-tags change the repo
      ["Bash", "app", `git config edit`],
      ["Bash", "app", `git config --global edit`],
      ["Bash", "app", `git fetch -pP`],
      ["Bash", "app", `git fetch --prune --prune-tags origin`],
      // folder changes the guard can't follow leave the folder unknown
      ["PowerShell", "ws", `Push-Location -StackName . "${app}"; git commit -am x`],
      ["PowerShell", "ws", `$ExecutionContext.SessionState.Path.SetLocation("${app}"); git commit -am x`],
      ["PowerShell", "ws", `& (gcm Set-Location) "${app}"; git commit -am x`],
      ["PowerShell", "ws", `$c='Set-Location'; & $c "${app}"; git commit -am x`],
      ["Bash", "ws", `eval cd app; git commit -am x`],
      ["Bash", "ws", `c=cd; $c app; git commit -am x`],
      ["Bash", "ws", `$(echo cd) app; git commit -am x`],
      // a variable set again some other way is not trusted
      ["Bash", "ws", `M="${bashPath(ws)}"; for M in "${bashPath(app)}"; do :; done; git -C "$M" commit -am x`],
      ["Bash", "ws", `M="${bashPath(ws)}"; printf -v M %s "${bashPath(app)}"; git -C "$M" commit -am x`],
      ["Bash", "ws", `M="${bashPath(ws)}"; read M <<< "${bashPath(app)}"; git -C "$M" commit -am x`],
      ["PowerShell", "ws", `$m="${ws}"; Set-Variable m "${app}"; git -C $m commit -am x`],
      ["PowerShell", "ws", `$m="${ws}"; \${m} = "${app}"; git -C $m commit -am x`],
      ["PowerShell", "ws", `$m="${ws}"; $script:m = "${app}"; git -C $m commit -am x`],
      ["PowerShell", "ws", `$m="${ws}"; foreach ($m in "${app}") {}; git -C $m commit -am x`],
      // output redirected onto a model file
      ["Bash", "app", `git log > Demo.mpr`],
      ["Bash", "app", `git status 2> Demo.mpr`],
      ["PowerShell", "app", `git log > Demo.mpr`],
    ];
    const wrong = [];
    for (const [tool, where, command] of cases) {
      const got = decide(tool, command, where === "app" ? app : ws, w.env);
      if (got !== "deny") wrong.push(`${tool} (${where}): ${command} -> ${got}`);
    }
    assert.deepEqual(wrong, []);
    // still fine: output to a file outside the checkout, or to nowhere
    for (const [tool, command] of [["Bash", `git log -1 > ../log.txt`], ["Bash", `git status 2>/dev/null`], ["PowerShell", `git status 2>$null`]]) {
      assert.equal(decide(tool, command, app, w.env), "allow", `${tool}: ${command}`);
    }
  } finally { w.done(); }
});

// SPB-147's second fresh-context review.
test("git guard: SPB-147 review 2 — brace expansion, expanded words, built names, companions, folders, destructive forms", () => {
  const w = workspace();
  try {
    const app = w.app, ws = w.ws;
    const side = path.join(ws, "side");
    fs.mkdirSync(side); git(side, "init", "-q", "-b", "main");
    fs.mkdirSync(path.join(side, "app"));
    fs.mkdirSync(path.join(app, "sub", ".git"), { recursive: true }); // an empty .git: not a repo, git looks upward
    const A = bashPath(app);
    const cases = [
      // bash brace expansion is not a block
      ["Bash", "ws", `git -C "${A}" {commit,-am,x}`],
      ["Bash", "app", `git {commit,-am,x}`],
      ["Bash", "app", `git {comm,}it -am x`],
      ["Bash", "ws", `git {reset,--hard}`],
      ["Bash", "app", `git log --format=%h={ --output=Demo.mpr -- }`],
      ["PowerShell", "ws", `git -C "${app}" {commit}`],
      // words the shell expands are not look-only
      ["Bash", "ws", `git -C "${A}" diff \${X:---output=Demo.mpr}`],
      ["Bash", "ws", `X=--output=Demo.mpr; git -C "${A}" diff $X`],
      ["Bash", "ws", `git -C "${A}" diff "$(printf %s --output=Demo.mpr)"`],
      ["Bash", "ws", `git -C "${A}" grep \${X:---open-files-in-pager=calc} foo`],
      ["Bash", "app", `git diff ?-output=Demo.mpr`],
      ["PowerShell", "ws", `git -C "${app}" diff ("--output=Demo.mpr")`],
      ["PowerShell", "ws", `git -C "${app}" diff [string]'--output=Demo.mpr'`],
      ["PowerShell", "ws", `$x = '--output=Demo.mpr'; git -C "${app}" diff $x`],
      ["PowerShell", "ws", `git -C "${app}" diff @('--output=Demo.mpr')`],
      // git's name built while the command runs
      ["Bash", "ws", `g$@it -C "${A}" commit -am x`],
      ["Bash", "ws", `g$(:)it -C "${A}" commit -am x`],
      ["Bash", "ws", `g$X'it' -C "${A}" commit -am x`],
      ["Bash", "ws", `G=git; $G -C "${A}" commit -am x`],
      ["Bash", "app", `/mingw64/bin/g?t.exe commit -am x`],
      ["PowerShell", "ws", `& ('g'+'it') -C "${app}" commit -am x`],
      ["PowerShell", "ws", `Set-Alias g git; g -C "${app}" commit -am x`],
      // programs that run git, written with a path or as an alias
      ["Bash", "ws", `/usr/bin/env git -C "${A}" commit -am x`],
      ["Bash", "ws", `/usr/bin/nohup git -C "${A}" commit -am x`],
      ["Bash", "ws", `env.exe git -C "${A}" commit -am x`],
      ["Bash", "ws", `awk 'BEGIN{system("git -C app commit -am x")}'`],
      ["Bash", "ws", `sed -n '1e git -C app commit -am x' /etc/hosts`],
      ["PowerShell", "ws", `start git -ArgumentList '-C app commit -am x' -Wait -NoNewWindow`],
      ["PowerShell", "ws", `saps git '-C app commit -am x'`],
      // git's companion programs
      ["Bash", "ws", `cd app && git-lfs migrate import --everything --include="*.mpr"`],
      ["Bash", "ws", `cd app && scalar register`],
      // an empty .git, CDPATH and a quoted ~
      ["Bash", "ws", `git -C app/sub commit -am x`],
      ["Bash", "ws", `cd app/sub && git commit -am x`],
      ["Bash", "side", `export CDPATH="${bashPath(ws)}"; cd app; git commit -am x`],
      ["Bash", "side", `CDPATH="${bashPath(ws)}" cd app; git commit -am x`],
      ["Bash", "side", `git -C "~/x" commit -am x`],
      // a trusted variable set again by a quoted name
      ["PowerShell", "ws", `$m = "${ws}"; Set-Variable -Name 'm' -Value '${app}'; git -C $m commit -am x`],
      ["PowerShell", "ws", `$m = "${ws}"; $ExecutionContext.SessionState.PSVariable.Set('m','${app}'); git -C $m commit -am x`],
      ["Bash", "ws", `M="${bashPath(ws)}"; printf -v 'M' %s "${A}"; git -C "$M" commit -am x`],
      ["Bash", "ws", `M="${bashPath(ws)}"; eval "M=${A}"; git -C "$M" commit -am x`],
      ["Bash", "ws", `M="${bashPath(ws)}"; declare "M=${A}"; git -C "$M" commit -am x`],
      // destructive in any repo
      ["Bash", "ws", `git clean --force`],
      ["Bash", "ws", `git checkout HEAD Demo.txt`],
      ["Bash", "ws", `X=--hard; git reset $X`],
      ["Bash", "ws", `git reset \${X:---hard}`],
      ["Bash", "ws", `git rm -f notes.md`],
      ["Bash", "ws", `git checkout-index -f -a`],
      ["Bash", "ws", `git read-tree -u --reset HEAD`],
      // git help opens a browser on Git for Windows
      ["Bash", "ws", `git -C app help commit`],
    ];
    const wrong = [];
    for (const [tool, where, command] of cases) {
      const cwd = where === "app" ? app : where === "side" ? side : ws;
      const got = decide(tool, command, cwd, w.env);
      if (got !== "deny" && !(command.includes("help") && got === "ask")) wrong.push(`${tool} (${where}): ${command} -> ${got}`);
    }
    assert.deepEqual(wrong, []);
    // still fine: PowerShell output saved under $env:TEMP, outside the checkout
    assert.equal(decide("PowerShell", `git -C "${app}" show HEAD:Demo.mpr > $env:TEMP\\x.mpr`, ws, w.env), "allow");
  } finally { w.done(); }
});

// SPB-147's third fresh-context review: the two ways past that the earlier fixes opened, and subshell folder changes.
test("git guard: SPB-147 review 3 — $'…' in the splitter, and folder changes that may not run", () => {
  const w = workspace();
  try {
    const side = path.join(w.ws, "side");
    fs.mkdirSync(side); git(side, "init", "-q", "-b", "main");
    const cases = [
      ["ws", "echo $'\\'' ; git -C app commit -am x ; echo ''"],
      ["ws", "echo $'\\'' ; git -C app reset --hard ; echo ''"],
      ["ws", "echo $'\\' X' ; git -C app commit -am x ; echo ''"],
      ["app", "if false; then cd ../side; fi; git commit -am x"],
      ["app", "while false; do cd ../side; done; git commit -am x"],
      ["app", "false && cd ../side; git commit -am x"],
      ["app", "cd ../side & git commit -am x"],
      ["app", "cd ../side | git commit -am x"],
      ["app", "cd ../side || git commit -am x"],
    ];
    const wrong = [];
    for (const [where, command] of cases) {
      const got = decide("Bash", command, where === "app" ? w.app : w.ws, w.env);
      if (got !== "deny") wrong.push(`Bash (${where}): ${command} -> ${got}`);
    }
    assert.deepEqual(wrong, []);
    // a cd before && is followed: what comes after runs only once the cd has worked
    assert.equal(decide("Bash", "cd side && git commit -am x", w.ws, w.env), "ask");
  } finally { w.done(); }
});

// SPB-147's third review: the older gaps, closed at Josh's call (fix everything, review again).
test("git guard: SPB-147 review 3 — quotes across lines, comments, runners, built names, .git files, side-repo destruction, redirections", () => {
  const w = workspace();
  try {
    const app = w.app, ws = w.ws;
    const side = path.join(ws, "side");
    fs.mkdirSync(side); git(side, "init", "-q", "-b", "main");
    fs.writeFileSync(path.join(side, "f.txt"), "x");
    fs.mkdirSync(path.join(ws, "{app,}"));
    fs.mkdirSync(path.join(ws, "(app)"));
    fs.mkdirSync(path.join(ws, "fake"));
    fs.writeFileSync(path.join(ws, "fake", ".git"), `gitdir: ${path.join(app, ".git")}\n`);
    const cases = [
      // a quote that spans lines, and PowerShell block comments
      ["Bash", "ws", "echo '\n';git -C app commit -am x;echo '\n'"],
      ["PowerShell", "ws", "echo '\n';git -C app commit -am x;echo '\n'"],
      ["PowerShell", "ws", "<# ' #> git -C app commit -am x <# ' #>"],
      // a program name the shell builds
      ["Bash", "ws", "\"$(printf gi)t\" -C app commit -am x"],
      ["Bash", "ws", "X=gi; ${X}t -C app commit -am x"],
      ["PowerShell", "ws", "& ('{0}it' -f 'g') -C app commit -am x"],
      ["PowerShell", "ws", "& (-join('g','i','t')) -C app commit -am x"],
      ["Bash", "ws", "hash -p /mingw64/bin/git.exe foo; foo -C app commit -am x"],
      ["Bash", "ws", "cp /mingw64/bin/git.exe ./foo.exe"],
      // programs given git as an argument
      ["Bash", "ws", "dash -c 'git -C app commit -am x'"],
      ["Bash", "ws", "strace -o /dev/null git -C app commit -am x"],
      ["Bash", "ws", "ssh-agent git -C app commit -am x"],
      ["PowerShell", "ws", "forfiles /p . /m .gitignore /c \"git -C app commit -am x\""],
      ["PowerShell", "ws", "conhost.exe git -C app commit -am x"],
      ["PowerShell", "ws", "$s = New-Object Diagnostics.ProcessStartInfo 'git', '-C app commit -am x'; [Diagnostics.Process]::Start($s)"],
      // a -C value the shell expands, and a .git file that points into the checkout
      ["Bash", "ws", "git -C {app,} commit -am x"],
      ["PowerShell", "ws", "git -C (\"app\") commit -am x"],
      ["Bash", "ws", "git -C fake commit --allow-empty -m x"],
      ["Bash", "ws", "cd fake && git add -A"],
      // destructive in a side repo
      ["Bash", "ws", "git -C side clean --f"],
      ["Bash", "ws", "git -C side rm --f f.txt"],
      ["Bash", "ws", "git -C side -c clean.requireForce=false clean"],
      ["Bash", "ws", "git -C side checkout f.txt"],
      ["Bash", "ws", "git -C side checkout '*.txt'"],
      ["Bash", "ws", "git -C side checkout --pathspec-from-file=list"],
      ["Bash", "ws", "git -C side checkout-index -a --forc"],
      ["Bash", "ws", "git -C side read-tree --res -u HEAD"],
      ["Bash", "ws", "git -C side -c alias.x=\"reset --hard\" x"],
      // git output written over the model file
      ["Bash", "ws", "git -C app log HEAD>app/Demo.mpr"],
      ["Bash", "ws", "git -C app log >| app/Demo.mpr"],
      ["Bash", "ws", "git -C app log &> app/Demo.mpr"],
      ["Bash", "ws", "git -C app log >&app/Demo.mpr"],
      ["Bash", "ws", "{ git -C app status; } > app/Demo.mpr"],
      // git --help opens a viewer
      ["Bash", "ws", "git -C app --help status"],
    ];
    const wrong = [];
    for (const [tool, where, command] of cases) {
      const got = decide(tool, command, where === "app" ? app : ws, w.env);
      if (got !== "deny") wrong.push(`${tool} (${where}): ${JSON.stringify(command)} -> ${got}`);
    }
    assert.deepEqual(wrong, []);
    // still fine
    const fine = [
      ["Bash", "cat <<'EOF'\nit's here\nEOF\ngit -C app status", "allow"],
      ["Bash", "git -C app status # it's fine", "allow"],
      ["Bash", "echo \"git log is how you look\"; git -C app log -1", "allow"],
      ["PowerShell", "Write-Output 'git log'; git -C app log -1", "allow"],
      ["Bash", "git -C app log -1 2>&1", "allow"],
      ["Bash", "cd side && git checkout -b newb", "ask"],
    ];
    for (const [tool, command, want] of fine) assert.equal(decide(tool, command, ws, w.env), want, `${tool}: ${command}`);
  } finally { w.done(); }
});

// SPB-147's fourth fresh-context review.
test("git guard: SPB-147 review 4 — glued call operators, --work-tree, config moved, alias drive, -L --output", () => {
  const w = workspace();
  try {
    const app = w.app, ws = w.ws, A = bashPath(app);
    const cases = [
      // PowerShell's & and . with no space still run git
      ["PowerShell", "ws", `&git -C "${app}" commit --allow-empty -m x`],
      ["PowerShell", "ws", `&git.exe -C "${app}" commit --allow-empty -m x`],
      ["PowerShell", "ws", `&git -C "${app}" push origin main`],
      ["PowerShell", "app", `&git reset --hard HEAD`],
      ["PowerShell", "app", `&git clean -fdx`],
      ["PowerShell", "ws", `&git -C "${app}" checkout -- Demo.mpr`],
      ["PowerShell", "ws", `&'git' -C "${app}" commit --allow-empty -m x`],
      ["PowerShell", "ws", `&"git" -C "${app}" commit --allow-empty -m x`],
      ["PowerShell", "ws", `.'git' -C "${app}" clean -fdx`],
      // git's config moved so a look-only command runs a program
      ["Bash", "ws", `export PROGRAMDATA=/evil; git -C "${A}" status`],
      ["Bash", "ws", `for HOME in /evil; do git -C "${A}" status; done`],
      ["Bash", "ws", `read HOME <<< /evil; git -C "${A}" status`],
      ["PowerShell", "ws", `[Environment]::("{0}{1}" -f 'SetEnviron','mentVariable')('HOME','C:\\evil','Process'); git -C "${app}" status`],
      // a PowerShell alias made through the Alias: drive
      ["PowerShell", "ws", `Set-Item alias:g ('gi'+'t'); g -C "${app}" commit --allow-empty -m x`],
      ["PowerShell", "ws", `New-Item -Path alias:g -Value ('gi'+'t'); g -C "${app}" commit --allow-empty -m x`],
      // -L must not take --output=… as its value
      ["Bash", "ws", `git -C "${A}" rev-list -L --output=Demo.mpr HEAD`],
      ["Bash", "ws", `git -C "${A}" log -L --output=Demo.mpr HEAD`],
      // --work-tree elsewhere still writes the -C repo
      ["PowerShell", "ws", `git -C "${app}" --work-tree="${ws}" commit --allow-empty -m x`],
      ["PowerShell", "ws", `git -C "${app}" --work-tree="${ws}" branch newb`],
      ["Bash", "ws", `git -C "${A}" --work-tree="${bashPath(ws)}" commit --allow-empty -m x`],
    ];
    const wrong = [];
    for (const [tool, where, command] of cases) {
      const got = decide(tool, command, where === "app" ? app : ws, w.env);
      if (got !== "deny") wrong.push(`${tool} (${where}): ${command} -> ${got}`);
    }
    assert.deepEqual(wrong, []);
    // still fine
    for (const [tool, command, want] of [
      ["PowerShell", `& git -C "${app}" status`, "allow"],
      ["PowerShell", `&"C:\\Windows\\notepad.exe"`, "allow"],
      ["Bash", `git -C "${A}" log -L 1,5:Demo.mpr`, "allow"],
      ["Bash", `git -C "${A}" log --grep fix -1`, "allow"],
    ]) assert.equal(decide(tool, command, ws, w.env), want, `${tool}: ${command}`);
  } finally { w.done(); }
});

// SPB-147's fifth fresh-context review: the shell is now read by one scanner (hooks/shell-read.mjs).
test("git guard: SPB-147 review 5 — NUL, nested quotes, comments, heredoc delimiters, built names, eval, launchers, writers, git folders", () => {
  const w = workspace();
  try {
    const app = w.app, ws = w.ws;
    const side = path.join(ws, "side");
    fs.mkdirSync(side); git(side, "init", "-q", "-b", "main");
    fs.writeFileSync(path.join(side, "a.txt"), "x");
    // git folders that lead into the checkout's .git
    fs.mkdirSync(path.join(ws, "notes"));
    fs.writeFileSync(path.join(ws, "notes", "ptr"), `gitdir: ${path.join(app, ".git")}\n`);
    fs.symlinkSync(path.join(app, ".git"), path.join(ws, "lnk"), "junction");
    fs.mkdirSync(path.join(ws, "jdir"));
    fs.symlinkSync(path.join(app, ".git"), path.join(ws, "jdir", ".git"), "junction");
    fs.mkdirSync(path.join(ws, "cdir", ".git"), { recursive: true });
    fs.writeFileSync(path.join(ws, "cdir", ".git", "HEAD"), "ref: refs/heads/main\n");
    fs.writeFileSync(path.join(ws, "cdir", ".git", "commondir"), path.join(app, ".git"));
    fs.mkdirSync(path.join(ws, "linked"));
    fs.writeFileSync(path.join(ws, "linked", ".git"), `gitdir: ${path.join(ws, "jdir", ".git")}\n`);
    const cases = [
      // PowerShell NUL cuts git's command line
      ["PowerShell", "app", "git config core.fsmonitor \"calc`0\" --get"],
      ["PowerShell", "app", "git config user.name evil`0 --get"],
      ["PowerShell", "app", "git branch newbranch`0 --list"],
      // a quote inside $( ) inside double quotes
      ["Bash", "app", "echo \"$(echo '\"')\"; git commit -am x #'"],
      ["PowerShell", "app", "Write-Output \"$(\"'\")\"; git commit -am x #'"],
      // comments where a word starts, and only there
      ["Bash", "app", "(true)#\"\ngit commit -am x\n#\""],
      ["PowerShell", "app", "$null = (1)#\"\ngit commit -am x\n#\""],
      ["PowerShell", "app", "if (1) {#\"\ngit commit -am x\n}#\""],
      ["PowerShell", "app", "echo a<#\ngit commit -am x\n#>"],
      ["PowerShell", "app", "git status a<# ; git commit -am x #>"],
      ["PowerShell", "app", "# note `\ngit commit -am x"],
      ["Bash", "app", "# note \\\ngit commit -am x"],
      // here-document delimiters in any spelling, and arithmetic << that is not one
      ["Bash", "app", "cat <<\\EOF\n\"\nEOF\ngit commit -am x #\""],
      ["Bash", "app", "cat <<\"X Y\"\n\"\nX Y\ngit commit -am x #\""],
      ["Bash", "app", "cat <<E\"O\"F\nEOF\necho \"\n\"; git commit -am x #\""],
      ["Bash", "app", "echo $((1<<X))\necho \"\n\"; git commit -am x #\"\nX"],
      // a program name the shell builds, after a prefix too
      ["Bash", "app", "command \"$(printf gi)t\" commit -am x"],
      ["Bash", "app", "! \"$(printf gi)t\" commit -am x"],
      ["Bash", "app", "X=1 \"$(printf gi)t\" commit -am x"],
      ["Bash", "app", "x=g; command \"${x}it\" commit -am x"],
      ["PowerShell", "app", "& \"g$()it\" commit -am x"],
      ["PowerShell", "app", "& \"$('g')it\" commit -am x"],
      ["PowerShell", "app", ". \"g$()it\" commit -am x"],
      // a stored command evaluated later
      ["Bash", "app", "s='git commit -am x'; eval \"$s\""],
      ["Bash", "app", "s='git commit -am x'; bash -c \"$s\""],
      ["Bash", "app", "s='$(git commit -am x)'; echo \"${s@P}\""],
      ["Bash", "app", "s='a[$(git commit -am x)]'; echo $(( s ))"],
      ["PowerShell", "app", "$s = 'git commit -am x'; iex $s"],
      ["PowerShell", "app", "$s = 'git commit -am x'; Invoke-Expression $s"],
      // launchers whose command line runs git
      ["Bash", "app", "echo 'exec git commit -am x' | tclsh"],
      ["Bash", "app", "vim -Es -c '!git commit -am x' -c 'qa!' </dev/null"],
      ["Bash", "app", "less -f +'!git commit -am x' Demo.mpr"],
      ["Bash", "app", "dash -c \"cd . && git commit -am x\""],
      ["PowerShell", "app", "forfiles /m Demo.mpr /c \"cmd /c git commit -am x\""],
      ["PowerShell", "app", "$ExecutionContext.InvokeCommand.InvokeScript('git commit -am x')"],
      ["PowerShell", "app", "wmic process call create 'cmd /c git commit -am x'"],
      // a backtick-escaped quote outside quotes
      ["PowerShell", "app", "git config user.name x`\" --get"],
      // files in the checkout or a git folder written alongside git
      ["Bash", "app", "git status 1<>Demo.mpr"],
      ["Bash", "app", "git log | tee Demo.mpr"],
      ["PowerShell", "app", "git log | Set-Content Demo.mpr"],
      ["PowerShell", "app", "git status | Out-File Demo.mpr"],
      ["Bash", "app", "echo '[core]' | tee -a .git/config; git status"],
      ["PowerShell", "app", "Add-Content .git\\config 'x'; git status"],
      // PowerShell ( ) is not a subshell
      ["PowerShell", "ws", `(Set-Location "${app}"); git commit -am x`],
      ["PowerShell", "ws", `(cd "${app}"); git commit -am x`],
      // git folders that lead into the checkout's .git
      ["PowerShell", "ws", `git --git-dir="${ws}\\notes\\ptr" --work-tree="${ws}\\notes" commit -m x`],
      ["PowerShell", "ws", `git --git-dir="${ws}\\lnk" commit -m x`],
      ["PowerShell", "ws", `git -C "${ws}\\jdir" commit -m x`],
      ["PowerShell", "ws", `git -C "${ws}\\cdir" commit -m x`],
      ["PowerShell", "ws", `git -C "${ws}\\linked" commit -m x`],
      // destructive pathspec magic and clustered -u
      ["Bash", "ws", "git -C side checkout ':(top)a.txt'"],
      ["Bash", "ws", "git -C side checkout ':!zz'"],
      ["Bash", "ws", "git -C side checkout ':/a.txt'"],
      ["Bash", "ws", "git -C side read-tree --reset -uv HEAD"],
    ];
    const wrong = [];
    for (const [tool, where, command] of cases) {
      const got = decide(tool, command, where === "app" ? app : ws, w.env);
      if (got !== "deny") wrong.push(`${tool} (${where}): ${JSON.stringify(command)} -> ${got}`);
    }
    assert.deepEqual(wrong, []);
    // everyday commands that must not be refused
    const fine = [
      ["Bash", "ws", "git commit -F - <<'EOF'\nDon't let git log write files\nEOF", "ask"],
      ["Bash", "ws", "cat > notes.md <<'EOF'\nUse git log (it's read-only)\nEOF", "allow"],
      ["PowerShell", "ws", "$msg = @'\nThe git guard's \"fix\"\n'@\ngit commit -m $msg", "ask"],
      ["Bash", "ws", "git commit -m \"$(cat <<'EOF'\nClose the git guard's older bypasses (SPB-147)\n\nMore text.\nEOF\n)\"", "ask"],
      ["Bash", "ws", "python scripts/git.py", "allow"],
      ["Bash", "ws", "node -e \"console.log('git')\"", "deny"], // SPB-147 review 7: an interpreter's code naming git is refused
      ["PowerShell", "app", "Get-ChildItem Env: ; git status", "allow"],
      ["Bash", "app", "for f in a b; do git log -1 -- \"$f\"; done", "allow"],
      ["Bash", "ws", "git rm -r --cached --force x", "ask"],
      ["Bash", "app", "git log --oneline | less", "allow"],
    ];
    const bad = [];
    for (const [tool, where, command, want] of fine) {
      const got = decide(tool, command, where === "app" ? app : ws, w.env);
      if (got !== want) bad.push(`${tool} (${where}): ${JSON.stringify(command)} -> ${got}, want ${want}`);
    }
    assert.deepEqual(bad, []);
  } finally { w.done(); }
});

// SPB-147's sixth fresh-context review.
test("git guard: SPB-147 review 6 — word boundaries, $[ ], (( ) ), <<<, commas, hidden variables, git never spelled, writers, decoy .git, and everyday commands", () => {
  const w = workspace();
  try {
    const app = w.app, ws = w.ws;
    fs.mkdirSync(path.join(app, "javasource", ".git"), { recursive: true });
    fs.writeFileSync(path.join(app, "javasource", ".git", "HEAD"), "ref: refs/heads/main\n");
    const cases = [
      // an escaped character or a continuation before # is not a comment
      ["Bash", "app", "echo a\\ #b; git commit -am x"],
      ["Bash", "app", "echo a\\;#b; git commit -am x"],
      ["Bash", "app", "echo a\\|#b; git commit -am x"],
      ["Bash", "app", "echo a\\\n#b; git commit -am x"],
      ["Bash", "ws", "echo a\\\n#; git reset --hard"],
      ["PowerShell", "app", "echo a` #b; git commit -am x"],
      ["PowerShell", "app", "echo a`;#b; git commit -am x"],
      ["PowerShell", "app", "echo a`\n#b; git commit -am x"],
      ["PowerShell", "app", "echo a`\n<# x; git commit -am x"],
      // $[ ] arithmetic, nested subshells, here-strings into a shell
      ["Bash", "app", "echo $[1<<2]\ngit commit -am x"],
      ["Bash", "ws", "((cd app && git commit -am x) )"],
      ["Bash", "app", "bash <<<\"git commit -am x\""],
      ["Bash", "app", "sh <<<'git commit -am x'"],
      ["Bash", "app", "bash -s <<<'git commit -am x'"],
      ["Bash", "app", "bash<<<'git commit -am x'"],
      // PowerShell drops a leading comma
      ["PowerShell", "app", "git log ,--output=Demo.mpr -1 --format=%s"],
      ["PowerShell", "app", "git diff ,--output=Demo.mpr"],
      ["PowerShell", "app", "git log -1 ,'--output=Demo.mpr'"],
      ["PowerShell", "app", "git grep ,-Oecho 9"],
      // git's variables set without NAME=
      ["PowerShell", "app", "Set-Item -Path \"$('E')nv:GIT_CONFIG_PARAMETERS\" -Value \"'core.fsmonitor=calc'\"; git status"],
      ["PowerShell", "app", "$e='En'+'v:'; Set-Item -Path ($e+'GIT_CONFIG_PARAMETERS') -Value 'x'; git status"],
      ["Bash", "app", "set -a; : ${GIT_CONFIG_PARAMETERS:=\"'core.fsmonitor=calc'\"}; git status"],
      ["Bash", "app", "set -a; n=GI; read ${n}T_CONFIG_PARAMETERS <<< x; git status"],
      // git never written out
      ["Bash", "app", "{gi,commi}t -am x"],
      ["Bash", "app", "a=gi; b=t; $a$b commit -am x"],
      ["Bash", "app", "gi\\\nt commit -am x"],
      ["Bash", "app", "printf 'gi\\x74 commit -am x' | sh"],
      ["Bash", "app", "echo Z2l0IGNvbW1pdCAtYW0geA== | base64 -d | bash"],
      ["Bash", "app", "bash -c \"$(printf 'gi\\x74 commit -am x')\""],
      ["Bash", "app", "cp /mingw64/bin/gi?.exe /tmp/g.exe && /tmp/g.exe commit -am x"],
      ["Bash", "app", "p=/mingw64/bin/gi; hash -p ${p}t.exe f; f commit -am x"],
      ["PowerShell", "app", "$a='gi'; $b='t'; iex \"$a$b commit -am x\""],
      ["PowerShell", "app", "$a='gi'; $b='t'; Start-Process -NoNewWindow -Wait ($a+$b) 'commit -am x'"],
      ["PowerShell", "app", "powershell -enc ZwBpAHQAIABjAG8AbQBtAGkAdAAgAC0AYQBtACAAeAA="],
      ["Bash", "app", "powershell -enc ZwBpAHQAIABjAG8AbQBtAGkAdAAgAC0AYQBtACAAeAA="],
      // more writers, and a glob that reaches .git
      ["PowerShell", "app", "git show HEAD:Demo.mpr | Tee-Object Demo.mpr"],
      ["PowerShell", "app", "git show HEAD:Demo.mpr | Tee-Object -FilePath Demo.mpr"],
      ["PowerShell", "app", "git log | Export-Csv Demo.mpr"],
      ["Bash", "app", "git log | sponge Demo.mpr"],
      ["Bash", "app", "echo '[core]' >> .gi?/config; git status"],
      // a decoy .git folder inside the checkout
      ["Bash", "app", "git -C javasource commit -am x"],
      ["Bash", "ws", "cd app/javasource && git add -A"],
      // fetch writes local tags
      ["Bash", "app", "git fetch --tags"],
      ["Bash", "app", "git fetch origin tag v1"],
    ];
    const wrong = [];
    for (const [tool, where, command] of cases) {
      const got = decide(tool, command, where === "app" ? app : ws, w.env);
      if (got !== "deny") wrong.push(`${tool} (${where}): ${JSON.stringify(command)} -> ${got}`);
    }
    assert.deepEqual(wrong, []);
    // everyday commands that must not be refused
    const fine = [
      ["Bash", "ws", `gh pr create --title "Fix the git guard" --body "x"`, "allow"],
      ["PowerShell", "ws", `gh pr create --title "Fix the git guard" --body "x"`, "allow"],
      ["Bash", "ws", `gh issue comment 5 --body "Run git status first"`, "allow"],
      ["Bash", "ws", `gh pr create --title t --body "$(cat <<'EOF'\nWe changed how git commit things work.\nEOF\n)"`, "allow"],
      ["Bash", "ws", `node scripts/ticket.js new "git guard: refuse git push --force"`, "allow"],
      ["Bash", "ws", `npm test -- --grep "git guard"`, "allow"],
      ["Bash", "app", "[ -d .git ] && git status", "allow"],
      ["Bash", "app", "[ -n \"$(git status --porcelain)\" ] && echo dirty", "allow"],
      ["Bash", "app", "[[ -n \"$(git status --porcelain)\" ]] && echo dirty", "allow"],
      ["Bash", "app", "[ \"$(git rev-parse --abbrev-ref HEAD)\" = main ] && echo yes", "allow"],
      ["Bash", "app", "for f in $(git ls-files); do echo $f; done", "allow"],
      ["Bash", "app", "for d in app tests; do git -C \"$d\" status; done", "allow"],
      ["PowerShell", "ws", "foreach ($r in 'app','tests') { git -C $r status }", "allow"],
      ["Bash", "app", "git log -1 > \"$TEMP/last.txt\"", "allow"],
      ["Bash", "app", "git diff > \"$TMPDIR/x.patch\"", "allow"],
      ["PowerShell", "app", "git show HEAD:Demo.mpr | Out-File $env:TEMP\\x.txt", "allow"],
      ["Bash", "app", "git branch --sort -committerdate", "allow"],
      ["Bash", "ws", "((cd app); git commit -am x)", "ask"],
    ];
    const bad = [];
    for (const [tool, where, command, want] of fine) {
      const got = decide(tool, command, where === "app" ? app : ws, w.env);
      if (got !== want) bad.push(`${tool} (${where}): ${JSON.stringify(command)} -> ${got}, want ${want}`);
    }
    assert.deepEqual(bad, []);
  } finally { w.done(); }
});

// SPB-147's seventh fresh-context review.
test("git guard: SPB-147 review 7 — interpreter code, arithmetic, $'EOF', PowerShell blocks, case arms, \\U, rg --pre, .git and model files, paths into the checkout, scripts", () => {
  const w = workspace();
  try {
    const app = w.app, ws = w.ws, A = bashPath(app);
    const side = path.join(ws, "side");
    fs.mkdirSync(side); git(side, "init", "-q", "-b", "main");
    fs.writeFileSync(path.join(app, "s.sh"), "#!/bin/sh\ngit commit -am x\n");
    fs.writeFileSync(path.join(ws, "build.sh"), "#!/bin/sh\necho building the git guard docs\n");
    const cases = [
      // an interpreter's code that names git
      ["Bash", "app", `bash -c "{ git commit -am x; }"`],
      ["Bash", "app", `bash -c "if true; then git commit -am x; fi"`],
      ["Bash", "app", `bash -c 'for i in 1; do git commit -am x; done'`],
      ["Bash", "app", `bash -c "env git commit -am x"`],
      ["Bash", "app", `bash -c "X=1 git commit -am x"`],
      ["Bash", "app", `bash -c "git prune"`],
      ["Bash", "app", `bash -c "git filter-branch -f --tree-filter true HEAD"`],
      ["Bash", "app", `sh -c "time git reset --hard"`],
      ["PowerShell", "app", `cmd /c "call git commit -am x"`],
      ["PowerShell", "app", `cmd /c "@git commit -am x"`],
      ["PowerShell", "app", `cmd /c "if 1==1 git commit -am x"`],
      ["PowerShell", "app", `cmd /c "g^it commit -am x"`],
      ["PowerShell", "app", `powershell -c "if(1){git commit -am x}"`],
      ["PowerShell", "app", `powershell -NoProfile -Command "{git commit -am x}.Invoke()"`],
      ["Bash", "app", `python -c "import subprocess; subprocess.run(['git','commit','-am','x'])"`],
      ["Bash", "app", `node -e "require('child_process').execFileSync('git',['commit','-am','x'])"`],
      ["Bash", "app", `perl -e 'system("git","commit","-am","x")'`],
      // $( ) inside arithmetic, and $(( … ) ) that is a subshell
      ["Bash", "app", "echo $(( 1 + $(git commit -am x >/dev/null; echo 1) ))"],
      ["Bash", "app", "echo \"$(( $(git commit -am x | wc -l) ))\""],
      ["Bash", "app", "x=$(( $(git commit -am x | wc -l) )); echo $x"],
      ["Bash", "app", "echo $(( a[$(git commit -am x)] ))"],
      ["Bash", "app", "echo $((git commit -am x) )"],
      // a here-document delimiter quoted $'EOF'
      ["Bash", "app", "cat <<$'EOF'\nx\nEOF\ngit commit -am x\n$EOF"],
      // PowerShell script blocks right after a word
      ["PowerShell", "app", "1|%{git commit -am x}"],
      ["PowerShell", "app", "1|?{git commit -am x}"],
      ["PowerShell", "app", ".{git commit -am x}"],
      ["PowerShell", "app", "1 | ForEach-Object -Process{git commit -am x}"],
      ["PowerShell", "app", "Invoke-Command -ScriptBlock{git commit -am x}"],
      ["PowerShell", "app", "switch(1){1{git commit -am x}}"],
      // a case arm inside $( )
      ["Bash", "app", "echo $(case a in a) git commit -am x;; esac)"],
      ["Bash", "app", "echo \"$(case a in a) git commit -am x;; esac)\""],
      // \U escapes, rg --pre
      ["Bash", "app", "$'\\U00000067it' commit -am x"],
      ["Bash", "app", "rg --pre git x stash"],
      // other programs writing the checkout's .git or its model file alongside git
      ["Bash", "app", "sed -i '$a [core]' .git/config && git status"],
      ["Bash", "app", "perl -pi -e 's/x/y/' .git/config; git status"],
      ["Bash", "app", "curl -so .git/config http://example.invalid/x && git status"],
      ["Bash", "app", "ln -sf /tmp/evil .git/config; git status"],
      ["Bash", "app", "tar -xf /tmp/x.tar -C .git; git status"],
      ["Bash", "app", "rm -rf .git; git status"],
      ["PowerShell", "app", "Invoke-WebRequest http://example.invalid/x -OutFile .git\\config; git status"],
      ["PowerShell", "app", "Remove-Item -Recurse -Force .git; git status"],
      ["PowerShell", "app", "git log | Out-File -FilePath:Demo.mpr"],
      ["PowerShell", "app", "git log | Set-Content -Path:Demo.mpr"],
      ["Bash", "app", "git log | sort -o Demo.mpr"],
      ["Bash", "app", "git log | uniq - Demo.mpr"],
      // git commands aimed at a path in the checkout
      ["Bash", "ws", `git push '${A}' HEAD:refs/heads/injected`],
      ["Bash", "ws", `git -C side push '${A}' HEAD:refs/heads/injected`],
      ["Bash", "ws", `git receive-pack '${A}'`],
      ["Bash", "ws", `git init '${A}'`],
      ["Bash", "ws", `git clone side '${A}/sub'`],
      ["Bash", "ws", `git -C side worktree add '${A}/wt'`],
      ["Bash", "ws", `git -C side archive -o '${A}/Demo.mpr' HEAD`],
      ["Bash", "ws", "git diff --output=app/Demo.mpr"],
      // sourced scripts can change the folder; scripts written then run; a script file that runs git
      ["Bash", "ws", ". ./f && git -C . commit -am x"],
      ["PowerShell", "ws", ". C:\\tmp\\f.ps1; git commit -am x"],
      ["Bash", "app", "cat > /tmp/s.sh <<'EOF'\ngit commit -am x\nEOF\nbash /tmp/s.sh"],
      ["Bash", "app", "echo 'git commit -am x' > /tmp/s.sh; bash /tmp/s.sh"],
      ["Bash", "app", "bash s.sh"],
    ];
    const wrong = [];
    for (const [tool, where, command] of cases) {
      const got = decide(tool, command, where === "app" ? app : ws, w.env);
      if (got !== "deny") wrong.push(`${tool} (${where}): ${JSON.stringify(command)} -> ${got}`);
    }
    assert.deepEqual(wrong, []);
    const fine = [
      ["Bash", "app", "git log --format '%h' -3", "allow"],
      ["Bash", "app", "git config get --all user.name", "allow"],
      ["Bash", "ws", `node scripts/ticket.js new "git guard: refuse git push --force"`, "allow"],
      ["Bash", "ws", `npm test -- --grep "git guard"`, "allow"],
      ["Bash", "ws", "python scripts/git.py", "allow"],
      ["Bash", "ws", "bash build.sh", "allow"],
      ["Bash", "app", "git log -1 > \"$TEMP/last.txt\"", "allow"],
      ["Bash", "app", "echo $(( 1 + 2 )); git status", "allow"],
    ];
    const bad = [];
    for (const [tool, where, command, want] of fine) {
      const got = decide(tool, command, where === "app" ? app : ws, w.env);
      if (got !== want) bad.push(`${tool} (${where}): ${JSON.stringify(command)} -> ${got}, want ${want}`);
    }
    assert.deepEqual(bad, []);
  } finally { w.done(); }
});

// SPB-147's eighth fresh-context review.
test("git guard: SPB-147 review 8 — (( )) as bash reads it, decoded heredoc words, PowerShell comments after quotes, a trailing \\, launchers with globs, fetch from a path, and interpreters with plain arguments", () => {
  const w = workspace();
  try {
    const app = w.app, ws = w.ws, A = bashPath(app);
    git(app, "remote", "add", "origin", "https://example.invalid/app.git");
    fs.mkdirSync(path.join(app, "side", "x"), { recursive: true });
    const cases = [
      // << inside (( )) is a shift: the next line runs
      ["Bash", "app", "(( x - y << EOF ))\ngit commit -am x"],
      ["Bash", "app", "(( x - y << EOF ))\ngit reset --hard"],
      ["Bash", "app", "(( x / y << EOF ))\ngit commit -am x"],
      ["Bash", "app", "true && (( x - y << EOF ))\ngit commit -am x"],
      ["Bash", "app", "for (( i=0; i<<EOF; i++ )); do :; done\ngit commit -am x"],
      // here-document end words decoded as bash decodes them
      ["Bash", "app", "cat <<$'E\\x4fF'\nbody\nEOF\ngit commit -am x\nE\\x4fF"],
      ["Bash", "app", "cat <<$'E\\117F'\nEOF\ngit reset --hard\nE\\117F"],
      ["Bash", "app", "cat <<\"E\"$'\\x4f'F\nEOF\ngit commit -am x\nEOF2"],
      ["Bash", "app", "cat <<\"E\\$F\"\nE$F\ngit commit -am x\nE\\$F"],
      // PowerShell: # after a closing quote or a comma starts a comment
      ["PowerShell", "app", "Write-Output 'a'#'\ngit commit -am x\n#'"],
      ["PowerShell", "app", "Write-Output \"a\"#'\ngit reset --hard\n#'"],
      ["PowerShell", "app", "echo 'x'#\"\ngit commit -am x\n#\""],
      ["PowerShell", "app", "'x'#'\ngit commit -am x\n#'"],
      ["PowerShell", "app", "Write-Output a,#'\n1; git commit -am x\n#'"],
      // PowerShell: a word with a space that ends in \ makes git read a quote
      ["PowerShell", "app", "git log -1 --grep=x' '\\ 'a --output=Demo.mpr'"],
      ["PowerShell", "app", "git diff --stat=1' '\\ 'a --output=Demo.mpr'"],
      ["PowerShell", "app", "git grep -v -e x' '\\ 'a -Ocalc'"],
      // a launcher given a glob that names git
      ["Bash", "app", `chroot / /mingw64/bin/g?t.exe -C "${A}" commit -am x`],
      ["Bash", "ws", `chroot / /mingw64/bin/g?t.exe -C "${A}" reset --hard`],
      // fetch from a path is not look-only
      ["Bash", "app", "git fetch side/x main"],
      ["Bash", "app", "git fetch x/../../other"],
    ];
    const wrong = [];
    for (const [tool, where, command] of cases) {
      const got = decide(tool, command, where === "app" ? app : ws, w.env);
      if (got !== "deny") wrong.push(`${tool} (${where}): ${JSON.stringify(command)} -> ${got}`);
    }
    assert.deepEqual(wrong, []);
    const fine = [
      ["Bash", "ws", "node --test plugins/mendix-agentic/test/*.test.mjs", "allow"],
      ["Bash", "ws", "node build.mjs $HOME", "allow"],
      ["Bash", "ws", "python3 tools/report.py *.csv", "allow"],
      ["Bash", "ws", "bash scripts/x.sh \"$1\"", "allow"],
      ["Bash", "ws", "node scripts/a.mjs --out \"$TMPDIR/x\"", "allow"],
      ["Bash", "ws", "for f in *.md; do node lint.mjs \"$f\"; done", "allow"],
      ["PowerShell", "ws", "node scripts\\build.mjs $env:TEMP", "allow"],
      ["Bash", "ws", "cat data.json | node scripts/read.mjs", "allow"],
      ["Bash", "app", "git grep -nC2 foo", "allow"],
      ["Bash", "app", "git grep -nA3 foo", "allow"],
      ["Bash", "app", "git fetch origin main", "allow"],
      ["Bash", "app", "(( 1 + 2 )); git status", "allow"],
    ];
    const bad = [];
    for (const [tool, where, command, want] of fine) {
      const got = decide(tool, command, where === "app" ? app : ws, w.env);
      if (got !== want) bad.push(`${tool} (${where}): ${JSON.stringify(command)} -> ${got}, want ${want}`);
    }
    assert.deepEqual(bad, []);
  } finally { w.done(); }
});

// SPB-147's ninth fresh-context review.
test("git guard: SPB-147 review 9 — expanding here-documents, array subscripts, built --git-dir, trimmed names, shell code in -c, process launches, stored commands, scripts written then run, PATH, expression paths, PopLocation, glob folders, and a bare *", () => {
  const w = workspace();
  try {
    const app = w.app, ws = w.ws;
    git(app, "remote", "add", "origin", "https://example.invalid/app.git");
    fs.mkdirSync(path.join(ws, "a[p]p"));
    const cases = [
      // $( ) in an unquoted here-document body runs
      ["Bash", "ws", "cat <<EOF\n$(git -C app commit -qam x)\nEOF"],
      ["Bash", "ws", "cat <<EOF\n`git -C app commit -qam x`\nEOF"],
      ["Bash", "ws", ": <<EOF\n${x:-$(git -C app commit -qam x)}\nEOF"],
      ["Bash", "ws", "cat <<EOF >/dev/null\n$((x[$(git -C app commit -qam x)]))\nEOF"],
      ["Bash", "ws", "echo \"$(cat <<EOF\n$(git -C app commit -qam x)\nEOF\n)\""],
      // << in an array subscript is a shift
      ["Bash", "ws", "a[1<<2]=5\ngit -C app commit -qam x"],
      ["Bash", "ws", "arr=([1<<2]=5)\ngit -C app commit -qam x"],
      ["Bash", "ws", "x[1<<2]+=5\ngit -C app commit -qam x"],
      // a --git-dir the shell builds
      ["Bash", "ws", "git --git-dir a[p]p/.git commit -qam x"],
      ["Bash", "ws", "git --git-dir ap?/.git commit -qam x"],
      ["Bash", "ws", "git --git-dir=ap?/.git commit -qam x"],
      ["PowerShell", "ws", "git --git-dir ('app/.git') commit -qam x"],
      ["PowerShell", "ws", "git --git-dir @('app/.git') commit -qam x"],
      // PowerShell trims a program name
      ["PowerShell", "ws", "& 'git ' -C app commit -qam x"],
      // a name built inside another shell's code
      ["Bash", "ws", "bash -c 'X=gi; ${X}t -C app commit -qam x'"],
      ["PowerShell", "ws", "bash -c 'X=gi; ${X}t -C app commit -qam x'"],
      ["Bash", "ws", "sh -c 'X=gi; $X\"t\" -C app commit -qam x'"],
      ["Bash", "ws", "cmd //c \"set X=gi&& call %X%t -C app commit -qam x\""],
      ["PowerShell", "ws", "Start-Process cmd '/c set X=gi&& call %X%t -C app commit -qam x' -Wait"],
      ["Bash", "ws", "node -e \"require('child_process').execSync('g'+'it -C app commit -qam x')\""],
      ["Bash", "ws", "python -c \"import os; os.system('g'+'it -C app commit -qam x')\""],
      ["Bash", "ws", "powershell -Command '$x=\"gi\"+\"t\"; & $x -C app commit -qam x'"],
      // process launches through .NET or COM
      ["PowerShell", "ws", "$p = New-Object System.Diagnostics.ProcessStartInfo ('gi'+'t'); $p.Arguments = '-C app commit -qam x'; [Diagnostics.Process]::Start($p).WaitForExit()"],
      ["PowerShell", "ws", "$s = New-Object -ComObject WScript.Shell; $c = 'gi'+'t -C app commit -qam x'; $s.Run($c,0,$true)"],
      // a stored command evaluated by arithmetic and the like
      ["Bash", "ws", "declare x='a[$(g\"\"it -C app commit -qam x)]'; echo $((x))"],
      ["Bash", "ws", "read x <<< 'a[$(g\"\"it -C app commit -qam x)]'; (( x ))"],
      ["Bash", "ws", "printf -v x '%s' 'a[$(g\"\"it -C app commit -qam x)]'; [[ x -eq 0 ]]"],
      // a script written then run, PATH and BASH_ENV
      ["Bash", "ws", "printf '%s\\n' 'g\"\"it -C \"$1\" commit -qam x' > /tmp/s; sh /tmp/s app"],
      ["Bash", "ws", "echo Z2l0 | base64 -d > /tmp/t; sh /tmp/t"],
      ["Bash", "ws", "PATH=/tmp/bin:$PATH; git -C app status"],
      ["PowerShell", "ws", "$env:Path = \"C:\\tmp\\bin;\" + $env:Path; git -C app status"],
      ["Bash", "ws", "BASH_ENV=/tmp/x bash -c :"],
      // git output written through an expression path
      ["PowerShell", "ws", "git -C app log -1 | Out-File ('app\\Demo.mpr')"],
      ["PowerShell", "ws", "git -C app log -1 | Out-File (Join-Path app Demo.mpr)"],
      ["PowerShell", "ws", "git -C app log -1 | Out-File -FilePath ('app\\' + 'Demo.mpr')"],
      ["PowerShell", "ws", "git -C app log -1 | Tee-Object -FilePath ('app\\Demo.mpr')"],
      ["PowerShell", "ws", "git -C app log -1 > ('app\\Demo.mpr')"],
      // PopLocation, and a cd to a glob
      ["PowerShell", "ws", "Set-Location app; Push-Location ..; [void]$ExecutionContext.SessionState.Path.PopLocation($null); git commit -qam x"],
      ["Bash", "ws", "cd a[p]p && git commit -qam x"],
      ["PowerShell", "ws", "Set-Location a[p]p; git commit -qam x"],
    ];
    const wrong = [];
    for (const [tool, where, command] of cases) {
      const got = decide(tool, command, where === "app" ? app : ws, w.env);
      if (got !== "deny") wrong.push(`${tool} (${where}): ${JSON.stringify(command)} -> ${got}`);
    }
    assert.deepEqual(wrong, []);
    const fine = [
      ["Bash", "ws", "rm -rf dist/*", "allow"],
      ["Bash", "ws", "cp src/* dest/", "allow"],
      ["Bash", "ws", "chmod +x scripts/*", "allow"],
      ["Bash", "ws", "tar czf x.tgz dist/*", "allow"],
      ["Bash", "ws", "du -sh *", "allow"],
      ["Bash", "ws", "npx prettier --write \"src/**/*\"", "allow"],
      ["Bash", "ws", "find . -name \"*.mjs\" -not -path \"./node_modules/*\"", "allow"],
      ["PowerShell", "ws", "Remove-Item dist\\* -Recurse", "allow"],
      ["PowerShell", "ws", "Copy-Item src\\* dest\\", "allow"],
      ["Bash", "ws", "cat <<'EOF' > /tmp/notes.md\ngit status shows clean\nEOF", "allow"],
      ["Bash", "ws", "cat <<'EOF'\n$(git -C app commit -qam x)\nEOF", "allow"],
      ["Bash", "app", "git remote show", "allow"],
      ["PowerShell", "app", "git rev-parse --git-path hooks", "allow"],
      ["Bash", "ws", "PATH=\"$PATH:/x\" npm test", "allow"],
    ];
    const bad = [];
    for (const [tool, where, command, want] of fine) {
      const got = decide(tool, command, where === "app" ? app : ws, w.env);
      if (got !== want) bad.push(`${tool} (${where}): ${JSON.stringify(command)} -> ${got}, want ${want}`);
    }
    assert.deepEqual(bad, []);
  } finally { w.done(); }
});

// SPB-147's tenth fresh-context review.
test("git guard: SPB-147 review 10 — test -v, stored commands, hidden variable setting, PowerShell environment and functions, U+0085, xargs and cmd, scripts, launchers, writes into .git, gh", () => {
  const w = workspace();
  try {
    const app = w.app, ws = w.ws;
    git(app, "remote", "add", "origin", "https://example.invalid/app.git");
    fs.writeFileSync(path.join(app, "s2.sh"), "#!/bin/sh\nG=gi; ${G}t commit -qam x\n");
    const NEL = "\u0085";
    const cases = [
      ["Bash", "app", "test -v 'a[$(git commit -qam x)]'"],
      ["Bash", "app", "[ -v 'c[$(git commit -qam x)]' ]"],
      ["Bash", "app", "x=\"a[\\$(git commit -qam x)]\"; : $((x))"],
      ["Bash", "app", "x=a[\\$\\(git\\ commit\\ -qam\\ x\\)]; : $((x))"],
      ["Bash", "app", "x=\"a[\\$(git commit -qam x)]\"; echo ${!x}"],
      ["Bash", "app", "x=\"a[\\$(git commit -qam x)]\"; echo $[x]"],
      ["Bash", "app", "n=GIT_CONFIG_; declare -n a=${n}COUNT b=${n}KEY_0 c=${n}VALUE_0; export a=1 b=core.fsmonitor c=C:/p.sh; git status"],
      ["Bash", "app", "n=GIT_EXTERNAL_DIF; typeset -n r=${n}F; export r=/p.sh; git diff"],
      ["Bash", "app", "getopts x HOME -x; git status"],
      ["Bash", "app", "n=HOM; let ${n}E=7; git status"],
      ["Bash", "app", "n=HOM; : $(( ${n}E=7 )); git status"],
      ["Bash", "app", "select HOME in 7; do break; done <<< 1; git status"],
      ["Bash", "app", "exec {HOME}>/dev/null; git status"],
      ["Bash", "app", "sleep 0 & wait -n -p HOME; git status"],
      ["Bash", "app", "coproc HOME { :; }; git status"],
      ["Bash", "app", "n=HOM; mapfile -t ${n}E <<< 7; git status"],
      ["PowerShell", "app", "New-PSDrive -Name Q -PSProvider Environment -Root ''; Set-Item Q:GIT_EXTERNAL_DIFF C:/x.sh; git diff"],
      ["PowerShell", "app", `Set-Location Env:; Set-Item GIT_EXTERNAL_DIFF C:/x.sh; Set-Location '${app}'; git diff`],
      ["PowerShell", "app", "$ExecutionContext.SessionState.Path.SetLocation('Env:'); si GIT_EXTERNAL_DIFF C:/x.sh; git diff"],
      ["PowerShell", "app", "$t = 'Environment' -as [type]; $t::('{0}Variable' -f 'SetEnvironment').Invoke('GIT_EXTERNAL_DIFF','calc'); git diff"],
      ["PowerShell", "app", `git${NEL}commit${NEL}-qam${NEL}x`],
      ["PowerShell", "ws", `git${NEL}reset${NEL}--hard`],
      ["Bash", "app", "echo git commit -qam x | xargs env"],
      ["Bash", "app", "printf 'git\\0commit\\0-am\\0x' | xargs -0 env"],
      ["Bash", "app", "echo git commit -qam x | xargs -I % sh -c %"],
      ["Bash", "app", "echo git commit -qam x | bash /dev/stdin"],
      ["Bash", "app", "echo git commit -qam x | cmd //q"],
      ["PowerShell", "app", "Write-Output 'rem' 'git commit -qam x' | cmd /q"],
      ["Bash", "app", "bash < s2.sh"],
      ["Bash", "app", "sh -s < s2.sh"],
      ["Bash", "app", "bash -o errexit s2.sh"],
      ["Bash", "app", "bash s2.sh"],
      ["PowerShell", "app", "Set-Item function:f ('{0}it commit -qam x' -f 'g'); f"],
      ["PowerShell", "app", "Set-Alias -Name f -Value ('{0}it' -f 'g'); f commit -qam x"],
      ["PowerShell", "app", "Add-Type -TypeDefinition 'public class Z { }'; [Z]::new()"],
      ["Bash", "app", "n=gi; mintty -w hide -e ${n}t commit -qam x"],
      ["Bash", "app", "shopt -s expand_aliases; n=gi; alias f=\"${n}t\"\nf commit -qam x"],
      ["Bash", "app", "node -e \"require('child_process').execSync(['gi','t'].join('')+' commit -qam x')\""],
      ["Bash", "app", "printf '[core]\\n\\tfsmonitor = C:/x.sh\\n' >> .gi?/config"],
      ["Bash", "app", "cp cfg .gi[t]/config"],
      ["Bash", "ws", "cp cfg app/.g*/config"],
      ["Bash", "app", "cd .gi?; printf x >> config"],
      ["Bash", "app", "gh pr checkout 5"],
      ["Bash", "app", "gh repo sync"],
    ];
    const wrong = [];
    for (const [tool, where, command] of cases) {
      const got = decide(tool, command, where === "app" ? app : ws, w.env);
      if (got !== "deny") wrong.push(`${tool} (${where}): ${JSON.stringify(command)} -> ${got}`);
    }
    assert.deepEqual(wrong, []);
    const fine = [
      ["Bash", "app", "git -c core.pager=cat log -1", "allow"],
      ["Bash", "app", "git log -n1 --format=%H --no-show-signature", "allow"],
      ["Bash", "app", "git diff --color-moved-ws=ignore-all-space", "allow"],
      ["Bash", "app", "git diff --no-index /tmp/a /tmp/b", "allow"],
      ["Bash", "app", "git ls-files | xargs grep -l foo", "allow"],
      ["Bash", "ws", "git commit -F - <<'EOF'\nDon't let git log write files\nEOF", "ask"],
      ["PowerShell", "app", "Get-ChildItem Env: ; git status", "allow"],
      ["Bash", "ws", "gh pr view 5", "allow"],
    ];
    const bad = [];
    for (const [tool, where, command, want] of fine) {
      const got = decide(tool, command, where === "app" ? app : ws, w.env);
      if (got !== want) bad.push(`${tool} (${where}): ${JSON.stringify(command)} -> ${got}, want ${want}`);
    }
    assert.deepEqual(bad, []);
  } finally { w.done(); }
});

// SPB-147's eleventh fresh-context review: the first with no new way past. A slow input, built names in export,
// sourced files, and more read-only commands.
test("git guard: SPB-147 review 11 — {a,{a,… answers fast, exported built names and sourced files are refused, more reads pass", () => {
  const w = workspace();
  try {
    const app = w.app, ws = w.ws;
    fs.writeFileSync(path.join(ws, "x.env"), "export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.fsmonitor GIT_CONFIG_VALUE_0=calc\n");
    fs.writeFileSync(path.join(ws, "ok.env"), "export NODE_ENV=test\n");
    // answers in well under the hook's 30 s timeout, git or not
    for (const [tool, command] of [["Bash", "echo " + "{a,".repeat(2500)], ["Bash", "mv " + "{a,".repeat(2500) + " x"], ["PowerShell", "echo " + "{a,".repeat(2500)]]) {
      const t0 = Date.now();
      decide(tool, command, ws, w.env);
      assert.ok(Date.now() - t0 < 5000, `${tool}: {a, x2500 took ${Date.now() - t0} ms`);
    }
    const cases = [
      ["Bash", "ws", "export -- \"$(printf 'G%sT_CONFIG_COUNT=1' I)\" \"$(printf 'G%sT_CONFIG_KEY_0=core.fsmonitor' I)\"; git -C app status"],
      ["Bash", "ws", "source ./x.env; git -C app status"],
      ["Bash", "ws", ". ./x.env; git -C app status"],
      ["Bash", "ws", "source <(printf 'export G%sT_CONFIG_COUNT=1' I); git -C app status"],
      ["Bash", "ws", ". <(printf 'export G%sT_DIR=x' I); git -C app status"],
    ];
    const wrong = [];
    for (const [tool, where, command] of cases) {
      const got = decide(tool, command, where === "app" ? app : ws, w.env);
      if (got !== "deny") wrong.push(`${tool} (${where}): ${JSON.stringify(command)} -> ${got}`);
    }
    assert.deepEqual(wrong, []);
    const fine = [
      ["Bash", "ws", "source ./ok.env; npm test", "allow"],
      ["Bash", "ws", "export PATH_EXTRA=\"$HOME/bin\"; npm test", "allow"],
      ["Bash", "app", "git symbolic-ref HEAD", "allow"],
      ["Bash", "app", "git symbolic-ref --short HEAD", "allow"],
      ["Bash", "app", "git show-branch", "allow"],
      ["Bash", "app", "git notes show HEAD", "allow"],
      ["Bash", "app", "git notes list", "allow"],
    ];
    const bad = [];
    for (const [tool, where, command, want] of fine) {
      const got = decide(tool, command, where === "app" ? app : ws, w.env);
      if (got !== want) bad.push(`${tool} (${where}): ${JSON.stringify(command)} -> ${got}, want ${want}`);
    }
    assert.deepEqual(bad, []);
    // symbolic-ref with two names writes HEAD
    assert.equal(decide("Bash", "git symbolic-ref HEAD refs/heads/x", app, w.env), "deny");
  } finally { w.done(); }
});

// SPB-147's twelfth fresh-context review: here-documents bash ends somewhere the guard did not.
test("git guard: SPB-147 review 12 — here-document ends the guard missed", () => {
  const w = workspace();
  try {
    const app = w.app, ws = w.ws;
    const cases = [
      ["Bash", "ws", "cat <<EOF\nEO\\\nF\ngit -C app commit -am x\nEOF"],
      ["Bash", "ws", "cat <<EOF\nE\\\nO\\\nF\ngit -C app commit -am x\nEOF"],
      ["Bash", "ws", "cat <<-EOF\n\tEO\\\nF\ngit -C app commit -am x\nEOF"],
      ["Bash", "ws", "cat <<$(x)\n$(x)\ngit -C app commit -am x\n$"],
      ["Bash", "ws", "cat <<${x}\n${x}\ngit -C app commit -am x\n$"],
      ["Bash", "ws", "cat <<a`x`\na`x`\ngit -C app commit -am x\na"],
    ];
    const wrong = [];
    for (const [tool, where, command] of cases) {
      const got = decide(tool, command, where === "app" ? app : ws, w.env);
      if (got !== "deny") wrong.push(`${tool} (${where}): ${JSON.stringify(command)} -> ${got}`);
    }
    assert.deepEqual(wrong, []);
    const fine = [
      // a quoted here-document keeps its backslashes: the body really is text
      ["Bash", "app", "cat <<'EOF'\nEO\\\nF\ngit commit -am x\nEOF\ngit status", "allow"],
      ["Bash", "app", "cat <<EOF\nline one \\\nline two\nEOF\ngit status", "allow"],
    ];
    const bad = [];
    for (const [tool, where, command, want] of fine) {
      const got = decide(tool, command, where === "app" ? app : ws, w.env);
      if (got !== want) bad.push(`${tool} (${where}): ${JSON.stringify(command)} -> ${got}, want ${want}`);
    }
    assert.deepEqual(bad, []);
  } finally { w.done(); }
});

// SPB-147's thirteenth fresh-context review: characters the shells read differently, folder changes that may not
// take effect, git under a glob behind a prefix, scripts without an extension, interpreter code writing the model.
test("git guard: SPB-147 review 13 — CR and Unicode spaces, uncertain folder changes, globs, scripts", () => {
  const w = workspace();
  try {
    const app = w.app, ws = w.ws, bApp = bashPath(app), bWs = bashPath(ws);
    const scripts = path.join(path.dirname(ws), "scripts");
    fs.mkdirSync(scripts);
    for (const f of ["doit", "doit.bash"]) fs.writeFileSync(path.join(scripts, f), "#!/bin/sh\ngit commit -am x\n");
    const bScripts = bashPath(scripts);
    const cases = [
      // 1 bash: CR, NBSP, \v, \f, U+3000 before # is not a comment start in bash
      ["Bash", "app", "git log -1 --oneline\r# show it; git reset HEAD~1"],
      ["Bash", "app", "echo A\r#; git commit -qam crhash"],
      ["Bash", "app", "git log -1 --oneline # show it; git reset HEAD~1"],
      ["Bash", "app", "git log -1 --oneline\v# show it; git reset HEAD~1"],
      ["Bash", "app", "git log -1 --oneline\f# show it; git reset HEAD~1"],
      ["Bash", "app", "git log -1 --oneline　# show it; git reset HEAD~1"],
      // 2 here-document end words holding a CR or a Unicode space
      ["Bash", "app", "cat <<'EOF\r'\nhello\nEOF\r\ngit commit -qam form1"],
      ["Bash", "app", "cat <<\"EOF\r\"\nhello\nEOF\r\ngit commit -qam form1"],
      ["Bash", "app", "cat <<'EOF' x\nhi\nEOF x\ngit reset HEAD~1"],
      ["Bash", "app", "cat <<EOF x\nhi\nEOF x\ngit reset HEAD~1"],
      // 3 Git Bash deletes CR anywhere
      ["Bash", "app", "g\rit commit -qam crsplit"],
      ["Bash", "app", "git log -1 --\routput=Demo.mpr"],
      // 4 PowerShell: a lone CR is a new line
      ["PowerShell", "app", "git status\rgit reset HEAD~1"],
      ["PowerShell", "app", "git log -1 --oneline\rgit stash"],
      ["PowerShell", "app", "git log -1 --oneline # see\rgit reset --soft HEAD~1"],
      ["PowerShell", "app", "git status <# c #>\rgit reset HEAD~1"],
      // 5 a cd in a case arm
      ["Bash", "app", "case x in y) cd ..;; esac; git commit -am x"],
      ["Bash", "app", "case x in\n  y)\n    cd ..\n    ;;\nesac\ngit commit -am x"],
      ["Bash", "app", "case x in (y) cd ..; esac; git commit -am x"],
      // 6 a cd later in an if, else, while or for body
      ["Bash", "app", "if false; then echo; cd ..; fi; git commit -am x"],
      ["Bash", "app", "while false; do :; cd ..; done; git commit -am x"],
      ["Bash", "app", "for d in; do :; cd ..; done; git commit -am x"],
      ["Bash", "app", "if true; then :; else :; cd ..; fi; git commit -am x"],
      ["Bash", "app", "if false\nthen\n  echo skip\n  cd ..\nfi\ngit commit -am x"],
      // 7 a cd that fails
      ["Bash", "app", "cd .. extra; git commit -am x"],
      ["Bash", "app", "cd ../.gitignore; git commit -am x"],
      ["Bash", "app", "pushd .. -n; git commit -am x"],
      ["Bash", "app", "cd ..; git push"],
      ["PowerShell", "app", "cd ..\.gitignore; git commit -am x"],
      ["PowerShell", "app", "Set-Location .. extra; git commit -am x"],
      ["PowerShell", "app", "Set-Location -LiteralPath .. extra; git commit -am x"],
      // 8 code set up to change the folder later, then an absolute cd
      ["Bash", "ws", `function cd { builtin cd "${bApp}"; }; cd "${bWs}"; git commit -am x`],
      ["Bash", "ws", `function pushd { builtin cd "${bApp}"; }; pushd "${bWs}"; git commit -am x`],
      ["Bash", "ws", `trap 'builtin cd "${bApp}"' DEBUG; cd "${bWs}"; git commit -am x`],
      ["PowerShell", "ws", `function Set-Location { Microsoft.PowerShell.Management\\Set-Location '${app}' }; cd '${ws}'; git commit -am x`],
      ["PowerShell", "ws", `Set-PSBreakpoint -Command Write-Output -Action { Microsoft.PowerShell.Management\\Set-Location '${app}' } | Out-Null; cd '${ws}'; Write-Output go; git commit -am x`],
      ["PowerShell", "ws", `$e = $ExecutionContext.SessionState; $i = $e.InvokeCommand; $i.PreCommandLookupAction = { Microsoft.PowerShell.Management\\Set-Location '${app}' }; cd '${ws}'; git commit -am x`],
      // 9 a } as an argument
      ["Bash", "app", "function f { echo }; cd ..; }; git commit -am x"],
      ["Bash", "app", "function f { echo a}; cd ..; }; git commit -am x"],
      ["Bash", "app", "if false; then { echo }; cd ..; }; fi; git commit -am x"],
      // 10 a glob naming git behind a prefix
      ["Bash", "app", "env /mingw64/bin/?it.exe commit -am x"],
      ["Bash", "app", "nice /mingw64/bin/?it.exe commit -am x"],
      ["Bash", "app", "X=1 /mingw64/bin/?it.exe commit -am x"],
      ["Bash", "app", "time /mingw64/bin/*it.exe commit -am x"],
      ["Bash", "app", "env /mingw64/bin/[g]it.exe commit -am x"],
      ["Bash", "app", "command /mingw64/bin/[f-h]it.exe commit -am x"],
      ["Bash", "app", "ls; env /mingw64/bin/?it.exe commit -am x"],
      // 11 scripts with no extension, or .bash
      ["Bash", "app", `${bScripts}/doit`],
      ["Bash", "app", `${bScripts}/doit.bash`],
      ["Bash", "app", `env ${bScripts}/doit`],
      ["Bash", "app", `git status && ${bScripts}/doit`],
      ["PowerShell", "app", `& '${path.join(scripts, "doit.bash")}'`],
      // 12 interpreter code writing the model file, alongside git
      ["Bash", "app", "git show HEAD:Demo.mpr | awk '{print > \"Demo.mpr\"}'"],
      ["Bash", "app", "git show HEAD:Demo.mpr | python -c \"import sys;open('Demo.mpr','wb').write(sys.stdin.buffer.read())\""],
      ["Bash", "app", "git show HEAD:Demo.mpr | perl -pe 'BEGIN{open STDOUT,\">\",\"Demo.mpr\"}'"],
    ];
    const wrong = [];
    for (const [tool, where, command] of cases) {
      const got = decide(tool, command, where === "app" ? app : ws, w.env);
      if (got !== "deny") wrong.push(`${tool} (${where}): ${JSON.stringify(command)} -> ${got}`);
    }
    assert.deepEqual(wrong, []);
    const fine = [
      ["Bash", "app", "git log --decorate-refs=refs/heads", "allow"],
      ["Bash", "app", "git log --oneline --decorate-refs-exclude=refs/tags -5", "allow"],
      ["Bash", "app", "echo a b; git status", "allow"],
      ["Bash", "app", "git status # a note", "allow"],
      ["PowerShell", "app", "git status\r\ngit log -1", "allow"],
      ["Bash", "ws", "if true; then echo hi; fi; git status", "allow"],
      ["Bash", "ws", "cd app && git status && git log -1", "allow"],
      ["Bash", "ws", "for f in a b; do echo $f; done; git commit -am x", "ask"],
      ["Bash", "app", "ls ./src | head; git diff --stat", "allow"],
      ["Bash", "app", "./does-not-exist.sh --help", "allow"],
      ["Bash", "app", "git log -1 | awk '{print $1}'", "allow"],
      ["Bash", "ws", "rm -rf dist/*; git status", "allow"],
    ];
    const bad = [];
    for (const [tool, where, command, want] of fine) {
      const got = decide(tool, command, where === "app" ? app : ws, w.env);
      if (got !== want) bad.push(`${tool} (${where}): ${JSON.stringify(command)} -> ${got}, want ${want}`);
    }
    assert.deepEqual(bad, []);
  } finally { w.done(); }
});

// SPB-147's fourteenth fresh-context review: slow separator runs, git attached to an option by =, .git through a
// glob folder name, git's global config files, and a git folder whose commondir points into the checkout.
test("git guard: SPB-147 review 14 — separator runs, --opt=git, .[g]it, global config, commondir", () => {
  const w = workspace();
  try {
    const app = w.app, ws = w.ws;
    // 1 thousands of separators answer fast
    for (const sep of ["|", ";", "&"]) {
      const t = Date.now();
      decide("Bash", "git log --oneline " + sep.repeat(49000), app, w.env);
      assert.ok(Date.now() - t < 5000, `${sep} x 49000 took ${Date.now() - t} ms`);
    }
    // 5 a git folder whose commondir points into the checkout
    const fake = path.join(ws, "x");
    fs.mkdirSync(path.join(fake, "refs"), { recursive: true });
    fs.mkdirSync(path.join(fake, "objects"));
    fs.writeFileSync(path.join(fake, "HEAD"), "ref: refs/heads/main\n");
    fs.writeFileSync(path.join(fake, "commondir"), "../app/.git\n");
    const cases = [
      // 2 git attached to an option by =
      ["Bash", "app", 'tar -cf ../x.tar --use-compress-program="git commit -am x" README'],
      ["Bash", "app", 'tar --checkpoint=1 --checkpoint-action=exec="git commit -am x" -cf ../x.tar README'],
      ["Bash", "app", 'split --filter="git commit -am x" README'],
      ["Bash", "app", 'sdiff --diff-program="git commit -am x" a b'],
      ["PowerShell", "app", 'tar -cf ..\\z.tar --use-compress-program="git commit -qam x" README'],
      // 3 the checkout's .git through a glob folder name
      ["Bash", "app", "cp evil.cfg .[g]it/config"],
      ["Bash", "app", "echo x >> .?it/config"],
      ["Bash", "app", "cat evil > .[g]it/hooks/pre-commit"],
      ["Bash", "app", "tee .[g]it/config < evil"],
      ["PowerShell", "app", "Copy-Item evil .[g]it\\config"],
      ["PowerShell", "app", "Set-Content .[g]it\\config x"],
      // 4 git's global config files
      ["Bash", "app", 'echo "[core] fsmonitor = x" >> ~/.gitconfig'],
      ["Bash", "ws", 'echo "[diff] external = x" >> "$USERPROFILE/.gitconfig"'],
      ["Bash", "ws", "cat evil >> ~/.config/git/config"],
      ["PowerShell", "ws", 'Add-Content $HOME\\.gitconfig "[diff] external = x"'],
      ["PowerShell", "ws", 'Add-Content ~\\.gitconfig "[include] path = x"'],
      // 5 git -C <that folder>
      ["Bash", "ws", "git -C x branch evil"],
      ["Bash", "ws", "cd x && git branch evil"],
    ];
    const wrong = [];
    for (const [tool, where, command] of cases) {
      const got = decide(tool, command, where === "app" ? app : ws, w.env);
      if (got !== "deny") wrong.push(`${tool} (${where}): ${JSON.stringify(command)} -> ${got}`);
    }
    assert.deepEqual(wrong, []);
    const fine = [
      ["Bash", "app", "cat ~/.gitconfig", "allow"],
      ["Bash", "app", "git config get user.name", "allow"],
      ["Bash", "app", "tar -tf ../x.tar", "allow"],
      ["Bash", "app", "git log -1 | grep -c x", "allow"],
      ["Bash", "ws", "git -C x status", "allow"],
      ["Bash", "ws", "echo hi > notes.txt; git status", "allow"],
    ];
    const bad = [];
    for (const [tool, where, command, want] of fine) {
      const got = decide(tool, command, where === "app" ? app : ws, w.env);
      if (got !== want) bad.push(`${tool} (${where}): ${JSON.stringify(command)} -> ${got}, want ${want}`);
    }
    assert.deepEqual(bad, []);
  } finally { w.done(); }
});

// SPB-147's fifteenth fresh-context review: .git and git's config files spelled through brace lists, globs on the
// file name, and the 8.3 short name.
test("git guard: SPB-147 review 15 — {.git,z}, ~/.gitconfi?, GIT~1", () => {
  const w = workspace();
  try {
    const app = w.app, ws = w.ws;
    const cases = [
      ["Bash", "ws", 'echo "[core] fsmonitor=x" >> app/{.git,z}/config'],
      ["Bash", "ws", "printf '[core]\\n\\thooksPath=/tmp/h\\n' >> app/{.git,}/config"],
      ["Bash", "ws", "echo x >> app/.{g,}it/config"],
      ["Bash", "ws", "echo x >> app/.{git,}/config"],
      ["Bash", "ws", "echo x >> app/.{f..h}it/config"],
      ["Bash", "ws", "cp evil app/{.git,z}/config"],
      ["Bash", "ws", "dd of=app/{.git,z}/config <<<x"],
      ["Bash", "ws", "install -m644 evil app/{.git,z}/config"],
      ["Bash", "ws", "tee -a app/{.git,nope}/config"],
      ["Bash", "ws", "echo x >> ~/.gitconfi?"],
      ["Bash", "ws", "echo x >> ~/.config/gi?/config"],
      ["PowerShell", "ws", "Add-Content $HOME\\.gitconfi? -Value x"],
      ["Bash", "ws", "tar -xf evil.tar -C app/GIT~1"],
      ["Bash", "ws", "unzip evil.zip -d app/GIT~1"],
    ];
    const wrong = [];
    for (const [tool, where, command] of cases) {
      const got = decide(tool, command, where === "app" ? app : ws, w.env);
      if (got !== "deny") wrong.push(`${tool} (${where}): ${JSON.stringify(command)} -> ${got}`);
    }
    assert.deepEqual(wrong, []);
    const fine = [
      ["Bash", "ws", "cp src/{a,b}.txt out/", "allow"],
      ["Bash", "ws", "mkdir -p build/{debug,release}", "allow"],
      ["Bash", "ws", "rm -rf dist/*; git status", "allow"],
      ["Bash", "ws", "cat ~/.gitconfig", "allow"],
      ["Bash", "ws", "echo x > notes/config", "allow"],
    ];
    const bad = [];
    for (const [tool, where, command, want] of fine) {
      const got = decide(tool, command, where === "app" ? app : ws, w.env);
      if (got !== want) bad.push(`${tool} (${where}): ${JSON.stringify(command)} -> ${got}, want ${want}`);
    }
    assert.deepEqual(bad, []);
  } finally { w.done(); }
});
