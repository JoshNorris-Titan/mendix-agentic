---
id: SPB-062
title: "Trap row: a popup's x rolls back the form behind it"
type: chore
status: done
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
- [x] The suite's tests pass with the row in.
- [x] CHANGELOG line, and the row ships in the next suite release.

## Notes

2026-12-10 (autonomous session wave 1): the row shipped in 2.23.0 (studio-pro-authoring SKILL.md, commit 4ae17df). The 2.25.0 CHANGELOG has the "Shipped in 2.23.0 without a note" line for it. Suite tests with the row in: 680/686 pass, 0 fail.
- Released in mendix-agentic 2.25.0 / mendix-starter 2.2.0 (commit 3f71bef; main, `release` and both tags at 3f71bef, checked with git ls-remote). Main after all merges: suite 680/686 pass, 0 fail, 6 skipped; starter 12/12.
