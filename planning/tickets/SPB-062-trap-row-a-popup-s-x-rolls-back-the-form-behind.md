---
id: SPB-062
title: "Trap row: a popup's x rolls back the form behind it"
type: chore
status: in-progress
priority: P3
epic: 
estimate: 
assignee: josh
labels: [studio-pro-authoring, traps]
depends_on: []
requested_by: Josh
---

# SPB-062 — Trap row: a popup's x rolls back the form behind it

## Context

Found at Ameristar Orion X Gate 5 (duplicate-order-popup, 2026-12-03, Studio Pro 11.15.0): a popup sharing the form's unsaved NewOrder emptied the form when closed with x (default close = cancel changes). Fixed there with popupCloseAction = btnGoBack. Josh asked to add the trap row; it is written, uncommitted, in plugins/mendix-agentic/skills/studio-pro-authoring/SKILL.md (Traps table). To do: review, CHANGELOG line, ship in the next suite release.

## Acceptance criteria

- [x] The studio-pro-authoring Traps table has a row: a popup page sharing an unsaved object with the form behind it sets `popupCloseAction` to its Go back or Close button.
- [ ] The suite's tests pass with the row in.
- [ ] CHANGELOG line, and the row ships in the next suite release.

## Notes
