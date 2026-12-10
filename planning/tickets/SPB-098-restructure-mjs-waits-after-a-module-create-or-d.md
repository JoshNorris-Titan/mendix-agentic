---
id: SPB-098
title: restructure.mjs waits after a module create or delete and removes the leftover themesource folder
type: story
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-098 — restructure.mjs waits after a module create or delete and removes the leftover themesource folder

## Context

From SPB-042 (2026-12-10): two module calls of the same kind back to back stalled Studio Pro 11.12.6 in 2 of 8 rounds; scripts.md advises ~15 s between them. A model-service module delete also leaves themesource/<module> on disk. Build both into restructure.mjs.

## Acceptance criteria

- [ ] 

## Notes
