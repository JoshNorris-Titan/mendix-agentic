// The suite's Gate 1 is the original of the core wording Josh's personal gate-1 skill carries
// (SPB-106). These tests check the suite's markers are intact and, when a personal copy is on this
// machine, that its core is word for word the same. With no personal copy the comparison is skipped.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SUITE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "gate-1-understand", "SKILL.md");
const START = "<!-- gate-1 core: start -->";
const END = "<!-- gate-1 core: end -->";

export function core(text) {
  const t = text.replace(/\r\n/g, "\n");
  const a = t.indexOf(START), b = t.indexOf(END);
  if (a < 0 || b < a || t.indexOf(START, a + 1) >= 0 || t.indexOf(END, b + 1) >= 0) return null;
  return t.slice(a + START.length, b).trim();
}

// Every place a personal copy can be: the default config folder, CLAUDE_CONFIG_DIR, and each account
// folder the claude-account skill makes (~/.claude-accounts/<name>/, and any ~/.claude-<name>/).
function personalCopies() {
  const home = process.env.USERPROFILE || process.env.HOME || "";
  const dirs = new Set([path.join(home, ".claude")]);
  if (process.env.CLAUDE_CONFIG_DIR) dirs.add(process.env.CLAUDE_CONFIG_DIR);
  try { for (const n of fs.readdirSync(home)) if (/^\.claude-/.test(n)) dirs.add(path.join(home, n)); } catch {}
  try { for (const n of fs.readdirSync(path.join(home, ".claude-accounts"))) dirs.add(path.join(home, ".claude-accounts", n)); } catch {}
  return [...dirs].map((d) => path.join(d, "skills", "gate-1", "SKILL.md")).filter((f) => fs.existsSync(f));
}

test("the suite's Gate 1 has exactly one marked core", () => {
  const c = core(fs.readFileSync(SUITE, "utf8"));
  assert.ok(c, "gate-1-understand/SKILL.md must hold the core between one start and one end marker");
  assert.match(c, /## Then stop/);
});

test("each personal gate-1 on this machine carries the suite's core word for word", (t) => {
  const copies = personalCopies();
  if (!copies.length) return t.skip("no personal gate-1 skill on this machine");
  const want = core(fs.readFileSync(SUITE, "utf8"));
  for (const f of copies) {
    const got = core(fs.readFileSync(f, "utf8"));
    assert.ok(got, `${f} has no marked core: copy the suite's core into it, markers included`);
    assert.equal(got, want, `${f} has drifted from the suite's Gate 1 core: change the suite first, then copy its core there`);
  }
});

test("the core check notices a one-word drift", () => {
  const base = fs.readFileSync(SUITE, "utf8");
  assert.ok(core(base).includes("Stopping here with nothing built"));
  assert.notEqual(core(base.replace("Stopping here with nothing built", "Stopping here with little built")), core(base));
  assert.equal(core(base.replace(END, "")), null);
});

// SPB-266: the new Gate 1, outside the shared core.
const skillText = () => fs.readFileSync(SUITE, "utf8").replace(/\r\n/g, "\n");
const outsideCore = () => { const t = skillText(); return t.slice(0, t.indexOf(START)) + t.slice(t.indexOf(END)); };

test("Gate 1 is always the local page, in every project: no chat/page setting", () => {
  const t = outsideCore();
  assert.doesNotMatch(t, /gate1\.output/);
  assert.match(t, /Gate 1's output is always one local page: `work\/gate-1\/<TICKET>\.html`/);
  assert.match(t, /build-gate1-page\.mjs/);
  assert.match(t, /Start-Process/);
  for (const s of ["bug-or-feature", "Where my reading has moved", "what changes outside the workspace", "settled so far", "Not sure, ticket it", "Copy answers"]) {
    assert.ok(t.toLowerCase().includes(s.toLowerCase()), s);
  }
  assert.match(t, /A background-only change[^\n]*\n?[^\n]*gets the page without a design/);
});

test("the design level is asked in one chat line before a visible change, with the four levels", () => {
  const t = outsideCore();
  assert.match(t, /ask in \*\*one chat line\*\* before building anything, with your\s+recommendation/);
  assert.match(t, /\| 1 \| the main session \| one: exactly what Josh described \|/);
  assert.match(t, /\| 2 \| the main session, no helper agents \| three or four/);
  assert.match(t, /\| 3 \| `mendix-agentic:design-options`, 2–4 helper agents \| six to eight \|/);
  assert.match(t, /\| 4 \| `mendix-agentic:design-options`, 5–7 helper agents \| ten to fifteen \|/);
});

test("designs are one-to-one: the compiled theme, Mendix's own markup, only the part that changes", () => {
  const t = outsideCore();
  assert.match(t, /compile-theme\.mjs" --checkout/);
  assert.match(t, /reference\/widget-markup\.md/);
  assert.match(t, /only the part of the screen that changes\*\*, in place, with a slim edge/);
  assert.match(t, /Realistic data/);
  assert.match(t, /Working clicks/);
  assert.doesNotMatch(skillText(), /mirror/i);
});

test("the answer loop rebuilds the same page, and auto-approve is recorded for Gate 2", () => {
  const t = outsideCore();
  assert.match(t, /rewrite \*\*the same JSON and the same page file\*\*/);
  assert.match(t, /keep only the one design you believe he\s+described/);
  assert.match(t, /drop every answered one; add any new sub-question/);
  assert.match(t, /`round` goes up by one/);
  assert.match(t, /\*\*Approved\*\*, \*\*Approved, auto-approve\*\*, or \*\*Not\s+yet\*\*/);
  assert.match(t, /`Auto-approve: yes` under \*\*What Josh approved\s+at Gate 1\*\*/);
});

test("six gates, numbered the same in every project", () => {
  const t = outsideCore();
  assert.match(t, /\*\*1\*\* understand \(with the design\s+and the questions\), \*\*2\*\* plan, \*\*3\*\* build, \*\*4\*\* review, \*\*5\*\* prove, \*\*6\*\* summary/);
  assert.doesNotMatch(t, /workflow\.steps|Gate 7|gate-7/);
});
