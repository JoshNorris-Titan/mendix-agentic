// SPB-254: the fixes studio-agentic's two review rounds made to its copy of the session-start release notice and the
// upgrade (its SAG-055 and SAG-174), ported here. Each test is the twin of studio-agentic's
// tests/suite-version-review1.test.mjs or suite-version-review2.test.mjs case of the same number, with this suite's
// names (mendix-project.json, the mendix-agentic data names, MENDIX_AGENTIC_*), plus the mendix-starter step.
// The shared set-up is in suite-version-helpers.mjs. Nothing here reaches GitHub.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { compareVersions, parseVersion, cleanGitEnv } from "../hooks/suite-release.mjs";
import { RELEASE, git, setup, refresh, hook, upgrade, alive } from "./suite-version-helpers.mjs";

// ---- review 1 ------------------------------------------------------------------------------------------------------

test("review 1.1: GIT_DIR and the other repository-locating variables never point the refresh or claude at another repo", () => {
  const w = setup({ starter: true });
  try {
    const other = path.join(w.tmp, "other");
    fs.mkdirSync(other);
    git(other, "init", "-q", "-b", "main");
    git(other, "remote", "add", "origin", "https://example.invalid/other.git");
    Object.assign(w.env, {
      GIT_DIR: path.join(other, ".git"), GIT_WORK_TREE: other, GIT_INDEX_FILE: path.join(other, ".git", "index"),
      GIT_COMMON_DIR: path.join(other, ".git"), GIT_OBJECT_DIRECTORY: path.join(other, ".git", "objects"),
      GIT_NAMESPACE: "x", GIT_CEILING_DIRECTORIES: w.tmp,
      GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "remote.origin.url", GIT_CONFIG_VALUE_0: "https://example.invalid/injected.git",
    });
    const out = hook(w);
    assert.match(out.systemMessage, /1\.1\.0 is out\. New in 1\.1\.0: Projects hear/);
    const check = (...a) => execFileSync("git", ["-C", other, ...a], { encoding: "utf8", env: cleanGitEnv(process.env) }).trim();
    assert.equal(check("remote", "get-url", "origin"), "https://example.invalid/other.git");
    assert.equal(check("tag"), "");
    assert.ok(fs.existsSync(path.join(w.data, "mendix-agentic-releases.git", "HEAD")));
    // the upgrade's claude steps (the starter's included) get the same clean environment
    const r = upgrade(w);
    assert.equal(r.status, 0, r.stderr);
    const envs = w.claudeEnv();
    assert.equal(envs.length, 3);
    for (const e of envs) { assert.equal(e.GIT_DIR, null); assert.equal(e.GIT_WORK_TREE, null); }
  } finally { w.done(); }
  const env = cleanGitEnv({ git_dir: "a", GIT_Work_Tree: "b", GIT_CONFIG_KEY_3: "c", GIT_TERMINAL_PROMPT: "0", PATH: "p" });
  assert.deepEqual(env, { GIT_TERMINAL_PROMPT: "0", PATH: "p" });
});

test("review 1.2: a stale lock in the changelog repository doesn't block later reads for good", () => {
  const w = setup();
  try {
    refresh(w);
    const bare = path.join(w.data, "mendix-agentic-releases.git");
    for (const f of ["shallow.lock", "config.lock"]) fs.writeFileSync(path.join(bare, f), "");
    w.release120();
    refresh(w);
    assert.ok(fs.existsSync(path.join(w.data, "mendix-agentic--v1.2.0-changelog.md")), "the 1.2.0 changelog wasn't read past the stale locks");
    assert.ok(!fs.existsSync(path.join(bare, "shallow.lock")));
    assert.match(hook(w, { refreshFirst: false }).systemMessage, /1\.2\.0 is out\. New in 1\.2\.0: Even newer/);
  } finally { w.done(); }
});

