---
id: SPB-095
title: run-app.ps1 and ui.ps1 hit UI Automation FindAll timeouts on 11.17
type: bug
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: [11.17]
depends_on: []
requested_by: 
---

# SPB-095 — run-app.ps1 and ui.ps1 hit UI Automation FindAll timeouts on 11.17

## Context

From SPB-082/SPB-049 (2026-12-10): on 11.17 both sometimes fail with a UIA FindAll timeout (0x80131505); once the app had in fact started, once a Preferences dialog was left open in the second Studio Pro. Find the slow query and bound or retry it.

## Acceptance criteria

- [ ] 

## Notes
