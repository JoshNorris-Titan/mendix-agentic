// SPB-122: a bug plan at Gate 2 checks the authoring guide's known traps (the Traps table and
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
