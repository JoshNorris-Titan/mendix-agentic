// a bug plan at Gate 2 checks the authoring guide's known traps (the Traps table and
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

test("gate 2's bug section sends the planner to the known traps before the first hypothesis", () => {
  const bug = section(read("gate-2-plan", "SKILL.md"), "## A bug:");
  assert.ok(bug, "gate-2-plan/SKILL.md has a bug section");
  const traps = bug.search(/known traps/i), hyp = bug.search(/\*\*one\*\* hypothesis/);
  assert.ok(traps >= 0 && hyp > traps, "the traps check comes before the hypothesis rule");
  assert.match(bug, /studio-pro-authoring/);
  assert.match(bug, /Traps/);
  assert.match(bug, /tested-limits\.md/);
  assert.match(bug, /none match/);
});

test("the plan template's Approach asks a bug plan which trap matched", () => {
  const approach = section(read("gate-2-plan", "templates", "plan.md"), "## Approach");
  assert.match(approach, /known traps checked: none match/);
  assert.match(approach, /tested-limits\.md/);
});

test("what gate 2 points at exists: the Traps table, tested-limits, and the grid styling trap's symptom", () => {
  const authoring = read("studio-pro-authoring", "SKILL.md");
  const traps = section(authoring, "## Traps");
  assert.ok(traps, "studio-pro-authoring/SKILL.md has a Traps section");
  assert.match(traps, /Data grid 2 styling[^\n]*lost its bold/, "the grid styling trap names what a user reports");
  assert.match(read("studio-pro-authoring", "reference", "tested-limits.md"), /Data grid 2 styling/);
});

