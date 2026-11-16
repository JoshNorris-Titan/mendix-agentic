---
id: SPB-007
title: Remove the commit-permission rule
type: chore
status: ready
priority: P2
epic: 
estimate: 
assignee: josh
labels: [suite, cut-review]
depends_on: []
requested_by: 
---

# SPB-007 — Remove the commit-permission rule

## Context

Josh decided (2026-11-16) to remove the rule that Claude only commits when he asks, so committing is easy when he asks; commits are easy for him to undo. From the 2026-11-16 cut review; Josh approved going ahead with all of it.

## Acceptance criteria

- [ ] The commit-only-when-asked rule removed from version-control and the ~13 files that repeat it
- [ ] guard-vc no longer blocks a commit for lack of a fresh ask (push and branch changes keep their current behaviour unless Josh says otherwise)
- [ ] Docs and tests updated; plugin tests pass
- [ ] Diff reviewed by a fresh no-context subagent

## Notes
