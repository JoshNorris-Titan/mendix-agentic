// The suite's Project Manager is the original of the core wording Josh's personal project-manager skill carries.
// These tests check the suite's markers are intact and, when a personal copy is on this
// machine, that its core is word for word the same. With no personal copy the comparison is skipped.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SUITE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "project-manager", "SKILL.md");
const START = "<!-- project-manager core: start -->";
const END = "<!-- project-manager core: end -->";

export function core(text) {
  const t = text.replace(/\r\n/g, "\n");
  const a = t.indexOf(START), b = t.indexOf(END);
  if (a < 0 || b < a || t.indexOf(START, a + 1) >= 0 || t.indexOf(END, b + 1) >= 0) return null;
  return t.slice(a + START.length, b).trim();
}

// Every place a personal copy can be: the default config folder, CLAUDE_CONFIG_DIR, and each account
// folder the claude-account skill makes (~/.claude-accounts/<name>/, and any ~/.claude-<name>/).
function personalCopies(name) {
  const home = process.env.USERPROFILE || process.env.HOME || "";
  const dirs = new Set([path.join(home, ".claude")]);
  if (process.env.CLAUDE_CONFIG_DIR) dirs.add(process.env.CLAUDE_CONFIG_DIR);
  try { for (const n of fs.readdirSync(home)) if (/^\.claude-/.test(n)) dirs.add(path.join(home, n)); } catch {}
  try { for (const n of fs.readdirSync(path.join(home, ".claude-accounts"))) dirs.add(path.join(home, ".claude-accounts", n)); } catch {}
  return [...dirs].map((d) => path.join(d, "skills", name, "SKILL.md")).filter((f) => fs.existsSync(f));
}