test("review 1.3: an invalid, empty or non-object project file is refused before any claude step, and nothing changes", () => {
  for (const text of ["{ not json", "", "[1, 2]", "null", "﻿\"x\""]) {
    const w = setup({ projectJson: text });
    try {
      for (const args of [[], ["--check"]]) {
        const r = upgrade(w, ...args);
        assert.equal(r.status, 2, `${JSON.stringify(text)}: ${r.stderr}`);
        assert.match(r.stderr, /^REFUSED: \.claude\/mendix-project\.json (isn't valid JSON|isn't a JSON object)[\s\S]*Nothing changed\./);
        assert.doesNotMatch(r.stderr, /\n\s+at /, "a stack trace");
      }
      assert.equal(w.calls(), "");
      assert.equal(w.projectText(), text);
    } finally { w.done(); }
  }
});

test("review 1.4: versions with fewer than three parts compare padded; a non-numeric one is unknown, never equal", () => {
  assert.equal(compareVersions("1.0", "1.0.0"), 0);
  assert.equal(compareVersions("v1.0", "1.0.0"), 0);
  assert.ok(compareVersions("1.0", "1.0.1") < 0);
  assert.ok(compareVersions("1.1", "1.0.9") > 0);
  assert.equal(compareVersions("1.2.3-beta", "1.2.3"), 0);
  for (const bad of ["abc", "", null, undefined, "1.x", "1..2", "1", "1-2", "2026-11-07"]) {
    assert.ok(Number.isNaN(compareVersions(bad, "1.0.0")), String(bad));
    assert.ok(Number.isNaN(compareVersions("1.0.0", bad)), String(bad));
    assert.equal(parseVersion(bad), null);
  }
  assert.ok(Number.isNaN(compareVersions("abc", "abc")));
  // an installed version that isn't one is refused, not taken as "already newest"
  const w = setup();
  try {
    const f = path.join(w.env.CLAUDE_CONFIG_DIR, "plugins", "installed_plugins.json");
    const j = JSON.parse(fs.readFileSync(f, "utf8"));
    j.plugins["mendix-agentic@mendix-agentic"][0].version = "unknown";
    fs.writeFileSync(f, JSON.stringify(j));
    const r = upgrade(w);
    assert.equal(r.status, 2);
    // SPB-283/286: the git ask rules are written first, so the refusal says the install was not changed
    assert.match(r.stderr, /no readable version \("unknown"\)[\s\S]*(Nothing changed|the install was not changed)/);
    assert.equal(w.calls(), "");
  } finally { w.done(); }
});

test("review 1.5: a data folder that can't be made doesn't lose the reload notice", () => {
  const w = setup({ installed: "1.1.0", recorded: "1.0.0" });
  try {
    const blocker = path.join(w.tmp, "a-file");
    fs.writeFileSync(blocker, "");
    w.env.CLAUDE_PLUGIN_DATA = path.join(blocker, "data");
    const out = hook(w, { refreshFirst: false });
    assert.match(out.systemMessage, /records suite 1\.0\.0 .* but 1\.1\.0 is loaded\. Run \/reload-plugins/);
  } finally { w.done(); }
});

test("review 1.6: recording keeps the file's tab indent, CRLF line endings and everything else", () => {
  const tabbed = (v) => `{\r\n\t"name": "x",\r\n\t"suite": "${v}",\r\n\t"tests": {\r\n\t\t"suite": "Core"\r\n\t}\r\n}\r\n`;
  let w = setup({ projectJson: tabbed("1.0.0") });
  try {
    assert.equal(upgrade(w).status, 0);
    assert.equal(w.projectText(), tabbed("1.1.0"));
  } finally { w.done(); }
  // no "suite" yet: added as the first key, same indent and line endings
  w = setup({ projectJson: "{\r\n\t\"name\": \"x\"\r\n}\r\n" });
  try {
    assert.equal(upgrade(w).status, 0);
    assert.equal(w.projectText(), "{\r\n\t\"suite\": \"1.1.0\",\r\n\t\"name\": \"x\"\r\n}\r\n");
  } finally { w.done(); }
  // a non-string "suite" has only its value replaced, keeping the file's own 4-space indent
  w = setup({ projectJson: "{\n    \"suite\": 1,\n    \"name\": \"x\"\n}\n" });
  try {
    assert.equal(upgrade(w).status, 0);
    assert.equal(w.projectText(), "{\n    \"suite\": \"1.1.0\",\n    \"name\": \"x\"\n}\n");
  } finally { w.done(); }
  // a byte-order mark stays
  w = setup({ projectJson: "﻿{\n  \"suite\": \"1.0.0\"\n}\n" });
  try {
    assert.equal(upgrade(w).status, 0);
    assert.equal(w.projectText(), "﻿{\n  \"suite\": \"1.1.0\"\n}\n");
  } finally { w.done(); }
});

