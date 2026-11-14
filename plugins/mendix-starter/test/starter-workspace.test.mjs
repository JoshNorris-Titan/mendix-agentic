// What a new app gets from the starter: the workspace templates and the settings file carry no UI design copy
// (retired 2026-11-13) and none of the retired workflow settings, and every gate the starter names is one of the suite's six (SPB-265, SPB-268).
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

// The six gates, numbered the same in every project.
// The retired design copy's name, spelt in two halves so a search of the starter for it finds only the changelog.
const M = "mir" + "ror";
const NAMES_M = new RegExp(M, "i");

const GATE_SKILLS = ["gate-1-understand", "gate-2-plan", "gate-3-build", "gate-4-review", "gate-5-prove", "gate-6-summary"];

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

// What each gate does, in the words the starter's texts use beside its number. A "Gate N" mention takes the role
// of the nearest of these words within ROLE_REACH characters either side, and must carry that role's number.
const ROLES = {
  1: /understand|design/gi,
  2: /plan|settle/gi,
  3: /\bbuild/gi,
  4: /review/gi,
  5: /\blook\b|prove|proof|unproven|confirm|sign in|running app/gi,
  6: /summary/gi,
};
const ROLE_REACH = 100;

function nearestRole(text, start, end) {
  const from = Math.max(0, start - ROLE_REACH);
  const window = text.slice(from, end + ROLE_REACH);
  let best;
  for (const [gate, re] of Object.entries(ROLES)) {
    for (const w of window.matchAll(re)) {
      const at = from + w.index;
      if (at >= start && at < end) continue; // inside "Gate N" itself
      const distance = at < start ? start - (at + w[0].length) : at - end;
      if (!best || distance < best.distance) best = { gate: Number(gate), word: w[0], distance };
    }
  }
  return best;
}

test("every gate the starter names is one of the six", () => {
  for (const f of shipped()) {
    const text = fs.readFileSync(f, "utf8");
    for (const [skill] of text.matchAll(/\bgate-\d[a-z0-9-]*/g)) assert.ok(GATE_SKILLS.includes(skill), `${rel(f)}: ${skill}`);
    for (const m of text.matchAll(/\bGate (\d+)/g)) {
      const n = Number(m[1]);
      assert.ok(n >= 1 && n <= 6, `${rel(f)}: Gate ${n}`);
      // The number must be the one for the role named next to it.
      const role = nearestRole(text, m.index, m.index + m[0].length);
      assert.ok(role, `${rel(f)}: "Gate ${n}" has no role word near it (${Object.values(ROLES).map(String).join(", ")})`);
      assert.equal(n, role.gate, `${rel(f)}: "Gate ${n}" sits next to "${role.word}", which is Gate ${role.gate}`);
    }
    for (const old of [`gate-3-${M}`, "gate-4-build", "gate-5-review", "gate-6-verify", "gate-7-summary", "Gate 7"]) {
      assert.ok(!text.includes(old), `${rel(f)} still names ${old}`);
    }
  }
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

// SPB-286: the suite's git rules are ask rules, written by the upgrade; the template holds none itself, and the
// scaffold's check 2 and the template's comment describe ask, not deny.
test("SPB-286: the settings template carries no git rules, and it and scaffold check 2 describe ask rules", () => {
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
