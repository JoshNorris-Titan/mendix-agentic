// lint-register.mjs (studio-pro-box SPB-103, p3): every turned-off lint rule and every accepted finding is written down
// with its reason, and a lint run that can't see is not counted as clean. Each test builds a workspace under the OS temp
// folder. Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "lint-toolkit", "scripts", "lint-register.mjs");

const REGISTER = `# Lint register

## Turned-off rules

| Rule | File | Reason |
| --- | --- | --- |
| CONV010 | conv010_act_microflow_content.star.off | House rule the codebase never followed. |

## Accepted findings

| Rule | Element | Reason |
| --- | --- | --- |
| SEC001 | Main.ApprovalToken | Working as intended: no role reads it from the client. |
| MPR001 | Main.ENUM_* | Contradicts CONV004, which requires the prefix. |
`;

function workspace({ register = REGISTER, off = ["conv010_act_microflow_content.star.off"], settings = {} } = {}) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-lintreg-"));
  fs.mkdirSync(path.join(ws, ".claude", "lint-rules"), { recursive: true });
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "Lint test", ...settings }));
  for (const f of off) fs.writeFileSync(path.join(ws, ".claude", "lint-rules", f), "# off\n");
  fs.writeFileSync(path.join(ws, ".claude", "lint-rules", "sec007.star"), "# on\n");
  if (register !== null) {
    const rel = settings.lint?.register || "docs/lint-register.md";
    fs.mkdirSync(path.dirname(path.join(ws, rel)), { recursive: true });
    fs.writeFileSync(path.join(ws, rel), register);
  }
  return ws;
}
const run = (ws, ...a) => spawnSync(process.execPath, [SCRIPT, "--workspace", ws, ...a], { encoding: "utf8" });
const lintOut = (ws, text) => { const f = path.join(ws, "lint.txt"); fs.writeFileSync(f, text); return f; };

test("a complete register passes", () => {
  const ws = workspace();
  try {
    const r = run(ws);
    assert.equal(r.status, 0, r.stdout);
    assert.match(r.stdout, /OFF       CONV010/);
  } finally { fs.rmSync(ws, { recursive: true, force: true }); }
});

test("a rule turned off with no row, or a row with no reason, fails", () => {
  const ws = workspace({ off: ["conv010_act_microflow_content.star.off", "orphaned_elements.star.off"] });
  try {
    let r = run(ws);
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stdout, /UNRECORDED orphaned_elements\.star\.off/);
    fs.writeFileSync(path.join(ws, "docs", "lint-register.md"), REGISTER.replace("House rule the codebase never followed.", "TBD"));
    fs.rmSync(path.join(ws, ".claude", "lint-rules", "orphaned_elements.star.off"));
    r = run(ws);
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stdout, /NO REASON CONV010/);
  } finally { fs.rmSync(ws, { recursive: true, force: true }); }
});

test("no register at the configured place fails; lint.register moves it", () => {
  const ws = workspace({ register: null });
  try {
    assert.equal(run(ws).status, 1);
    const ws2 = workspace({ settings: { lint: { enabled: true, register: "notes/lint.md" } } });
    try { assert.equal(run(ws2).status, 0, run(ws2).stdout); } finally { fs.rmSync(ws2, { recursive: true, force: true }); }
  } finally { fs.rmSync(ws, { recursive: true, force: true }); }
});

test("a row for a rule that is on again is STALE", () => {
  const ws = workspace({ off: [] });
  try {
    fs.writeFileSync(path.join(ws, ".claude", "lint-rules", "conv010_act_microflow_content.star"), "# on\n");
    const r = run(ws);
    assert.match(r.stdout, /STALE     CONV010 .*on again/);
  } finally { fs.rmSync(ws, { recursive: true, force: true }); }
});

