---
id: SPB-277
title: Project setting for a default design level
type: story
status: backlog
priority: P3
epic: SPB-265
estimate: S
assignee: josh
labels: [gates]
depends_on: []
requested_by: 
---

# SPB-277 — Project setting for a default design level

## Context

Gate 1 asks for a design level (1-4) in one line when Josh doesn't name one. A per-project default in mendix-project.json would let it skip the question (SPB-266 follow-up).

## Acceptance criteria

- [ ] A mendix-project.json field sets a default design level 1-4; Gate 1 skips the one-line question when it is set.
- [ ] Settings reader and doctor know it; tests.

## Notes