test("the suite's Project Manager has exactly one marked core", () => {
  const c = core(fs.readFileSync(SUITE, "utf8"));
  assert.ok(c, "project-manager/SKILL.md must hold the core between one start and one end marker");
  assert.match(c, /## Then stop/);
});

test("each personal project-manager on this machine carries the suite's core word for word", (t) => {
  // a personal skill still called gate-1 carries the wording from before the roles: it is renamed with the 3.0.0 release
  // (SPB-251, SPB-252), and compared from then on
  const copies = personalCopies("project-manager"), old = personalCopies("gate-1");
  if (!copies.length) return t.skip(old.length ? `the personal copy is still the old gate-1 skill (${old.join(", ")}): rename it to project-manager and copy the core in` : "no personal project-manager skill on this machine");
  const want = core(fs.readFileSync(SUITE, "utf8"));
  for (const f of copies) {
    const got = core(fs.readFileSync(f, "utf8"));
    assert.ok(got, `${f} has no marked core: copy the suite's core into it, markers included`);
    assert.equal(got, want, `${f} has drifted from the suite's Project Manager core: change the suite first, then copy its core there`);
  }
});

test("the core check notices a one-word drift", () => {
  const base = fs.readFileSync(SUITE, "utf8");
  assert.ok(core(base).includes("Stopping here with nothing built"));
  assert.notEqual(core(base.replace("Stopping here with nothing built", "Stopping here with little built")), core(base));
  assert.equal(core(base.replace(END, "")), null);
});

// the Project Manager, outside the shared core.
const skillText = () => fs.readFileSync(SUITE, "utf8").replace(/\r\n/g, "\n");
const outsideCore = () => { const t = skillText(); return t.slice(0, t.indexOf(START)) + t.slice(t.indexOf(END)); };
const designer = () => fs.readFileSync(path.join(path.dirname(SUITE), "..", "ui-ux-designer", "SKILL.md"), "utf8").replace(/\r\n/g, "\n");

test("the old name still starts the Project Manager, and only it", () => {
  assert.match(skillText().split("\n")[2], /"project manager" or "gate 1"/);
  assert.match(designer().split("\n")[2], /Not for "gate 1", which starts the Project Manager/);
  const roles = { "solution-architect": "gate 2", developer: "gate 3", "code-reviewer": "gate 4", "qa-tester": "gate 5", "release-manager": "gate 6" };
  for (const [skill, old] of Object.entries(roles)) {
    const d = fs.readFileSync(path.join(path.dirname(SUITE), "..", skill, "SKILL.md"), "utf8").split(/\r?\n/)[2];
    assert.ok(d.includes(`"${old}"`), `${skill}'s description has its old name`);
    assert.doesNotMatch(d, /gate 1/i, skill);
  }
  assert.match(fs.readFileSync(path.join(path.dirname(SUITE), "..", "code-reviewer", "SKILL.md"), "utf8").split(/\r?\n/)[2], /"code reviewer", "review it"/);
});

test("the core writes the acceptance criteria, takes answers and approval in one reply, and stops", () => {
  const c = core(skillText());
  assert.match(c, /## What "done" means[\s\S]*\*\*acceptance criteria\*\*[\s\S]*The plan copies them in unchanged/);
  assert.match(c, /answer the questions and approve in one reply/);
  assert.match(c, /Come back only when an\s+answer changes the work he would be approving, or he asks to see it again/);
});

test("the Project Manager's output is always the local page, with no designs on it", () => {
  const t = outsideCore();
  assert.match(t, /The output is always one local page: `work\/project-manager\/<TICKET>\.html`/);
  assert.match(t, /project-manager\/scripts\/build-page\.mjs/);
  assert.match(t, /Start-Process/);
  for (const s of ["bug-or-feature", "Where my reading has moved", "Done means", "what changes outside the workspace", "settled so far", "Not sure, ticket it", "Copy answers"]) assert.ok(t.toLowerCase().includes(s.toLowerCase()), s);
  assert.match(t, /No designs: they are the Designer's/);
  assert.match(t, /record it as `screenChanges`/);
  assert.match(t, /When in doubt, a screen changes/);
});

test("the design level is asked in one chat line before the page, with the four levels, the same in both skills", () => {
  const t = outsideCore();
  assert.match(t, /ask in \*\*one chat line\*\* before building the page, with your\s+recommendation/);
  for (const text of [t, designer()]) {
    assert.match(text, /\| 1 \| the main session \| one: exactly what Josh described \|/);
    assert.match(text, /\| 2 \| the main session, no helper agents \| three or four/);
    assert.match(text, /\| 3 \| `mendix-agentic:design-options`, 2–4 helper agents \| six to eight \|/);
    assert.match(text, /\| 4 \| `mendix-agentic:design-options`, 5–7 helper agents \| ten to fifteen \|/);
  }
});

test("designs are one-to-one: the compiled theme, Mendix's own markup, only the part that changes", () => {
  const t = designer();
  assert.match(t, /\*\*The Project Manager's page must be approved\*\*/);
  assert.match(t, /compile-theme\.mjs" --checkout/);
  assert.match(t, /reference\/widget-markup\.md/);
  assert.match(t, /only the part of the screen that changes\*\*, in place, with a slim edge/);
  assert.match(t, /Realistic data/);
  assert.match(t, /Working clicks/);
  assert.match(t, /Every design has to meet the approved acceptance criteria/);
  assert.doesNotMatch(t + skillText(), /mirror/i);
});

test("the answer loop: an approval beside answers is taken, an answer that changes the work brings the page back", () => {
  const t = outsideCore();
  assert.match(t, /Rewrite \*\*the same JSON and the same page file\*\*/);
  assert.match(t, /\*\*He approved, and no answer changes the work\*\*: record the approval \(below\), rebuild the page\s+once, and go on\. Don't bring it back to him/);
  assert.match(t, /\*\*An answer changes the work\*\*[\s\S]*`round` goes up by one, no approval is recorded even if he ticked it/);
  assert.match(t, /The old approval no longer counts, and neither does the design's/);
  const d = designer();
  assert.match(d, /\*\*He picked a design and approved\*\*: keep only that design/);
  assert.match(d, /"None of these"[\s\S]*never copies this as an approval/);
});

test("no role offers auto-approve", () => {
  assert.match(outsideCore(), /There is no auto-approve: the plan stops for Josh too, unless the project leaves\s+out the plan stop/);
  const dir = path.join(path.dirname(SUITE), "..");
  for (const s of fs.readdirSync(dir)) {
    const f = path.join(dir, s, "SKILL.md");
    if (!fs.existsSync(f)) continue;
    for (const line of fs.readFileSync(f, "utf8").split(/\r?\n/)) {
      if (/auto-approve/i.test(line)) assert.match(line, /no auto-approve|approved-auto-approve|marked auto-approved|`Auto-approve: yes`|^auto-approved, not built yet/, `${s}: ${line}`);
    }
  }
});
