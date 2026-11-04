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

// git.freeRepos (SPB-137): a listed side repo takes everyday changes without asking, named by its own
// `git -C` path. Anything the guard can't vouch for still asks; destructive forms and the Mendix
// checkout are refused as everywhere; listing the checkout, the workspace or a plain folder frees nothing.
// The cases after the first block are from the review of 1.10.0.
test("git guard: git.freeRepos lets everyday changes through in a listed side repo only", () => {
  const w = workspace();
  try {
    const tests = path.join(w.ws, "tests");
    const ui = path.join(w.ws, "ui");
    for (const d of [tests, ui]) {
      fs.mkdirSync(d); git(d, "init", "-q", "-b", "main");
      git(d, "remote", "add", "origin", "https://example.invalid/x.git");
    }
    fs.mkdirSync(path.join(w.ws, "docs"));
    fs.mkdirSync(path.join(w.ws, ".claude"));
    fs.writeFileSync(path.join(w.ws, ".claude", "mendix-project.json"),
      JSON.stringify({ checkout: "app", git: { freeRepos: ["tests", "app", "docs", ".", "..", w.app] } }));
    const ps = [
      // everyday work in the listed repo, by absolute or (with no folder change) relative -C
      ["allow", `git -C "${tests}" commit -m x`],
      ["allow", `git -C "${tests}" add a.js`],
      ["allow", `git -C tests commit -m x`],
      ["allow", `git -C tests checkout -B fix/x origin/main`],
      ["allow", `git -C tests push -u origin fix/x`],
      ["allow", `git -C "${tests}" push`],
      // still asks: other repos, other forms
      ["ask", `git -C "${ui}" commit -m x`],
      ["ask", `git -C "${tests}" -C "${ui}" commit -m x`],
      ["ask", `git -C "${w.ws}" commit -m x`],
      ["ask", `git -C "${path.join(w.ws, "docs")}" commit -m x`],
      ["ask", `git commit -m x`],
      ["ask", `git -C "${tests}" push --force origin main`],
      ["ask", `git -C "${tests}" push https://git.api.example/abc.git HEAD:main`],
      ["ask", `git -C "${tests}" push "${w.app}" HEAD:refs/heads/x`],
      ["ask", `git -C "${tests}" push origin :main`],
      ["ask", `git -C "${tests}" push origin +main`],
      ["ask", `git -C "${tests}" submodule foreach "git -C '${w.app}' commit -am x"`],
      ["ask", `git -C "${tests}" -c alias.z="!git commit -am x" z`],
      ["ask", `git -C "${tests}" -c core.worktree="${w.app}" checkout main`],
      ["ask", `git -C "${tests}" rebase --exec "git commit -am x" HEAD~1`],
      ["ask", `git -C "${tests}" checkout HEAD a.js`],
      ["ask", `git -C "${tests}" branch -D old`],
      // the guard follows Push-Location but not Pop-Location, finds no repo at tests\tests, and refuses: safe
      ["deny", `Push-Location tests; Pop-Location; git -C tests commit -m x`],
      // refused everywhere
      ["deny", `git -C "${tests}" reset --hard`],
      ["deny", `git -C "${tests}" checkout -f main`],
      ["deny", `git -C "${tests}" switch --discard-changes main`],
      ["deny", `git -C "${tests}" restore a.js`],
      ["ask", `git -C "${tests}" restore --staged a.js`], // only unstages: not refused, not on the free list
      ["deny", `git -C "${w.app}" commit -m x`],
      ["deny", `$env:GIT_DIR = "${w.app}\\.git"; git -C "${tests}" commit -m x`],
    ];
    for (const [want, command] of ps) assert.equal(decide("PowerShell", command, w.ws, w.env), want, command);
    const bash = [
      // a folder change anywhere stops a relative -C counting as free; here the guard also follows the cd,
      // finds no repo at tests/tests and refuses, which is safe
      ["deny", `true || cd tests; git -C tests commit -m x`],
      ["deny", `cd tests | cat; git -C tests commit -m x`],
      ["deny", `pushd tests; popd; git -C tests commit -m x`],
      // an absolute -C names its repo whatever the folder, so it still counts
      ["allow", `true || cd docs; git -C "${bashPath(tests)}/../tests" commit -m x`],
      ["deny", `export GIT_DIR="${bashPath(w.app)}/.git"; git -C tests commit -m x`],
      ["deny", `GIT_DIR="${bashPath(w.app)}/.git" git commit -m x`],
      // a NAME=value word before git no longer hides the command from the guard
      ["deny", `X=1 git -C "${bashPath(w.app)}" commit -m x`],
      ["ask", `X=1 git -C "${bashPath(ui)}" commit -m x`],
    ];
    for (const [want, command] of bash) assert.equal(decide("Bash", command, w.ws, w.env), want, command);
  } finally { w.done(); }
});
