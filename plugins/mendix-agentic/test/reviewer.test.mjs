// The Gate 5 reviewer judges a project by its own rules (SPB-144): every reviewer is handed the project facts
// (house style, rule files, naming rules, email list), the starter's house style binds only a starter-style
// project, and the email list comes from the project.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (...p) => fs.readFileSync(path.join(...p), "utf8");
const S = await import(pathToFileURL(path.join(PLUGIN, "lib", "settings.mjs")).href);
const reviewer = read(PLUGIN, "agents", "model-reviewer.md");
const gate5 = read(PLUGIN, "skills", "gate-5-review", "SKILL.md");
const workflow = read(PLUGIN, "workflows", "model-review.js");

function workspace(settings, files = {}) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-review-"));
  fs.mkdirSync(path.join(ws, ".claude"));
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify(settings));
  for (const [f, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(ws, f)), { recursive: true });
    fs.writeFileSync(path.join(ws, f), text);
  }
  return ws;
}
const brief = (ws) => spawnSync(process.execPath, [path.join(PLUGIN, "lib", "settings.mjs"), "--workspace", ws, "review"], { encoding: "utf8" });

test("email list: docs.emailCatalog when set, the starter's place for a starter project, otherwise none", () => {
  assert.equal(S.emailCatalog(S.normalize({}, null)), null);
  const st = S.emailCatalog(S.normalize({ conventions: "starter" }, null));
  assert.equal(st.rel, "docs/email-catalog.md");
  assert.equal(st.from, "the starter's layout");
  const own = S.emailCatalog(S.normalize({ docs: { emailCatalog: "main/docs/reference/EMAIL-CATALOG.md" }, conventions: "starter" }, null));
  assert.equal(own.rel, "main/docs/reference/EMAIL-CATALOG.md");
  assert.equal(own.from, "docs.emailCatalog");
  const bad = S.normalize({ docs: { emailCatalog: "" } }, null);
  assert.ok(bad.problems.some((p) => /docs\.emailCatalog/.test(p)));
  assert.equal(S.emailCatalog(bad), null);
});

test("review facts: a project's own rule files, resolved in the workspace, and no starter house style", () => {
  const ws = workspace(
    { workflow: { rules: ["main/CLAUDE.md", "ui/CLAUDE.md"] }, docs: { emailCatalog: "main/docs/reference/EMAIL-CATALOG.md" } },
    { "main/CLAUDE.md": "# rules", "main/docs/reference/EMAIL-CATALOG.md": "# emails" },
  );
  const f = S.reviewFacts(S.readSettings(ws));
  assert.equal(f.conventions, null);
  assert.deepEqual(f.rules.map((r) => [path.relative(ws, r.path), r.exists]), [[path.join("main", "CLAUDE.md"), true], [path.join("ui", "CLAUDE.md"), false]]);
  assert.equal(f.namingRules, null);
  assert.equal(f.emailCatalog.exists, true);
  const r = brief(ws);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /House style: the project's own .*do not apply/);
  assert.match(r.stdout, new RegExp(`${path.join(ws, "main", "CLAUDE.md").replace(/\\/g, "\\\\")}; .*ui.CLAUDE\\.md \\(MISSING\\)`));
  assert.match(r.stdout, /Email list: .*EMAIL-CATALOG\.md\n/);
  assert.doesNotMatch(r.stdout, /does not exist yet/);
});

test("review facts: a starter project gets the house style, the starter's naming rules and the default email list", () => {
  const ws = workspace({ conventions: "starter", naming: { rules: "starter" } }, { "CLAUDE.md": "# rules" });
  const r = brief(ws);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /House style: starter/);
  assert.match(r.stdout, /CLAUDE\.md(?! \(MISSING)/);
  assert.match(r.stdout, /Naming rules: the starter's/);
  assert.match(r.stdout, /Email list: .*docs.email-catalog\.md \(does not exist yet\)/);
});

test("review facts: no email list named means the reviewer skips that row", () => {
  const r = brief(workspace({}, { "CLAUDE.md": "" }));
  assert.match(r.stdout, /Email list: none named \(skip the email-list row\)/);
  assert.match(r.stdout, /Naming rules: none named/);
});

test("the reviewer reads the project's rules first and lets them win", () => {
  assert.match(reviewer, /settings\.mjs" review/);
  assert.match(reviewer, /Read \*\*every\s+rule file in full\*\*/);
  assert.match(reviewer, /allowed by <file>, <section>/);
  assert.match(reviewer, /^RULES  /m);
});

test("the starter's house style binds only a starter project; nothing fixed to the starter's places", () => {
  assert.match(reviewer, /\*\*Only when the House style fact is `starter`\*\*/);
  assert.match(reviewer, /\*\*Otherwise none of those rows apply\*\*/);
  assert.doesNotMatch(reviewer, /docs\/email-catalog\.md/, "the email list comes from the project facts");
  assert.doesNotMatch(reviewer, /Starter naming and placement/);
  // the house-style rows live only in the starter-only block, not in the checklist every project gets
  const block = reviewer.slice(reviewer.indexOf("**Naming and house style**"), reviewer.indexOf("**Logic**"));
  const rest = reviewer.replace(block, "");
  for (const row of [/no attribute defaults/i, /through ACT_ flows/i, /Core constant|Core 998/i, /no Atlas classes/i, /`shared_` container/i]) {
    assert.match(block, row);
    assert.doesNotMatch(rest, row);
  }
  assert.match(reviewer, /Any anonymous rule on a stored entity is a finding, unless a project rule allows that grant by\s+name/);
});

test("every reviewer launch carries the project facts", () => {
  assert.match(gate5, /\*\*the project facts\*\*/);
  assert.match(gate5, /lib\/settings\.mjs" review/);
  assert.match(gate5, /"projectFacts":…/);
  assert.match(workflow, /a\.projectFacts/);
  assert.match(workflow, /settings\.mjs" review in the workspace/);
});

test("the reviewer and the brief name only facts the settings reader prints", () => {
  const ws = workspace({ conventions: "starter" }, { "CLAUDE.md": "" });
  const out = brief(ws).stdout;
  for (const fact of ["House style", "Project rule files", "Naming rules", "Email list"]) {
    assert.match(out, new RegExp(`^${fact}`, "m"));
    assert.match(reviewer, new RegExp(fact.replace("Project rule files", "rule\\s+files"), "i"));
  }
});
