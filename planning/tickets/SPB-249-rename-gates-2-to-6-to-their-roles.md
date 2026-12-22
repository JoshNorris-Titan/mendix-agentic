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
- [ ] Leaving out the plan stop (`workflow.skip`) still works.
- [ ] A search of the live plugin files finds no numbered gates except in the changelogs and the old-name handling of SPB-250.
- [ ] Both plugins' tests pass.

## Notes

- Helper agents keep their names (reason in SPB-247); their descriptions and headings change.
- Skill paths are referenced from `hooks/builder-scope.mjs`, `hooks/require-approval.mjs`, `unit-gate.mjs` and both workflows. The starter plugin mentions gates too.
- Core rules must stay under 5,000 characters (tested).
