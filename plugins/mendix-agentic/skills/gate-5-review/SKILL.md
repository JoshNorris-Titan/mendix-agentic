---
name: gate-5-review
description: Gate 5 of the mendix-agentic workflow, run by the main session — launch fresh-context model-reviewer agents at the level the plan set, hand them the contract (Gate 1 wording, requirements, documents list) but never the builder's reasoning, then put a verdict on every finding, backed by evidence, and fix what is real; closes by recording the change working in the real app (screen-demo). Use when Gate 4's build is done, or when Josh says "review it" / "gate 5" / "gate 5 level N".
---

# Gate 5 — review

**Skipped when the change touched no model document** (styling-only work, say). Otherwise it runs
at the level the plan set, with no stop to ask.

## Launch the reviewers

| Level | Reviewers | Model |
|---|---|---|
| 1 | 1, quick pass: obvious breakage only | sonnet |
| 2 | 1, normal review | sonnet |
| 3 | 1, thorough: edge cases, error paths, callers | inherit |
| 4 | 2, each owning an angle the plan named | inherit |
| 5 | 3, each owning an angle, exhaustively | inherit |

Every reviewer is the `mendix-agentic:model-reviewer` agent. At levels 1–3 launch the one
reviewer with the Agent tool. At levels 4–5 run the saved workflow `mendix-agentic:model-review`
with `{"mode":"review","ticket":…,"planPath":…,"tier":…,"level":4|5,"angles":[the plan's 2 or 3
angles],"manualChanges":…}`; it runs one reviewer per angle in parallel and returns each report
as written. If it lists a `missing` angle, rerun before judging. Each reviewer gets, as flat facts:

- the ticket and the plan file's path: the reviewer reads the **Gate 1 wording, Requirements,
  Out of scope and Documents** sections, and nothing else in it;
- the tier, the level and, at 4–5, its angle;
- anything Josh did by hand in Studio Pro that you know about.

**Never** hand it the decision log, the approach, your verification evidence or any "already
checked" reassurance. It checks that every requirement is met, that nothing outside the documents
list changed, and that the starter's rules hold, and it reports only gaps that affect correctness
or the requirements.

## Judge the findings — dismissal costs evidence

Show every finding as the reviewer wrote it, unsoftened, with your verdict beside it. For each:

- **Fix it**: each fix its own edit, re-checked with `ped_check_errors`; or
- **Refute it** with the exact live read that shows it is wrong (quote it); or
- **Escalate it** to Josh under `# Questions`.

Never mark a finding "not real" on your own say-so. At levels 4–5, findings you dispute go to
the same workflow with `{"mode":"adjudicate","ticket":…,"disputes":[{"id":…,"finding":…,
"reviewerEvidence":…,"refutation":…}]}`: one `mendix-agentic:adjudicator` per finding, handed
those three things and nothing else. Its ruling stands unless Josh overrules it.

## Close the review: record the demo

Once every finding is fixed, refuted or escalated, record the change working in the real app
with `mendix-agentic:screen-demo` (the plan's **Demo** line says what to record). Skipped, with
one line saying so, when nothing a user sees changed. Its report feeds Gate 6's SCREENS line.

Then go to Gate 6. Update the plan's **Status**.
