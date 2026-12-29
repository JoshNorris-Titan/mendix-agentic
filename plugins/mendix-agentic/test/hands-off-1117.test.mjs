// SPB-076: hands-off runs proven on Studio Pro 11.17.0 (an Ameristar copy, plan to a pushed ticket branch, the commit
// and push through Studio Pro's connection), and what that run tripped on. config.mjs and page.mjs load a workspace
// as they are imported, so their text is checked here.
import { test } from "node:test";
import { fact, versionsWith } from "../lib/studio-pro-versions.mjs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "autonomous", "scripts");
const read = (f) => fs.readFileSync(path.join(SCRIPTS, f), "utf8");
const win = process.platform === "win32";

test("run-app.ps1 clears .claude/state/app-url before a start and on a confirmed stop, and writes it once a start is proven", () => {
  const src = read("run-app.ps1").replace(/\r\n/g, "\n");
  const start = src.indexOf("if ($Action -eq 'start') {\n  if (& $listening)");
  assert.ok(start > 0);
  const startBlock = src.slice(start, src.indexOf("} else {", start));
  assert.ok(startBlock.indexOf("Clear-AppUrl") >= 0 && startBlock.indexOf("Clear-AppUrl") < startBlock.indexOf("'Run Locally'"), "cleared before Run Locally is pressed");
  assert.match(src, /Clear-AppUrl\n\s+"already stopped:/);
  assert.match(src, /-not \(Test-StopEnabled 1\)\) \{ Clear-AppUrl; "stopped:/);   // one try in the wait loop (SPB-095)
  assert.match(src, /\[IO\.File\]::WriteAllText\(\$appUrlFile, "\$url`n"\)/);
});

test("live: Clear-AppUrl removes the file, and is quiet when there is none", { skip: !win && "Windows only" }, () => {
  const fn = read("run-app.ps1").split(/\r?\n/).find((l) => l.startsWith("function Clear-AppUrl"));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "app-url-clear-"));
  try {
    const f = path.join(dir, "app-url");
    fs.writeFileSync(f, "http://localhost:8082/\n");
    const script = `$ErrorActionPreference = 'Stop'; $appUrlFile = '${f.replace(/'/g, "''")}'; ${fn}; Clear-AppUrl; "after1=$(Test-Path -LiteralPath $appUrlFile)"; Clear-AppUrl; 'after2=ok'`;
    const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(r.stdout.trim().split(/\r?\n/), ["after1=False", "after2=ok"]);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("hands-off runs are proven on all 16 versions, each by its own run (SPB-261), and on no other", () => {
  assert.deepEqual(versionsWith("handsOff"), ["11.12.2", "11.12.3", "11.12.4", "11.12.5", "11.12.6", "11.12.7", "11.12.8", "11.12.9", "11.13.0", "11.14.0", "11.15.0", "11.16.0", "11.16.1", "11.17.0", "11.17.1", "11.18.0"]);
  assert.equal(fact("11.18.99", "handsOff"), null, "a version with no row isn't proven");
  assert.match(read("config.mjs"), /proven: fact\(version, "handsOff"\) === true/);
});

test("a run's unattended sessions may run the Code Reviewer's model-review workflow, and no other workflow", () => {
  const m = read("kickoff.ps1").match(/\$allowed = '([^']+)'/);
  assert.ok(m);
  assert.deepEqual(m[1].split(","), ["mcp__mendix", "Bash", "PowerShell", "Read", "Edit", "Write", "Glob", "Grep", "WebSearch", "Workflow(mendix-agentic:model-review)"]);
  assert.ok(!m[1].split(",").includes("Workflow"), "never every workflow");
});

test("page.mjs reads a manifest with a BOM (Windows PowerShell 5.1) and a summaryFile relative to the workspace", () => {
  const src = read("page.mjs");
  assert.match(src, /JSON\.parse\(fs\.readFileSync\(manifestPath, "utf8"\)\.replace\(\/\^\\uFEFF\/, ""\)\)/);
  assert.match(src, /const near = path\.join\(mdir, p\), ws = path\.join\(cfg\.workspace, p\);/);
  assert.match(src, /return !fs\.existsSync\(near\) && fs\.existsSync\(ws\) \? ws : near;/);
  // the rule as written: strip a leading BOM only
  assert.equal(JSON.parse("﻿{\"a\":1}".replace(/^﻿/, "")).a, 1);
});
