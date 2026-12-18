---
id: SPB-118
title: Route the remaining UI Automation reads and searches through the bounded helpers
type: task
status: in-progress
priority: P3
epic: 
estimate: 
assignee: josh
labels: [suite, 11.17]
depends_on: []
requested_by: 
---

# SPB-118 — Route the remaining UI Automation reads and searches through the bounded helpers

## Context

Follow-ups from SPB-095 (2.27.0), which bounded run-app.ps1, run-app-ui.ps1 and ui.ps1's searches with Find-Uia/Read-Uia. Left: Assert-Front and Front's reads; Get-Message and the click helpers' reads; Find-TopMenu was checked only for Run on 11.17; other scripts still make raw FindAll calls (sp-merge.ps1 and others). The real-world trigger of the 11.17 timeout (a slow UIA query without a suspended process) was never reproduced; if it is seen again, capture what was open. Also a spike: whether a hard per-search timeout is possible (never by suspending a process: that crashed studio-box on 2026-12-10).

## Acceptance criteria

- [ ] Assert-Front, Front, Get-Message and the click helpers read through Read-Uia, with tests
- [ ] Find-TopMenu is checked against every top menu the scripts use on 11.17 (evidence in Notes)
- [ ] No script under the plugin makes a raw FindAll/FindFirst outside the helpers (a test pins it)
- [ ] The hard per-search timeout question has a written answer in Notes (possible or not, and how), without suspending any process

## Notes
