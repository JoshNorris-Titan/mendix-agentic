---
id: SPB-206
title: The orphan-classes check ignores classes the Mendix client adds itself
type: bug
status: backlog
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-206 — The orphan-classes check ignores classes the Mendix client adds itself

## Context

From SPB-173 (2026-11-05): the suite's orphan-classes test flags mx-datepicker and mx-filemanager, which the client adds to every date picker / file manager and which the model doesn't set. Ignore client-added mx- classes so each app doesn't allow-list them.

## Acceptance criteria

- [ ] 

## Notes
