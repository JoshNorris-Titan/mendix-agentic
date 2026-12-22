// What a new app gets from the starter: the workspace templates and the settings file carry no UI design copy
// (retired 2026-11-13) and none of the retired workflow settings, and every gate the starter names is one of the suite's six.
// Also the starter's settings helpers (scripts/project-settings.mjs), which read through the suite's one reader.
// Each settings test builds a throwaway workspace under the OS temp folder and removes it afterwards. The suite is
// found beside the starter in this repository (scripts/suite.mjs). Run with: node --test plugins/mendix-starter/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readProjectSettings, setProjectSetting } from "../scripts/project-settings.mjs";

const STARTER = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const TEMPLATES = path.join(STARTER, "skills", "scaffold-workspace", "templates");

// The retired design copy's name, spelt in two halves so a search of the starter for it finds only the changelog.
const M = "mir" + "ror";
const NAMES_M = new RegExp(M, "i");

// Every file the starter ships, except its changelog (history keeps the old words) and these tests.
function shipped(dir = STARTER) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return p === path.join(STARTER, "test") ? [] : shipped(p);
    return e.name === "CHANGELOG.md" ? [] : [p];
  });
}
const rel = (p) => path.relative(STARTER, p).replace(/\\/g, "/");

// The settings file a new app gets, with its placeholders filled the way scaffold-workspace fills them.
function newAppSettings() {
  const text = fs.readFileSync(path.join(TEMPLATES, "mendix-project.json"), "utf8")
    .replace(/\{\{PORT\}\}/g, "7790").replace(/\{\{[A-Z_]+\}\}/g, "x");
  return JSON.parse(text);
}

test("a new app's settings hold none of the retired settings", () => {
  const s = newAppSettings();
  assert.equal(s[M], undefined, `${M}.*`);
  assert.equal(s.gate1, undefined, "gate1.output");
  assert.equal(s.workflow?.[M], undefined, `workflow.${M}`);
  assert.equal(s.workflow?.steps, undefined, "workflow.steps");
  assert.ok(!(s.workflow?.skip || []).includes(M), `workflow.skip ${M}`);
  assert.equal(s.screenDemo?.[`${M}Port`], undefined, `screenDemo.${M}Port`);
  assert.equal(s.screenDemo?.dev, undefined, "screenDemo.dev (now screenDemo.deployed)");
  // Where screen demos are recorded is the project's own setting, written out: a new app runs locally, so "app".
  assert.equal(s.allowRunApp, true);
  assert.equal(s.screenDemo?.target, "app", "screenDemo.target");
  // Nothing anywhere in the file names the design copy, the step renames or the old Gate 1 output switch.
  assert.doesNotMatch(JSON.stringify(s), NAMES_M);
  assert.doesNotMatch(JSON.stringify(s), /"steps"|gate1/i);
});

test("the workspace templates and every shipped file say nothing about the retired design copy", () => {
  for (const f of fs.readdirSync(TEMPLATES)) {
    assert.doesNotMatch(fs.readFileSync(path.join(TEMPLATES, f), "utf8"), NAMES_M, `templates/${f}`);
  }
  assert.ok(!fs.existsSync(path.join(STARTER, "skills", `scaffold-${M}`)), `scaffold-${M} is gone`);
  const named = shipped().filter((f) => NAMES_M.test(rel(f)) || NAMES_M.test(fs.readFileSync(f, "utf8")));
  assert.deepEqual(named.map(rel), []);
});

test("the starter names the suite's roles, never a numbered gate", () => {
  for (const f of shipped()) assert.doesNotMatch(fs.readFileSync(f, "utf8"), /\bgates?[- ]?\d/i, rel(f));
});

function workspace(settings) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-starter-"));
  fs.mkdirSync(path.join(ws, ".claude"));
  if (settings !== undefined) fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), typeof settings === "string" ? settings : JSON.stringify(settings, null, 2));
  return { ws, file: path.join(ws, ".claude", "mendix-project.json"), done: () => fs.rmSync(ws, { recursive: true, force: true }) };
}

