---
id: SPB-004
title: Drop the write-time naming check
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

# SPB-004 — Drop the write-time naming check

## Context

The Gate 4 reviewer already applies every naming rule; only Ameristar sets naming.rules. Josh prefers lighter checks. From the 2026-11-16 cut review; Josh approved going ahead with all of it.

## Acceptance criteria

- [ ] hooks/naming-check.mjs removed, with its hooks.json entry, its import in before-write and its tests
- [ ] rules/naming.json kept for the reviewer; docs that describe the write-time check updated
- [ ] Plugin tests pass
- [ ] Diff reviewed by a fresh no-context subagent

## Notes
