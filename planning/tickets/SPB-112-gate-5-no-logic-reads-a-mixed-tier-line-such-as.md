---
id: SPB-112
title: "Gate 5 --no-logic reads a mixed tier line such as 'cosmetic / logic' as cosmetic"
type: bug
status: in-progress
priority: P3
epic: 
estimate: 
assignee: josh
labels: [suite, autonomous]
depends_on: []
requested_by: 
---

# SPB-112 — Gate 5 --no-logic reads a mixed tier line such as 'cosmetic / logic' as cosmetic

## Context

Known limit from SPB-106 (released in 2.27.0, CHANGELOG): gate-result.mjs 5 green --no-logic accepts a tier line written 'cosmetic / logic' or 'cosmetic, then logic after the fix' as cosmetic, so a change that turned into logic could pass Gate 5 without a clean unit-test run. Found by re-running review-b probes on 76d4314 (planning/reviews/orchestration-2026-12-10.md, 2026-12-11).

## Acceptance criteria

- [ ] A tier line naming any logic or risk tier anywhere in it (including 'cosmetic / logic' and 'cosmetic, then logic after the fix') refuses `--no-logic`
- [ ] Tests cover both wordings; the CHANGELOG's known-limit line is removed in the release that fixes it

## Notes