test("settings come from the suite's reader: the checkout defaults to main", () => {
  const w = workspace({ name: "Demo", mcpPort: 7797, studioProVersion: "11.12.6" });
  try {
    const { settings, error } = readProjectSettings(w.ws);
    assert.equal(error, undefined);
    assert.equal(settings.checkout, "main");
    assert.equal(path.resolve(settings.checkoutDir), path.resolve(w.ws, "main"));
  } finally { w.done(); }
});

test("no settings file, or one that doesn't parse, fails; a parent folder's file is never used", () => {
  const parent = workspace({ name: "Parent", mcpPort: 7797, studioProVersion: "11.12.6" });
  const child = path.join(parent.ws, "child");
  fs.mkdirSync(child);
  const broken = workspace("{ not json");
  try {
    assert.match(readProjectSettings(child).error, /does not exist/);
    assert.match(readProjectSettings(broken.ws).error, /doesn't parse/);
  } finally { parent.done(); broken.done(); }
});

test("setProjectSetting writes one field, keeping every other field, the BOM, line endings and indent", () => {
  const given = { _comment: "kept", name: "Demo", mcpPort: 7797, studioProVersion: "11.12.6", backup: { autoPush: true } };
  const w = workspace(given);
  try {
    assert.equal(setProjectSetting(w.ws, "screenDemo.target", "app"), true);
    assert.deepEqual(JSON.parse(fs.readFileSync(w.file, "utf8")), { ...given, screenDemo: { target: "app" } });
    assert.equal(setProjectSetting(w.ws, "screenDemo.target", "app"), false); // already so: nothing written

    fs.writeFileSync(w.file, "﻿" + JSON.stringify({ name: "Demo", mcpPort: 7797 }, null, 4).replace(/\n/g, "\r\n") + "\r\n");
    setProjectSetting(w.ws, "allowRunApp", true);
    const t = fs.readFileSync(w.file, "utf8");
    assert.ok(t.startsWith("﻿{\r\n    \"name\""), JSON.stringify(t.slice(0, 20)));
    assert.ok(!/[^\r]\n/.test(t), "every line ends CRLF");
    assert.equal(JSON.parse(t.slice(1)).allowRunApp, true);
    assert.deepEqual(fs.readdirSync(path.dirname(w.file)), ["mendix-project.json"]); // no temporary file left
  } finally { w.done(); }
});

test("a settings field set to something other than a block is never overwritten", () => {
  const w = workspace({ name: "Demo", mcpPort: 7797, studioProVersion: "11.12.6", backup: true });
  try {
    const before = fs.readFileSync(w.file, "utf8");
    assert.throws(() => setProjectSetting(w.ws, "backup.autoPush", false), /backup in .* is not a block/);
    assert.equal(fs.readFileSync(w.file, "utf8"), before);
    assert.deepEqual(fs.readdirSync(path.dirname(w.file)), ["mendix-project.json"]);
  } finally { w.done(); }
});

// the suite's git rules are ask rules, written by the upgrade; the template holds none itself, and the
// scaffold's check 2 and the template's comment describe ask, not deny.
test("the settings template carries no git rules, and it and scaffold check 2 describe ask rules", () => {
  const settings = JSON.parse(fs.readFileSync(path.join(TEMPLATES, "settings.json"), "utf8"));
  const perms = settings.permissions || {};
  for (const key of ["ask", "deny"]) assert.ok(!(perms[key] || []).some((r) => /\bgit\b/.test(r)), `no git rule in permissions.${key}`);
  assert.match(settings._comment, /permissions\.ask/);
  assert.doesNotMatch(settings._comment, /permissions\.deny/);
  const skill = fs.readFileSync(path.join(STARTER, "skills", "scaffold-workspace", "SKILL.md"), "utf8");
  const check2 = skill.match(/^2\. \*\*Git ask rules:\*\*[\s\S]*?(?=^3\. )/m);
  assert.ok(check2, "check 2 is the git ask rules check");
  assert.match(check2[0], /`permissions\.ask`, and none of them in `permissions\.deny`/);
  assert.match(check2[0], /\*git ask rules\* section/);
});
