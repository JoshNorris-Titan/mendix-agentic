// The Gate 4 reviewer judges a project by its own rules: every reviewer is handed the project facts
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
const gate4 = read(PLUGIN, "skills", "gate-4-review", "SKILL.md");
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
  assert.match(gate4, /\*\*the project facts\*\*/);
  assert.match(gate4, /lib\/settings\.mjs" review/);
  assert.match(gate4, /"projectFacts":…/);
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

test("a setting written wrongly reaches the brief, so the reviewer knows the facts fell back", () => {
  const ws = workspace({ workflow: { rules: "main/CLAUDE.md" }, conventions: "Starter", docs: { emailCatalog: "" } });
  const out = brief(ws).stdout;
  for (const field of ["workflow.rules", "conventions", "docs.emailCatalog"]) assert.match(out, new RegExp(`^Settings problem: ${field.replace(".", "\.")} `, "m"));
  assert.match(reviewer, /\*\*Settings problem\*\* line/);
});

test("the default rule file not being there is not reported as MISSING; a named one is", () => {
  assert.match(brief(workspace({})).stdout, /CLAUDE\.md \(not there; the default, the project names no rule files\)/);
  assert.doesNotMatch(brief(workspace({})).stdout, /MISSING/);
  assert.match(brief(workspace({ workflow: { rules: ["main/CLAUDE.md"] } })).stdout, /main.CLAUDE\.md \(MISSING\)/);
});

test("a project's own naming file is resolved and marked when missing", () => {
  const there = brief(workspace({ naming: { rules: "docs/naming.json" } }, { "docs/naming.json": "{}" })).stdout;
  assert.match(there, /^Naming rules: .*docs.naming\.json$/m);
  assert.match(brief(workspace({ naming: { rules: "docs/naming.json" } })).stdout, /^Naming rules: .*docs.naming\.json \(MISSING\)$/m);
});

test("unit tests: the brief names the project's folder, the starter's, or none", () => {
  assert.match(brief(workspace({ conventions: "starter" })).stdout, /^Unit tests: in Core\/995\. Unit Tests \(the starter's layout\)$/m);
  assert.match(brief(workspace({ conventions: "starter", tests: { unitFolder: "Tests/Unit" } })).stdout, /^Unit tests: in Tests\/Unit \(tests\.unitFolder\)$/m);
  assert.match(brief(workspace({ conventions: "starter", tests: { unit: false } })).stdout, /^Unit tests: none \(tests\.unit: false\)/m);
  assert.match(brief(workspace({})).stdout, /^Unit tests: no folder named$/m);
  assert.doesNotMatch(reviewer, /Core 995/, "the reviewer takes the folder from the Unit tests fact");
});

test("agent files kept in the checkout reach the reviewer's brief, and the reviewer treats them as not strays", () => {
  assert.match(brief(workspace({ keepInCheckout: ["CLAUDE.md", ".claude"] })).stdout, /^Kept in the checkout \(keepInCheckout; not strays\): CLAUDE\.md, \.claude$/m);
  assert.match(brief(workspace({})).stdout, /^Kept in the checkout: none named \(keepInCheckout\)$/m);
  assert.match(brief(workspace({ keepInCheckout: "CLAUDE.md" })).stdout, /^Settings problem: keepInCheckout /m);
  assert.match(reviewer, /\*\*Kept in the checkout\*\* fact/);
  assert.equal(S.keptInCheckout(S.normalize({ keepInCheckout: ["./.Claude/"] }, null), ".claude"), true);
  assert.equal(S.keptInCheckout(S.normalize({ keepInCheckout: ["CLAUDE.md"] }, null), "AGENTS.md"), false);
});

test("an absolute email list path is kept as given", () => {
  const abs = path.join(os.tmpdir(), "emails-elsewhere.md");
  assert.equal(S.emailCatalog(S.normalize({ docs: { emailCatalog: abs } }, os.tmpdir())).path, abs);
});

test("the adjudicator gets the project facts and can reject a finding a project rule allows by name", () => {
  const adj = read(PLUGIN, "agents", "adjudicator.md");
  assert.match(adj, /When the dispute turns on a project rule/);
  assert.match(workflow, /mode: 'adjudicate', ticket, projectFacts\?/);
  assert.match(gate4, /"mode":"adjudicate","ticket":…,"projectFacts":…/);
});

test("the workflow puts the project facts into each reviewer's and adjudicator's prompt", async () => {
  const src = workflow.replace(/^export const meta/m, "const meta");
  const prompts = [];
  const run = (args) => new Function("args", "phase", "parallel", "pipeline", "agent", "log", `return (async () => {${src}})()`)(
    args, () => {}, (fs) => Promise.all(fs.map((f) => f())), (xs, f) => Promise.all(xs.map((x, i) => f(x, x, i))),
    async (p) => { prompts.push(p); return "ok"; }, () => {});
  await run({ mode: "review", planPath: "p", tier: "logic", level: 4, angles: ["a", "b"], projectFacts: "House style: X\nEmail list: Y" });
  assert.equal(prompts.length, 2);
  for (const p of prompts) assert.match(p, /Project facts \(read every rule file[^\n]*\nHouse style: X\nEmail list: Y/);
  prompts.length = 0;
  await run({ mode: "review", planPath: "p", tier: "logic", level: 4, angles: ["a", "b"] });
  assert.match(prompts[0], /Project facts: not given\. Run node "\$\{CLAUDE_PLUGIN_ROOT\}\/lib\/settings\.mjs" review/);
  prompts.length = 0;
  await run({ mode: "adjudicate", projectFacts: "House style: X", disputes: [{ id: "1", finding: "f", refutation: "r" }] });
  assert.match(prompts[0], /Project facts \(the project's rule files win[^\n]*\nHouse style: X/);
});

// SPB-109: a clean error check says the model compiles, not that the path works. A fix that changes logic counts
// as fixed only once the app has been saved, restarted and the touched path clicked through; where Claude can't run
// the app it is "fixed, not re-run" and the clicks go to Josh's list at Gate 5.
test("Gate 4: a review fix that changes logic is re-run in the app before it counts as fixed", () => {
  const judge = gate4.slice(gate4.indexOf("## Judge the findings"), gate4.indexOf("## Close the review"));
  assert.match(judge, /\*\*A fix that changes logic is re-run in the app before it counts as fixed\.\*\*/);
  assert.match(judge, /`rules\/logic-or-wording\.md`/);
  assert.match(judge, /a microflow, nanoflow, expression, rule or\s+data source is logic; wording and styling aren't/);
  assert.match(judge, /fixed\s+only once the app has been saved, restarted on it/);
  assert.match(judge, /the path the fix\s+touches clicked through in the running app/);
  assert.match(judge, /names \*\*the path run\s+and what was seen\*\*/);
  assert.match(judge, /`fixed, re-run: <path, as which role> — <what the app did>`/);
  assert.match(judge, /\(`allowRunApp` off, or no local run it can drive\), the verdict is \*\*fixed, not\s+re-run\*\*/);
  assert.match(judge, /those clicks go to Josh's list at Gate 5/);
  // a hands-off run's role-screens.mjs only reaches a screen: a path that needs a submit or save isn't re-run by it
  assert.match(judge, /\*\*In a hands-off run\*\*, `role-screens\.mjs` only signs in and reaches a screen: it never submits or\s+saves/);
  assert.match(judge, /Where the path needs\s+more \(a submit, a save, a step through a flow\) and no `screen-demo` script clicked it through,\s+the verdict is \*\*fixed, not re-run\*\*, and the path goes on Gate 5's `NOT RE-RUN` line/);
  const prove = read(PLUGIN, "skills", "gate-5-prove", "SKILL.md");
  assert.match(prove, /^NOT RE-RUN {3}<each Gate 4 fix that changed logic but couldn't be re-run in the app: the clicks for Josh to try> \| none$/m);
  // the line between logic and wording is drawn once, and names both gates that use it
  const rule = read(PLUGIN, "rules", "logic-or-wording.md");
  assert.match(rule, /\*\*Gate 4\*\* \(`gate-4-review`, \*Judge the findings\*\)/);
  assert.match(rule, /\*\*Gate 5\*\* \(`gate-5-prove`, step 2\)/);
  for (const w of ["microflow or nanoflow", "a rule", "an expression", "a data source"]) assert.ok(rule.includes(w), w);
});
