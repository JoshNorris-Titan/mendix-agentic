// a bug plan with the Solution Architect checks the authoring guide's known traps (the Traps table and
// tested-limits.md) for the symptom before its first hypothesis. These tests keep the instruction
// and the places it points at from drifting apart.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SKILLS = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills");
const read = (...p) => fs.readFileSync(path.join(SKILLS, ...p), "utf8").replace(/\r\n/g, "\n");

function section(text, heading) {
  const a = text.indexOf(heading);
  if (a < 0) return null;
  const b = text.indexOf("\n## ", a + heading.length);
  return text.slice(a, b < 0 ? undefined : b);
}

test("the plan's bug section sends the planner to the known traps before the first hypothesis", () => {
  const bug = section(read("solution-architect", "SKILL.md"), "## A bug:");
  assert.ok(bug, "solution-architect/SKILL.md has a bug section");
  const traps = bug.search(/known traps/i), hyp = bug.search(/\*\*one\*\* hypothesis/);
  assert.ok(traps >= 0 && hyp > traps, "the traps check comes before the hypothesis rule");
  assert.match(bug, /studio-pro-authoring/);
  assert.match(bug, /Traps/);
  assert.match(bug, /tested-limits\.md/);
  assert.match(bug, /none match/);
});

test("the plan template's Approach asks a bug plan which trap matched", () => {
  const approach = section(read("solution-architect", "templates", "plan.md"), "## Approach");
  assert.match(approach, /known traps checked: none match/);
  assert.match(approach, /tested-limits\.md/);
});

test("what the plan skill points at exists: the Traps table, tested-limits, and the grid styling trap's symptom", () => {
  const authoring = read("studio-pro-authoring", "SKILL.md");
  const traps = section(authoring, "## Traps");
  assert.ok(traps, "studio-pro-authoring/SKILL.md has a Traps section");
  assert.match(traps, /Data grid 2 styling[^\n]*lost its bold/, "the grid styling trap names what a user reports");
  assert.match(read("studio-pro-authoring", "reference", "tested-limits.md"), /Data grid 2 styling/);
});

