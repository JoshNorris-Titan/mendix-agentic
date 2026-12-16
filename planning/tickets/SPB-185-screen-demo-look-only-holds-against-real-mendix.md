---
id: SPB-185
title: screen-demo — look only holds against real Mendix requests
type: bug
status: ready
priority: P1
epic: SPB-167
estimate: M
assignee: josh
labels: [screen-demo]
depends_on: []
requested_by: 
---

# SPB-185 — screen-demo — look only holds against real Mendix requests

## Context

From SPB-169 (2026-12-15): the look-only network guard refuses commits, deletes and microflow calls whose names read as a change, proven only against the test app's request format. Newer Mendix (10, 11) can call microflows by operation id, which carries no readable name, so those calls would pass the guard and could save on dev. Needs the real request shapes from a deployed app, read from a look-only run that only views.

## Acceptance criteria

- [ ] The request shapes a deployed Titan Time dev app sends for viewing, picking and saving are recorded from a look-only run that saves nothing, and written in this ticket's Notes
- [ ] The guard refuses every save-shaped request in those shapes (including microflow calls by operation id that aren't known to be safe), shown by a fixture test using those shapes
- [ ] The look-only invoice-month recording on dev still runs end to end with the guard on

## Notes
