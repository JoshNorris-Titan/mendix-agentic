// Gate 5's unit-test rule for a hands-off run (SPB-106): with no clean unit-test run since Gate 4's result, the run
// parks unless the change has no logic (wording or styling only; the line is drawn in rules/logic-or-wording.md).
// gate-result.mjs 5 green asks this before anything else; a change with no logic passes with "unit tests not run"
// and the reason noted.
//   clean:   run-unit-tests.mjs exit 0, after Gate 4's result, not a --expect-red run
//   exit 3:  the tests ran but which ones can't be proven: passes, with that noted
//   anything else (no run, a refusal, a run that never completed, exit 1: a test failed or didn't run): not clean
import fs from "node:fs";
import path from "node:path";

const isPlain = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

// The record run-unit-tests.mjs leaves after every run: null when there is none, { unreadable } when it can't be read.
export const recordFile = (workspace) => path.join(workspace, ".claude", "state", "unit-tests-last.json");
export function readRecord(workspace) {
  let text;
  try { text = fs.readFileSync(recordFile(workspace), "utf8"); } catch (e) { if (e.code === "ENOENT") return null; return { unreadable: e.message }; }
  try {
    const v = JSON.parse(text);
    return isPlain(v) ? v : { unreadable: `not a record (${v === null ? "null" : Array.isArray(v) ? "a list" : typeof v})` };
  } catch (e) { return { unreadable: e.message }; }
}

// Every review tier recorded in a text: the plan's "**Tier:**" line (gate-2-plan), the "**Tier:**" line Gate 3 writes
// to the decisions file, a reviewer's "TIER" line; indented or bulleted too. Each is the words before its "—".
const TIER_LINE = /^[ \t]*(?:[-*+][ \t]+)?(?:\*\*Tier:\*\*|\*\*Tier\*\*:|TIER\b)[ \t]*(.*)$/gm;
export function tiers(text) {
  return [...String(text || "").matchAll(TIER_LINE)].map((m) => m[1].split(/\s+[—–-]\s+/)[0].trim());
}
// The first one, or null.
export function planTier(text) { return tiers(text)[0] || null; }
// cosmetic, alone or followed by a note ("cosmetic (captions only)", "cosmetic: ..."); anything else is not
export const isCosmetic = (tier) => /^cosmetic(?=$|[\s(:,;.—–])/i.test(String(tier || "")) && !/\b(logic|risk)\b/i.test(String(tier));

// unitOff:  the project has no unit tests by its own choice (tests.unit false)
// record:   readRecord()'s result
// since:    when Gate 4's result was recorded; with none, no record proves a run for this change
// tiers:    [{ from, tier }] every tier recorded for the change, the plan's first (from: "the plan")
// noLogic:  the reason given with --no-logic, or undefined when it wasn't given
// Returns { ok: true, note?, info? } or { ok: false, reason }. note goes in the gate record; info is only printed.
export function unitTestVerdict({ unitOff = false, record = null, since = null, tiers: recorded = [], noLogic } = {}) {
  const given = noLogic !== undefined && noLogic !== null;
  if (given && !String(noLogic).trim()) return { ok: false, reason: "--no-logic needs its reason: what the change touched, and why none of it is logic" };
  if (unitOff) return { ok: true, note: "unit tests: none (this project has no unit tests)" };
  let why = null;
  let note = null;
  if (record === null || record === undefined) why = "no unit-test run was recorded (run-unit-tests.mjs)";
  else if (!isPlain(record) || record.unreadable) why = `the unit-test record is unreadable (${isPlain(record) ? record.unreadable : "not a record"})`;
  else if (!since) why = "no Gate 4 result is recorded, so no unit-test run can be shown to be for this change";
  else if (!(Date.parse(record.at) >= Date.parse(since))) why = `the last unit-test run (${typeof record.at === "string" ? record.at : "no time"}) is from before Gate 4's result (${since})`;
  else if (record.expectRed) why = "the last unit-test run was a --expect-red run, not a clean run";
  else if (record.ran !== true) why = typeof record.why === "string" && record.why ? record.why : "the record doesn't say the tests ran";
  else if (record.exit === 1) why = "a unit test failed or didn't run (run-unit-tests.mjs exit 1)";
  else if (record.exit === 3) note = "unit tests ran, but which tests ran is unproven (run-unit-tests.mjs exit 3: no proof endpoint)";
  else if (record.exit !== 0) why = `run-unit-tests.mjs ended with exit ${record.exit}`;
  if (!why) return { ok: true, ...(note ? { note } : {}), ...(given ? { info: "--no-logic ignored: the unit tests ran" } : {}) };
  if (!given) {
    return { ok: false, reason: `no clean unit-test run since Gate 4 (${why}) and the change has logic (rules/logic-or-wording.md); park. A change with no logic says so with --no-logic "<why>"` };
  }
  const plan = recorded.filter((t) => t.from === "the plan");
  if (!plan.length) return { ok: false, reason: `no clean unit-test run since Gate 4 (${why}), and --no-logic can't be checked: the plan has no review tier line` };
  const not = recorded.find((t) => !isCosmetic(t.tier));
  if (not) return { ok: false, reason: `no clean unit-test run since Gate 4 (${why}), and --no-logic is refused: ${not.from} records the review tier "${not.tier}", not cosmetic` };
  return { ok: true, note: `unit tests not run clean: ${why}; no logic: ${String(noLogic).trim()}` };
}
