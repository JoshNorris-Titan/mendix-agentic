---
id: SPB-271
title: "style-reach: read pages over the Studio Pro connection and include design-property classes"
type: story
status: backlog
priority: P3
epic: SPB-265
estimate: M
assignee: josh
labels: [gates]
depends_on: []
requested_by: 
---

# SPB-271 — style-reach: read pages over the Studio Pro connection and include design-property classes

## Context

style-reach.mjs reads the model on disk, so pages edited since the last save are missed on Studio Pro before 11.15, and design-property classes are not counted (it says so in a NOTE line). Found by SPB-267.

## Acceptance criteria

- [ ] style-reach lists pages edited since the last save, read over the read-only Studio Pro connection, on 11.12.
- [ ] Design-property classes count toward a page's classes; the NOTE line about them is gone.
- [ ] Tests cover both.

## Notes