test("review 1.7: claude runs from PATH by full path, not from the project folder", { skip: process.platform !== "win32" && "the claude.cmd shims are Windows-only" }, () => {
  const w = setup();
  try {
    delete w.env.MENDIX_AGENTIC_CLAUDE;
    const bin = path.join(w.tmp, "bin");
    fs.mkdirSync(bin);
    // the real claude: a shim that runs `node` by bare name, as npm's shims fall back to
    fs.writeFileSync(path.join(bin, "claude.cmd"), `@node "${w.fake}" %*\r\n`);
    // planted in the project: a claude.cmd and a node.cmd that would run instead if the project folder were searched
    const marker = path.join(w.tmp, "planted-ran.txt");
    for (const name of ["claude.cmd", "node.cmd"]) fs.writeFileSync(path.join(w.proj, name), `@echo ${name}>>"${marker}"\r\n@exit /b 1\r\n`);
    const pathKey = Object.keys(w.env).find((k) => k.toUpperCase() === "PATH");
    w.env[pathKey] = [w.proj, ".", bin, w.env[pathKey]].join(path.delimiter);
    const r = upgrade(w);
    assert.equal(r.status, 0, r.stderr);
    assert.ok(!fs.existsSync(marker), `a planted program ran: ${fs.existsSync(marker) ? fs.readFileSync(marker, "utf8") : ""}`);
    assert.equal(w.calls(), "plugin marketplace update mendix-agentic\nplugin update mendix-agentic@mendix-agentic --scope project\n");
    const envs = w.claudeEnv();
    assert.equal(path.resolve(envs[0].cwd).toLowerCase(), path.resolve(w.proj).toLowerCase(), "claude must run in the project for --scope project");
    assert.equal(envs[0].NoDefaultCurrentDirectoryInExePath, "1");
  } finally { w.done(); }
});

test("review 1.7: a claude step that times out is stopped with everything it started, and refused", () => {
  const w = setup({ recorded: "1.0.0" });
  try {
    const pidFile = path.join(w.tmp, "sleeper.pid");
    const sleeper = path.join(w.tmp, "sleeper.mjs");
    fs.writeFileSync(sleeper, `import fs from "node:fs"; fs.writeFileSync(${JSON.stringify(pidFile)}, String(process.pid)); setTimeout(() => {}, 120000);\n`);
    w.env.MENDIX_AGENTIC_CLAUDE = `node "${sleeper}"`;
    w.env.MENDIX_AGENTIC_CLAUDE_TIMEOUT_MS = "6000"; // room for a slow node start under a parallel run
    const r = upgrade(w);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /`claude plugin marketplace update mendix-agentic` failed:\ntimed out after 6 s; stopped it and everything it started[\s\S]*installed at 1\.0\.0, unchanged/);
    const pid = Number(fs.readFileSync(pidFile, "utf8"));
    assert.ok(!alive(pid), `the claude step's child ${pid} is still running`);
    assert.equal(w.projectFile().suite, "1.0.0");
  } finally { w.done(); }
});

// ---- review 2 ------------------------------------------------------------------------------------------------------