// "auto-approve" given with Gate 1's approval lets the plan and the review level through, unless the plan
// finds something Gate 1 never mentioned; the summary's stop and Josh's word before a commit never change.
test("gate 2 reads Auto-approve from the plan and goes on without a stop", () => {
  const skill = read("gate-2-plan", "SKILL.md");
  const auto = section(skill, "## Auto-approve");
  assert.ok(auto, "gate-2-plan/SKILL.md has an Auto-approve section");
  assert.match(auto, /`Auto-approve: yes`/);
  // Gate 1's answers are read from its file, and the plan records the page and the answer
  assert.match(auto, /`work\/gate-1\/<TICKET>\.json`/);
  assert.match(auto, /`Gate 1 page: work\/gate-1\/<TICKET>\.html`/);
  // the contract with Gate 1: a top-level approval field, its two answers, and the fallback to Josh's words
  assert.match(auto, /`"approval": \{ "answer": "approved" \| "approved-auto-approve", "round": N, "at": "<ISO date>" \}`/);
  assert.match(auto, /`approval\.answer` is `"approved-auto-approve"`: `Auto-approve: yes`\. `"approved"`: `Auto-approve: no`\./);
  assert.match(auto, /Any other value: `Auto-approve: no`\./);
  assert.match(auto, /its `round` must equal the file's latest round\s+\(Gate 1 reopened after an approval voids it/);
  assert.match(auto, /\*\*The file wins over the session's words\.\*\* Only when there is no file, or no `approval` field in\s+it, take it from Josh's approval words in the session: "auto-approve" in them gives\s+`Auto-approve: yes`; otherwise `Auto-approve: no`\./);
  assert.doesNotMatch(auto, /gate1\.output|"chat"/);
  // designs are settled at Gate 1, not as a Gate 2 comparison page
  const screens = section(skill, "## Screen decisions");
  assert.match(screens, /settled at Gate 1/);
  assert.doesNotMatch(screens, /work\/design-options\/|\/design-options/);
  assert.match(auto, /\*\*What Josh approved at Gate 1\*\*/);
  assert.match(auto, /\*\*Gate 2 doesn't stop\.\*\*/);
  assert.match(auto, /Gate 2 auto-approved/);
  assert.match(auto, /straight on to Gate 3/);
  // the review level goes through too, with no stop
  assert.match(auto, /\*\*The review level doesn't stop either\.\*\*[\s\S]*recommended level with no stop/);
  // the plan template carries the two lines Gate 1 writes
  const tpl = section(read("gate-2-plan", "templates", "plan.md"), "## What Josh approved at Gate 1");
  assert.match(tpl, /^Gate 1 page: /m);
  assert.match(tpl, /^Auto-approve: /m);
});

test("gate 2 still stops, saying why, when the plan finds something Gate 1 never mentioned", () => {
  const auto = section(read("gate-2-plan", "SKILL.md"), "## Auto-approve");
  const unless = auto.slice(auto.indexOf("**Unless the plan found something Gate 1 never mentioned.**"));
  assert.ok(unless.length > 60, "the exceptions are listed");
  assert.match(unless, /Stop for Josh as without\s+auto-approve, and say which/);
  // the three exceptions, each in plain words
  assert.match(unless, /1\. changes \*\*who can see or change what\*\*: security, access rules, module or user roles/);
  assert.match(unless, /2\. \*\*deletes data\*\*/);
  assert.match(unless, /3\. \*\*can't build the design as Josh approved it\*\* at Gate 1/);
  assert.match(unless, /When in doubt,\s+stop\./);
  // the critic still runs on a risk-surface plan, and an accepted finding of those kinds is a reason to stop
  const critic = section(read("gate-2-plan", "SKILL.md"), "## Critique risky plans");
  assert.match(critic, /or, with auto-approve, before going on/);
  assert.match(critic, /With auto-approve, a critique finding you accept that changes who can see or\s+change what, deletes data or departs from the approved design is a reason to stop/);
});

test("auto-approve never touches the summary's stop or a branch change", () => {
  const auto = section(read("gate-2-plan", "SKILL.md"), "## Auto-approve");
  assert.match(auto, /\*\*What auto-approve never changes:\*\* Gate 6's stop/);
  assert.match(auto, /his\s+word before a switch or new branch \(`version-control`\)/);
  // the build gate takes its own recommendation under auto-approve
  const build = read("gate-3-build", "SKILL.md");
  assert.match(build, /\*\*With auto-approve\*\* \(`Auto-approve: yes` in the plan, `gate-2-plan`\): don't wait\. Take your\s+recommendation/);
  // the summary still stops for Josh's approval of the exact text
  assert.match(read("gate-6-summary", "SKILL.md"), /Post only after he approves this exact text/);
  // the review gate takes the level recorded under auto-approve
  assert.match(read("gate-4-review", "SKILL.md"), /Josh's pick; with auto-approve or in a hands-off run, the level recorded there/);
});

test("gate 5 proves a visible change against the Gate 1 design and lists a styling change's reach", () => {
  const prove = read("gate-5-prove", "SKILL.md");
  assert.match(prove, /^name: gate-5-prove$/m);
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

test("gate 2 makes access rule changes Claude's steps where they work and flags widening for Josh (SPB-017)", () => {
  const skill = read("gate-2-plan", "SKILL.md");
  const write = section(skill, "## Write the plan file");
  assert.match(write, /6\. \*\*Access rule creates and changes\*\*/);
  assert.match(write, /\*\*Claude step\*\* on the versions where the connection\s+makes it, and \*\*Josh's Studio Pro step\*\*/);
  assert.match(write, /`access-rules\.mjs plan` says/);
  assert.match(write, /\*\*Gives more access → a security change for Josh's approval\.\*\* A new rule, a wider or removed\s+XPath, more member or default rights, `allowCreate` or `allowDelete` true, a role added/);
  assert.match(write, /\*\*Takes access away\*\*[\s\S]*listed\s+plainly/);
  assert.match(write, /An XPath change that isn't plainly narrower[\s\S]*counts as wider: when in doubt, flag it\./);
  assert.match(write, /`ALSO AFFECTS`, the plan names every role in that rule, and a widening for any of them is\s+flagged/);
  assert.match(section(skill, "## Auto-approve"), /security change for Josh's approval[\s\S]*stops too, mentioned at Gate 1 or not/);
  const tpl = read("gate-2-plan", "templates", "plan.md");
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
