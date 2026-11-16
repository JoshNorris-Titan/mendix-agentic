---
id: SPB-003
title: Merge the pre-write checks into one hook
type: chore
status: in-progress
priority: P2
epic: 
estimate: 
assignee: josh
labels: [suite, cut-review]
depends_on: []
requested_by: 
---

# SPB-003 — Merge the pre-write checks into one hook

## Context

before-write, model-preflight and builder-scope each start a node process on every mendix write. From the 2026-11-16 cut review; Josh approved going ahead with all of it.

## Acceptance criteria

- [ ] One PreToolUse hook runs the before-state record, the app/checkout preflight and the builder-scope check, each part isolated so one failing part does not break the others
- [ ] hooks.json updated; plugin tests pass
- [ ] Diff reviewed by a fresh no-context subagent

## Notes