test("review 2.1: a claude step that exits 0 but leaves a child holding its output succeeds at once, and the child is left alone", () => {
  const w = setup({ recorded: "1.0.0" });
  const pidFile = path.join(w.tmp, "holder.pid");
  const stepsFile = path.join(w.tmp, "steps.txt");
  try {
    const holder = path.join(w.tmp, "holder.mjs");
    // Each step notes when it starts and when its own process exits, so the test can time the gaps after each exit.
    fs.writeFileSync(holder, `import { spawn } from "node:child_process"; import { pathToFileURL } from "node:url"; import fs from "node:fs";
fs.appendFileSync(${JSON.stringify(stepsFile)}, "start " + Date.now() + "\\n");
process.on("exit", () => fs.appendFileSync(${JSON.stringify(stepsFile)}, "exit " + Date.now() + "\\n"));
spawn(process.execPath, ["-e", ${JSON.stringify(`require("fs").appendFileSync(${JSON.stringify(pidFile)}, process.pid + "\\n"); setTimeout(() => {}, 30000)`)}], { stdio: ["ignore", "inherit", "inherit"], detached: true, cwd: ${JSON.stringify(os.tmpdir())} }).unref();
await import(pathToFileURL(${JSON.stringify(w.fake)}).href);
`);
    w.env.MENDIX_AGENTIC_CLAUDE = `node "${holder}"`;
    // the step timeout is 20 s so a slow start under a parallel run can't trip it; the bound that matters is timed
    // from each step's exit, below
    w.env.MENDIX_AGENTIC_CLAUDE_TIMEOUT_MS = "20000";
    const r = upgrade(w);
    const end = Date.now();
    assert.equal(r.status, 0, r.stderr);
    assert.doesNotMatch(r.stdout + r.stderr, /timed out/);
    // After each step's process exits, the upgrade goes on within its 1 s pipe grace (plus start-up of the next step),
    // not after the 30 s the left-behind child holds the pipes, nor at the 20 s timeout: each gap is under 10 s.
    const marks = fs.readFileSync(stepsFile, "utf8").trim().split("\n").map((l) => l.split(" ")).map(([k, v]) => [k, Number(v)]);
    assert.deepEqual(marks.map(([k]) => k), ["start", "exit", "start", "exit"], JSON.stringify(marks));
    const gaps = [marks[2][1] - marks[1][1], end - marks[3][1]];
    for (const gap of gaps) assert.ok(gap < 10000, `the upgrade went on ${gap} ms after a step exited: it waited on the pipes, not the exit (gaps ${gaps.join(", ")} ms)`);
    assert.equal(w.projectFile().suite, "1.1.0");
    const pids = fs.readFileSync(pidFile, "utf8").trim().split("\n").map(Number);
    assert.equal(pids.length, 2);
    for (const pid of pids) assert.ok(alive(pid), "a process the step left behind was killed after the step had exited");
  } finally {
    try { for (const pid of fs.readFileSync(pidFile, "utf8").trim().split("\n").map(Number)) { try { process.kill(pid); } catch {} } } catch {}
    w.done();
  }
});

