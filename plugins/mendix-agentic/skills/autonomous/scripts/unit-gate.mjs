// QA's unit-test rule for a hands-off run (SPB-106): with no clean unit-test run since the review's result, the run
// parks unless the change has no logic (wording or styling only; the line is drawn in rules/logic-or-wording.md).
// gate-result.mjs qa-tester green asks this before anything else; a change with no logic passes with "unit tests not run"
// and the reason noted.
//   clean:   run-unit-tests.mjs exit 0 with at least one test run, after the review's result, not a --expect-red run
//   exit 3:  the tests ran (the module counts at least one) but which ones can't be proven: passes, noted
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


// Every review tier recorded in a text: the plan's "**Tier:**" line (solution-architect), the "**Tier:**" line the Developer writes
// to the decisions file, a reviewer's "TIER" line. Any case, bold or not, with or without a colon, and indented,
// quoted (>), bulleted or numbered. Each is the words before its "—", except a cosmetic one whose "why" names logic or
// risk ("cosmetic — captions, then logic after the fix"): that is the whole text, so isCosmetic sees it (SPB-112).
const TIER_LINE = /^[ \t>]*(?:(?:[-*+]|\d+[.)])[ \t]+)?(?:\*\*)?tier\b(?:\*\*)?[ \t]*:?(?:\*\*)?[ \t]*(.*)$/i;
// A word that starts with "logic" or "risk": "logical", "riskless" and "at-risk" count, "chronological" and "asterisk"
// don't. Text is read after NFKC, so full-width letters ("ＬＯＧＩＣ") are plain ones.
// Known limits (SPB-112 review): letters from another alphabet that only look Latin (a Cyrillic "о" in "lоgic"), and
// letters NFKC leaves alone or maps to something else (small capitals "ʀɪsᴋ", "ª"), aren't read as these words, and a mixed tier that names no such word ("cosmetic, then a microflow change") reads as
// cosmetic. The reviewers tier from what was built, and their TIER lines are read here too.
const NAMES_LOGIC = /(?<![a-z])(?:logic|risk)/i;
const plain = (s) => String(s ?? "").normalize("NFKC");
const tierOf = (raw) => {
  const line = plain(raw);
  const m = TIER_LINE.exec(line);
  if (!m) return null;
  const tier = m[1].split(/\s+[—–-]\s+/)[0].trim();
  return isCosmetic(tier) && NAMES_LOGIC.test(m[1]) ? m[1].trim() : tier;
};
export function tiers(text) {
  return String(text || "").split(/\r?\n/).map(tierOf).filter((t) => t !== null);
}
// The first one, or null.
export function planTier(text) { return tiers(text)[0] || null; }
// cosmetic, alone or followed by a note that names neither logic nor risk ("cosmetic (captions only)"). Anything else
// is not cosmetic: "cosmetic / logic", "cosmetic, then logic after the fix", the unfilled template ("cosmetic | logic |
// risk surface"). "cosmetic: no logic touched" isn't either (SPB-112): telling a denial from a mixed tier means reading
// the sentence ("no logic at first, then a microflow"), and a wrong guess lets untested logic through, while a refusal
// only costs a rewording, which it asks for.
export const isCosmetic = (tier) => /^cosmetic(?!\s*\|)(?=$|[\s(:,;.—–])/i.test(plain(tier)) && !NAMES_LOGIC.test(plain(tier));
const REWORD = '. A cosmetic tier line can\'t use any word that starts with logic or risk ("logical", "riskless" and "at-risk" count too), not even "no logic": if the change really has none, say what was touched instead ("cosmetic — captions only"), and write a re-tier as "re-tiered from the higher tier"';
const reword = (tier) => (/^cosmetic\b(?!\s*\|)/i.test(tier) ? REWORD : "");

// What a decisions file (work/autonomous/<T>-decisions.md) says about the tier, failing closed: its tier lines, and
// every line that states a tier with logic or risk after it as a suspect. Stating a tier is: a tier label at the start
// of a line or list item ("Tier:", "**Tier:**", "TIER", "Tiers:", and "Tier2"), a re-tier ("re-tiered to/as …",
// "retier: …", "tiered as/to …"), or "tier" right before the word ("tier logic", "tier: risk surface"). A line that
// only mentions an app's own tiers ("Captions on the pricing tier page; logical order kept") isn't one.
// Known limits: a line that starts with the word Tier or Tiers is always read as a label ("Tiers on the pricing page:
// logical order" refuses), and a re-tier with the word after tier ("moved to the logic tier") isn't read as one
// (one with tier right before the word, "moved up a tier: logic", is: the last pattern).
const SUSPECT = [
  /^[ \t>]*(?:(?:[-*+]|\d+[.)])[ \t]+)?(?:\*\*)?tiers?(?![a-z])(.*)$/i,
  /(?<![a-z])re[-‐ ]?tier(?:ed)?\s*(?::|=|→|->|\bto\b|\bas\b)(.*)$/i,
  /(?<![a-z])tiered\s*(?::|=|→|->|\bto\b|\bas\b)(.*)$/i,
  /(?<![a-z])tiers?\s*[:=]?\s*(?:\*\*)?\s*((?:logic|risk).*)$/i,
];
export function decisionTiers(text) {
  const found = [];
  const suspect = [];
  for (const raw of String(text || "").split(/\r?\n/)) {
    const line = plain(raw);
    const t = tierOf(line);
    if (t !== null) found.push(t);
    if (SUSPECT.some((re) => { const m = re.exec(line); return m && NAMES_LOGIC.test(m[1]); })) suspect.push(line.trim());
  }
  return { tiers: found, suspect };
}

