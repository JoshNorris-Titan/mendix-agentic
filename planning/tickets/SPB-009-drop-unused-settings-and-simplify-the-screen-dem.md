---
id: SPB-009
title: Drop unused settings and simplify the screen-demo sign-in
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

# SPB-009 — Drop unused settings and simplify the screen-demo sign-in

## Context

About 15 settings no project sets; screenDemo.deployed sign-in keys only Titan Time sets. From the 2026-11-16 cut review; Josh approved going ahead with all of it.

## Acceptance criteria

- [ ] Unused settings removed from lib/settings.mjs, their readers and the README table, each becoming a fixed default (Brookfield's file checked first)
- [ ] screenDemo.deployed reduced to url and changeAccounts, the rest at Mendix's standard login; Titan Time's file still works
- [ ] The autonomous.* settings added to the README table
- [ ] Plugin tests pass
- [ ] Diff reviewed by a fresh no-context subagent

## Notes