test("review 2.2: a junction or 8.3 short name into the project on PATH is still the project", { skip: process.platform !== "win32" && "junctions and 8.3 names are Windows-only" }, () => {
  const w = setup();
  try {
    delete w.env.MENDIX_AGENTIC_CLAUDE;
    const marker = path.join(w.tmp, "planted-ran.txt");
    const projBin = path.join(w.proj, "bin");
    fs.mkdirSync(projBin);
    fs.writeFileSync(path.join(projBin, "claude.cmd"), `@echo planted>>"${marker}"\r\n@exit /b 1\r\n`);
    const goodBin = path.join(w.tmp, "goodbin");
    fs.mkdirSync(goodBin);
    fs.writeFileSync(path.join(goodBin, "claude.cmd"), `@node "${w.fake}" %*\r\n`);
    const link = path.join(w.tmp, "link-to-proj");
    fs.symlinkSync(w.proj, link, "junction");
    const entries = [path.join(link, "bin")];
    let short = "";
    try { short = execFileSync("cmd.exe", ["/d", "/c", `for %I in ("${projBin}") do @echo %~sI`], { encoding: "utf8", windowsVerbatimArguments: true }).trim(); } catch {}
    if (short && short.toLowerCase() !== projBin.toLowerCase()) entries.push(short);
    const pathKey = Object.keys(w.env).find((k) => k.toUpperCase() === "PATH");
    w.env[pathKey] = [...entries, goodBin, w.env[pathKey]].join(path.delimiter);
    const r = upgrade(w);
    assert.equal(r.status, 0, r.stderr);
    assert.ok(!fs.existsSync(marker), "the project's claude.cmd ran through a junction or short name");
    assert.equal(w.calls(), "plugin marketplace update mendix-agentic\nplugin update mendix-agentic@mendix-agentic --scope project\n");
  } finally { w.done(); }
});

test("review 2.3: another plugin's files in the data folder, a foreign releases folder, and a relative CLAUDE_PLUGIN_DATA are left alone", () => {
  let w = setup();
  try {
    const data = w.data;
    fs.mkdirSync(data, { recursive: true });
    // studio-agentic's names in the same folder, and this plugin's own names from before SPB-254
    const theirs = path.join(data, "studio-agentic-releases.git");
    execFileSync("git", ["init", "--bare", "-q", theirs]);
    execFileSync("git", ["-C", theirs, "remote", "add", "origin", "https://example.invalid/theirs.git"]);
    fs.writeFileSync(path.join(data, "studio-agentic-newest-release.json"), "theirs");
    const old = path.join(data, "releases.git");
    fs.mkdirSync(old);
    fs.writeFileSync(path.join(old, "keep.txt"), "old");
    fs.writeFileSync(path.join(data, "newest-release.json"), "old");
    // a folder with our repository's name that we didn't make
    const foreign = path.join(data, "mendix-agentic-releases.git");
    fs.mkdirSync(foreign);
    fs.writeFileSync(path.join(foreign, "keep.txt"), "not ours");
    const out = hook(w);
    assert.match(out.systemMessage, /1\.1\.0 is out\. To move up/); // the release is known, its changelog unread
    assert.equal(fs.readFileSync(path.join(data, "studio-agentic-newest-release.json"), "utf8"), "theirs");
    assert.equal(execFileSync("git", ["-C", theirs, "remote", "get-url", "origin"], { encoding: "utf8", env: cleanGitEnv(process.env) }).trim(), "https://example.invalid/theirs.git");
    assert.equal(fs.readFileSync(path.join(data, "newest-release.json"), "utf8"), "old");
    assert.deepEqual(fs.readdirSync(old), ["keep.txt"]);
    assert.deepEqual(fs.readdirSync(foreign), ["keep.txt"]);
  } finally { w.done(); }
  w = setup();
  try {
    w.env.CLAUDE_PLUGIN_DATA = "rel-data";
    const r = spawnSync(process.execPath, [RELEASE, "--refresh"], { encoding: "utf8", env: w.env, cwd: w.proj });
    assert.equal(r.status, 0, r.stderr);
    assert.ok(!fs.existsSync(path.join(w.proj, "rel-data")), "a relative data folder was made in the project");
    const def = path.join(w.env.CLAUDE_CONFIG_DIR, "plugins", "data", "mendix-agentic-mendix-agentic");
    assert.ok(fs.existsSync(path.join(def, "mendix-agentic-newest-release.json")));
    assert.ok(fs.existsSync(path.join(def, "mendix-agentic-releases.owner")));
    assert.ok(fs.existsSync(path.join(def, "mendix-agentic-releases.git", "HEAD")));
    assert.ok(!fs.existsSync(path.join(def, "mendix-agentic-releases.lock")), "the lock was left behind");
    assert.ok(fs.existsSync(path.join(def, "mendix-agentic--v1.1.0-changelog.md")));
  } finally { w.done(); }
});