// unitOff:   the project has no unit tests by its own choice (tests.unit false)
// record:    readRecord()'s result
// since:     when the review's result was recorded; with none, no record proves a run for this change
// planTiers: tiers() of the plan
// decisions: { from, text } the decisions file, or null when there is none (a hands-off run's Developer writes one)
// noLogic:   the reason given with --no-logic, or undefined when it wasn't given
// Returns { ok: true, note?, info? } or { ok: false, reason }. note goes in the gate record; info is only printed.
export function unitTestVerdict({ unitOff = false, record = null, since = null, planTiers = [], decisions = null, noLogic } = {}) {
  const given = noLogic !== undefined && noLogic !== null;
  if (given && !String(noLogic).trim()) return { ok: false, reason: "--no-logic needs its reason: what the change touched, and why none of it is logic" };
  if (unitOff) return { ok: true, note: "unit tests: none (this project has no unit tests)" };
  let why = null;
  let note = null;
  const count = isPlain(record) && Number.isFinite(record.tests) ? record.tests : null;
  if (record === null || record === undefined) why = "no unit-test run was recorded (run-unit-tests.mjs)";
  else if (!isPlain(record) || record.unreadable) why = `the unit-test record is unreadable (${isPlain(record) ? record.unreadable : "not a record"})`;
  else if (!since) why = "no review result is recorded, so no unit-test run can be shown to be for this change";
  else if (!(Date.parse(record.at) >= Date.parse(since))) why = `the last unit-test run (${typeof record.at === "string" ? record.at : "no time"}) is from before the review's result (${since})`;
  else if (record.expectRed) why = "the last unit-test run was a --expect-red run, not a clean run";
  else if (record.ran !== true) why = typeof record.why === "string" && record.why ? record.why : "the record doesn't say the tests ran";
  else if (record.exit === 1) why = "a unit test failed or didn't run (run-unit-tests.mjs exit 1)";
  else if (record.exit !== 0 && record.exit !== 3) why = `run-unit-tests.mjs ended with exit ${record.exit}`;
  else if (!(count > 0)) why = `no tests can be shown to have run (run-unit-tests.mjs exit ${record.exit}, ${count === null ? "no test count recorded" : `${count} tests`})`;
  else if (record.exit === 3) note = `unit tests ran (${count} by the module's count), but which tests ran is unproven (run-unit-tests.mjs exit 3: no proof endpoint)`;
  if (!why) return { ok: true, ...(note ? { note } : {}), ...(given ? { info: "--no-logic ignored: the unit tests ran" } : {}) };
  const head = `no clean unit-test run since the review (${why})`;
  if (!given) return { ok: false, reason: `${head} and the change has logic (rules/logic-or-wording.md); park. A change with no logic says so with --no-logic "<why>"` };
  const refuse = (what) => ({ ok: false, reason: `${head}, and --no-logic is refused: ${what}` });
  if (!planTiers.length) return refuse("the plan has no review tier line");
  const planNot = planTiers.find((t) => !isCosmetic(t));
  if (planNot !== undefined) return refuse(`the plan records the review tier "${planNot}", not cosmetic${reword(planNot)}`);
  if (!decisions) return refuse("there is no decisions file, so the tier the Developer picked from what was built is unknown");
  const d = decisionTiers(decisions.text);
  if (d.suspect.length) return refuse(`${decisions.from} names a tier that isn't cosmetic: "${d.suspect[0]}"${reword(tierOf(d.suspect[0]) ?? "")}`);
  if (!d.tiers.length) return refuse(`${decisions.from} has no tier line (the Developer writes one: **Tier:** <tier> — <why>)`);
  const decNot = d.tiers.find((t) => !isCosmetic(t));
  if (decNot !== undefined) return refuse(`${decisions.from} records the review tier "${decNot}", not cosmetic`);
  return { ok: true, note: `unit tests not run clean: ${why}; no logic: ${String(noLogic).trim()}` };
}
