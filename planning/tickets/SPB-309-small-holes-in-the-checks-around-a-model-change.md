---
id: SPB-309
title: Small holes in the checks around a model change
type: bug
status: in-progress
priority: P2
epic: 
estimate: M
assignee: josh
labels: [versions]
depends_on: []
requested_by: 
---

# SPB-309 — Small holes in the checks around a model change

## Context

The hooks watch a server named mendix; one named mendix-studio-pro isn't watched. In an app stored as many files, a change that is only in the .mpr isn't seen as unreviewed. lib/mpr-settle.mjs takes the app as saved after 8 s without a write, and 11.16.0 once took 12 s.

## Acceptance criteria

- [ ] A Studio Pro connection under any name is watched, or session start says it isn't
- [ ] A change only in the .mpr after the review is named
- [ ] A write as slow as 12 s isn't missed, without making every check wait longer

## Notes
- 2026-12-25 (review of the 3.6.0 notes): the waits in `hooks/after-tool.mjs` can add up to more than the hook's 30 s limit, so its message could be lost.