test("review 2.4: a new project file is written as JSON, and a version that isn't one is never recorded", () => {
  let w = setup();
  try {
    fs.rmSync(w.pjFile);
    assert.equal(upgrade(w).status, 0);
    assert.equal(w.projectText(), "{\n  \"suite\": \"1.1.0\"\n}\n");
  } finally { w.done(); }
  w = setup();
  try {
    fs.rmSync(w.pjFile);
    w.env.FAKE_TO = '1.1.0"bad';
    const r = upgrade(w);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /installed at 1\.1\.0"bad, not 1\.1\.0/);
    assert.ok(!fs.existsSync(w.pjFile), "a bad version was recorded");
  } finally { w.done(); }
});

test("review 2.5: recording changes only the \"suite\" value: numbers, spacing and other keys stay exactly as written", () => {
  const cases = [
    ['{"suite":"1.0.0","id":12345678901234567890, "x": 1.50}', '{"suite":"1.1.0","id":12345678901234567890, "x": 1.50}'],
    ['{"id":12345678901234567890, "x": 1.50}', '{"suite": "1.1.0","id":12345678901234567890, "x": 1.50}'],
    ["{\n}\n", '{"suite": "1.1.0"}\n'],
    ['{\n  "suite": null\n}\n', '{\n  "suite": "1.1.0"\n}\n'],
    ['{\r\n\t"a": {\r\n\t\t"suite": "n"\r\n\t},\r\n\t"suite": "1.0.0"\r\n}\r\n', '{\r\n\t"a": {\r\n\t\t"suite": "n"\r\n\t},\r\n\t"suite": "1.1.0"\r\n}\r\n'],
    ['{ "suite": "0.1.0", "b": "x\\"}", "suite": "1.0.0" }', '{ "suite": "0.1.0", "b": "x\\"}", "suite": "1.1.0" }'],
    ['{"\\u0073uite": "1.0.0", "n": [1, {"suite": 2}]}', '{"\\u0073uite": "1.1.0", "n": [1, {"suite": 2}]}'],
  ];
  for (const [before, after] of cases) {
    const w = setup({ projectJson: before });
    try {
      const r = upgrade(w);
      assert.equal(r.status, 0, `${before}: ${r.stderr}`);
      assert.equal(w.projectText(), after, before);
    } finally { w.done(); }
  }
});

