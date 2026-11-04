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
    ["deny", () => `git -C $m status`],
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
      ["ask", `git -C tests checkout HEAD a.js`],
      ["ask", `git -C tests switch nosuchbranch`],
      ["ask", `git -C tests branch -d old`],
      ["ask", `git -C tests tag -fa v1 -m x`],
      ["ask", `git -C tests rm -f a.js`],
      ["ask", `git -C tests merge --abort`],
      ["ask", `git -C tests commit --amend -m x`],
      ["ask", `git -C tests --namespace add reset --hard`],
      ["ask", `git -C tests -c alias.z="!git commit -am x" z`],
      ["ask", `git -C tests -c core.worktree="${w.app}" checkout -b x`],
      ["ask", `git -C tests submodule foreach "git commit -am x"`],
      ["ask", `git -C tests rebase --exec "git commit -am x" HEAD~1`],
      ["ask", `[Environment]::SetEnvironmentVariable("GIT_DIR","${w.app}\\.git","Process"); git -C tests commit -am x`],
      ["ask", `New-Item -Path Env: -Name GIT_DIR -Value "${w.app}\\.git"; git -C tests commit -am x`],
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
      ["ask", `git -C tests commit -m 'x\\" --allow-empty --no-verify'`],
      ["ask", `git -C tests commit -m "x\\" --amend`],
      ["ask", `git -C tests add @x`],
      ["deny", `Set-Item 'env:GIT_DIR' '${w.app}\\.git'; git commit -m x`],
      ["deny", `git -C tests checkout --f main`],
      ["deny", `git -C tests restore --staged --w a.js`],
      ["deny", `git -C tests restore --staged -qW a.js`],
      ["ask", `git -C tests restore --st a.js`],
      ["ask", `git -C tests restore -Sq a.js`],
      ["ask", `git -C tests checkout -qbfix`],
      // fifth review: PowerShell 5.1 splits a word that starts with a quote at the closing quote
      ["ask", `git -C 'app'--namespace=a/../tests commit -am x`],
      ["ask", `git -C "app"--namespace=a/../tests add -A`],
      ["ask", `git -C tests push origin 'main'--force`],
      ["ask", `git -C tests commit -m 'x'--amend`],
      ["ask", `git -C tests commit -m '' -a`],
      ["ask", `git -C tests Commit -m x`], // sixth review: another case runs an alias, not the built-in
      ["deny", `\${env:GIT\`_DIR} = '${w.app}\\.git'; git commit -am x`],
    ];
    for (const [want, command] of ps) assert.equal(decide("PowerShell", command, w.ws, w.env), want, command);
    const bash = [
      ["allow", `git -C tests commit -m 'fix: (sign-in)'`],
      ["deny", `\\cd docs && git -C tests commit -am x`],
      ["ask", `read -r GIT_DIR <<< "${bashPath(w.app)}/.git"; export GIT_DIR; git -C tests commit -am x`],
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
    for (const [want, command] of bash) assert.equal(decide("Bash", command, w.ws, w.env), want, command);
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
    assert.equal(decide("PowerShell", `git -C tests commit -m x`, w.ws, w.env), "ask");
  } finally { w.done(); }
});
