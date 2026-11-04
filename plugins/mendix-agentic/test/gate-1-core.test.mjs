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