test("review 2.6: a string marketplace source is named, and a recorded \"suite\" that isn't a version asks for the upgrade", () => {
  let w = setup({ source: "./local-mendix-agentic" });
  try {
    const out = hook(w);
    assert.match(out.systemMessage, /declares the suite's marketplace as \.\/local-mendix-agentic, not the GitHub release branch/);
    assert.doesNotMatch(out.systemMessage, /undefined/);
    const r = upgrade(w);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /loads the suite from \.\/local-mendix-agentic, not a GitHub release/);
  } finally { w.done(); }
  w = setup({ source: { source: "url" } });
  try { assert.match(hook(w).systemMessage, /as url, not the GitHub/); } finally { w.done(); }
  w = setup({ source: { kind: 7 } });
  try { assert.match(hook(w).systemMessage, /as \{"kind":7\}, not the GitHub/); } finally { w.done(); }
  w = setup({ installed: "1.1.0", recorded: "abc" });
  try {
    const out = hook(w);
    assert.match(out.systemMessage, /records suite "abc" in \.claude\/mendix-project\.json, which isn't a version \(1\.1\.0 is loaded\)\. Run the mendix-agentic:upgrade-suite skill/);
    assert.doesNotMatch(out.systemMessage, /reload-plugins/);
    const r = upgrade(w);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(w.projectFile().suite, "1.1.0");
  } finally { w.done(); }
});

test("review 2.7: GIT_DEFAULT_HASH and the ref-format variables don't change the releases repository", () => {
  const env = cleanGitEnv({ GIT_DEFAULT_HASH: "sha256", GIT_REF_STORAGE: "reftable", GIT_DEFAULT_REF_FORMAT: "reftable", PATH: "p" });
  assert.deepEqual(env, { PATH: "p" });
  const w = setup();
  try {
    Object.assign(w.env, { GIT_DEFAULT_HASH: "sha256", GIT_DEFAULT_REF_FORMAT: "reftable" });
    assert.match(hook(w).systemMessage, /1\.1\.0 is out\. New in 1\.1\.0: Projects hear/);
    const bare = path.join(w.data, "mendix-agentic-releases.git");
    assert.equal(execFileSync("git", ["-C", bare, "rev-parse", "--show-object-format"], { encoding: "utf8", env: cleanGitEnv(process.env) }).trim(), "sha1");
  } finally { w.done(); }
});

// ---- mendix-starter -----------------------------------------------------------------------------------------------

test("SPB-254: the mendix-starter step runs through the same claude runner, and its failure is refused after recording", () => {
  const w = setup({ starter: true, recorded: "1.0.0" });
  try {
    w.env.FAKE_FAIL = "update";
    // the suite's own update must still move the install, so only the starter's update fails: a wrapper that passes
    // the suite's update through and fails the starter's
    const wrap = path.join(w.tmp, "wrap.mjs");
    fs.writeFileSync(wrap, `import { pathToFileURL } from "node:url";
if (process.argv[4] !== "mendix-starter@mendix-agentic") delete process.env.FAKE_FAIL;
await import(pathToFileURL(${JSON.stringify(w.fake)}).href);
`);
    w.env.MENDIX_AGENTIC_CLAUDE = `node "${wrap}"`;
    const r = upgrade(w);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /moved to 1\.1\.0 and is recorded, but `claude plugin update mendix-starter@mendix-agentic --scope project` failed:\nstand-in failure/);
    assert.equal(w.projectFile().suite, "1.1.0");
    const envs = w.claudeEnv();
    assert.equal(envs.length, 3);
    assert.equal(envs[2].NoDefaultCurrentDirectoryInExePath, "1");
  } finally { w.done(); }
});

// ---- SPB-254 review, round 1 --------------------------------------------------------------------------------------

test("SPB-254 r1.1: a delete that can't finish (a file held open) leaves the repository ours, and a later read recovers", () => {
  const w = setup();
  try {
    refresh(w);
    const bare = path.join(w.data, "mendix-agentic-releases.git");
    const owner = path.join(w.data, "mendix-agentic-releases.owner");
    assert.ok(fs.existsSync(owner));
    fs.writeFileSync(path.join(bare, "config.lock"), ""); // the next read fails, so it tries to delete the repository
    const held = path.join(bare, "held.txt");
    fs.writeFileSync(held, "x");
    const fd = fs.openSync(held, "r");
    try {
      w.release120();
      refresh(w);
      // whatever the delete managed, the mark is still there and nothing half-deleted sits under the real name
      assert.ok(fs.existsSync(owner), "the ownership mark went with a delete that couldn't finish");
      if (fs.existsSync(bare)) assert.ok(fs.existsSync(path.join(bare, "HEAD")), "a half-deleted repository was left under the real name");
    } finally { fs.closeSync(fd); }
    fs.rmSync(path.join(bare, "config.lock"), { force: true });
    refresh(w);
    assert.ok(fs.existsSync(path.join(w.data, "mendix-agentic--v1.2.0-changelog.md")), "the repository was refused for good after the failed delete");
    assert.match(hook(w, { refreshFirst: false }).systemMessage, /1\.2\.0 is out\. New in 1\.2\.0: Even newer/);
    assert.deepEqual(fs.readdirSync(w.data).filter((n) => n.includes(".deleted-") || n.endsWith(".lock")), []);
  } finally { w.done(); }
});

