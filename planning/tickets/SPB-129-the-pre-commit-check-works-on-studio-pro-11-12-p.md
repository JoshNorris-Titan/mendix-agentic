---
id: SPB-129
title: The pre-commit check works on Studio Pro 11.12 projects, with lint and without unit tests
type: story
status: backlog
priority: P1
epic: SPB-097
estimate: M
assignee: josh
labels: []
depends_on: [SPB-112]
requested_by: 
---

# SPB-129 — The pre-commit check works on Studio Pro 11.12 projects, with lint and without unit tests

## Context

Split from SPB-112's sort (rows pc1-pc4, pc7, pc11). Both Titan Time and WebCoQuote run 11.12.2, where changes.json doesn't exist, so the suite's change list is incomplete; no step runs lint when lint.enabled; WebCoQuote has no unit tests by Josh's decision (2026-10-15) but the suite writes them; tests.unitFolder is read by nothing; each project runs its own extra check here (Titan's duplicated-region check, WebCoQuote's mirror gate); hands-off runs write new e2e specs, against Titan's no-new-spec rule.

## Acceptance criteria

- [ ] 

## Notes
