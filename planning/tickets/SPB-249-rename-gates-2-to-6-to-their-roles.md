---
id: SPB-249
title: Rename Gates 2 to 6 to their roles
type: story
status: backlog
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

- [ ] The five skills carry the new names, and session start, the core rules, README, messages and pages use role names.
- [ ] The plan copies the approved acceptance criteria in unchanged, and QA reports a result against each one.
- [ ] The demo is recorded by QA, not at the end of review.
- [ ] `gate-result.mjs` and `gate.mjs` take role names in place of numbers.
- [ ] Auto-approve is gone from every skill, page, message and test. The plan and the review-level pick always stop in a session Josh drives.
- [ ] Leaving out the plan stop (`workflow.skip`) still works.
- [ ] A search of the live plugin files finds no numbered gates except in the changelogs and the old-name handling of SPB-250.
- [ ] Both plugins' tests pass.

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