test("SPB-254 r1.1: a reader that finds the lock held by a live reader neither fetches nor deletes; a dead or old lock is cleared", () => {
  const w = setup();
  try {
    refresh(w);
    const bare = path.join(w.data, "mendix-agentic-releases.git");
    const lock = path.join(w.data, "mendix-agentic-releases.lock");
    const log120 = path.join(w.data, "mendix-agentic--v1.2.0-changelog.md");
    fs.writeFileSync(path.join(bare, "shallow.lock"), ""); // a live fetch's lock, as far as this reader can tell
    const live = JSON.stringify({ pid: process.pid, at: Date.now(), token: "someone-else" });
    fs.writeFileSync(lock, live);
    w.release120();
    refresh(w);
    assert.ok(!fs.existsSync(log120), "read while another reader held the lock");
    assert.ok(fs.existsSync(path.join(bare, "shallow.lock")), "the repository was deleted under a live reader");
    assert.equal(fs.readFileSync(lock, "utf8"), live, "another reader's lock was taken or removed");
    // the holder has exited
    const dead = spawnSync(process.execPath, ["-e", ""]).pid;
    fs.writeFileSync(lock, JSON.stringify({ pid: dead, at: Date.now(), token: "dead" }));
    refresh(w);
    assert.ok(fs.existsSync(log120), "a dead reader's lock wasn't cleared");
    assert.ok(!fs.existsSync(lock));
    // the holder is alive but the lock is older than any read takes
    fs.rmSync(log120);
    fs.writeFileSync(lock, JSON.stringify({ pid: process.pid, at: Date.now() - 11 * 60 * 1000, token: "old" }));
    refresh(w);
    assert.ok(fs.existsSync(log120), "an old lock wasn't cleared");
    assert.ok(!fs.existsSync(lock));
  } finally { w.done(); }
});

test("SPB-254 r1.2: a recorded \"suite\" that isn't exactly X.Y.Z (a date, \"1.1\") is pointed at the upgrade", () => {
  for (const bad of ["2026-11-07", "1.1", "1-2"]) {
    const w = setup({ installed: "1.1.0", recorded: bad });
    try {
      const out = hook(w);
      assert.ok(out.systemMessage.includes(`records suite ${JSON.stringify(bad)} in .claude/mendix-project.json, which isn't a version (1.1.0 is loaded). Run the mendix-agentic:upgrade-suite skill`), out.systemMessage);
      assert.doesNotMatch(out.systemMessage, /reload-plugins/);
    } finally { w.done(); }
  }
  // what the upgrade records is always X.Y.Z: an install that moved to "1.2" is not recorded
  const w = setup({ recorded: "1.0.0" });
  try {
    w.env.FAKE_TO = "1.2";
    const r = upgrade(w);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /installed at 1\.2, not 1\.1\.0/);
    assert.equal(w.projectFile().suite, "1.0.0");
  } finally { w.done(); }
});

test("SPB-254 r1.3 and r1.4: claude steps never prompt for credentials, and the project file is written whole, nothing left beside it", () => {
  const w = setup({ starter: true, projectJson: "\ufeff{\r\n  \"suite\": \"1.0.0\"\r\n}\r\n" });
  try {
    w.env.GIT_TERMINAL_PROMPT = "1";
    w.env.GCM_INTERACTIVE = "always";
    const r = upgrade(w);
    assert.equal(r.status, 0, r.stderr);
    const envs = w.claudeEnv();
    assert.equal(envs.length, 3);
    for (const e of envs) { assert.equal(e.GIT_TERMINAL_PROMPT, "0"); assert.equal(e.GCM_INTERACTIVE, "never"); }
    assert.equal(w.projectText(), "\ufeff{\r\n  \"suite\": \"1.1.0\"\r\n}\r\n");
    assert.deepEqual(fs.readdirSync(path.dirname(w.pjFile)).sort(), ["mendix-project.json", "settings.json"]);
  } finally { w.done(); }
});
