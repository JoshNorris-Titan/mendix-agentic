---
id: SPB-010
title: Starter — fold the environments step and shrink the widget snapshot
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

# SPB-010 — Starter — fold the environments step and shrink the widget snapshot

## Context

scaffold-environments is a whole skill for one templated doc; widget-dom-snapshot.json is 1,839 lines. From the 2026-11-16 cut review; Josh approved going ahead with all of it.

## Acceptance criteria

- [ ] scaffold-environments folded into another step and its folder removed; new-mendix-project updated
- [ ] widget-dom-snapshot.json removed or cut to what is read (checked by grep first)
- [ ] Starter version bumped with a CHANGELOG entry; starter tests pass
- [ ] Diff reviewed by a fresh no-context subagent

## Notes
