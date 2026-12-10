// Gate 5's unit-test rule for a hands-off run (SPB-106): when the unit tests couldn't run, the run parks unless the
// change has no logic (wording or styling only; the line is drawn in rules/logic-or-wording.md). gate-result.mjs 5
// green asks this before anything else; a change with no logic passes with "unit tests not run" and the reason noted.
import fs from "node:fs";
import path from "node:path";

// The record run-unit-tests.mjs leaves after every run, or null.
export const recordFile = (workspace) => path.join(workspace, ".claude", "state", "unit-tests-last.json");
export function readRecord(workspace) {
  try { return JSON.parse(fs.readFileSync(recordFile(workspace), "utf8")); } catch { return null; }
}

// The review tier from the plan's "**Tier:**" line (gate-2-plan), the words before its "—", or null when there is none.
export function planTier(planText) {
  const m = /^\*\*Tier:\*\*[ \t]*(.*)$/m.exec(String(planText || ""));
  if (!m) return null;
  return m[1].split(/\s+[—–-]\s+/)[0].trim() || null;
}

// unitOff:  the project has no unit tests by its own choice (tests.unit false)
// record:   readRecord()'s result
// since:    when Gate 4's result was recorded (the tests must have run after it); null to skip that check
// tier:     planTier() of the ticket's plan
// noLogic:  the reason given with --no-logic, or undefined when it wasn't given
// Returns { ok: true, note? } or { ok: false, reason }.
export function unitTestVerdict({ unitOff = false, record = null, since = null, tier = null, noLogic } = {}) {
  if (unitOff) return { ok: true, note: "unit tests: none (this project has no unit tests)" };
  let why = null;
  if (!record) why = "no unit-test run was recorded (run-unit-tests.mjs)";
  else if (record.expectRed) why = "the last unit-test run was a --expect-red run, not a clean run";
  else if (since && !(Date.parse(record.at) >= Date.parse(since))) why = `the last unit-test run (${record.at}) is from before Gate 4's result (${since})`;
  else if (record.ran === false) why = record.why || `run-unit-tests.mjs exit ${record.exit}`;
  if (!why) return { ok: true };
  if (noLogic === undefined || noLogic === null) {
    return { ok: false, reason: `the unit tests didn't run (${why}) and the change has logic (rules/logic-or-wording.md); park. A change with no logic says so with --no-logic "<why>"` };
  }
  if (!String(noLogic).trim()) return { ok: false, reason: '--no-logic needs its reason: what the change touched, and why none of it is logic' };
  if (!tier) return { ok: false, reason: `the unit tests didn't run (${why}), and --no-logic can't be checked: the plan has no review tier line` };
  if (!/^cosmetic$/i.test(tier)) return { ok: false, reason: `the unit tests didn't run (${why}), and --no-logic is refused: the plan's review tier is "${tier}", not cosmetic` };
  return { ok: true, note: `unit tests not run: ${why}; no logic: ${String(noLogic).trim()}` };
}
