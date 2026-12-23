---
id: SPB-249
title: Rename Gates 2 to 6 to their roles
type: story
status: done
priority: P2
epic: SPB-247
estimate: L
assignee: josh
labels: []
depends_on: [SPB-248]
requested_by: 
---

# SPB-249 — Rename Gates 2 to 6 to their roles

## Context

Renames plan, build, review, prove and summary to `solution-architect`, `developer`, `code-reviewer`, `qa-tester` and
`release-manager`, so the whole workflow speaks one vocabulary. See SPB-247.

## Acceptance criteria

- [x] The five skills carry the new names, and session start, the core rules, README, messages and pages use role names.
- [x] The plan copies the approved acceptance criteria in unchanged, and QA reports a result against each one.
- [x] The demo is recorded by QA, not at the end of review.
- [x] `gate-result.mjs` and `gate.mjs` take role names in place of numbers.
- [x] Auto-approve is gone from every skill, page, message and test. The plan and the review-level pick always stop in a session Josh drives.
- [x] Leaving out the plan stop (`workflow.skip`) still works.
- [x] A search of the live plugin files finds no numbered gates except in the changelogs and the old-name handling of SPB-250.
- [x] Both plugins' tests pass.

## Notes

- Helper agents keep their names (reason in SPB-247); their descriptions and headings change.
- Skill paths are referenced from `hooks/builder-scope.mjs`, `hooks/require-approval.mjs`, `unit-gate.mjs` and both workflows. The starter plugin mentions gates too.
- Core rules must stay under 5,000 characters (tested).

## Prep (2026-12-22, read-only)

- **The one list:** `STEPS` in `lib/settings.mjs` (key, name, skill). It becomes seven entries. Keep the existing keys (`plan`, `build`...) so `workflow.skip: ["plan"]` in projects still works.
- **Core rules are full:** `core.md` is 4,994 bytes against a limit of 5,000 characters. The role table and the old-to-new line (SPB-250) need other text cut first.
- **Hard-coded skill paths:** `TEMPLATE` in `hooks/require-approval.mjs` (line 216, the plan template: if missed, a hands-off run can't start its plan),
  `hooks/builder-scope.mjs`, `unit-gate.mjs`, `style-reach.mjs`'s callers, both workflows.
- **Gate results:** `gates-file.mjs` stores keys "4" and "5" at version 2; `gate-result.mjs`, `commit.mjs` and `merge.mjs` read them. New keys need version 3, which makes old results be asked for again.
- **Step 3 callers:** `gate.mjs 3` and `checkGate(ticket, 3)` are used by `approvals.mjs`, `convert.mjs`, `convert-ui.ps1`, `commit.mjs` and `run.md`.
- **Moving the demo to QA:** `gate-4-review` (*Close the review*), `gate-5-prove` step 3, `screen-demo`, `cloud-dev-proof` and the plan template's Demo line.
- **Biggest files by mentions:** `gate-2-plan` 40, `autonomous/reference/run.md` 35, `gate-5-prove` 26, README 20, `gate-3-build` 18, `gate-4-review` 15.
- **Tests:** `gate-2-plan` 44, `six-gates` 44, `unit-gate` 29, `reviewer` 15, `instruction-texts` 14, `core` and `settings` 8 each.
- **Starter:** 15 files plus `starter-workspace.test.mjs`, mostly one or two mentions each.
- Search pattern used: `gate[- ]?[0-9]|gate[0-9]|six gates|g1-`, ignoring case. Leave out `.claude/worktrees`: five old copies there swamp the results.

## Evidence (2026-12-22, branch `roles`, not merged or released)

- Proof page: `planning/reviews/spb-248-proof.html`. Full run at 6048e3ab: suite 1264 passed, 1 failed, 8 skipped of 1273; starter 19 of 19; tools 66 of 66. The failure
  (a capital letter in `screen-demo.test.mjs`) was fixed after and that file passes. The 7 skipped browser tests passed separately in headless Chrome (`role-pages` 30 of 30). The other skip waits for the personal skill's rename (SPB-251).
- Reviewed by two fresh no-context agents (code; instruction texts): 26 findings. All fixed except: ordinary connection writes in a session Josh drives aren't refused (his call, on the
  proof page), and `screenChanges` or other fields hand-edited after approval aren't detected (left: the same trust as any hand edit before).
- Names, criteria copied into the plan, QA's result per criterion, demo in QA, no auto-approve, plan skip: `roles`, `solution-architect`, `settings`, `core`, `project-manager-core` tests.
- Leftover names: `roles.test.mjs` "no numbered gate is left" scans the suite with an allow-list; `starter-workspace.test.mjs` scans the starter.
- A small change's plan now stops too (it could skip the stop before). When Josh drives, only the plan's existence is checked by code, as before.

- **Released in mendix-agentic 3.0.0 (2026-12-22, fc267ab5), approved by Josh.** Final run on that commit: 1367 tests, 0 failed, 7 browser tests skipped there and passed separately (30 of 30). A third fresh review (5 findings, no way past the approvals): two fixed with tests, one text fixed, one is SPB-274 with a changelog note, one is wording left as is.