test("the plan always stops for Josh: no auto-approve, a small change included", () => {
  const skill = read("solution-architect", "SKILL.md");
  assert.equal(section(skill, "## Auto-approve"), null);
  assert.match(skill, /\*\*It\s+always stops for him\*\*, unless the project leaves out this stop \(below\)\. There is no auto-approve/);
  assert.match(section(skill, "## A small change"), /it still stops for Josh/);
  assert.match(section(skill, "## Then stop"), /Wait for an explicit yes about this plan/);
  // the one way round it is the project's own setting
  assert.match(skill, /\*\*When the project leaves out this stop\*\* \(`"plan"` in `workflow\.skip`/);
  assert.match(read("developer", "SKILL.md"), /\*\*Wait for Josh to pick the level\*\*/);
  assert.match(read("release-manager", "SKILL.md"), /Post only after he approves this exact text/);
});

test("the plan needs the summary approved, the design too when a screen changes, and still takes an old approved record", () => {
  const first = section(read("solution-architect", "SKILL.md"), "## What must be approved first");
  assert.match(first, /`work\/project-manager\/<TICKET>\.json`/);
  assert.match(first, /When its `screenChanges` isn't `false`, \*\*`work\/ui-ux-designer\/<TICKET>\.json`\*\* too/);
  assert.match(first, /`projectManagerRound` equal to the Project Manager's `round`/);
  assert.match(first, /\*\*No new record, but an old `work\/gate-1\/<TICKET>\.json`\*\*[\s\S]*covers the summary and its design/);
  assert.match(first, /The plan stops for him whatever the old answer was/);
  assert.match(first, /\*\*The file wins over the session's words\.\*\*/);
});

test("the approved criteria go into the plan unchanged, and QA answers each one", () => {
  const write = section(read("solution-architect", "SKILL.md"), "## Write the plan file");
  assert.match(write, /\*\*the acceptance criteria, unchanged and in the\s+same order\*\*/);
  assert.match(write, /one that can't be met goes back to the\s+Project Manager's page/);
  const tpl = read("solution-architect", "templates", "plan.md");
  const top = section(tpl, "## Summary and acceptance criteria");
  assert.match(top, /^- AC1:/m);
  assert.match(top, /^Project Manager page: /m);
  assert.match(top, /^Design page: /m);
  assert.doesNotMatch(tpl, /auto-approve/i);
  assert.match(section(tpl, "## How we'll know it worked"), /\*\*Each criterion:\*\* AC1/);
  assert.match(read("qa-tester", "SKILL.md"), /^CRITERIA /m);
  // the reviewer is handed the criteria too, and older plans' heading still reads
  const reviewer = fs.readFileSync(path.join(SKILLS, "..", "agents", "model-reviewer.md"), "utf8");
  assert.match(reviewer, /Summary and acceptance criteria \("What Josh approved", or that "at Gate 1" in an\s+older plan\)/);
});

test("a screen question goes back to the Designer's page, a scope question to the Project Manager's", () => {
  const screens = section(read("solution-architect", "SKILL.md"), "## Screen decisions");
  assert.match(screens, /settled by the UI\/UX Designer, on its page \(`work\/ui-ux-designer\/<TICKET>\.html`\)/);
  assert.match(screens, /goes back to Josh on the Designer's page, never a guess; one about\s+scope or what done means goes back to the Project Manager's/);
});

test("QA proves a visible change against the approved design and lists a styling change's reach", () => {
  const prove = read("qa-tester", "SKILL.md");
  assert.match(prove, /^name: qa-tester$/m);
  assert.match(section(prove, "## 3. The changed screens"), /beside that part of the approved design/);
  assert.match(section(prove, "## 3. The changed screens"), /\*\*name every difference\*\*/);
  const reach = section(prove, "## 3a. Styling reach");
  assert.match(reach, /style-reach\.mjs/);
  assert.match(reach, /\*\*where the project allows running the app\*\* \(`allowRunApp: true`\)/);
  assert.match(reach, /\*\*Where running the app isn't allowed\*\*, list the screens for Josh/);
  assert.doesNotMatch(prove, /mirror|VERIFY-STATUS|npm run gate/i);
  assert.match(prove, /^DESIGN {7}/m);
  assert.match(prove, /^STYLE REACH /m);
});

test("the plan makes access rule changes Claude's steps where they work and flags widening for Josh (SPB-017)", () => {
  const skill = read("solution-architect", "SKILL.md");
  const write = section(skill, "## Write the plan file");
  assert.match(write, /6\. \*\*Access rule creates and changes\*\*/);
  assert.match(write, /\*\*Claude step\*\* on the versions where the connection\s+makes it, and \*\*Josh's Studio Pro step\*\*/);
  assert.match(write, /`access-rules\.mjs plan` says/);
  assert.match(write, /\*\*Gives more access → a security change for Josh's approval\.\*\* A new rule, a wider or removed\s+XPath, more member or default rights, `allowCreate` or `allowDelete` true, a role added/);
  assert.match(write, /\*\*Takes access away\*\*[\s\S]*listed\s+plainly/);
  assert.match(write, /An XPath change that isn't plainly narrower[\s\S]*counts as wider: when in doubt, flag it\./);
  assert.match(write, /`ALSO AFFECTS`, the plan names every role in that rule, and a widening for any of them is\s+flagged/);
  const tpl = read("solution-architect", "templates", "plan.md");
  assert.match(tpl, /^## Security changes for Josh's approval$/m);
  // what it points at exists
  const rules = section(read("studio-pro-authoring", "reference", "security.md"), "## Creating and changing access rules");
  assert.ok(rules, "security.md has the section");
  assert.match(rules, /access-rules\.mjs plan/);
  assert.match(rules, /access-rules\.mjs check[\s\S]*Exit 0 is required/);
  assert.match(rules, /never by its position/);
  assert.match(rules, /ask Josh which one/);
  assert.match(rules, /Never `set` it/);
  assert.match(rules, /"defaultMemberAccessRights": "None"` sent explicitly/);
  assert.match(rules, /tested-limits\.md`, \*Access rule writes on three versions/);
  assert.match(read("studio-pro-authoring", "SKILL.md"), /\*\*Any access rule create or change\*\* follows `reference\/security\.md`/);
});