test("findings: accepted ones pass, others are listed, prefixes match", () => {
  const ws = workspace();
  try {
    const f = lintOut(ws, `Building catalog (full mode)...
Main
----
  ⚠ Entity has no access rules [SEC001]
      at Main.ApprovalToken
  ⚠ Name should be PascalCase [MPR001]
      at Main.ENUM_Status
  ⚠ Commit inside a loop [CONV011]
      at Main.ACT_Export
3 issues: 0 errors, 3 warnings, 0 info
`);
    const r = run(ws, "--output", f);
    assert.equal(r.status, 3, r.stdout);
    assert.match(r.stdout, /FINDING   CONV011 Main\.ACT_Export/);
    assert.match(r.stdout, /3 finding\(s\): 2 accepted in the register, 1 not/);
  } finally { fs.rmSync(ws, { recursive: true, force: true }); }
});

test("a fast-mode run, or output with no result line, is not counted as clean", () => {
  const ws = workspace();
  try {
    let r = run(ws, "--output", lintOut(ws, "Building catalog (fast mode)...\n0 issues: 0 errors, 0 warnings, 0 info\n"));
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stdout, /BLIND RUN/);
    r = run(ws, "--output", lintOut(ws, "error: could not open project\n"));
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stdout, /NO RESULT/);
    r = run(ws, "--output", lintOut(ws, "Building catalog (full mode)...\n0 issues: 0 errors, 0 warnings, 0 info\n"));
    assert.equal(r.status, 0, r.stdout);
  } finally { fs.rmSync(ws, { recursive: true, force: true }); }
});

test("output with no catalog line saying full mode is NO MODE; a STALE row fails the check", () => {
  const ws = workspace();
  try {
    let r = run(ws, "--output", lintOut(ws, "0 issues: 0 errors, 0 warnings, 0 info\n"));
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stdout, /NO MODE/);
    fs.renameSync(path.join(ws, ".claude", "lint-rules", "conv010_act_microflow_content.star.off"), path.join(ws, ".claude", "lint-rules", "conv010_act_microflow_content.star"));
    r = run(ws);
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stdout, /STALE/);
  } finally { fs.rmSync(ws, { recursive: true, force: true }); }
});

test("lint.exclude: findings in an excluded module are left out of the count; --command passes --exclude", () => {
  const ws = workspace();
  try {
    const out = `Building catalog (full mode)...
System
------
  ⚠ Entity has no access rules [SEC001]
      at System.Session
Main
----
  ⚠ Entity has no access rules [SEC001]
      at Main.ApprovalToken
2 issues: 0 errors, 2 warnings, 0 info
`;
    let r = run(ws, "--output", lintOut(ws, out));
    assert.equal(r.status, 0, r.stdout);
    assert.match(r.stdout, /EXCLUDED  1 finding\(s\) in System/);
    assert.match(r.stdout, /1 finding\(s\): 1 accepted in the register, 0 not/);
    fs.mkdirSync(path.join(ws, "main"));
    fs.writeFileSync(path.join(ws, "main", "App.mpr"), "");
    // the rules go beside the app, where mxcli reads them (SPB-129)
    fs.cpSync(path.join(ws, ".claude", "lint-rules"), path.join(ws, "main", ".claude", "lint-rules"), { recursive: true });
    r = run(ws, "--command");
    assert.equal(r.status, 0, r.stdout);
    // one line: a full-catalog build on the same path, then the lint (SPB-182)
    assert.match(r.stdout, /^mxcli search "anything" -q --format names -p "(.*App\.mpr)"; mxcli lint -p "\1" --exclude System\s*$/);
    // a project that sets its own list replaces the default, and System then counts like any module
    fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "Lint test", lint: { exclude: ["Administration"] } }));
    r = run(ws, "--command");
    assert.match(r.stdout, /--exclude Administration\s*$/);
    assert.doesNotMatch(r.stdout, /System/);
    r = run(ws, "--output", lintOut(ws, out));
    assert.equal(r.status, 3, r.stdout);
    assert.match(r.stdout, /FINDING   SEC001 System\.Session/);
  } finally { fs.rmSync(ws, { recursive: true, force: true }); }
});

