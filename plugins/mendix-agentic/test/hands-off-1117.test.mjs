// SPB-076: hands-off runs proven on Studio Pro 11.17.0 (an Ameristar copy, plan to a pushed ticket branch, the commit
// and push through Studio Pro's connection), and what that run tripped on. config.mjs and page.mjs load a workspace
// as they are imported, so their text is checked here.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "autonomous", "scripts");
const read = (f) => fs.readFileSync(path.join(SCRIPTS, f), "utf8");

test("11.17.0 is a proven version for hands-off runs, beside 11.12.6 and 11.12.2", () => {
  const m = read("config.mjs").match(/export const PROVEN_VERSIONS = (\[[^\]]*\]);/);
  assert.ok(m);
  assert.deepEqual(JSON.parse(m[1]), ["11.12.6", "11.12.2", "11.17.0"]);
  assert.ok(!JSON.parse(m[1]).includes("11.15.0"), "11.15 stays unproven");
});

test("a run's unattended sessions may run the suite's workflows (Gate 4's model-review)", () => {
  const m = read("kickoff.ps1").match(/\$allowed = '([^']+)'/);
  assert.ok(m);
  assert.deepEqual(m[1].split(","), ["mcp__mendix", "Bash", "PowerShell", "Read", "Edit", "Write", "Glob", "Grep", "Workflow"]);
});

test("page.mjs reads a manifest with a BOM (Windows PowerShell 5.1) and a summaryFile relative to the workspace", () => {
  const src = read("page.mjs");
  assert.match(src, /JSON\.parse\(fs\.readFileSync\(manifestPath, "utf8"\)\.replace\(\/\^\\uFEFF\/, ""\)\)/);
  assert.match(src, /const near = path\.join\(mdir, p\), ws = path\.join\(cfg\.workspace, p\);/);
  assert.match(src, /return !fs\.existsSync\(near\) && fs\.existsSync\(ws\) \? ws : near;/);
  // the rule as written: strip a leading BOM only
  assert.equal(JSON.parse("﻿{\"a\":1}".replace(/^﻿/, "")).a, 1);
});