// SPB-129: mxcli loads a project's rules only from beside the app file. The register reads that folder, and rules
// kept only in the workspace (where mxcli never looks) are MISPLACED: lint would see only the built-in rules.
test("lint register: reads the rules beside the app, and says MISPLACED when they are only in the workspace", (t) => {
  const ws = workspace({ settings: { checkout: "app", mpr: "App.mpr" } });
  t.after(() => fs.rmSync(ws, { recursive: true, force: true }));
  fs.mkdirSync(path.join(ws, "app"));
  fs.writeFileSync(path.join(ws, "app", "App.mpr"), "");
  let r = run(ws);
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stdout, /MISPLACED .*mxcli loads them only from beside the app/);
  fs.cpSync(path.join(ws, ".claude", "lint-rules"), path.join(ws, "app", ".claude", "lint-rules"), { recursive: true });
  fs.rmSync(path.join(ws, ".claude", "lint-rules"), { recursive: true });
  r = run(ws);
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /OFF\s+CONV010/);
});

// SPB-182: what --command prints, run as printed on an app with no catalog, gives a run the register counts. A fake
// mxcli stands in: like mxcli 0.12, its lint builds a FAST catalog when there is none cached, and a search builds
// and caches a FULL one that a later lint loads. Run in Bash (the line is also valid PowerShell: `;` runs in order).
const posix = (p) => p.replace(/\\/g, "/");
const hasBash = spawnSync("bash", ["-c", "echo ok"], { encoding: "utf8" }).status === 0;
test("--command: running exactly what it prints on an app with no catalog gives a full-mode run", { skip: !hasBash && "no bash" }, () => {
  const ws = workspace();
  try {
    fs.mkdirSync(path.join(ws, "main"));
    fs.writeFileSync(path.join(ws, "main", "App.mpr"), "");
    fs.cpSync(path.join(ws, ".claude", "lint-rules"), path.join(ws, "main", ".claude", "lint-rules"), { recursive: true });
    const bin = path.join(ws, "bin");
    fs.mkdirSync(bin);
    const fake = path.join(bin, "fake-mxcli.mjs");
    fs.writeFileSync(fake, [
      `import fs from "node:fs"; import path from "node:path";`,
      `const a = process.argv.slice(2); const mpr = a[a.indexOf("-p") + 1];`,
      `const cache = path.join(path.dirname(mpr), ".mxcli", "catalog.db");`,
      `if (a[0] === "search") { fs.mkdirSync(path.dirname(cache), { recursive: true }); fs.writeFileSync(cache, "full"); console.log("No matches found."); }`,
      `else if (a[0] === "lint") {`,
      `  console.error(fs.existsSync(cache) && fs.readFileSync(cache, "utf8") === "full" ? "Loading cached catalog (built 1s ago, full mode)..." : "Building catalog (fast mode)...");`,
      `  for (const l of ["Main", "----", "  ! Entity has no access rules [SEC001]", "      at Main.ApprovalToken", "1 issues: 0 errors, 1 warnings, 0 info"]) console.log(l);`,
      `}`,
    ].join("\n"));
    fs.writeFileSync(path.join(bin, "mxcli"), `#!/bin/sh\nexec "${posix(process.execPath)}" "${posix(fake)}" "$@"\n`, { mode: 0o755 });
    const binPosix = spawnSync("bash", ["-c", `cd "${posix(bin)}" && pwd`], { encoding: "utf8" }).stdout.trim();
    const saved = posix(path.join(ws, "lint-run.txt"));
    const sh = (line) => spawnSync("bash", ["-c", `export PATH="${binPosix}:$PATH"; ${line} > "${saved}" 2>&1`], { encoding: "utf8" });

    const printed = run(ws, "--command").stdout.trim();
    assert.equal(sh(printed).status, 0);
    assert.match(fs.readFileSync(saved, "utf8"), /catalog[^\n]*full mode/);
    let r = run(ws, "--output", saved);
    assert.doesNotMatch(r.stdout, /BLIND RUN|NO MODE/);
    assert.equal(r.status, 0, r.stdout);

    // the lint half alone (what --command printed before SPB-182) on an app with no catalog is the blind run
    fs.rmSync(path.join(ws, "main", ".mxcli"), { recursive: true, force: true });
    sh(printed.slice(printed.indexOf("mxcli lint")));
    r = run(ws, "--output", saved);
    assert.match(r.stdout, /BLIND RUN/);
  } finally { fs.rmSync(ws, { recursive: true, force: true }); }
});
